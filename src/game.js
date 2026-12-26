// 게임 규칙 엔진 — 화면(DOM)과 무관한 순수 로직. tests/ 에서 그대로 불러 씁니다.
//
// 한 턴의 흐름
//   1) 계획 단계(plan): 모든 캐릭터가 [이동]·[공격]·[장치] 중 하나와 행동 시기(1 ~ 속도)를 정함
//   2) 전투 시작 → 실행 단계(execute): 행동 시기가 높은 것부터 한 단계씩 처리
//      같은 시기의 행동은 동시에 처리 (이동을 먼저 함께 처리한 뒤, 공격 피해를 한꺼번에 적용)
//   3) 모든 시기가 끝나면 다음 턴의 계획 단계로
//
// 계획은 양쪽이 동시에 숨긴 채 확정 (상대 계획을 보고 고르는 구조·예비 행동 없음).
// 행동 시기를 실행 중에 바꾸거나 취소할 수 있는 것은 와해꾼의 교란탄(delay)뿐.
// 턴 충전 구조(turnMode 'windup', 시험 중): 큰 기술은 준비 턴에 목표 칸을 고정하고(unit.windup), 다음 턴부터 발사.
//   준비 턴에는 행동 시기가 없고(timing 0 = 턴 끝), 교란탄을 맞으면 그 턴의 준비만 실패. 발사가 취소되면 충전은 남음.
//   상대에게는 충전 중이라는 것만 보이고 목표 칸은 숨김 (감지로 공개되면 windup.seen).
// 충전 행동 구조(turnMode 'stage'): [충전]도 행동 하나. unit.stage 가 쌓이고, 단계에 따라 다른 기술(forms)로 바뀐 행동을 1회 쓰면 모두 사라짐.
// 시너지(data/synergies.js): 관계가 있는 같은 편 캐릭터의 행동 시기와 대상에 따라 발생. 효과는 unit.fx 에 그 턴 동안만 남음.
// 예외: 주시자의 '대응'(respond) — 실행 중에 감시 구역 안의 적이 아군을 노리면 그 시기 직전에 멈추고(state.response),
//   아직 행동하지 않은 그 아군이 예정 행동을 즉시 수행하는 다른 행동으로 바꿀 수 있음. runNextTick 을 다시 부르면 이어짐.
// 예외(시험 중): 주시자의 '감지' — 양쪽이 확정한 뒤 감지된 적의 행동만 공개하고, 감지한 쪽이 다시 고름 (confirmPlans).

import { hexDistance, hexNeighbors, hexBeyond, hexStep, hexCenter } from './hex.js';

export const key = (x, y) => `${x},${y}`;

export function createGame(data, mapId) {
  const map = data.maps.find((m) => m.id === mapId) ?? data.maps[0];
  const charToTerrain = {};
  for (const [id, t] of Object.entries(data.terrain)) charToTerrain[t.char] = id;

  const height = map.tiles.length;
  const width = Math.max(...map.tiles.map((row) => row.length));
  const grid = map.tiles.map((row, y) =>
    Array.from({ length: width }, (_, x) => {
      const c = row[x] ?? '.';
      const id = charToTerrain[c];
      if (!id) throw new Error(`맵 "${map.id}" ${y}행 ${x}열: 알 수 없는 지형 글자 "${c}"`);
      return id;
    }),
  );

  const units = map.units.map((u, i) => {
    const c = data.characters[u.character];
    if (!c) throw new Error(`맵 "${map.id}": 알 수 없는 캐릭터 "${u.character}"`);
    return { id: i, character: u.character, side: u.side, x: u.x, y: u.y, hp: c.hp, cooldown: 0, stage: 0 };
  });

  const state = {
    data, mapId: map.id, mapName: map.name, width, height, grid, units,
    turnMode: data.rules.turnMode ?? 'classic', aimMode: data.rules.aimMode ?? 'tile', turn: 1, phase: 'plan', plans: {}, ticks: [], currentTick: null, events: [], barriers: [], watches: [], zones: [], detected: false, reselect: null, bonus: null, response: null, resume: false, revealed: [], rivalries: [], scores: {}, fired: [], winner: null, log: [],
  };
  resetPlans(state);
  addLog(state, `${map.name} — 1턴 계획 단계`);
  return state;
}

export const addLog = (state, text) => state.log.push(text);
export const sideName = (state, side) => state.data.rules.sides[side]?.name ?? side;
export const stats = (state, unit) => state.data.characters[unit.character];
export const terrainAt = (state, x, y) => state.data.terrain[state.grid[y][x]];
export const inBounds = (state, x, y) => x >= 0 && y >= 0 && x < state.width && y < state.height;
export const aliveUnits = (state) => state.units.filter((u) => u.hp > 0);
export const unitAt = (state, x, y) => state.units.find((u) => u.hp > 0 && u.x === x && u.y === y);
export const unitById = (state, id) => state.units.find((u) => u.id === id);
export const unitLabel = (state, u) => `${sideName(state, u.side)} ${stats(state, u).name}`;
/** 실제로 고를 수 있는 가장 높은 시기 (속도, 단 rules.maxSpeed 를 넘지 않음) */
export const speedOf = (state, unit) => Math.max(1, Math.min(state.data.rules.maxSpeed ?? 9, stats(state, unit).speed));
export const maxSpeed = (state) => Math.max(...state.units.map((u) => speedOf(state, u)));

// ---------- 계획 단계 ----------

/**
 * 행동 계획: { action: 'none' | 'move' | 'attack' | 'device' | 'charge', path, target: {x,y}, timing,
 *             skill (장치 자리를 쓰는 다른 기술: 'push' | 'windup' | 'fire', 없으면 고유 장치),
 *             watchAct (구역형 예측의 지정 행동), allyId (표적형 예측의 아군), charge (전투 시작 때 고정) }
 */
export function defaultPlan(state, unit) {
  return { action: 'none', path: [], target: null, timing: speedOf(state, unit) };
}

export function resetPlans(state) {
  state.plans = {};
  for (const u of aliveUnits(state)) state.plans[u.id] = defaultPlan(state, u);
}

export const planOf = (state, unit) => state.plans[unit.id];

export const barrierAt = (state, x, y) => (state.barriers ?? []).some((b) => b.x === x && b.y === y);

export function moveCost(state, unit, x, y) {
  if (barrierAt(state, x, y)) return Infinity;
  const t = state.data.terrain[state.grid[y][x]];
  return t.moveCost == null ? Infinity : t.moveCost;
}

/**
 * 이동 가능한 칸 (다른 캐릭터 위치는 계획 시점에 무시 — 실행 때 막히면 그 자리에서 멈춤).
 * Map<"x,y", { cost, prev }>
 */
export function reachableTiles(state, unit, boost = false) {
  const budget = moveOf(state, unit, boost).range;
  const best = new Map([[key(unit.x, unit.y), { cost: 0, prev: null }]]);
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    for (const n of hexNeighbors(cur.x, cur.y)) {
      if (!inBounds(state, n.x, n.y)) continue;
      const cost = cur.cost + moveCost(state, unit, n.x, n.y);
      if (cost > budget) continue;
      const k = key(n.x, n.y);
      if (best.has(k) && best.get(k).cost <= cost) continue;
      best.set(k, { cost, prev: key(cur.x, cur.y) });
      queue.push({ x: n.x, y: n.y, cost });
    }
  }
  return best;
}

// ---------- 지정 방식 (범위·대상·방향) ----------
//
//   area — 칸을 지정. 실행할 때 사용자의 위치에서 그 칸이 사거리 밖이면 취소
//   unit — 캐릭터를 지정. 사용자나 대상이 움직여도 따라가고, 실행할 때 대상이 사거리 밖이거나 쓰러졌으면 취소
//   self — 칸을 고르지 않고 자기 주변 6칸에 적용 (충전으로 바뀐 기술). 취소되지 않음
//   line — 6방향 중 하나를 지정. 사용자를 따라 움직이고 취소되지 않음.
//          처음 만나는 상대편에게 막히고, 쓰는 쪽의 아군은 통과
// 판정은 모두 행동하는 순간의 위치 기준. state.aimMode 가 tile 이면 유형 없이 칸만 보고 취소도 없음(이전 규칙).

const typed = (state) => state.aimMode === 'typed';
export const attackAim = (state, unit) => skillAim(state, attackOf(state, unit));
export const skillAim = (state, dev) => (typed(state) || dev?.aim === 'self' ? dev?.aim ?? 'area' : 'tile');
export const planAim = (state, unit, plan) =>
  (plan.action === 'attack' ? attackAim(state, unit) : skillAim(state, planDeviceOf(state, unit, plan)));

const inRange = ([minR, maxR], a, b) => {
  const d = hexDistance(a, b);
  return d >= minR && d <= maxR;
};
const planRange = (state, unit, plan) =>
  (plan.action === 'attack' ? attackOf(state, unit) : planDeviceOf(state, unit, plan)).range;

/** from 에서 dir 방향으로 뻗는 칸들 (맵 안에서 최대 length 칸) */
export function linePath(state, from, dir, length) {
  const out = [];
  let c = from;
  for (let i = 0; i < length; i++) {
    c = hexStep(c, dir);
    if (!inBounds(state, c.x, c.y)) break;
    out.push(c);
  }
  return out;
}

/** (x, y) 가 pos 에서 어느 방향의 길 위에 있는지 (0~5, 없으면 -1) */
export const lineDir = (state, pos, x, y, length) =>
  [0, 1, 2, 3, 4, 5].findIndex((dir) => linePath(state, pos, dir, length).some((c) => c.x === x && c.y === y));

/** 방향 공격이 멈추는 칸: 처음 만나는 상대편, 없으면 길의 끝 */
function lineEnd(state, unit, pos, dir, length) {
  const path = linePath(state, pos, dir, length);
  return path.find((c) => { const v = unitAt(state, c.x, c.y); return v && v.side !== unit.side; }) ?? path.at(-1) ?? { x: pos.x, y: pos.y };
}

/** 방향 지정 계획이 지나는 칸들 (화면 표시용) */
export const planLine = (state, unit, plan) => linePath(state, unit, plan.dir, planRange(state, unit, plan)[1]);

/** 지금 위치 기준으로 계획한 공격·장치가 향하는 칸. 사거리를 벗어나는 등 할 수 없으면 null */
export function aimCell(state, unit, plan, pos = unit) {
  const aim = planAim(state, unit, plan);
  if (aim === 'tile') return plan.target;
  if (aim === 'self') return { x: pos.x, y: pos.y };
  const range = planRange(state, unit, plan);
  if (aim === 'line') return lineEnd(state, unit, pos, plan.dir, range[1]);
  let cell = plan.target;
  if (aim === 'unit') {
    const t = unitById(state, plan.targetId);
    if (t.hp <= 0) return null;
    cell = t.id === unit.id ? pos : t;
  }
  return inRange(range, pos, cell) ? { x: cell.x, y: cell.y } : null;
}

