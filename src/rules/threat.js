// 누가 누구를 노리는지. 적의 판단과 화면 표시에 씁니다.

import { hexDistance } from '../hex.js';
import { lineHits } from './aim.js';
import { planMoveOf, planSkillOf } from './skills.js';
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
