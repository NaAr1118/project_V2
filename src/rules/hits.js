// 피해를 적용한다: 보호막, 체력, 기록, 승점. 돌진(moves.js)과 공격·기술(strikes.js)가 함께 씀.

import { addLog, aliveUnits, record, unitLabel } from './state.js';
import { scoreRivals } from './synergy.js';

/** 모인 피해를 한꺼번에 적용한다. hits: [{ a, victim, damage }] */
export function applyHits(state, hits) {
  const standing = aliveUnits(state);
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
    record(state, 'hit', { attackerId: h.a.id, victimId: victim.id, damage: h.damage, counter: !!h.counter });
    const how = h.reflected ? ' (반사)' : h.counter ? ' (반격)' : h.a.side === victim.side ? ' (아군이 맞음)' : '';
    addLog(state, `  ${unitLabel(state, h.a)} → ${unitLabel(state, victim)}: ${h.damage} 피해${how}${victim.hp === 0 ? ' (쓰러짐!)' : ''}`);
  }
  scoreRivals(state, hits, standing.filter((v) => v.hp <= 0));
}