/** 행동하는 순간의 위치로 목표 칸을 확정하고, 할 수 없게 된 행동은 취소한다 */
function settleAims(state, actors) {
  if (!typed(state)) return;
  for (const u of actors) {
    const p = planOf(state, u);
    if (!['attack', 'device'].includes(p.action)) continue;
    const cell = aimCell(state, u, p);
    if (cell) {
      p.target = cell;
      continue;
    }
    const dead = p.targetId != null && unitById(state, p.targetId).hp <= 0;
    p.action = 'none';
    addLog(state, `  ${unitLabel(state, u)}: ${dead ? '대상이 쓰러져' : '사거리를 벗어나'} 행동 취소`);
    state.events.push({ type: 'status', unitId: u.id, text: dead ? '취소: 대상 없음' : '취소: 사거리 밖' });
  }
}

/** pos 에 있을 때 [공격]이 foe 에게 닿는지 (AI·화면용) */
export function attackReaches(state, unit, foe, pos = unit) {
  const { range } = attackOf(state, unit);
  if (attackAim(state, unit) === 'self') return hexDistance(pos, foe) === 1;
  if (attackAim(state, unit) !== 'line') return inRange(range, pos, foe);
  const dir = lineDir(state, pos, foe.x, foe.y, range[1]);
  if (dir < 0) return false;
  const end = lineEnd(state, unit, pos, dir, range[1]);
  return end.x === foe.x && end.y === foe.y;
}

/** 유형에 맞는 계획 필드. 그 칸을 고를 수 없으면 null */
function aimFields(state, unit, aim, range, x, y) {
  if (aim === 'unit') return { target: { x, y }, targetId: unitAt(state, x, y).id };
  if (aim === 'line') return { target: { x, y }, dir: lineDir(state, unit, x, y, range[1]) };
  return { target: { x, y } };
}

/** 고를 수 있는 칸인지: 대상 지정은 (수리면 아군, 아니면 적) 캐릭터가 있는 칸만, 방향 지정은 6방향의 길 위만 */
function aimable(state, unit, aim, range, x, y, ally = false) {
  if (aim === 'self') return x === unit.x && y === unit.y;
  if (aim === 'line') return lineDir(state, unit, x, y, range[1]) >= 0;
  if (!inRange(range, unit, { x, y })) return false;
  if (aim !== 'unit') return true;
  const t = unitAt(state, x, y);
  return !!t && (t.side === unit.side) === ally;
}

/** 공격 가능한 칸 (사거리 안의 모든 칸, 유형에 따라 좁혀짐). */
export function attackableTiles(state, unit) {
  const out = [];
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      if (canAttackTile(state, unit, x, y)) out.push({ x, y });
    }
  }
  return out;
}

const canAttackTile = (state, unit, x, y) => aimable(state, unit, attackAim(state, unit), attackOf(state, unit).range, x, y);

/** 지금 명령을 받는 계획: 추가 행동이나 감시 대응을 고르는 중이면 그 행동, 아니면 원래 행동 */
export const editPlanOf = (state, unit) => state.bonus?.plans[unit.id] ?? state.response?.plans[unit.id] ?? planOf(state, unit);

/** 지금 행동을 고를 수 있는지. 감지로 공개된 뒤에는 재선택하는 쪽 또는 추가 행동을 받은 캐릭터만, 전투 중에는 감시 대응만 */
export function canPlan(state, unit) {
  if (state.response) return unit.hp > 0 && !!state.response.plans[unit.id];
  if (state.phase !== 'plan' || unit.hp <= 0 || !state.plans[unit.id]) return false;
  if (!state.detected) return true;
  if (state.bonus) return !!state.bonus.plans[unit.id];
  return !!state.reselect && state.reselect.sides.includes(unit.side) && !state.revealed.includes(unit.id);
}

/** 추가 행동이 이동으로 제한되는 중인지 */
const bonusMoveOnly = (state) => !!state.bonus?.moveOnly;

/** boost: 충전을 써서 강화 이동. 아니면 평소 이동이고 충전은 남음 */
export function planMove(state, unit, x, y, boost = false) {
  if (!canPlan(state, unit) || (boost && !canBoostMove(state, unit))) return false;
  const tiles = reachableTiles(state, unit, boost);
  if (!tiles.has(key(x, y))) return false;
  const plan = editPlanOf(state, unit);
  if (x === unit.x && y === unit.y) fillPlan(state, unit, plan, { action: 'none' });
  else fillPlan(state, unit, plan, { action: 'move', boost, path: pathFrom(tiles, unit, x, y) });
  return true;
}

/** 이전 행동의 흔적을 지우고 새 행동을 적는다. 시기는 유지하되, 시기가 없는 행동(충전 준비)이었으면 속도로 되돌림 */
function fillPlan(state, unit, plan, fields) {
  const timing = plan.timing || speedOf(state, unit);
  Object.assign(plan, { path: [], target: null, targetId: null, dir: null, skill: null, boost: false, stage: stageOf(state, unit), timing }, fields);
}

/** reachableTiles 결과에서 (x, y) 까지의 경로 */
function pathFrom(tiles, unit, x, y) {
  const path = [];
  for (let k = key(x, y); k && k !== key(unit.x, unit.y); k = tiles.get(k).prev) {
    const [px, py] = k.split(',').map(Number);
    path.unshift({ x: px, y: py });
  }
  return path;
}

export function planAttack(state, unit, x, y) {
  if (!canPlan(state, unit) || bonusMoveOnly(state) || !inBounds(state, x, y) || !canAttackTile(state, unit, x, y)) return false;
  const fields = aimFields(state, unit, attackAim(state, unit), attackOf(state, unit).range, x, y);
  fillPlan(state, unit, editPlanOf(state, unit), { action: 'attack', ...fields });
  return true;
}

// ---------- 장치 (역할군 고유 행동) ----------

export const deviceOf = (state, unit) => stats(state, unit).device ?? null;

/** 턴 충전 구조의 큰 기술 (고유 장치를 대신함). 없으면 null */
export const heavyOf = (state, unit) => (state.turnMode === 'windup' && deviceOf(state, unit)?.windup) || null;

/** 밀치기. 없으면 null */
export const pushOf = (state, unit) => (['push', 'windup', 'stage'].includes(state.turnMode) && stats(state, unit).push) || null;

// ---------- 충전 행동 (turnMode 'stage') ----------

export const maxStage = (state) => state.data.rules.chargeAction?.maxStage ?? 0;

/** 쌓여 있는 충전 단계 */
export const stageOf = (state, unit) => (state.turnMode === 'stage' ? unit.stage ?? 0 : 0);

/** [충전]을 고를 수 있는지. 감시 구역 안인지는 실행하는 순간에 따짐 (chargeBlocked) */
export const canChargeUp = (state, unit) => state.turnMode === 'stage' && !state.bonus && stageOf(state, unit) < maxStage(state);

/** 상대 감시 구역의 고유 효과로 충전할 수 없는 위치인지 */
export const chargeBlocked = (state, unit) =>
  state.zones.some((z) => z.aura === 'noCharge' && z.side !== unit.side && inWatchZone(z, unit.x, unit.y));

export function planCharge(state, unit) {
  if (!canPlan(state, unit) || !canChargeUp(state, unit)) return false;
  fillPlan(state, unit, editPlanOf(state, unit), { action: 'charge' });
  return true;
}

/** 기술을 강화하는 단계: 쌓은 충전 + 시너지로 이번 행동에만 더해진 단계 */
const powerStage = (state, unit) => stageOf(state, unit) + (unit.fx?.stage ?? 0);

/** 충전 단계에 맞는 기술로 바꾼 정의. 단계별 기술(forms)이 없으면 그대로 */
function formOf(state, def, stage) {
  if (!def?.forms || stage <= 0) return def;
  const n = Math.min(stage, def.forms.length);
  const form = def.forms[n - 1];
  const plus = (form.plus ?? 0) + (stage - n) * (state.data.rules.chargeAction?.overflow ?? 0);
  const out = { ...def, ...form, form: n };
  for (const f of ['damage', 'power']) if (def[f] != null && def.kind !== 'delay') out[f] = def[f] + plus;
  return out;
}

/** 지금 단계로 쓰는 [공격]의 정의 */
export function attackOf(state, unit) {
  const { range, damage, aim, attackForms } = stats(state, unit);
  return formOf(state, { name: '공격', range, damage, aim, forms: attackForms }, powerStage(state, unit));
}

/** [이동]의 정의. boost 면 충전 단계에 맞는 강화 이동 (시너지로 더해진 단계는 이동에 쓰지 않음) */
export const moveOf = (state, unit, boost = false) =>
  formOf(state, { name: '이동', range: state.data.rules.moveRange, forms: stats(state, unit).moveForms }, boost ? stageOf(state, unit) : 0);

/** 강화 이동을 고를 수 있는지 */
export const canBoostMove = (state, unit) => stageOf(state, unit) > 0 && !state.bonus && !!stats(state, unit).moveForms;

/** 충전으로 [공격]에 더해지는 피해 */
export const attackBoost = (state, unit) => attackOf(state, unit).damage - stats(state, unit).damage;

/** 기술을 실제로 썼으면(빗나가도) 충전이 모두 사라진다. 쓰기 전에 취소된 행동은 여기 오지 않아 충전이 남음 */
function spendStage(state, unit) {
  const stage = stageOf(state, unit);
  if (!stage) return;
  unit.stage = 0;
  addLog(state, `  ⚡ ${unitLabel(state, unit)}: 충전 ${stage}단계를 써서 강화`);
}

function resolveCharges(state, actors) {
  for (const u of actors) {
    if (chargeBlocked(state, u)) {
      addLog(state, `  ◉ ${unitLabel(state, u)}: 감시 구역 안이라 충전 실패`);
      state.events.push({ type: 'status', unitId: u.id, text: '감시: 충전 불가' });
      continue;
    }
    u.stage = Math.min(maxStage(state), stageOf(state, u) + 1);
    addLog(state, `  ⚡ ${unitLabel(state, u)}: 충전 ${u.stage}단계`);
    state.events.push({ type: 'status', unitId: u.id, text: `충전 ${u.stage}단계`, stage: u.stage });
  }
}

/** 장치 자리에서 쓰는 기술의 정의 (충전 강화 포함). skill 이 없으면 고유 장치 */
export const skillOf = (state, unit, skill) => formOf(state, baseSkillOf(state, unit, skill), powerStage(state, unit));

function baseSkillOf(state, unit, skill) {
  if (skill === 'push') return pushOf(state, unit) && { ...pushOf(state, unit), kind: 'push' };
  if (skill === 'windup' || skill === 'fire') {
    return heavyOf(state, unit) && { ...heavyOf(state, unit), kind: skill === 'fire' ? 'blast' : 'windup' };
  }
  return deviceOf(state, unit);
}

