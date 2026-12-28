// 작은 턴 전투(turnMode 'beat'): 시간이 작은 턴 단위로 흐르고, 행동마다 정해진 턴 수(cost)만큼 충전한 뒤 발동한다. 기술은 data/beat.js
//
//   - 턴의 끝에 모두가 다시 정하는 때는 없음. 발동을 마쳤거나 행동을 잃은 캐릭터가 생기면 멈추고(phase 'plan'), 그 캐릭터만 다음 행동을 정함
//   - 노리는 칸·방향·대상은 정할 때 고정. 충전하던 것을 그만두고 새로 정할 수도 있지만 그동안의 턴은 버림 (unit.kept 는 되돌릴 때 씀)
//   - 충전 중에 밀려나거나 기절하면 행동을 잃음 (shove.js). 교란탄은 발동을 늦춤
//   - 상대에게는 몇 턴째 충전 중인지만 보임. 상대의 감시 구역 안이면 행동·노리는 곳·발동하는 턴이 드러나고 그만둘 수 없음 (zones.js 의 isSeen)
//   - 감시 구역 안의 적에게 노려진 아군은 바로 1칸 피할 수 있고, 대신 충전하던 것을 잃음 (respond.js)
//
//   - 같은 턴이면 공격이 이동보다 먼저 (resolve.js). 공격이나 기술 없이 이어서 이동하면 againMove 만큼 더 걸림 (skills.js 의 moveOf)
//
// 계획(state.plans)은 행동이 끝날 때까지 남는다. { ...행동, busy: 충전 중인지, since: 정한 턴, cost, wait: 일부러 기다리는 중 }
// 다른 규칙은 '시기가 높을수록 먼저'로 비교하므로, 발동하는 턴을 state.js 의 timeOf 로 바꿔 plan.timing 에 적는다.

import { canPlan } from './plan.js';
import { resolveTogether } from './resolve.js';
import { openResponse, resolveResponses } from './respond.js';
import { addLog, aliveUnits, defaultPlan, planOf, timeOf, turnOf, unitLabel } from './state.js';
import { openZones } from './zones.js';

const rulesOf = (state) => state.data.rules.beat;

/** 다음 행동을 정해야 하는지: 충전도 기절도 하지 않은 상태 */
export const isIdle = (state, u) => u.hp > 0 && !u.stunned && !planOf(state, u)?.busy;
/** 이번에 할 일을 골랐는지 (기다리기 포함) */
export const hasOrder = (state, u) => { const p = planOf(state, u); return p.busy || p.action !== 'none' || !!p.wait; };
/** 앞으로 몇 턴 뒤에 발동하는지. 걷는 이동은 마지막 칸에 닿는 때 */
export function turnsLeft(state, u, p = planOf(state, u)) {
  const next = turnOf(p.timing) - state.turn;
  return p.action === 'move' && (p.going ?? p.steps) ? next + p.path.length - 1 : next;
}
/** 몇 턴째 충전하고 있는지 */
export const turnsSpent = (state, u) => (planOf(state, u)?.busy ? state.turn - planOf(state, u).since : 0);

/** turns 턴 동안 기다린다 */
export function planWait(state, u, turns = 1) {
  if (!canPlan(state, u) || state.response) return false;
  state.plans[u.id] = { ...defaultPlan(state, u), wait: true, since: state.turn, cost: turns, timing: timeOf(state.turn + turns) };
  return true;
}

/** 충전하던 행동을 그만두고 새로 정하기 시작한다. 시간이 흐르기 전에는 keepOn 으로 되돌릴 수 있음 */
export function dropAct(state, u) {
  const p = planOf(state, u);
  if (!canPlan(state, u) || state.response || !p.busy) return false;
  u.kept = p;
  state.plans[u.id] = defaultPlan(state, u);
  return true;
}
export function keepOn(state, u) {
  if (!u.kept || state.phase !== 'plan') return false;
  state.plans[u.id] = u.kept;
  u.kept = null;
  return true;
}

