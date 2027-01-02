// 피해를 계산하고 적용한다. 돌진(moves.js)과 공격·기술(strikes.js)이 함께 씀.

import { addLog, record, unitById, unitLabel } from './state.js';

/** 위력 power 의 실제 피해 */
export const damageOf = (state, power) => Math.max(state.data.rules.minDamage, power);

/** 대신 맞아 주는 캐릭터. 없으면 null (자기 자신에게 준 피해는 넘기지 않음) */
function coverOf(state, { a, victim }) {
  const by = victim.cover && a !== victim ? unitById(state, victim.cover.by) : null;
  return by?.hp > 0 ? by : null;
}

/** 모인 피해를 한꺼번에 적용한다: 대신 맞기, 보호막, 체력, 기록. hits: [{ a, victim, damage, mine: 지뢰인지 }] */
export function applyHits(state, hits) {
  // 누가 대신 맞는지는 피해를 주기 전에 모두 정함 (같은 턴의 피해는 동시에 들어오므로)
  const guards = hits.map((h) => coverOf(state, h));
  hits.forEach((h, i) => {
    if (!guards[i]) return;
    record(state, 'status', { unitId: h.victim.id, text: '대신 맞음', by: h.a.id });
    addLog(state, `  ${unitLabel(state, guards[i])}이(가) ${unitLabel(state, h.victim)} 대신 맞음`);
    h.victim = guards[i];
  });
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
    if (h.mine) record(state, 'mine', { unitId: victim.id, x: victim.x, y: victim.y, damage: h.damage });
    else record(state, 'hit', { attackerId: h.a.id, victimId: victim.id, damage: h.damage });
    const note = h.a === victim ? ' (자폭)' : h.a.side === victim.side ? ' (아군이 맞음)' : '';
    addLog(state, `  ${unitLabel(state, h.a)} → ${unitLabel(state, victim)}: ${h.damage} 피해${note}${victim.hp > 0 ? '' : victim.body ? ' (부위 파괴!)' : ' (쓰러짐!)'}`);
    if (victim.body && victim.hp === 0 && h.damage) record(state, 'status', { unitId: victim.id, text: '부위 파괴!', by: h.a.id });
  }
}