/** 계획한 장치 행동이 실제로 쓰는 기술 */
export const planDeviceOf = (state, unit, plan = planOf(state, unit)) => skillOf(state, unit, plan?.skill);

/** 장치를 지금 쓸 수 있는지 (재충전이 끝났는지, 발사는 충전이 끝났는지) */
export function deviceReady(state, unit, skill = defaultSkill(state, unit)) {
  if (!skillOf(state, unit, skill)) return false;
  if (skill === 'fire') return !!unit.windup && (!typed(state) || inRange(heavyOf(state, unit).range, unit, unit.windup));
  if (skill === 'windup') return !state.bonus; // 추가 행동으로는 준비할 수 없음
  return skill === 'push' || (unit.cooldown ?? 0) <= 0;
}

/** 장치 행동의 기본 기술: 큰 기술이 있으면 준비 또는 발사, 아니면 고유 장치 */
const defaultSkill = (state, unit) => (heavyOf(state, unit) ? (unit.windup ? 'fire' : 'windup') : null);

/** 장치를 쓸 수 있는 칸. 수리(heal)·표적형 예측은 자신과 아군이 있는 칸만, 시기형 예측은 자기 칸만. */
export function deviceTiles(state, unit, skill = defaultSkill(state, unit)) {
  const dev = skillOf(state, unit, skill);
  if (!dev) return [];
  if (skill === 'fire') return unit.windup ? [{ x: unit.windup.x, y: unit.windup.y }] : []; // 준비 때 고정한 칸
  if (dev.kind === 'watch' && dev.mode === 'timing') return [{ x: unit.x, y: unit.y }];
  const aim = skillAim(state, dev);
  const out = [];
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      if (!aimable(state, unit, aim, dev.range, x, y, dev.kind === 'heal')) continue;
      if (dev.kind === 'heal' || (dev.kind === 'watch' && dev.mode === 'target')) {
        const t = unitAt(state, x, y);
        if (!t || t.side !== unit.side) continue;
      }
      out.push({ x, y });
    }
  }
  return out;
}

export const WATCH_ACTS = ['move', 'attack', 'device'];

/**
 * 장치 사용 계획. 구역형 예측은 opts.watchAct('move' | 'attack' | 'device')로 지켜볼 행동을 정한다.
 * opts.skill 로 밀치기('push')·충전 준비('windup')·발사('fire')를 고른다. 충전 준비는 시기 없이 턴 끝에 끝남(timing 0).
 */
export function planDevice(state, unit, x, y, opts = {}) {
  if (!canPlan(state, unit) || bonusMoveOnly(state)) return false;
  const skill = opts.skill ?? defaultSkill(state, unit);
  if (!deviceReady(state, unit, skill)) return false;
  if (!deviceTiles(state, unit, skill).some((t) => t.x === x && t.y === y)) return false;
  const dev = skillOf(state, unit, skill);
  const plan = { action: 'device', skill, ...aimFields(state, unit, skillAim(state, dev), dev.range, x, y) };
  if (skill === 'windup') plan.timing = 0;
  if (dev.kind === 'watch' && dev.mode === 'zone') {
    const act = opts.watchAct ?? 'move';
    if (!WATCH_ACTS.includes(act)) return false;
    plan.watchAct = act;
  }
  if (dev.kind === 'watch' && dev.mode === 'target') plan.allyId = unitAt(state, x, y).id;
  fillPlan(state, unit, editPlanOf(state, unit), plan);
  return true;
}

export function clearPlan(state, unit) {
  if (!canPlan(state, unit)) return false;
  if (state.bonus) {
    state.bonus.plans[unit.id] = bonusPlan();
    return true;
  }
  if (state.response) {
    state.response.plans[unit.id] = responsePlan(state);
    return true;
  }
  const timing = planOf(state, unit).timing || speedOf(state, unit);
  state.plans[unit.id] = { ...defaultPlan(state, unit), timing };
  return true;
}

/** 행동 시기를 정한다 (1 ~ 고를 수 있는 최대 속도 사이로 자동 제한). 충전 준비에는 시기가 없음 */
export function setTiming(state, unit, timing) {
  if (!canPlan(state, unit) || state.bonus || state.response || planOf(state, unit).skill === 'windup') return false;
  planOf(state, unit).timing = Math.max(1, Math.min(topTiming(state, unit), Math.round(timing)));
  return true;
}

/** [공격]을 턴 내 충전할 수 있는지. 턴 충전·충전 행동 구조와 대상 지정 공격(피하기 어려움)은 제외 */
export const canCharge = (state, unit) => !['windup', 'stage'].includes(state.turnMode) && attackAim(state, unit) !== 'unit';

/**
 * 충전 단계 = 속도 - 고른 시기 (최대 rules.charge.maxStage). [공격]에만 적용.
 * 계획 단계에서는 지금 노브 위치로 미리 계산하고, 전투가 시작되면 plan.charge 에 고정된다.
 */
export function chargeOf(state, unit) {
  const p = planOf(state, unit);
  if (!p || p.action !== 'attack' || !canCharge(state, unit)) return 0;
  if (p.charge != null) return p.charge;
  const max = state.data.rules.charge?.maxStage ?? 0;
  return Math.max(0, Math.min(max, topTiming(state, unit) - actualTiming(state, unit)));
}

export const chargeBonus = (state, stage) => stage * (state.data.rules.charge?.perStage ?? 0);

/** 노출 상태면 받는 피해가 늘어남 */
const exposeBonus = (state, unit) => (unit.exposed || state.zones.some((z) => z.exposes && z.side !== unit.side && inWatchZone(z, unit.x, unit.y)) ? state.data.rules.watch?.exposeBonus ?? 0 : 0);

/** 시너지로 이번 턴에 더해지거나 빠지는 피해 */
const fxDamage = (unit) => unit.fx?.damage ?? 0;

/** 공격 피해. charge(턴 내 충전)와 boost(충전 행동)를 주지 않으면 공격자의 지금 상태에서 읽는다. */
export function computeDamage(state, attacker, defender, charge = chargeOf(state, attacker), boost = attackBoost(state, attacker)) {
  const a = stats(state, attacker);
  const d = stats(state, defender);
  const raw = a.damage + chargeBonus(state, charge) + boost + fxDamage(attacker) - (d.defense ?? 0) + exposeBonus(state, defender);
  return Math.max(state.data.rules.minDamage, raw);
}

// ---------- 실행 단계 ----------

export function startBattle(state) {
  if (state.phase !== 'plan' || state.winner) return false;
  // 충전 단계는 계획 시점 기준으로 고정 (이후 시기가 미뤄져도 늘지 않음)
  for (const u of aliveUnits(state)) {
    const p = planOf(state, u);
    if (!p) continue;
    p.charge = chargeOf(state, u);
    p.timing = actualTiming(state, u);
  }
  state.events = [];
  state.watches = [];
  state.detected = false;
  state.reselect = null;
  state.bonus = null;
  for (const z of state.zones) z.marked = []; // 표식은 확정할 때 이미 쓰임
  state.phase = 'execute';
  addLog(state, `⚔ ${state.turn}턴 전투 시작`);
  startRivalries(state);
  const timings = new Set(aliveUnits(state).map((u) => planOf(state, u)?.timing).filter(Boolean));
  state.ticks = [...timings].sort((a, b) => b - a);
  return true;
}

/**
 * 실행 단계에서 다음 행동 시기 하나를 처리한다. 처리할 게 없으면 null.
 * 감시 대응이 열리면(state.response) 그 시기의 행동 직전에 멈춘다. 대응을 고른 뒤 다시 부르면
 * 고른 대응을 처리하고, 한 번 더 부르면 그 시기를 이어서 처리한다 (고른 대응이 없으면 바로 이어짐).
 */
export function runNextTick(state) {
  if (state.phase !== 'execute') return null;
  if (state.response) {
    if (!resolveResponses(state)) return finishTick(state);
    if (state.winner) state.phase = 'over';
    else state.resume = true;
    return state.currentTick;
  }
  if (state.resume) {
    state.resume = false;
    state.events = [];
    return finishTick(state);
  }
  if (!state.ticks.length) {
    state.events = [];
    endRound(state);
    return null;
  }
  const timing = state.ticks.shift();
  state.currentTick = timing;
  state.events = [];
  const actors = aliveUnits(state).filter((u) => planOf(state, u)?.timing === timing);
  if (actors.some((u) => planOf(state, u).action !== 'none')) addLog(state, `[시기 ${timing}]`);

  checkExample(state, timing, true);
  openZones(state, actors, timing);
  endExample(state);
  if (openResponse(state, actors, timing)) return timing;
  return finishTick(state);
}

/** 감시 구역을 갱신한 뒤의 나머지. 대응으로 지연·취소된 행동을 빼기 위해 행동할 캐릭터를 다시 고름 */
function finishTick(state) {
  const timing = state.currentTick;
  checkExample(state, timing, false);
  resolveTogether(state, aliveUnits(state).filter((u) => planOf(state, u)?.timing === timing), timing);
  endExample(state);

  if (state.winner) state.phase = 'over';
  else if (!state.ticks.length) endRound(state);
  return timing;
}

const isWatch = (state, u) => {
  const p = planOf(state, u);
  return p.action === 'device' && !p.skill && deviceOf(state, u)?.kind === 'watch';
};

/** 감시 구역은 같은 때의 다른 모든 행동보다 먼저 켜지고, 옮겨지고, 꺼진다 */
function openZones(state, actors, timing) {
  settleAims(state, actors.filter((u) => isWatch(state, u) && isSurveil(deviceOf(state, u))));
  updateZones(state, actors, timing);
}

/**
 * state.events 는 이번에 일어난 일을 처리한 순서대로 적은 것으로, 화면 연출(src/scene.js)에만 쓰고 규칙에는 쓰지 않는다.
 * mark 는 처리 순서의 경계: moves → pushes → actions → after. by 는 그 일을 일으킨 캐릭터
 */
const mark = (state, name) => state.events.push({ type: 'mark', name });
/** 충전으로 바뀐 기술을 씀 */
const showForm = (state, u, def) => def.form && state.events.push({ type: 'skill', unitId: u.id, name: def.name, stage: def.form });

