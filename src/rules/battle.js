// 전투 진행: 시간이 한 턴씩 흐르고, 행동마다 정해진 턴 수(cost)만큼 충전한 뒤 발동한다. 기술은 data/characters.js
//
//   - 모두가 함께 정하는 때는 없음. 발동을 마쳤거나 행동을 잃은 캐릭터가 생기면 멈추고(phase 'plan'), 그 캐릭터만 다음 행동을 정함
//   - 노리는 칸·방향·대상은 정할 때 고정. 충전하던 것을 그만두고 새로 정할 수도 있지만 그동안의 턴은 버림 (unit.kept 는 되돌릴 때 씀)
//   - 충전 중에 밀려나거나 기절하면 행동을 잃음. 교란탄은 발동을 늦춤 (shove.js)
//   - 상대에게는 몇 턴째 충전 중인지만 보임. 상대의 감시 구역 안이면 행동·노리는 곳·발동하는 턴이 드러나고 그만둘 수 없음 (zones.js 의 isSeen)
//   - 감시 구역 안의 적에게 노려진 아군은 바로 1칸 피할 수 있고, 대신 충전하던 것을 잃음 (respond.js)
//   - 같은 턴이면 공격이 이동보다 먼저 (resolve.js). 공격이나 기술 없이 이어서 이동하면 againMove 만큼 더 걸림 (skills.js 의 moveOf)

import { canPlan } from './plan.js';
import { resolveTogether } from './resolve.js';
import { openResponse, resolveResponses } from './respond.js';
import { addLog, aliveUnits, defaultPlan, planOf, unitLabel } from './state.js';
import { openZones } from './zones.js';

/** 다음 행동을 정해야 하는지: 충전도 기절도 하지 않은 상태 */
export const isIdle = (state, u) => u.hp > 0 && !u.stunned && !planOf(state, u)?.busy;
/** 이번에 할 일을 골랐는지 (기다리기 포함) */
export const hasOrder = (state, u) => { const p = planOf(state, u); return p.busy || p.action !== 'none' || !!p.wait; };
/** 앞으로 몇 턴 뒤에 발동하는지. 걷는 이동은 마지막 칸에 닿는 때 */
export function turnsLeft(state, u, p = planOf(state, u)) {
  return p.at - state.turn + (p.steps ? p.path.length - 1 : 0);
}
/** 몇 턴째 충전하고 있는지 */
export const turnsSpent = (state, u) => (planOf(state, u)?.busy ? state.turn - planOf(state, u).since : 0);

/** turns 턴 동안 기다린다 */
export function planWait(state, u, turns = 1) {
  if (!canPlan(state, u) || state.response) return false;
  state.plans[u.id] = { ...defaultPlan(), wait: true, since: state.turn, cost: turns, at: state.turn + turns };
  return true;
}

/** 충전하던 행동을 그만두고 새로 정하기 시작한다. 시간이 흐르기 전에는 keepOn 으로 되돌릴 수 있음 */
export function dropAct(state, u) {
  const p = planOf(state, u);
  if (!canPlan(state, u) || state.response || !p.busy) return false;
  u.kept = p;
  state.plans[u.id] = defaultPlan();
  return true;
}
export function keepOn(state, u) {
  if (!u.kept || state.phase !== 'plan') return false;
  state.plans[u.id] = u.kept;
  u.kept = null;
  return true;
}

/** 고른 행동의 충전을 시작하고 시간을 흐르게 한다. 고르지 않은 캐릭터는 하던 것을 계속하거나 1턴 기다림 */
export function startBattle(state) {
  if (state.phase !== 'plan' || state.winner) return false;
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

/**
 * 한 턴을 흘려보내고 그 턴에 발동하는 행동을 함께 처리한다.
 * 감시 대응이 열리면(state.response) 발동 직전에 멈춘다. 대응을 고른 뒤 다시 부르면 고른 대응을 처리하고,
 * 한 번 더 부르면 그 턴을 이어서 처리한다 (고른 대응이 없으면 바로 이어짐).
 */
export function runNextTurn(state) {
  if (state.phase !== 'execute') return;
  if (state.response) {
    if (!resolveResponses(state)) finishTurn(state);
    else if (state.winner) state.phase = 'over';
    else state.resume = true;
    return;
  }
  state.events = [];
  if (state.resume) {
    state.resume = false;
    finishTurn(state);
    return;
  }
  state.turn += 1;
  const actors = firing(state);
  if (actors.some((u) => planOf(state, u).action !== 'none')) addLog(state, `[${state.turn}턴]`);
  openZones(state, actors);
  if (!openResponse(state, actors)) finishTurn(state);
}

const firing = (state) => aliveUnits(state).filter((u) => planOf(state, u).busy && planOf(state, u).at === state.turn);

function finishTurn(state) {
  const { heavyCost, maxTurns } = state.data.rules;
  const actors = firing(state);
  state.heavy = actors.filter((u) => ['attack', 'skill'].includes(planOf(state, u).action) && planOf(state, u).cost >= heavyCost).map((u) => u.id);
  for (const u of actors) if (['attack', 'skill'].includes(planOf(state, u).action)) u.justMoved = false;
  const movers = actors.filter((u) => planOf(state, u).action === 'move');
  resolveTogether(state, actors);
  for (const u of movers) u.justMoved = true;
  if (state.winner) {
    state.phase = 'over';
    return;
  }
  for (const u of aliveUnits(state)) endTurn(state, u);
  if (state.turn >= maxTurns) {
    state.winner = 'draw';
    state.phase = 'over';
    addLog(state, `${maxTurns}턴이 지나 무승부`);
  } else if (aliveUnits(state).some((u) => isIdle(state, u))) state.phase = 'plan';
}

/** 턴의 끝: 남은 시간을 줄이고, 끝난 상태와 끝난 행동을 비운다 */
function endTurn(state, u) {
  for (const f of ['cooldown', 'cooldown2']) if (u[f] > 0) u[f] -= 1;
  if (u.shield && u.shield.until <= state.turn) u.shield = null;
  if (u.stunned) {
    u.stunnedUntil ??= state.turn + state.data.rules.stunTurns; // 처음 걸린 턴에 끝나는 때를 적어 둠
    if (state.turn >= u.stunnedUntil) Object.assign(u, { stunned: false, stunnedUntil: null });
  }
  const p = planOf(state, u);
  // 발동했거나(걷는 중이면 다음 칸으로 가는 턴이 적혀 있음), 행동을 잃었거나, 대응으로 피했으면 다음 행동을 정함
  if (u.stunned || p.at <= state.turn || (p.action === 'none' && !p.wait)) state.plans[u.id] = defaultPlan();
}