/** 고른 행동의 충전을 시작하고 시간을 흐르게 한다. 고르지 않은 캐릭터는 하던 것을 계속하거나 1턴 기다림 */
export function startBeat(state) {
  for (const u of aliveUnits(state)) {
    if (!hasOrder(state, u) && !keepOn(state, u) && !u.stunned) planWait(state, u);
    u.kept = null;
    const p = planOf(state, u);
    if (p.busy || u.stunned) continue;
    p.busy = true;
    if (p.action !== 'none') addLog(state, `[${state.turn}턴] ⚡ ${unitLabel(state, u)}: 충전 시작`);
  }
  state.phase = 'execute';
  state.events = [];
  return true;
}

/** 한 턴을 흘려보내고 그 턴에 발동하는 행동을 함께 처리한다. 감시 대응이 열리면 멈추고, 고른 뒤 다시 부르면 이어짐 */
export function runBeat(state) {
  if (state.response) {
    if (!resolveResponses(state)) return finishBeat(state);
    if (state.winner) state.phase = 'over';
    else state.resume = true;
    return state.currentTick;
  }
  state.events = [];
  if (state.resume) {
    state.resume = false;
    return finishBeat(state);
  }
  state.turn += 1;
  state.currentTick = timeOf(state.turn);
  const actors = firing(state);
  if (actors.some((u) => planOf(state, u).action !== 'none')) addLog(state, `[${state.turn}턴]`);
  openZones(state, actors, state.currentTick);
  if (openResponse(state, actors, state.currentTick)) return state.currentTick;
  return finishBeat(state);
}

const firing = (state) => aliveUnits(state).filter((u) => planOf(state, u).busy && planOf(state, u).timing === state.currentTick);

function finishBeat(state) {
  const now = state.currentTick;
  const actors = firing(state);
  // 큰 기술을 발동한 캐릭터 (연출에서 크게 보여줌)
  state.heavy = actors.filter((u) => planOf(state, u).action !== 'move' && planOf(state, u).cost >= rulesOf(state).heavyCost).map((u) => u.id);
  for (const u of actors) if (['attack', 'skill'].includes(planOf(state, u).action)) u.justMoved = false;
  const movers = actors.filter((u) => planOf(state, u).action === 'move');
  resolveTogether(state, actors, now);
  for (const u of movers) u.justMoved = true;
  state.currentTick = null;
  state.ticks = [];
  if (state.winner) {
    state.phase = 'over';
    return now;
  }
  for (const u of aliveUnits(state)) endTurn(state, u, now);
  const limit = rulesOf(state).maxTurns;
  if (state.turn >= limit) {
    state.winner = 'draw';
    state.phase = 'over';
    addLog(state, `${limit}턴이 지나 무승부`);
  } else if (aliveUnits(state).some((u) => isIdle(state, u))) state.phase = 'plan';
  return now;
}

/** 턴의 끝: 남은 시간을 줄이고, 끝난 상태와 끝난 행동을 비운다 */
function endTurn(state, u, now) {
  const { exposeTurns, stunTurns } = rulesOf(state);
  for (const f of ['cooldown', 'cooldown2']) if (u[f] > 0) u[f] -= 1;
  if (u.shield && u.shield.until <= state.turn) u.shield = null;
  u.exposed = lasts(state, u, 'exposed', exposeTurns);
  u.stunned = lasts(state, u, 'stunned', stunTurns);
  const p = planOf(state, u);
  // 발동했거나(걷는 중이면 다음 칸으로 넘어가 있음), 행동을 잃었거나, 대응으로 피했으면 다음 행동을 정함
  if (u.stunned || p.timing >= now || (p.action === 'none' && !p.wait)) state.plans[u.id] = defaultPlan(state, u);
}

/** 걸린 상태가 아직 남았는지. 처음 걸린 턴에 끝나는 때를 적어 둠 */
function lasts(state, u, name, turns) {
  const until = `${name}Until`;
  if (!u[name]) return false;
  u[until] ??= state.turn + turns;
  if (state.turn < u[until]) return true;
  u[until] = null;
  return false;
}