/** 같은 때 행동하는 캐릭터들을 함께 처리 (한 시기, 감지로 얻은 추가 행동, 감시 대응). openZones 다음에 부름 */
function resolveTogether(state, actors, timing) {
  const watching = (u) => isWatch(state, u);
  resolveCharges(state, actors.filter((u) => planOf(state, u).action === 'charge'));
  armWatches(state, actors.filter(watching), timing);
  dropWindups(state, actors);
  const extraHits = [];
  mark(state, 'moves');
  // 피해를 모두 적용한 뒤에 처리할 것: 수리, 밀어내기, 기절, 노출
  const after = { heals: [], knocks: [], stuns: [], exposes: [] };
  resolveMoves(state, actors.filter((u) => planOf(state, u).action === 'move'), timing, extraHits, after);
  const isPush = (u) => planOf(state, u).action === 'device' && planOf(state, u).skill === 'push';
  mark(state, 'pushes');
  settleAims(state, actors.filter(isPush));
  resolvePushes(state, actors.filter(isPush), timing, extraHits, after);
  mark(state, 'actions');
  settleAims(state, actors.filter((u) => !watching(u) && !isPush(u)));
  resolveActions(state, actors.filter((u) => ['attack', 'device'].includes(planOf(state, u).action) && !watching(u) && !isPush(u)), timing, extraHits, after);
  dropOrphanZones(state);
  checkWinner(state);
}

/** 같은 시기의 이동을 한 칸씩 동시에 진행. 같은 칸을 노리면 둘 다 멈춘다. */
function resolveMoves(state, allMovers, timing, extraHits, after) {
  // 예측에 걸려 '이동 정지'를 당한 캐릭터는 출발하지 않음
  const movers = allMovers.filter((u) => {
    const dest = planOf(state, u).path.at(-1);
    return !triggerWatches(state, u, 'move', dest, extraHits).cancel;
  });
  for (const u of movers) {
    const p = planOf(state, u);
    if (!moveOf(state, u, p.boost).leap) continue;
    // 뛰어넘기: 길 위에서 가장 멀리 있는 빈 칸으로 바로 이동
    const free = p.path.findLast((c) => !unitAt(state, c.x, c.y) && !barrierAt(state, c.x, c.y));
    p.path = [free ?? p.path[0]];
  }
  const progress = new Map(movers.map((u) => [u, 0]));
  const starts = new Map(movers.map((u) => [u, { x: u.x, y: u.y }]));
  const stuck = [];
  const longest = Math.max(0, ...movers.map((u) => planOf(state, u).path.length));
  for (let step = 0; step < longest; step++) {
    let pending = movers.filter((u) => progress.get(u) === step && step < planOf(state, u).path.length);
    let changed = true;
    while (changed && pending.length) {
      changed = false;
      const claims = new Map();
      for (const u of pending) {
        const next = planOf(state, u).path[step];
        if (unitAt(state, next.x, next.y) || barrierAt(state, next.x, next.y)) continue;
        const k = key(next.x, next.y);
        claims.set(k, [...(claims.get(k) ?? []), u]);
      }
      for (const [k, us] of claims) {
        if (us.length !== 1) continue;
        const [x, y] = k.split(',').map(Number);
        us[0].x = x;
        us[0].y = y;
        progress.set(us[0], step + 1);
        pending = pending.filter((p) => p !== us[0]);
        changed = true;
      }
    }
    for (const u of pending) {
      addLog(state, `  ${unitLabel(state, u)}: 길이 막혀 멈춤`);
      stuck.push(u);
    }
  }
  const landings = [];
  for (const u of movers) {
    if (!progress.get(u)) continue;
    const { boost } = planOf(state, u);
    const def = moveOf(state, u, boost);
    state.events.push({ type: 'move', unitId: u.id, path: [starts.get(u), ...planOf(state, u).path.slice(0, progress.get(u))], leap: !!def.leap });
    addLog(state, `  ${unitLabel(state, u)} ${boost ? `[${def.name}]` : '이동'}`);
    if (!boost) continue;
    showForm(state, u, def);
    spendStage(state, u);
    landings.push([u, def]);
  }
  for (const u of stuck) state.events.push({ type: 'status', unitId: u.id, text: '길 막힘' });
  for (const [u, def] of landings) land(state, u, def, timing, extraHits, after);
}

const foesNear = (state, unit, radius = 1, center = unit) =>
  aliveUnits(state).filter((v) => v.side !== unit.side && hexDistance(center, v) <= radius);
const alliesNear = (state, unit) => aliveUnits(state).filter((v) => v.side === unit.side && hexDistance(unit, v) <= 1);

/** 강화 이동으로 도착한 곳에서 일어나는 효과 */
function land(state, u, def, timing, hits, after) {
  for (const v of foesNear(state, u)) {
    if (def.impact) hits.push({ a: u, victim: v, damage: deviceDamage(state, u, v, def.impact) });
    if (def.landKnock) after.knocks.push({ v, from: { x: u.x, y: u.y }, by: u.id });
    if (def.landDelay) delayUnit(state, v, def.landDelay, timing, u.id);
  }
  if (def.landHeal) for (const ally of alliesNear(state, u)) after.heals.push({ a: u, ally, amount: def.landHeal });
}

/**
 * 충전을 끝낸 캐릭터가 발사가 아닌 행동을 하면 그 시기에 충전이 풀린다 (대기하면 유지).
 */
function dropWindups(state, actors) {
  for (const u of actors) {
    const p = planOf(state, u);
    if (!u.windup || p.action === 'none' || p.skill === 'fire') continue;
    if (typed(state) && p.bonus && p.action === 'move') continue; // 범위 지정이라 추가 이동으로는 풀리지 않음
    u.windup = null;
    addLog(state, `  ${unitLabel(state, u)}: 다른 행동을 해서 충전이 풀림`);
  }
}

/** 밀려날 칸: 미는 쪽에서 목표 칸을 지나 한 칸 더 (맵 밖이면 null) */
export function pushDest(state, from, target) {
  const to = hexBeyond(from, target);
  return inBounds(state, to.x, to.y) ? to : null;
}

/**
 * 같은 시기의 밀치기: 이동이 끝난 뒤, 공격·장치보다 먼저 처리 (같은 시기의 공격은 밀려난 위치를 맞힘).
 * 밀려난 적의 공격·장치는 새 위치에서 유형별 규칙을 따르고(settleAims), 이동은 도착 칸에 닿지 않게 되면 실패한다.
 * 밀려날 칸에 다른 캐릭터·장막이 있으면 충돌: 위치는 그대로이고 밀려나던 쪽이 기절한다.
 * 기절(unit.stunned)은 이번 턴 끝까지이고, 아직 행동 전이면 예정 행동이 취소된다 (맵 끝은 밀리지 않기만 함).
 */
function resolvePushes(state, pushers, timing, extraHits, after) {
  const jobs = [];
  for (const a of pushers) {
    const { target } = planOf(state, a);
    const suppressed = isBasicOnly(state, a);
    if (triggerWatches(state, a, 'device', null, extraHits).cancel) continue;
    const def = planDeviceOf(state, a);
    const { name, power = 0, aim, stun } = def; // 피해는 충전했을 때만
    addLog(state, `  ${unitLabel(state, a)}: [${name}]`);
    if (!suppressed) showForm(state, a, def);
    spendStage(state, a);
    state.events.push({ type: 'device', attackerId: a.id, kind: 'push', self: aim === 'self', x: target.x, y: target.y });
    if (suppressed) {
      logBasicOnly(state, a, '장치 효과 없음');
      continue;
    }
    const v = unitAt(state, target.x, target.y);
    const victims = aim === 'self' ? foesNear(state, a) : v && v.side !== a.side ? [v] : [];
    if (!victims.length) addLog(state, '    밀어낼 적이 없음');
    for (const e of victims) {
      jobs.push({ v: e, to: pushDest(state, a, e), by: a.id });
      if (power) extraHits.push({ a, victim: e, damage: deviceDamage(state, a, e, power) });
      if (stun) after.stuns.push({ v: e, by: a.id });
    }
  }
  shove(state, jobs, timing);
}

/** 기절: 아직 행동 전이면 예정 행동이 취소됨. 취소됐는지 반환 */
function stunUnit(state, v, timing, by) {
  const p = planOf(state, v);
  const stopped = p.action !== 'none' && p.timing < timing;
  if (stopped) p.action = 'none';
  v.stunned = true;
  state.events.push({ type: 'status', unitId: v.id, text: stopped ? '기절! 행동 취소' : '기절!', by });
  return stopped;
}

/** 맞은 적이 밀려날 칸: 방향 공격은 그 방향, 나머지는 중심에서 멀어지는 쪽 */
function knockDest(state, { v, from, dir }) {
  const c = hexCenter(from.x, from.y, 1);
  const far = (n) => { const p = hexCenter(n.x, n.y, 1); return Math.hypot(p.cx - c.cx, p.cy - c.cy); };
  const to = dir != null ? hexStep(v, dir) : hexNeighbors(v.x, v.y).sort((m, n) => far(n) - far(m))[0];
  return inBounds(state, to.x, to.y) ? to : null;
}

/** 여러 적을 한꺼번에 1칸씩 밀어낸다. jobs: [{ v, to }] (to 가 null 이면 맵 끝) */
function shove(state, jobs, timing) {
  const free = jobs.filter(({ to }) => to && !unitAt(state, to.x, to.y) && !barrierAt(state, to.x, to.y));
  for (const j of jobs) {
    const clash = free.some((o) => o !== j && (o.v === j.v || (j.to && o.to.x === j.to.x && o.to.y === j.to.y)));
    if (!free.includes(j) || clash) {
      // 충돌: 밀려날 칸에 오브젝트가 있거나, 함께 밀려난 다른 적과 같은 칸에서 부딪힘
      const crash = typed(state) && (j.to && !free.includes(j) || free.some((o) => o.v !== j.v && o.to.x === j.to?.x && o.to.y === j.to?.y));
      if (crash) {
        state.events.push({ type: 'crash', unitId: j.v.id, x: j.to.x, y: j.to.y, by: j.by });
        const stopped = stunUnit(state, j.v, timing, j.by);
        addLog(state, `    ${unitLabel(state, j.v)}: 뒤와 충돌해 기절 ${stopped ? '(예정 행동 취소)' : '(이미 행동했거나 같은 시기라 취소할 행동 없음)'}`);
        continue;
      }
      addLog(state, `    ${unitLabel(state, j.v)}: 뒤가 막혀 밀리지 않음`);
      state.events.push({ type: 'status', unitId: j.v.id, text: '막힘', by: j.by });
      continue;
    }
    const { v, to } = j;
    v.x = to.x;
    v.y = to.y;
    addLog(state, `    ${unitLabel(state, v)}을(를) 1칸 밀어냄`);
    state.events.push({ type: 'knock', unitId: v.id, x: to.x, y: to.y, by: j.by });
    state.events.push({ type: 'status', unitId: v.id, text: '밀려남', by: j.by });
    const p = planOf(state, v);
    if (p?.action !== 'move' || p.timing >= timing) continue;
    const dest = p.path.at(-1);
    const tiles = reachableTiles(state, v, p.boost);
    if (tiles.has(key(dest.x, dest.y))) p.path = pathFrom(tiles, v, dest.x, dest.y);
    else {
      p.action = 'none';
      addLog(state, `    ${unitLabel(state, v)}: 밀려나서 이동 실패`);
    }
  }
}

