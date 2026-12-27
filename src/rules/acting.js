// 행동을 실행할 때 공통으로 하는 일: 목표 확정, 강화된 기술 알림, 충전 소모, 재사용 대기.

import { aimCell, typed } from './aim.js';
import { stageOf, usesSkill } from './skills.js';
import { addLog, planOf, record, unitById, unitLabel } from './state.js';

/** 행동하는 순간의 위치로 목표 칸을 확정하고, 할 수 없게 된 행동은 취소한다 */
export function settleAims(state, actors) {
  if (!typed(state)) return;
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

/** 충전으로 바뀐 기술을 씀 */
export function showForm(state, unit, def) {
  if (def.form) record(state, 'skill', { unitId: unit.id, name: def.name, stage: def.form });
}

/** 기술을 실제로 썼으면(빗나가도) 충전이 모두 사라진다. 쓰기 전에 취소된 행동은 여기 오지 않아 충전이 남음 */
export function spendStage(state, unit) {
  const stage = stageOf(state, unit);
  if (!stage) return;
  unit.stage = 0;
  addLog(state, `  ⚡ ${unitLabel(state, unit)}: 충전 ${stage}단계를 써서 강화`);
}

/** 기술을 썼으니 재사용 대기 시작 (이번 턴 끝에 1 줄어들므로 +1) */
export const startCooldown = (unit, dev, skill) => { unit[skill === 'second' ? 'cooldown2' : 'cooldown'] = (dev.cooldown ?? 0) + 1; };
