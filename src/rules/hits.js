// 피해를 계산하고 적용한다. 돌진(moves.js)과 공격·기술(strikes.js)이 함께 씀.

import { addLog, record, unitLabel } from './state.js';

/** 위력 power 의 실제 피해 */
export const damageOf = (state, power) => Math.max(state.data.rules.minDamage, power);

/** 모인 피해를 한꺼번에 적용한다: 보호막, 체력, 기록. hits: [{ a, victim, damage }] */
export function applyHits(state, hits) {
  for (const h of hits) {
    const { victim } = h;
    const blocked = Math.min(victim.shield?.amount ?? 0, h.damage);
    if (blocked) {
      victim.shield.amount -= blocked;
      h.damage -= blocked;
      addLog(state, `  ${unitLabel(state, victim)}: 보호막이 ${blocked} 막음`);
      record(state, 'status', { unitId: victim.id, text: `보호막 -${blocked}`, by: h.a.id });
    }
    victim.hp = Math.max(0, victim.hp - h.damage);
    record(state, 'hit', { attackerId: h.a.id, victimId: victim.id, damage: h.damage });
    addLog(state, `  ${unitLabel(state, h.a)} → ${unitLabel(state, victim)}: ${h.damage} 피해${h.a.side === victim.side ? ' (아군이 맞음)' : ''}${victim.hp === 0 ? ' (쓰러짐!)' : ''}`);
  }
}