/**
 * 같은 시기의 공격·장치는 모두 계산한 뒤 한꺼번에 적용 (서로 쓰러뜨릴 수 있음).
 * 장치 효과:
 *   blast   — 목표 칸에 피해, 주변 6칸(splashRadius)의 적에게 splash 비율만큼 피해
 *   delay   — 목표 칸의 적이 아직 행동 전이면 행동 시기를 power 만큼 늦춤 (1 아래로 밀리면 행동 취소)
 *   heal    — 목표 칸의 아군 체력을 power 만큼 회복
 *   barrier — 목표 칸에 증기 장막: 다음 턴이 끝날 때까지 아무도 그 칸으로 이동할 수 없음
 */
function resolveActions(state, allActors, timing, hits, after) {
  const { heals } = after;
  const enemyAt = (a, x, y) => {
    const v = unitAt(state, x, y);
    return v && (v.side !== a.side || state.data.rules.friendlyFire) ? v : null;
  };
  // 예측 판정을 먼저 모두 끝낸 뒤(노출 등) 피해를 계산 — 같은 시기는 동시 처리
  const reflected = new Set();
  const actors = allActors.filter((a) => {
    const r = triggerWatches(state, a, planOf(state, a).action, null, hits);
    if (r.reflect) reflected.add(a);
    return !r.cancel;
  });
  for (const a of actors) {
    const { action, target } = planOf(state, a);
    const basicOnly = isBasicOnly(state, a);
    if (action === 'attack') {
      const victim = enemyAt(a, target.x, target.y);
      const atk = attackOf(state, a);
      if (!basicOnly) showForm(state, a, atk);
      if (atk.lunge) lungeTo(state, a, target);
      const marks = attackMarks(state, a, atk, planOf(state, a), victim);
      spendStage(state, a);
      if (!marks.length) {
        addLog(state, `  ${unitLabel(state, a)}의 공격이 빗나감${atk.aim === 'self' ? '' : ' (빈 칸)'}`);
        state.events.push({ type: 'miss', attackerId: a.id, x: target.x, y: target.y });
        continue;
      }
      const charge = basicOnly ? 0 : chargeOf(state, a);
      const boost = basicOnly ? 0 : atk.damage - stats(state, a).damage;
      if (basicOnly && chargeOf(state, a) > 0) logBasicOnly(state, a, '충전 보너스 없음');
      if (basicOnly && atk.form) logBasicOnly(state, a, '강화 효과 없음');
      if (charge > 0) addLog(state, `  ${unitLabel(state, a)}: 충전 ${charge}단계 공격`);
      if (atk.form) addLog(state, `  ${unitLabel(state, a)}: [${atk.name}]`);
      if (reflected.has(a)) {
        // 피해 반사: 공격자가 자기 공격을 그대로 맞음
        hits.push({ a, victim: a, damage: computeDamage(state, a, a, charge, boost), reflected: true });
        continue;
      }
      // 기본 행동만: 강화로 늘어난 대상과 부가 효과가 빠지고 하나만 맞힘
      for (const { v, ratio } of basicOnly ? marks.slice(0, 1) : marks) {
        hits.push({ a, victim: v, damage: ratio === 1 ? computeDamage(state, a, v, charge, boost) : deviceDamage(state, a, v, Math.floor(atk.damage * ratio)) });
        if (basicOnly) continue;
        if (atk.knock) after.knocks.push({ v, from: { x: a.x, y: a.y }, dir: atk.pierce ? planOf(state, a).dir : null, by: a.id });
        if (atk.stun && v === victim) after.stuns.push({ v, by: a.id });
        if (atk.expose) after.exposes.push({ v, by: a.id });
      }
      continue;
    }

    // 장치
    const dev = basicOnly ? baseSkillOf(state, a, planOf(state, a).skill) : planDeviceOf(state, a);
    if (planOf(state, a).skill === 'fire') a.windup = null;
    else a.cooldown = (dev.cooldown ?? 0) + 1; // 이번 턴 끝에 1 줄어들므로 +1
    addLog(state, `  ${unitLabel(state, a)}: [${dev.name}]`);
    if (!basicOnly) showForm(state, a, dev);
    spendStage(state, a);
    const reach = basicOnly ? 0 : dev.aim === 'self' ? 1 : dev.splashRadius ?? (dev.kind === 'blast' ? 1 : 0);
    state.events.push({ type: 'device', attackerId: a.id, kind: dev.kind, self: dev.aim === 'self', x: target.x, y: target.y, radius: reach });
    if (basicOnly) {
      // 기본 행동만: blast 는 목표 칸 피해만 남고, 나머지 장치는 효과 자체가 부가 효과라 사라짐
      logBasicOnly(state, a, dev.kind === 'blast' ? '범위 피해 없음' : '장치 효과 없음');
      if (dev.kind !== 'blast') continue;
    }
    if (dev.kind === 'blast') {
      const center = enemyAt(a, target.x, target.y);
      if (center) hits.push({ a, victim: center, damage: deviceDamage(state, a, center, dev.power) });
      for (const v of basicOnly ? [] : aliveUnits(state)) {
        const d = hexDistance(target, v);
        if (d < 1 || d > (dev.splashRadius ?? 1) || !enemyAt(a, v.x, v.y)) continue;
        hits.push({ a, victim: v, damage: deviceDamage(state, a, v, Math.floor(dev.power * (dev.splash ?? 0.5))) });
        if (dev.knock) after.knocks.push({ v, from: target, by: a.id });
      }
      if (!hits.some((h) => h.a === a)) addLog(state, '    맞은 적 없음');
    } else if (dev.kind === 'heal') {
      const ally = unitAt(state, target.x, target.y);
      const allies = dev.aim === 'self' ? alliesNear(state, a) : ally && ally.side === a.side ? [ally] : [];
      for (const v of allies) heals.push({ a, ally: v, amount: dev.power, shield: dev.shield });
      if (!allies.length) addLog(state, '    수리할 대상이 없음');
    } else if (dev.kind === 'delay') {
      const victims = dev.splashRadius ? foesNear(state, a, dev.splashRadius, target) : [enemyAt(a, target.x, target.y)].filter(Boolean);
      if (!victims.length) addLog(state, '    빗나감 (빈 칸)');
      for (const v of victims) delayUnit(state, v, dev.power, timing, a.id);
    } else if (dev.kind === 'barrier') {
      state.barriers = state.barriers.filter((b) => !(b.x === target.x && b.y === target.y));
      state.barriers.push({ x: target.x, y: target.y, until: state.turn + (dev.duration ?? 1) });
    }
  }
  const standing = new Set(aliveUnits(state));
  for (const h of hits) {
    const blocked = Math.min(h.victim.shield?.amount ?? 0, h.damage);
    if (blocked) {
      h.victim.shield.amount -= blocked;
      h.damage -= blocked;
      addLog(state, `  ${unitLabel(state, h.victim)}: 보호막이 ${blocked} 막음`);
      state.events.push({ type: 'status', unitId: h.victim.id, text: `보호막 -${blocked}`, by: h.a.id });
    }
    h.victim.hp = Math.max(0, h.victim.hp - h.damage);
    state.events.push({ type: 'hit', attackerId: h.a.id, victimId: h.victim.id, damage: h.damage, counter: !!h.counter });
    const how = h.reflected ? ' (반사)' : h.counter ? ' (반격)' : '';
    addLog(state, `  ${unitLabel(state, h.a)} → ${unitLabel(state, h.victim)}: ${h.damage} 피해${how}${h.victim.hp === 0 ? ' (쓰러짐!)' : ''}`);
  }
  scoreRivals(state, hits, [...standing].filter((v) => v.hp <= 0));
  for (const h of heals) {
    if (h.ally.hp <= 0) continue;
    if (h.shield) {
      h.ally.shield = { amount: Math.max(h.shield, h.ally.shield?.amount ?? 0), until: state.turn + 1 };
      state.events.push({ type: 'status', unitId: h.ally.id, text: `보호막 ${h.ally.shield.amount}`, by: h.a.id });
      addLog(state, `    ${unitLabel(state, h.ally)}: 보호막 ${h.ally.shield.amount}`);
    }
    const max = stats(state, h.ally).hp;
    const amount = Math.min(h.amount, max - h.ally.hp);
    if (amount <= 0) {
      addLog(state, `    ${unitLabel(state, h.ally)}은(는) 이미 멀쩡함`);
      continue;
    }
    h.ally.hp += amount;
    state.events.push({ type: 'heal', unitId: h.ally.id, amount, by: h.a.id });
    addLog(state, `    ${unitLabel(state, h.ally)} ${amount} 수리`);
  }
  mark(state, 'after');
  const alive = ({ v }) => v.hp > 0;
  for (const { v, by } of after.exposes.filter(alive)) {
    v.exposed = true;
    addLog(state, `    ${unitLabel(state, v)}: 노출`);
    state.events.push({ type: 'status', unitId: v.id, text: '노출', by });
  }
  for (const { v, by } of after.stuns.filter(alive)) {
    addLog(state, `    ${unitLabel(state, v)}: 기절${stunUnit(state, v, timing, by) ? ' (예정 행동 취소)' : ''}`);
  }
  shove(state, after.knocks.filter(alive).map((k) => ({ v: k.v, to: knockDest(state, k), by: k.by })), timing);
}

/** 공격이 맞히는 적들: [{ v, ratio }]. victim 은 목표 칸의 적 (없을 수 있음) */
function attackMarks(state, a, atk, plan, victim) {
  const all = (list) => list.map((v) => ({ v, ratio: 1 }));
  if (atk.aim === 'self') return all(foesNear(state, a));
  if (atk.pierce && plan.dir != null) {
    return all(linePath(state, a, plan.dir, atk.range[1]).map((c) => unitAt(state, c.x, c.y)).filter((v) => v && v.side !== a.side));
  }
  const near = atk.splash ? foesNear(state, a, 1, plan.target).filter((v) => v !== victim).map((v) => ({ v, ratio: atk.splash })) : [];
  return victim ? [...all([victim, ...chained(state, a, victim, atk.chain ?? 0)]), ...near] : near;
}

/** 대상에서 시작해 2칸 안의 가장 가까운 다른 적으로 이어지는 순서 */
function chained(state, a, first, count) {
  const out = [];
  let last = first;
  while (out.length < count) {
    const next = foesNear(state, a, 2, last).filter((v) => v !== first && !out.includes(v)).sort((m, n) => hexDistance(last, m) - hexDistance(last, n))[0];
    if (!next) break;
    out.push(next);
    last = next;
  }
  return out;
}

