// 감시 대응(respond): 실행 중에 감시 구역 안의 적이 아군을 노리면 그 시기 직전에 멈추고(state.response),
// 아직 행동하지 않은 그 아군이 예정 행동을 즉시 수행하는 다른 행동으로 바꿀 수 있다.
// 충전 전투(cast.js)에서는 바로 1칸 이동만 할 수 있고, 충전해 둔 것과 이번 턴에 남은 행동을 모두 잃는다.

import { responsePlan } from './plan.js';
import { resolveTogether } from './resolve.js';
import { isSurveying } from './skills.js';
import { addLog, aliveUnits, defaultPlan, isBeat, isCast, planOf, stats, unitById, unitLabel } from './state.js';
import { canStrike, threatens } from './threat.js';
import { inWatchZone, openZones } from './zones.js';

/** 대응과 바꿀 것이 남아 있는지. 이미 행동했거나(걷는 중 포함), 대기 중이거나, 행동이 취소됐으면 없음. 충전해 둔 것이 있으면 그것을 내놓음 */
function hasStake(state, unit, timing) {
  const p = planOf(state, unit);
  if (!p || unit.stunned) return false;
  if (isBeat(state)) return p.busy && p.action !== 'none' && !(p.timing === timing && isSurveying(state, unit));
  if (p.walked) return false;
  if (unit.prep) return true;
  if (p.action === 'none' || p.timing > timing) return false;
  return p.timing < timing || !isSurveying(state, unit); // 같은 시기의 감시는 이미 켜짐
}

/** 이번 시기에 행동하려는 적 중 감시 구역 안에서 아군을 노리는 적을 찾아 대응을 연다 */
export function openResponse(state, actors, timing) {
  const zones = state.zones.filter((z) => z.effect === (isCast(state) || isBeat(state) ? 'reveal' : 'respond'));
  const threats = [];
  const plans = {};
  for (const e of actors) {
    const side = zones.find((z) => z.side !== e.side && inWatchZone(z, e.x, e.y))?.side;
    if (!side || !canStrike(state, e)) continue;
    const allies = aliveUnits(state).filter((u) => u.side === side && hasStake(state, u, timing) && threatens(state, e, u));
    if (!allies.length) continue;
    threats.push({ enemyId: e.id, allyIds: allies.map((u) => u.id) });
    for (const u of allies) plans[u.id] = responsePlan(state);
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
  const timing = state.currentTick + 0.5;
  openZones(state, actors, timing);
  resolveTogether(state, actors, timing);
  for (const u of actors) {
    const p = state.plans[u.id];
    // 여러 칸을 걷는 대응은 첫 칸만 바로 가고, 나머지는 다음 시기부터 1칸씩
    if (p.action === 'move' && p.timing < state.currentTick) Object.assign(p, { response: false, responded: true, respondedAt: state.currentTick });
    else state.plans[u.id] = { ...defaultPlan(state, u), timing: state.currentTick, responded: true };
  }
  return true;
}
