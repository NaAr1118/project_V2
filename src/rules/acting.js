// 발동할 때 공통으로 하는 일: 목표 확정, 되풀이, 재사용 대기.

import { aimCell } from './aim.js';
import { channelOf, cooldownKey, usesSkill } from './skills.js';
import { addLog, planOf, record, stats, unitById, unitLabel } from './state.js';

/** 발동하는 순간의 위치로 목표 칸을 확정하고, 할 수 없게 된 행동은 취소한다 */
export function settleAims(state, actors) {
  for (const u of actors) {
    const p = planOf(state, u);
    if (!usesSkill(p)) continue;
    const cell = aimCell(state, u, p);
    if (cell) {
      p.target = cell;
      continue;
    }
    const dead = p.targetId != null && unitById(state, p.targetId).hp <= 0;
    p.action = 'none';
    addLog(state, `  ${unitLabel(state, u)}: ${dead ? '대상이 쓰러져' : '사거리를 벗어나'} 행동 취소`);
    record(state, 'status', { unitId: u.id, text: dead ? '취소: 대상 없음' : '취소: 사거리 밖' });
  }
}

/** 방금 한 기술을 다음 턴에도 되풀이하는지: 대상이 닿는 곳에 있고 아직 체력이 다 차지 않았을 때 */
export function goesOn(state, u) {
  const p = planOf(state, u);
  if (!channelOf(state, u, p) || p.broken || !aimCell(state, u, p)) return false;
  const v = unitById(state, p.targetId);
  return v.hp < stats(state, v).hp;
}

/** 기술을 썼으니 재사용 대기 시작 (이번 턴 끝에 1 줄어들므로 +1). 밀치기에는 없음 */
export function startCooldown(unit, def, skill) {
  if (skill !== 'push') unit[cooldownKey(skill)] = def.cooldown + 1;
}