/** 대상 옆의 빈 칸 중 가장 가까운 곳으로 뛰어든다 */
function lungeTo(state, a, target) {
  if (hexDistance(a, target) <= 1) return;
  const spot = hexNeighbors(target.x, target.y)
    .filter((c) => inBounds(state, c.x, c.y) && !unitAt(state, c.x, c.y) && !barrierAt(state, c.x, c.y))
    .sort((m, n) => hexDistance(a, m) - hexDistance(a, n))[0];
  if (!spot) return;
  state.events.push({ type: 'lunge', unitId: a.id, path: [{ x: a.x, y: a.y }, { x: spot.x, y: spot.y }] });
  Object.assign(a, { x: spot.x, y: spot.y });
}

/** 아직 행동 전이면 시기를 늦춘다. 1 아래로 밀리면 행동 취소 */
function delayUnit(state, v, power, timing, by) {
  const p = planOf(state, v);
  if (!p || p.timing >= timing || p.action === 'none') {
    addLog(state, `    ${unitLabel(state, v)}은(는) 이미 행동했거나 같은 시기라 효과 없음`);
  } else if (p.timing - power < 1) {
    p.action = 'none';
    addLog(state, `    ${unitLabel(state, v)}의 행동이 취소됨 (시기 1 미만)`);
    state.events.push({ type: 'status', unitId: v.id, text: '취소', by });
  } else {
    p.timing -= power;
    if (!state.ticks.includes(p.timing)) state.ticks = [...state.ticks, p.timing].sort((x, y) => y - x);
    addLog(state, `    ${unitLabel(state, v)}의 행동이 시기 ${p.timing}로 늦춰짐`);
    state.events.push({ type: 'status', unitId: v.id, text: `지연 → ${p.timing}`, by });
  }
}

function deviceDamage(state, attacker, defender, power) {
  return Math.max(state.data.rules.minDamage, power + fxDamage(attacker) - (stats(state, defender).defense ?? 0) + exposeBonus(state, defender));
}

// ---------- 주시자의 예측 ----------
//
// 주시자가 계획 단계에서 적의 행동을 예측해 두면, 주시자의 행동 시기가 왔을 때 예측이 켜지고
// 그 턴이 끝날 때까지 조건에 맞는 적 '전원'이 대가를 치른다 (같은 시기의 적도 포함 — 동시 처리).
// 주시자는 누구의 행동 시기도 바꾸지 않는다.
//   zone   — 지정 구역에서 지정 행동(진입 = 구역 안 칸으로 이동 / 공격 / 장치)을 한 적
//   timing — 주시자와 같은 시기에 행동한 적 (주시자의 시기가 곧 예측 시기)
//   target — 지정한 아군을 공격·장치로 노린 적
// 빗나감(아무도 걸리지 않음)의 비용은 그 턴의 행동을 예측에 쓴 것 자체 (추가 불이익 없음).

export const watchPenalty = (state, dev, act) =>
  (dev.penalty ?? state.data.rules.watch?.penalties?.[dev.mode] ?? {})[act] ?? null;

/** 구역형 예측이 덮는 칸인지 */
export const inWatchZone = (w, x, y) => hexDistance({ x: w.x, y: w.y }, { x, y }) <= w.radius;

function armWatches(state, watchers, timing) {
  for (const u of watchers) {
    const dev = skillOf(state, u);
    const p = planOf(state, u);
    u.cooldown = (dev.cooldown ?? 0) + 1;
    if (isSurveil(dev)) continue; // 감시 구역은 updateZones 에서 처리
    state.watches.push({
      watcherId: u.id, side: u.side, mode: dev.mode, dev, timing,
      x: p.target.x, y: p.target.y, radius: dev.radius ?? 1, act: p.watchAct, allyId: p.allyId, caught: new Set(),
    });
    spendStage(state, u);
    const what = dev.mode === 'zone' ? `구역 주시 (${{ move: '진입', attack: '공격', device: '장치' }[p.watchAct]})`
      : dev.mode === 'timing' ? `시기 ${timing} 주시`
        : `${unitLabel(state, unitById(state, p.allyId))} 엄호 주시`;
    addLog(state, `  ${unitLabel(state, u)}: [${dev.name}] ${what}`);
    state.events.push({ type: 'device', attackerId: u.id, kind: 'watch', x: p.target.x, y: p.target.y });
  }
}

/** 이 행동이 아군 a 를 노리는지 (공격 칸·장치 효과 범위에 a 가 있는지, 지목했는지, 방향의 길 위에 있는지) */
function targetsUnit(state, actor, ally) {
  const p = planOf(state, actor);
  if (ally.hp <= 0) return false;
  if (p.action === 'move') {
    const def = moveOf(state, actor, p.boost);
    return !!(def.impact || def.landKnock || def.landDelay) && hexDistance(p.path.at(-1), ally) === 1;
  }
  if (!p.target) return false;
  const aim = planAim(state, actor, p);
  const def = p.action === 'attack' ? attackOf(state, actor) : planDeviceOf(state, actor, p);
  if (aim === 'self') return hexDistance(actor, ally) === 1;
  if (aim === 'line') return planLine(state, actor, p).some((c) => c.x === ally.x && c.y === ally.y);
  const main = aim === 'unit' ? unitById(state, p.targetId) : null;
  if (main ? main === ally : p.target.x === ally.x && p.target.y === ally.y) return true;
  if (main && def.chain && chained(state, actor, main, def.chain).includes(ally)) return true;
  return hexDistance(main ?? p.target, ally) <= (def.splashRadius ?? (def.splash || def.kind === 'blast' ? 1 : 0));
}

/**
 * 캐릭터 u 의 행동(act)이 켜져 있는 예측에 걸리는지 확인하고 대가를 적용한다.
 * dest: 이동이면 도착 칸. 반환값 { cancel, reflect }
 */
function triggerWatches(state, u, act, dest, hits) {
  const out = { cancel: false, reflect: false };
  for (const w of state.watches ?? []) {
    if (w.side === u.side || w.caught.has(u.id)) continue;
    let hit = false;
    if (w.mode === 'zone') {
      const at = act === 'move' ? dest : u;
      hit = act === w.act && !!at && inWatchZone(w, at.x, at.y);
    } else if (w.mode === 'timing') {
      hit = state.currentTick === w.timing;
    } else if (w.mode === 'target') {
      const ally = unitById(state, w.allyId);
      hit = act !== 'move' && !!ally && targetsUnit(state, u, ally);
    }
    if (!hit) continue;
    let pen = watchPenalty(state, w.dev, act);
    if (!pen) continue;
    w.caught.add(u.id);
    const watcher = unitById(state, w.watcherId);
    if (pen === 'reflect' && act !== 'attack') pen = 'expose';
    if (pen === 'counter' && !(watcher?.hp > 0)) pen = 'expose';
    const name = { stop: act === 'move' ? '이동 정지' : '행동 취소', reflect: '피해 반사', expose: '노출', counter: '반격' }[pen];
    addLog(state, `  ⌖ ${unitLabel(state, u)}이(가) 예측에 걸림 → ${name}`);
    state.events.push({ type: 'status', unitId: u.id, text: `주시: ${name}` });
    if (pen === 'stop') out.cancel = true;
    else if (pen === 'reflect') out.reflect = true;
    else if (pen === 'expose') u.exposed = true;
    else if (pen === 'counter') hits.push({ a: watcher, victim: u, damage: null, counter: true });
  }
  // 반격 피해는 노출 여부까지 반영해 마지막에 계산
  for (const h of hits) if (h.counter && h.damage == null) h.damage = computeDamage(state, h.a, h.victim, 0, 0);
  return out;
}

// ---------- 주시자의 감시 구역 ----------
//
// device.mode 가 respond·basic·detect 계열이면 '감시'. 예측과 달리 턴이 지나도 남는다.
//   - 주시자의 시기부터 켜지고, 주시자가 이동·공격을 하는 시기에 꺼짐. 대기·충전하면 유지
//   - 감시를 다시 쓰면 그 시기부터 새 위치로 옮겨 감 (그 전까지는 이전 위치에서 유효)
//   - 주시자가 쓰러지면 사라짐
// 효과
//   respond — 구역 안의 적이 아군을 노리는 행동을 하려는 순간, 아직 행동하지 않은 그 아군이 예정 행동을 즉시 수행하는
//            다른 행동으로 바꿀 수 있음 (openResponse). 구역 안의 적에게는 고유 효과 device.aura 가 늘 적용됨
//   basic  — 구역 안의 적은 기본 행동만: 충전 보너스와 장치의 부가 효과가 빠짐
//   detect — 턴이 끝날 때 구역 안에 있던 적에게 표식(zone.marked). 다음 턴에 양쪽이 행동을 확정하면
//            표식 붙은 적의 행동이 공개되고, 감지한 쪽은 행동 선택 단계로 돌아가 다시 고름 (confirmPlans)
//   detectMove·detectAct — 공개까지는 detect 와 같고, 보상이 다름: 공개된 행동에 노려진 아군만 전투 시작 전에
//            추가 행동 1회 (detectMove 는 이동만). 원래 행동은 남지만, 할 수 없게 되면 취소됨

export const SURVEIL_MODES = ['respond', 'basic', 'detect', 'detectMove', 'detectAct'];
export const isDetect = (mode) => mode.startsWith('detect');
export const isSurveil = (dev) => dev?.kind === 'watch' && SURVEIL_MODES.includes(dev.mode);
export const zoneOf = (state, unit) => state.zones.find((z) => z.watcherId === unit.id) ?? null;
export const isMarked = (state, unit) => state.zones.some((z) => z.marked.includes(unit.id));

/** 상대의 '기본 행동만' 구역 안에 있는지 */
export const isBasicOnly = (state, unit) =>
  state.zones.some((z) => z.effect === 'basic' && z.side !== unit.side && inWatchZone(z, unit.x, unit.y));

function logBasicOnly(state, u, what) {
  addLog(state, `  ◉ ${unitLabel(state, u)}: 감시 구역 안이라 ${what}`);
  state.events.push({ type: 'status', unitId: u.id, text: `감시: ${what}` });
}

/** 감시를 유지한 채 하는 강화 이동인지 */
export const keepsZone = (state, u, p = planOf(state, u)) => p.action === 'move' && !!moveOf(state, u, p.boost).keepZone;

