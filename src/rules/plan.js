// 계획: 행동을 정한다.

import { aimFields, attackableTiles, skillReady, skillTiles } from './aim.js';
import { routeTo } from './paths.js';
import { attackOf, moveOf, skillOf } from './skills.js';
import { defaultPlan } from './state.js';

/** 지금 행동을 고를 수 있는지 */
export const canPlan = (state, unit) => unit.hp > 0 && state.phase === 'plan' && !unit.stunned;

/** 고른 행동을 적는다. 드는 턴: 일반형 이동은 cost 만큼 준비한 뒤 턴마다 1칸씩 걸음 */
function commit(state, unit, def, fields) {
  const steps = def.type === 'walk' ? fields.path.length : 0;
  state.plans[unit.id] = { ...defaultPlan(), ...fields, steps, cost: def.cost + steps, since: state.turn, at: state.turn + def.cost + (steps ? 1 : 0) };
  return true;
}

/** 돌진형은 (x, y) 가 있는 방향만 정한다. steps: 일반형에서 한 칸씩 직접 고른 경로 [{ x, y }] (없으면 가장 짧은 길) */
export function planMove(state, unit, x, y, steps = null) {
  if (!canPlan(state, unit)) return false;
  if (!steps && x === unit.x && y === unit.y) return clearPlan(state, unit);
  const route = routeTo(state, unit, x, y, steps);
  const move = moveOf(state, unit);
  return !!route && commit(state, unit, move, { action: 'move', move, ...route });
}

export function planAttack(state, unit, x, y) {
  if (!canPlan(state, unit) || !attackableTiles(state, unit).some((t) => t.x === x && t.y === y)) return false;
  const def = attackOf(state, unit);
  return commit(state, unit, def, { action: 'attack', ...aimFields(state, unit, def, x, y) });
}

/** skill: 고유 기술이 아니면 'second'(둘째 기술)·'third'(셋째 기술) 또는 'push'(밀치기) */
export function planSkill(state, unit, x, y, { skill = null } = {}) {
  if (!canPlan(state, unit) || !skillReady(state, unit, skill)) return false;
  if (!skillTiles(state, unit, skill).some((t) => t.x === x && t.y === y)) return false;
  const def = skillOf(state, unit, skill);
  return commit(state, unit, def, { action: 'skill', skill, ...aimFields(state, unit, def, x, y) });
}

/** 고른 행동을 비운다 */
export function clearPlan(state, unit) {
  if (!canPlan(state, unit)) return false;
  state.plans[unit.id] = defaultPlan();
  return true;
}
