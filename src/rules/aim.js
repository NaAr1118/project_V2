// 지정 방식: 어디를 고를 수 있고, 발동하는 순간 어디를 향하는지.
//
//   area — 칸을 지정. 발동할 때 사용자의 위치에서 그 칸이 사거리 밖이면 취소
//   unit — 캐릭터를 지정. 사용자나 대상이 움직여도 따라가고, 발동할 때 대상이 사거리 밖이거나 쓰러졌으면 취소
//   self — 칸을 고르지 않고 자기 주변 6칸에 적용. 취소되지 않음
//   line — 6방향 중 하나를 지정. 사용자를 따라 움직이고 취소되지 않음.
//          투사체형은 길에서 처음 만나는 캐릭터 하나만, 범위형(pierce)은 길 위의 모두가 맞음. 어느 쪽이든 아군도 맞음
// 판정은 모두 발동하는 순간의 위치 기준.

import { hexStep } from '../hex.js';
import { attackOf, cooldownKey, helpsAlly, planSkillOf, skillOf } from './skills.js';
import { apart, cellsOf, inBounds, sameBody, tilesWhere, unitAt, unitById } from './state.js';

const inRange = ([minR, maxR], a, b) => {
  const d = apart(a, b);
  return d >= minR && d <= maxR;
};

// ---------- 방향의 길 ----------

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

/** 방향 지정 계획이 지나는 칸들 */
export const planLine = (state, unit, plan) => linePath(state, unit, plan.dir, planSkillOf(state, unit, plan).range[1]);

/** pos 에서 dir 방향으로 쓸 때 맞는 캐릭터들 (가까운 순서, 양쪽 편 모두. 여러 칸에 걸쳐도 한 번씩이고, 자기 몸은 지나감) */
function lineUnits(state, unit, pos, dir, { range, pierce }) {
  const met = linePath(state, pos, dir, range[1]).map((c) => unitAt(state, c.x, c.y)).filter((v) => v && !sameBody(v, unit));
  return pierce ? [...new Set(met)] : met.slice(0, 1);
}

/** 방향 지정 계획에 지금 맞는 캐릭터들 */
export const lineHits = (state, unit, plan) => lineUnits(state, unit, unit, plan.dir, planSkillOf(state, unit, plan));

/** 방향 공격이 멈추는 칸: 투사체형은 처음 만나는 캐릭터, 없거나 범위형이면 길의 끝 */
function lineEnd(state, unit, plan) {
  const [first] = planSkillOf(state, unit, plan).pierce ? [] : lineHits(state, unit, plan);
  const path = planLine(state, unit, plan);
  const { x, y } = (first && path.find((c) => unitAt(state, c.x, c.y) === first)) ?? path.at(-1) ?? unit;
  return { x, y };
}

// ---------- 발동하는 순간의 목표 ----------

/** 지금 위치 기준으로 계획한 공격·기술이 향하는 칸. 사거리를 벗어나는 등 할 수 없으면 null */
export function aimCell(state, unit, plan) {
  const { aim, range } = planSkillOf(state, unit, plan);
  if (aim === 'self') return { x: unit.x, y: unit.y };
  if (aim === 'line') return lineEnd(state, unit, plan);
  let cell = plan.target;
  if (aim === 'unit') {
    const v = unitById(state, plan.targetId);
    if (v.hp <= 0) return null;
    // 여러 칸이면 고른 칸, 그 칸이 닿지 않으면 닿는 다른 칸
    cell = [cellsOf(v)[plan.spot ?? 0], ...cellsOf(v)].find((c) => inRange(range, unit, c)) ?? v;
  }
  return inRange(range, unit, cell) ? { x: cell.x, y: cell.y } : null;
}

/** pos 에 있을 때 [공격]이 foe 에게 닿는지 (적의 판단용). 방향 공격은 앞을 막은 캐릭터가 없고, 아군이 적보다 많이 맞지 않아야 함 */
export function attackReaches(state, unit, foe, pos = unit) {
  const attack = attackOf(state, unit);
  if (attack.aim === 'self') return apart(pos, foe) === 1;
  if (attack.aim !== 'line') return inRange(attack.range, pos, foe);
  const dir = lineDir(state, pos, foe.x, foe.y, attack.range[1]);
  if (dir < 0) return false;
  const met = lineUnits(state, unit, pos, dir, attack);
  return met.includes(foe) && met.filter((v) => v.side === unit.side).length < met.filter((v) => v.side !== unit.side).length;
}

// ---------- 고를 수 있는 칸 ----------

/** 고를 수 있는 칸인지: 대상 지정은 (우리 편에게 쓰는 기술이면 아군, 아니면 적) 캐릭터가 있는 칸만, 방향 지정은 6방향의 길 위만 */
function aimable(state, unit, def, x, y) {
  const { aim, range } = def;
  if (aim === 'self') return x === unit.x && y === unit.y;
  if (aim === 'line') return lineDir(state, unit, x, y, range[1]) >= 0;
  if (!inRange(range, unit, { x, y })) return false;
  if (aim !== 'unit') return true;
  const t = unitAt(state, x, y);
  return !!t && (t.side === unit.side) === helpsAlly(def);
}

/** 유형에 맞는 계획 필드 (고를 수 있는 칸인지는 먼저 확인할 것) */
export function aimFields(state, unit, { aim, range }, x, y) {
  if (aim === 'unit') {
    const v = unitAt(state, x, y);
    return { target: { x, y }, targetId: v.id, ...(v.cells && { spot: v.cells.findIndex((c) => c.x === x && c.y === y) }) };
  }
  if (aim === 'line') return { target: { x, y }, dir: lineDir(state, unit, x, y, range[1]) };
  return { target: { x, y } };
}

/** 공격 가능한 칸 (사거리 안의 모든 칸, 유형에 따라 좁혀짐) */
export const attackableTiles = (state, unit) => tilesWhere(state, (x, y) => aimable(state, unit, attackOf(state, unit), x, y));

/** 기술을 지금 쓸 수 있는지 (재사용 대기가 끝났는지) */
export const skillReady = (state, unit, skill) =>
  !!skillOf(state, unit, skill) && (skill === 'push' || unit[cooldownKey(skill)] <= 0);

/** 기술을 쓸 수 있는 칸. 가속은 이미 가속이 있는 아군에게는 쓰지 않음 */
export function skillTiles(state, unit, skill) {
  const def = skillOf(state, unit, skill);
  if (!def) return [];
  return tilesWhere(state, (x, y) => aimable(state, unit, def, x, y) && !(def.kind === 'haste' && unitAt(state, x, y).haste));
}