/** 이번 시기에 행동하는 주시자들의 구역을 켜고, 옮기고, 끈다. */
function updateZones(state, actors, timing) {
  const before = [...state.zones];
  const suppressed = new Set(actors.filter((u) => isBasicOnly(state, u)));
  for (const u of actors) {
    const p = planOf(state, u);
    const dev = skillOf(state, u);
    const old = before.find((z) => z.watcherId === u.id);
    const recast = isWatch(state, u) && isSurveil(dev);
    if (recast && !suppressed.has(u)) showForm(state, u, dev);
    if (recast) spendStage(state, u);
    if (recast && suppressed.has(u)) {
      logBasicOnly(state, u, '장치 효과 없음');
    } else if (recast) {
      state.zones = state.zones.filter((z) => z !== old);
      state.zones.push({
        watcherId: u.id, side: u.side, effect: dev.mode, timing,
        aura: dev.mode === 'respond' ? dev.aura ?? null : null, exposes: !!dev.exposes,
        x: p.target.x, y: p.target.y, radius: dev.radius ?? 1, marked: [],
      });
      addLog(state, `  ${unitLabel(state, u)}: [${dev.name}] 감시 구역 ${old ? '이동' : '설정'}`);
      state.events.push({ type: 'device', attackerId: u.id, kind: 'watch', x: p.target.x, y: p.target.y });
    } else if (old && !['none', 'charge'].includes(p.action) && !keepsZone(state, u)) {
      state.zones = state.zones.filter((z) => z !== old);
      addLog(state, `  ${unitLabel(state, u)}: 다른 행동을 해서 감시 종료`);
    }
  }
}

function dropOrphanZones(state) {
  state.zones = state.zones.filter((z) => {
    const w = unitById(state, z.watcherId);
    if (w.hp <= 0) addLog(state, `  ${unitLabel(state, w)}이(가) 쓰러져 감시 종료`);
    return w.hp > 0;
  });
}

// ---------- 감시 대응 (respond) ----------

/** 아직 바꿀 행동이 남아 있는지. 이미 행동했거나, 대기 중이거나, 행동이 취소됐으면 바꿀 것이 없음 */
function hasPendingAction(state, unit, timing) {
  const p = planOf(state, unit);
  if (!p || p.action === 'none' || p.timing > timing) return false;
  return p.timing < timing || !(isWatch(state, unit) && isSurveil(deviceOf(state, unit))); // 같은 시기의 감시는 이미 켜짐
}

/** 지금 위치에서 계획한 행동을 할 수 있는지 (사거리를 벗어났으면 false) */
function canStrike(state, u) {
  const p = planOf(state, u);
  return ['attack', 'device'].includes(p.action) ? !!aimCell(state, u, p) : p.action === 'move';
}

/** 이번 시기에 행동하려는 적 중 감시 구역 안에서 아군을 노리는 적을 찾아 대응을 연다 */
function openResponse(state, actors, timing) {
  const zones = state.zones.filter((z) => z.effect === 'respond');
  const threats = [];
  const plans = {};
  for (const e of actors) {
    const side = zones.find((z) => z.side !== e.side && inWatchZone(z, e.x, e.y))?.side;
    if (!side || !canStrike(state, e)) continue;
    const allies = aliveUnits(state).filter((u) => u.side === side && hasPendingAction(state, u, timing) && threatens(state, e, u));
    if (!allies.length) continue;
    threats.push({ enemyId: e.id, allyIds: allies.map((u) => u.id) });
    for (const u of allies) plans[u.id] = responsePlan(state);
  }
  if (!threats.length) return false;
  state.response = { threats, plans };
  for (const t of threats) {
    addLog(state, `  ◉ ${unitLabel(state, unitById(state, t.enemyId))}의 행동 감지: ${t.allyIds.map((id) => stats(state, unitById(state, id)).name).join(', ')} 대응 가능`);
  }
  return true;
}

/** 대응은 감지한 시기의 행동들보다 한발 먼저 (교란탄·밀치기로 그 행동을 늦추거나 취소할 수 있음) */
const responsePlan = (state) => ({ action: 'none', path: [], target: null, timing: state.currentTick + 0.5, charge: 0, response: true });

/** 고른 대응을 모두 함께 처리한다. 대응한 캐릭터의 원래 행동은 사라짐. 고른 것이 없으면 false */
function resolveResponses(state) {
  const { plans } = state.response;
  state.response = null;
  state.events = [];
  const actors = aliveUnits(state).filter((u) => plans[u.id] && plans[u.id].action !== 'none');
  if (!actors.length) return false;
  addLog(state, '[감시 대응]');
  for (const u of actors) state.plans[u.id] = plans[u.id];
  const timing = state.currentTick + 0.5;
  openZones(state, actors, timing);
  resolveTogether(state, actors, timing);
  for (const u of actors) state.plans[u.id] = { ...defaultPlan(state, u), timing: state.currentTick, responded: true };
  return true;
}

/**
 * 양쪽이 행동 선택을 확정했을 때 부른다. 감시 표식이 붙은 적이 있으면 그 적의 확정된 행동을 공개한다 (턴마다 한 번).
 * 반환값
 *   'detected' — 공개됨. 효과에 따라 state.reselect(감지한 쪽 전원 재선택) 또는 state.bonus(노려진 아군의
 *                추가 행동)가 열림. 둘 다 없으면 노려진 아군이 없는 것. 고른 뒤 다시 부른다
 *   'bonus'    — 고른 추가 행동을 처리함. 승부가 나지 않았으면 다시 불러 전투를 시작한다
 *   'battle'   — 전투 시작
 */
export function confirmPlans(state) {
  if (state.phase !== 'plan' || state.winner) return null;
  if (!state.detected && detect(state)) return 'detected';
  if (state.bonus && Object.values(state.bonus.plans).some((p) => p.action !== 'none')) {
    resolveBonus(state);
    return 'bonus';
  }
  startBattle(state);
  return 'battle';
}

function detect(state) {
  const hits = state.zones.filter((z) => isDetect(z.effect) && z.marked.some((id) => unitById(state, id).hp > 0));
  if (!hits.length) return false;
  state.detected = true;
  state.revealed = [...new Set(hits.flatMap((z) => z.marked))];
  for (const id of state.revealed) {
    const u = unitById(state, id);
    if (u.windup) u.windup.seen = true; // 충전해 둔 목표 칸도 드러남
  }
  for (const id of state.revealed) addLog(state, `◉ ${unitLabel(state, unitById(state, id))} 감지됨: 행동 공개`);
  const full = hits.filter((z) => z.effect === 'detect');
  if (full.length) {
    state.reselect = { sides: [...new Set(full.map((z) => z.side))] };
    return true;
  }
  const plans = {};
  for (const z of hits) {
    const threats = z.marked.map((id) => unitById(state, id));
    for (const u of aliveUnits(state)) {
      if (u.side === z.side && threats.some((e) => threatens(state, e, u))) plans[u.id] = bonusPlan();
    }
  }
  if (Object.keys(plans).length) state.bonus = { moveOnly: hits.every((z) => z.effect === 'detectMove'), plans };
  return true;
}

/** 적의 계획이 지금 서 있는 칸 기준으로 아군을 노리는지 (공격 칸, 범위·지연 장치의 효과 범위) */
function threatens(state, enemy, ally) {
  const p = planOf(state, enemy);
  if (p.action === 'device' && !['blast', 'delay', 'push'].includes(planDeviceOf(state, enemy).kind)) return false;
  return ['move', 'attack', 'device'].includes(p.action) && targetsUnit(state, enemy, ally);
}

const BONUS_TIMING = 99; // 어떤 행동 시기보다도 먼저
const bonusPlan = () => ({ action: 'none', path: [], target: null, timing: BONUS_TIMING, charge: 0, bonus: true });

/** 추가 행동을 모두 함께 처리한 뒤, 할 수 없게 된 원래 행동을 취소한다. */
function resolveBonus(state) {
  const main = state.plans;
  const actors = aliveUnits(state).filter((u) => (state.bonus.plans[u.id]?.action ?? 'none') !== 'none');
  // 충전은 확정한 시점 기준 (추가 행동으로 시기가 늦춰져도 늘지 않도록 먼저 고정)
  for (const u of aliveUnits(state)) main[u.id].charge = chargeOf(state, u);
  state.plans = { ...main, ...Object.fromEntries(actors.map((u) => [u.id, state.bonus.plans[u.id]])) };
  state.bonus = null;
  state.events = [];
  addLog(state, '[추가 행동]');
  openZones(state, actors, BONUS_TIMING);
  resolveTogether(state, actors, BONUS_TIMING);
  state.plans = main;
  for (const u of actors) {
    if (u.hp <= 0) continue;
    const p = main[u.id];
    if (u.stunned) p.action = 'none'; // 추가 행동 중에 기절
    const formGone = (p.stage ?? 0) !== stageOf(state, u) && (p.boost || ['attack', 'device'].includes(p.action)); // 충전을 추가 행동에 써 버림
    const usedDevice = p.action === 'device' && !p.skill && u.cooldown > 1;
    if (usedDevice || formGone || !canStillAct(state, u, u)) {
      p.action = 'none';
      addLog(state, `  ${unitLabel(state, u)}: ${usedDevice ? '장치 재충전 중이라' : formGone ? '충전을 써 버려' : '위치가 바뀌어'} 원래 행동 취소`);
      state.events.push({ type: 'status', unitId: u.id, text: '원래 행동 취소' });
    } else if (p.action === 'move') {
      const dest = p.path.at(-1);
      p.path = pathFrom(reachableTiles(state, u, p.boost), u, dest.x, dest.y);
    }
  }
  if (state.winner) state.phase = 'over';
}

/** 캐릭터가 pos 에 있을 때 원래 행동의 목표 칸이 여전히 범위 안인지 */
export function canStillAct(state, unit, pos) {
  const p = planOf(state, unit);
  if (['none', 'charge'].includes(p.action)) return true; // 위치와 무관
  const at = { ...unit, x: pos.x, y: pos.y };
  if (p.action === 'move') {
    const dest = p.path.at(-1);
    return (dest.x !== at.x || dest.y !== at.y) && reachableTiles(state, at, p.boost).has(key(dest.x, dest.y));
  }
  if (typed(state)) return (p.skill !== 'fire' || !!unit.windup) && !!aimCell(state, unit, p, pos);
  if (p.action === 'attack') return inRange(attackOf(state, unit).range, at, p.target);
  // 발사는 목표 칸이 고정이라 거리와 무관. 대신 그 자리에서 충전을 유지하고 있어야 함
  if (p.skill === 'fire') return !!unit.windup && at.x === unit.x && at.y === unit.y;
  return inRange(planDeviceOf(state, unit).range, at, p.target);
}

function markZones(state) {
  for (const z of state.zones) {
    z.marked = !isDetect(z.effect) ? [] : aliveUnits(state)
      .filter((u) => u.side !== z.side && inWatchZone(z, u.x, u.y)).map((u) => u.id);
    for (const id of z.marked) addLog(state, `  ◉ ${unitLabel(state, unitById(state, id))}에게 감시 표식`);
  }
}

