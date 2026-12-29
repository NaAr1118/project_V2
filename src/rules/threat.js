// 누가 누구를 노리는지. 감시 대응과 적의 판단이 같은 기준을 씁니다.

import { hexDistance } from '../hex.js';
import { aimCell, lineHits } from './aim.js';
import { planMoveOf, planSkillOf, usesSkill } from './skills.js';
import { planOf, unitById } from './state.js';

/** 효과가 목표 칸에서 몇 칸까지 퍼지는지 */
export const spreadOf = (def) => def.splashRadius ?? (def.splash || def.kind === 'blast' ? 1 : 0);

/** 이 행동이 other 에게 닿는지 (목표 칸·퍼지는 범위에 있는지, 지목했는지, 방향의 길에서 맞는지) */
export function targetsUnit(state, actor, other) {
  const p = planOf(state, actor);
  if (other.hp <= 0) return false;
  if (p.action === 'move') return planMoveOf(state, actor, p).type === 'dash' && other.side !== actor.side && p.path.some((c) => c.x === other.x && c.y === other.y);
  if (!p.target) return false;
  const def = planSkillOf(state, actor, p);
  if (def.aim === 'self') return hexDistance(actor, other) === 1;
  if (def.aim === 'line') return lineHits(state, actor, p).includes(other);
  return hexDistance(def.aim === 'unit' ? unitById(state, p.targetId) : p.target, other) <= spreadOf(def);
}

/** 적의 계획이 지금 서 있는 칸 기준으로 아군을 노리는지 */
export function threatens(state, enemy, ally) {
  const p = planOf(state, enemy);
  if (p.action === 'skill' && !['blast', 'delay', 'push'].includes(planSkillOf(state, enemy).kind)) return false;
  return (p.action === 'move' || usesSkill(p)) && targetsUnit(state, enemy, ally);
}

/** 지금 위치에서 계획한 행동을 할 수 있는지 (사거리를 벗어났으면 false) */
export function canStrike(state, u) {
  const p = planOf(state, u);
  return usesSkill(p) ? !!aimCell(state, u, p) : p.action === 'move';
}
