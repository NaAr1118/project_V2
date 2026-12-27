// 지정 방식: 어디를 고를 수 있고, 행동하는 순간 어디를 향하는지.
//
//   area — 칸을 지정. 실행할 때 사용자의 위치에서 그 칸이 사거리 밖이면 취소
//   unit — 캐릭터를 지정. 사용자나 대상이 움직여도 따라가고, 실행할 때 대상이 사거리 밖이거나 쓰러졌으면 취소
//   self — 칸을 고르지 않고 자기 주변 6칸에 적용 (충전으로 바뀐 기술). 취소되지 않음
//   line — 6방향 중 하나를 지정. 사용자를 따라 움직이고 취소되지 않음.
//          투사체형은 길에서 처음 만나는 캐릭터 하나만, 범위형(pierce)은 길 위의 모두가 맞음. 어느 쪽이든 아군도 맞음
// 판정은 모두 행동하는 순간의 위치 기준. state.aimMode 가 tile 이면 유형 없이 칸만 보고 취소도 없음(이전 규칙).

import { hexDistance, hexStep } from '../hex.js';
import { attackOf, defaultSkill, hasAttack, heavyOf, planSkillOf, skillOf } from './skills.js';
import { inBounds, tilesWhere, unitAt, unitById } from './state.js';

/** 세 지정 유형을 쓰는 게임인지 */
export const typed = (state) => state.aimMode === 'typed';
export const skillAim = (state, dev) => (typed(state) || dev?.aim === 'self' ? dev?.aim ?? 'area' : 'tile');
export const attackAim = (state, unit) => skillAim(state, attackOf(state, unit));
export const planAim = (state, unit, plan) => skillAim(state, planSkillOf(state, unit, plan));