// ---------- 관계와 시너지 (data/synergies.js) ----------
//
// 관계는 같은 편 캐릭터 사이에서만 적용된다. 효과(unit.fx)는 그 턴에만 남고, 승점(state.scores)은 전투가 끝날 때까지 쌓인다.
//   과열 경쟁(rivalry) — 라이벌 둘이 같은 적을 노리면 발생. 계획을 바꿀 때마다 다시 판정하고 전투를 시작할 때 고정.
//     승점에 따라 두 캐릭터가 고를 수 있는 최대 속도와 피해가 바뀜. 라이벌이 아직 행동하기 전에 그 적을 처치한 쪽이 승점을 얻음
//   본보기(example) — 시기를 처리하기 직전에 판정. 동경받는 캐릭터가 그 시기에 혼자 행동하면 발생.
//     대기는 행동이 아님. 감시 대응으로 끼어든 행동은 그 시기의 행동으로 세지만, 대응 행동 자체로는 발생하지 않음

const synergiesOf = (state, id) => {
  const syn = state.data.synergies?.[id];
  return syn ? { syn, relations: (state.data.relations ?? []).filter((r) => r.type === syn.relation) } : { relations: [] };
};
const matesOf = (state, side, character) => aliveUnits(state).filter((u) => u.side === side && u.character === character);
const sidesOf = (state) => Object.keys(state.data.rules.sides);

/** 전장에 함께 있는 라이벌들: [{ key, units: [a, b] }] */
export function rivalPairs(state) {
  return synergiesOf(state, 'rivalry').relations.flatMap(({ members: [m, n] }) => sidesOf(state).flatMap((side) =>
    matesOf(state, side, m).flatMap((a) => matesOf(state, side, n).filter((b) => b !== a).map((b) => ({ key: `${a.id}-${b.id}`, units: [a, b] })))));
}

/** 동경 관계: [{ model, admirers }] — model 이 동경받는 쪽 */
export function rolePairs(state) {
  const { relations } = synergiesOf(state, 'example');
  return aliveUnits(state).map((model) => ({
    model,
    admirers: aliveUnits(state).filter((u) => u.side === model.side && u !== model
      && relations.some((r) => r.to === model.character && r.from === u.character)),
  })).filter((r) => r.admirers.length);
}

export const rivalScore = (state, pair, unit) => state.scores[pair.key]?.[unit.id] ?? 0;

/** 지금 계획대로면 라이벌 둘이 함께 노리는 적들. 감시 대응과 같은 기준(효과 적용 범위)으로 본다 */
export function sharedTargets(state, { units }) {
  const aims = (u, foe) => threatens(state, u, foe) && canStrike(state, u);
  return aliveUnits(state).filter((foe) => foe.side !== units[0].side && units.every((u) => aims(u, foe)));
}

/** 과열 경쟁이 일어나면 unit 이 받을 효과 */
function rivalEffect(state, pair, unit) {
  const { syn } = synergiesOf(state, 'rivalry');
  const other = pair.units.find((u) => u !== unit);
  return rivalScore(state, pair, unit) > rivalScore(state, pair, other) ? syn.ahead : syn.behind;
}

/** 지금 계획대로 전투를 시작하면 unit 이 받을 시너지 효과 { speed, damage } (계획 단계의 미리 보기와 전투 시작에 함께 씀) */
export function plannedFx(state, unit) {
  const fx = { speed: 0, damage: 0 };
  for (const pair of rivalPairs(state)) {
    if (!pair.units.includes(unit) || !sharedTargets(state, pair).length) continue;
    const e = rivalEffect(state, pair, unit);
    fx.speed += e.speed;
    fx.damage += e.damage;
  }
  return fx;
}

/** 고를 수 있는 가장 높은 행동 시기: 속도 + 시너지의 속도 변화. 계획 단계에서는 지금 계획에 따라 바로 바뀜 */
export function topTiming(state, unit) {
  const by = state.phase === 'plan' ? plannedFx(state, unit).speed : unit.fx?.speed ?? 0;
  return Math.max(1, Math.min(state.data.rules.maxSpeed ?? 9, speedOf(state, unit) + by));
}

/**
 * 실제로 행동할 시기. 계획 단계에서 고른 시기가 최대값보다 높으면 최대값으로 본다.
 * 고른 값(plan.timing)은 남겨 두므로 최대값이 돌아오면 함께 돌아오고, 전투를 시작할 때 고정된다.
 */
export function actualTiming(state, unit) {
  const { timing } = planOf(state, unit);
  return state.phase === 'plan' ? Math.min(timing, topTiming(state, unit)) : timing;
}

function startRivalries(state) {
  const pairs = rivalPairs(state).map((pair) => ({ pair, targets: sharedTargets(state, pair) })).filter((r) => r.targets.length);
  // 모두 계산한 뒤 한꺼번에 적용
  const changes = aliveUnits(state).map((u) => [u, plannedFx(state, u)]);
  state.rivalries = pairs.map(({ pair, targets }) => ({ key: pair.key, ids: pair.units.map((u) => u.id), targetIds: targets.map((t) => t.id) }));
  for (const { pair, targets } of pairs) {
    const names = pair.units.map((u) => `${stats(state, u).name} ${rivalScore(state, pair, u)}`).join(' : ');
    addLog(state, `✦ [${synergiesOf(state, 'rivalry').syn.name}] ${targets.map((t) => stats(state, t).name).join(', ')}을(를) 두고 경쟁 (승점 ${names})`);
  }
  for (const [u, fx] of changes) {
    u.fx = { stage: 0, ...fx };
    if (!pairs.some(({ pair }) => pair.units.includes(u))) continue;
    addLog(state, `  ${unitLabel(state, u)}: 최대 속도 ${signed(fx.speed)}, 피해 ${signed(fx.damage)}`);
    // 라이벌끼리 가까이 있어도 글이 겹치지 않게 두 줄로
    for (const text of [`피해 ${signed(fx.damage)}`, `최대 속도 ${signed(fx.speed)}`]) state.events.push({ type: 'synergy', unitId: u.id, text });
  }
}
export const signed = (n) => (n > 0 ? `+${n}` : `${n}`);

/** 라이벌이 아직 행동하기 전에, 함께 노리던 적을 처치했으면 승점 */
function scoreRivals(state, hits, fallen) {
  for (const r of state.rivalries) {
    for (const v of fallen.filter((u) => r.targetIds.includes(u.id))) {
      for (const id of r.ids) {
        const u = unitById(state, id);
        const rival = unitById(state, r.ids.find((o) => o !== id));
        if (!hits.some((h) => h.a === u && h.victim === v) || planOf(state, rival).timing >= planOf(state, u).timing) continue;
        const score = (state.scores[r.key] ??= {});
        score[id] = (score[id] ?? 0) + synergiesOf(state, 'rivalry').syn.score;
        addLog(state, `  ✦ ${unitLabel(state, u)}: 먼저 처치해 승점 획득 (${score[id]} : ${score[rival.id] ?? 0})`);
        state.events.push({ type: 'synergy', unitId: id, text: `승점 ${score[id]} : ${score[rival.id] ?? 0}` });
      }
    }
  }
}

/** 이 시기에 행동하는(또는 감시 대응으로 이미 행동한) 캐릭터들 */
export const actingAt = (state, timing) =>
  aliveUnits(state).filter((u) => {
    const p = planOf(state, u);
    return p && (p.action !== 'none' || p.responded) && actualTiming(state, u) === timing;
  });

/**
 * 동경받는 캐릭터가 이 시기에 혼자 행동하는지 확인하고 효과를 준다.
 * 감시 구역은 다른 행동보다 먼저 켜지므로 zones 로 나누어 두 번 확인한다.
 */
function checkExample(state, timing, zones) {
  const actors = actingAt(state, timing);
  const [u] = actors;
  const pair = actors.length === 1 && rolePairs(state).find((r) => r.model === u);
  if (!pair) return;
  const p = planOf(state, u);
  if (p.action === 'none' || (isWatch(state, u) && isSurveil(deviceOf(state, u))) !== zones) return;
  // 실행하지 못할 행동은 본보기가 되지 않음
  if (['attack', 'device'].includes(p.action) ? !aimCell(state, u, p) : p.action === 'charge' && chargeBlocked(state, u)) return;
  const { syn } = synergiesOf(state, 'example');
  const skill = ['attack', 'device'].includes(p.action);
  state.fired.push(u.id);
  addLog(state, `✦ [${syn.name}] ${unitLabel(state, u)}이(가) 시기 ${timing}에 혼자 행동`);
  if (skill) {
    u.fx.stage += syn.self.stage;
    addLog(state, `  ${unitLabel(state, u)}: 충전 ${syn.self.stage}단계 높은 행동`);
  }
  state.events.push({ type: 'synergy', unitId: u.id, text: `${syn.name}${skill ? ` · 충전 ${signed(syn.self.stage)}` : ''}` });
  for (const a of pair.admirers) {
    a.fx.damage += syn.admirer.damage;
    addLog(state, `  ${unitLabel(state, a)}: 이번 턴 피해 ${signed(syn.admirer.damage)}`);
    state.events.push({ type: 'synergy', unitId: a.id, text: `피해 ${signed(syn.admirer.damage)}` });
  }
}

/** 본보기의 충전 강화는 그 행동에만 */
function endExample(state) {
  for (const u of state.units) if (u.fx) u.fx.stage = 0;
}

export function checkWinner(state) {
  const sides = new Set(aliveUnits(state).map((u) => u.side));
  if (sides.size === 1) {
    state.winner = [...sides][0];
    addLog(state, `🏆 ${sideName(state, state.winner)} 승리!`);
  } else if (sides.size === 0) {
    state.winner = 'draw';
    addLog(state, '모두 쓰러져 무승부');
  }
  return state.winner;
}

function endRound(state) {
  state.currentTick = null;
  for (const u of state.units) {
    if (u.cooldown > 0) u.cooldown -= 1;
    u.exposed = false;
    u.stunned = false;
    if (u.shield && u.shield.until <= state.turn) u.shield = null;
    u.fx = null;
    // 충전 준비는 턴이 끝날 때 완료 (교란탄에 취소됐으면 plan.action 이 none)
    const p = planOf(state, u);
    if (u.hp > 0 && p?.action === 'device' && p.skill === 'windup') {
      u.windup = { ...p.target, seen: state.revealed.includes(u.id) };
      addLog(state, `  ⚡ ${unitLabel(state, u)}: 충전 완료`);
      state.events.push({ type: 'status', unitId: u.id, text: '충전 완료' });
    }
  }
  state.watches = [];
  state.rivalries = [];
  state.fired = [];
  state.revealed = [];
  markZones(state);
  state.barriers = (state.barriers ?? []).filter((b) => b.until > state.turn);
  state.turn += 1;
  const limit = state.data.rules.maxTurns;
  if (limit && state.turn > limit) {
    state.winner = 'draw';
    state.phase = 'over';
    addLog(state, `${limit}턴이 지나 무승부`);
    return;
  }
  state.phase = 'plan';
  resetPlans(state);
  addLog(state, `— ${state.turn}턴 계획 단계 —`);
}
