// 충전 전투(turnMode 'cast'): 행동 대부분을 한 턴 충전하고 다음 턴에 발동한다. 캐릭터의 기술은 data/cast.js
//
//   1) 충전 — 행동과 노리는 칸·방향·대상을 정한다. 정한 시기에 충전이 시작되고(unit.prep), 그 뒤에는 바꿀 수 없음
//   2) 발동 — 다음 턴에는 저절로 발동 계획(plan.release)이 되고, 시기만 고를 수 있음.
//             대신 한 턴 더 충전해(plan.hold) 더 센 기술로 바꾸거나(unit.stage), 다른 행동을 해서 버릴 수 있음
//   - 충전한 뒤 밀려나거나 기절하면 충전을 잃음 (shove.js 의 breakPrep). 교란탄에 밀려 못 하면 충전은 남아 다음 턴에 발동
//   - instant 인 행동은 충전 없이 바로 함
//   - 상대에게는 충전 중이라는 것만 보임. 상대의 감시 구역 안에 있으면 행동·노리는 곳·시기가 드러나고, 드러난 그대로 발동 (zones.js 의 isSeen)
//   - 감시 구역 안의 적이 아군을 노리면, 그 아군은 바로 1칸 피할 수 있음. 대신 충전해 둔 것과 이번 턴에 남은 행동을 모두 잃음 (respond.js)

import { reroute } from './paths.js';
import { canPlan } from './plan.js';
import { addLog, aliveUnits, defaultPlan, isCast, planOf, record, stats, unitLabel } from './state.js';

/** 충전한 턴 수 (0 이면 충전하지 않음) */
export const chargeTurns = (unit) => (unit.prep ? 1 + (unit.stage ?? 0) : 0);

/** 충전해 둔 행동을 발동하는 계획. 단계는 발동 계획을 넣은 뒤에 읽히므로 부르는 쪽에서 state.plans 에 넣어야 함 */
export function readyPlan(state, unit) {
  const base = defaultPlan(state, unit);
  return { ...base, ...unit.prep, path: unit.prep.path ?? [], timing: Math.min(unit.prep.timing ?? base.timing, base.timing), release: true, stage: unit.stage };
}

/** 발동 계획을 넣는다. 도착할 칸에 이제 닿지 않는 이동이면 충전이 사라짐 */
function setRelease(state, unit) {
  const plan = readyPlan(state, unit);
  state.plans[unit.id] = plan;
  if (plan.action !== 'move') return;
  plan.boost = unit.stage > 0 && !!stats(state, unit).moveForms;
  const path = reroute(state, unit, plan);
  if (path) plan.path = path;
  else {
    unit.prep = null;
    unit.stage = 0;
    state.plans[unit.id] = defaultPlan(state, unit);
  }
}

/** 턴이 시작될 때: 충전해 둔 행동은 따로 고르지 않아도 발동 */
export function loadPreps(state) {
  if (isCast(state)) for (const u of aliveUnits(state)) if (u.prep) setRelease(state, u);
}

/** 충전해 둔 행동을 이번 턴에 발동하기로 함 */
export function planRelease(state, unit) {
  if (!canPlan(state, unit) || !unit.prep || state.response) return false;
  setRelease(state, unit);
  return true;
}

/** 한 턴 더 충전하기로 함. 이미 다 충전했으면 그대로 들고 기다림 */
export function planHold(state, unit) {
  if (!canPlan(state, unit) || !unit.prep || state.response) return false;
  state.plans[unit.id] = { ...defaultPlan(state, unit), action: 'charge', hold: true };
  return true;
}

/** 이번 시기의 충전을 시작하거나 이어 간다 */
export function chargeUp(state, actors) {
  for (const u of actors) {
    const p = planOf(state, u);
    if (p.hold) {
      if (!u.prep) continue;
      u.stage = 1;
      addLog(state, `  ⚡ ${unitLabel(state, u)}: 한 턴 더 충전`);
      record(state, 'status', { unitId: u.id, text: '더 충전!', stage: 2 });
      continue;
    }
    u.prep = p.ready;
    u.stage = 0;
    addLog(state, `  ⚡ ${unitLabel(state, u)}: 충전 시작`);
    record(state, 'status', { unitId: u.id, text: '충전 시작', stage: 1 });
  }
}

/** 다른 행동을 하는 캐릭터의 충전을 버린다. 이번에 발동하는 캐릭터들을 돌려줌 */
export function dropPreps(state, actors) {
  if (!isCast(state)) return [];
  const releasing = [];
  for (const u of actors) {
    const p = planOf(state, u);
    if (!u.prep || p.action === 'none' || p.action === 'charge') continue;
    if (p.release) releasing.push(u);
    else {
      u.prep = null;
      u.stage = 0;
      addLog(state, `  ${unitLabel(state, u)}: 다른 행동을 해서 충전을 버림`);
    }
  }
  return releasing;
}

/** 발동했으니(빗나가거나 사거리를 벗어나 취소됐어도) 충전을 비운다 */
export function spendPreps(units) {
  for (const u of units) Object.assign(u, { prep: null, stage: 0 });
}