export const inRange = ([minR, maxR], a, b) => {
  const d = hexDistance(a, b);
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

/** pos 에서 dir 방향으로 쓸 때 맞는 캐릭터들 (가까운 순서, 양쪽 편 모두) */
function lineUnits(state, unit, pos, dir, { range, pierce }) {
  const met = linePath(state, pos, dir, range[1]).map((c) => unitAt(state, c.x, c.y)).filter((v) => v && v !== unit);
  return pierce ? met : met.slice(0, 1);
}

/** 방향 지정 계획에 지금 맞는 캐릭터들 */
export const lineHits = (state, unit, plan) => lineUnits(state, unit, unit, plan.dir, planSkillOf(state, unit, plan));

/** 방향 공격이 멈추는 칸: 투사체형은 처음 만나는 캐릭터, 없거나 범위형이면 길의 끝 */
function lineEnd(state, unit, pos, dir, skill) {
  const [first] = skill.pierce ? [] : lineUnits(state, unit, pos, dir, skill);
  const { x, y } = first ?? linePath(state, pos, dir, skill.range[1]).at(-1) ?? pos;
  return { x, y };
}

/** 방향 지정 계획이 지나는 칸들 (화면 표시용) */
export const planLine = (state, unit, plan) => linePath(state, unit, plan.dir, planSkillOf(state, unit, plan).range[1]);

// ---------- 행동하는 순간의 목표 ----------

/** 지금 위치 기준으로 계획한 공격·기술이 향하는 칸. 사거리를 벗어나는 등 할 수 없으면 null */
export function aimCell(state, unit, plan, pos = unit) {
  const skill = planSkillOf(state, unit, plan);
  const aim = skillAim(state, skill);
  if (aim === 'tile') return plan.target;
  if (aim === 'self') return { x: pos.x, y: pos.y };
  const { range } = skill;
  if (aim === 'line') return lineEnd(state, unit, pos, plan.dir, skill);
  let cell = plan.target;
  if (aim === 'unit') {
    const t = unitById(state, plan.targetId);
    if (t.hp <= 0) return null;
    cell = t.id === unit.id ? pos : t;
  }
  return inRange(range, pos, cell) ? { x: cell.x, y: cell.y } : null;
}

/** pos 에 있을 때 [공격]이 foe 에게 닿는지 (AI·화면용). 방향 공격은 앞을 막은 캐릭터가 없고, 아군이 적보다 많이 맞지 않아야 함 */
export function attackReaches(state, unit, foe, pos = unit) {
  if (!hasAttack(state, unit)) return false;
  const attack = attackOf(state, unit);
  const aim = skillAim(state, attack);
  const { range } = attack;
  if (aim === 'self') return hexDistance(pos, foe) === 1;
  if (aim !== 'line') return inRange(range, pos, foe);
  const dir = lineDir(state, pos, foe.x, foe.y, range[1]);
  if (dir < 0) return false;
  const met = lineUnits(state, unit, pos, dir, attack);
  return met.includes(foe) && met.filter((v) => v.side === unit.side).length < met.filter((v) => v.side !== unit.side).length;
}

// ---------- 고를 수 있는 칸 ----------

/** 고를 수 있는 칸인지: 대상 지정은 (수리면 아군, 아니면 적) 캐릭터가 있는 칸만, 방향 지정은 6방향의 길 위만 */
function aimable(state, unit, aim, range, x, y, ally = false) {
  if (aim === 'self') return x === unit.x && y === unit.y;
  if (aim === 'line') return lineDir(state, unit, x, y, range[1]) >= 0;
  if (!inRange(range, unit, { x, y })) return false;
  if (aim !== 'unit') return true;
  const t = unitAt(state, x, y);
  return !!t && (t.side === unit.side) === ally;
}

/** 유형에 맞는 계획 필드 (고를 수 있는 칸인지는 먼저 확인할 것) */
export function aimFields(state, unit, aim, range, x, y) {
  if (aim === 'unit') return { target: { x, y }, targetId: unitAt(state, x, y).id };
  if (aim === 'line') return { target: { x, y }, dir: lineDir(state, unit, x, y, range[1]) };
  return { target: { x, y } };
}

export const canAttackTile = (state, unit, x, y) => hasAttack(state, unit) && aimable(state, unit, attackAim(state, unit), attackOf(state, unit).range, x, y);

/** 공격 가능한 칸 (사거리 안의 모든 칸, 유형에 따라 좁혀짐). */
export const attackableTiles = (state, unit) => tilesWhere(state, (x, y) => canAttackTile(state, unit, x, y));

/** 기술을 지금 쓸 수 있는지 (재사용 대기이 끝났는지, 발사는 충전이 끝났는지) */
export function skillReady(state, unit, skill = defaultSkill(state, unit)) {
  if (!skillOf(state, unit, skill)) return false;
  if (skill === 'fire') return !!unit.windup && (!typed(state) || inRange(heavyOf(state, unit).range, unit, unit.windup));
  if (skill === 'windup') return !state.bonus; // 추가 행동으로는 준비할 수 없음
  if (skill === 'second') return (unit.cooldown2 ?? 0) <= 0;
  return skill === 'push' || (unit.cooldown ?? 0) <= 0;
}

/** 기술을 쓸 수 있는 칸. 수리(heal)·표적형 예측은 자신과 아군이 있는 칸만, 시기형 예측은 자기 칸만. */
export function skillTiles(state, unit, skill = defaultSkill(state, unit)) {
  const dev = skillOf(state, unit, skill);
  if (!dev) return [];
  if (skill === 'fire') return unit.windup ? [{ x: unit.windup.x, y: unit.windup.y }] : []; // 준비 때 고정한 칸
  if (dev.kind === 'watch' && dev.mode === 'timing') return [{ x: unit.x, y: unit.y }];
  const aim = skillAim(state, dev);
  const onAlly = dev.kind === 'heal' || (dev.kind === 'watch' && dev.mode === 'target');
  return tilesWhere(state, (x, y) => aimable(state, unit, aim, dev.range, x, y, dev.kind === 'heal')
    && (!onAlly || unitAt(state, x, y)?.side === unit.side));
}
