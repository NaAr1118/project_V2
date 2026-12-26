// 누가 누구를 노리는지, 공격이 누구에게 이어지는지. 감시 대응·감지·과열 경쟁이 같은 기준을 씁니다.

import { hexDistance } from '../hex.js';
import { aimCell, planLine, skillAim } from './aim.js';
import { planDeviceOf, planMoveOf, planSkillOf, usesSkill } from './skills.js';
import { foesNear, planOf, unitById } from './state.js';

/** 대상에서 시작해 2칸 안의 가장 가까운 다른 적으로 이어지는 순서 */
export function chained(state, a, first, count) {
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

/** 효과가 목표 칸에서 몇 칸까지 퍼지는지 */
export const spreadOf = (def) => def.splashRadius ?? (def.splash || def.kind === 'blast' ? 1 : 0);

/** 이 행동이 아군 ally 를 노리는지 (공격 칸·장치 효과 범위에 있는지, 지목했는지, 방향의 길 위에 있는지) */
export function targetsUnit(state, actor, ally) {
  const p = planOf(state, actor);
  if (ally.hp <= 0) return false;
  if (p.action === 'move') {
    const def = planMoveOf(state, actor, p);
    if (def.type === 'dash') return ally.side !== actor.side && p.path.some((c) => c.x === ally.x && c.y === ally.y);
    return !!def.landDelay && hexDistance(p.path.at(-1), ally) === 1;
  }
  if (!p.target) return false;
  const def = planSkillOf(state, actor, p);
  const aim = skillAim(state, def);
  if (aim === 'self') return hexDistance(actor, ally) === 1;
  if (aim === 'line') return planLine(state, actor, p).some((c) => c.x === ally.x && c.y === ally.y);
  const main = aim === 'unit' ? unitById(state, p.targetId) : null;
  if (main ? main === ally : p.target.x === ally.x && p.target.y === ally.y) return true;
  if (main && def.chain && chained(state, actor, main, def.chain).includes(ally)) return true;
  return hexDistance(main ?? p.target, ally) <= spreadOf(def);
}

/** 적의 계획이 지금 서 있는 칸 기준으로 아군을 노리는지 (공격 칸, 범위·지연 장치의 효과 범위) */
export function threatens(state, enemy, ally) {
  const p = planOf(state, enemy);
  if (p.action === 'device' && !['blast', 'delay', 'push'].includes(planDeviceOf(state, enemy).kind)) return false;
  return (p.action === 'move' || usesSkill(p)) && targetsUnit(state, enemy, ally);
}

/** 지금 위치에서 계획한 행동을 할 수 있는지 (사거리를 벗어났으면 false) */
export function canStrike(state, u) {
  const p = planOf(state, u);
  return usesSkill(p) ? !!aimCell(state, u, p) : p.action === 'move';
}
