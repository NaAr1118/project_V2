// 감시 대응: 감시 구역 안의 적이 아군을 노리면 발동하기 직전에 멈추고(state.response),
// 충전하던 것이 있는 그 아군은 그것을 모두 버리는 대신 바로 1칸 피할 수 있다.

import { resolveTogether } from './resolve.js';
import { isSurveying } from './skills.js';
import { addLog, aliveUnits, defaultPlan, planOf, stats, unitById, unitLabel } from './state.js';
import { canStrike, threatens } from './threat.js';
import { isSeen } from './zones.js';

/** 내놓을 것(충전 중인 행동)이 있는지. 지금 켜진 감시는 이미 쓴 것 */
function hasStake(state, unit) {
  const p = planOf(state, unit);
  return !unit.stunned && !!p.busy && p.action !== 'none' && !(p.at === state.turn && isSurveying(state, unit));
}

/** 이번 턴에 발동하는 적 중 감시 구역 안에서 아군을 노리는 적을 찾아 대응을 연다 */
export function openResponse(state, actors) {
  const threats = [];
  const plans = {};
  for (const e of actors) {
    if (!isSeen(state, e) || !canStrike(state, e)) continue;
    const allies = aliveUnits(state).filter((u) => u.side !== e.side && hasStake(state, u) && threatens(state, e, u));
    if (!allies.length) continue;
    threats.push({ enemyId: e.id, allyIds: allies.map((u) => u.id) });
    for (const u of allies) plans[u.id] = { ...defaultPlan(), response: true };
  }
  if (!threats.length) return false;
  state.response = { threats, plans };
  for (const t of threats) {
    addLog(state, `  ◉ ${unitLabel(state, unitById(state, t.enemyId))}의 행동 감지: ${t.allyIds.map((id) => stats(state, unitById(state, id)).name).join(', ')} 대응 가능`);
  }
  return true;
}

/** 고른 대응을 모두 함께 처리한다. 대응한 캐릭터의 원래 행동은 사라짐. 고른 것이 없으면 false */
export function resolveResponses(state) {
  const { plans } = state.response;
  state.response = null;
  state.events = [];
  const actors = aliveUnits(state).filter((u) => plans[u.id] && plans[u.id].action !== 'none');
  if (!actors.length) return false;
  addLog(state, '[감시 대응]');
  for (const u of actors) state.plans[u.id] = plans[u.id];
  resolveTogether(state, actors);
  for (const u of actors) state.plans[u.id] = defaultPlan(); // 다음 행동은 이 턴이 끝난 뒤에 정함
  return true;
}
