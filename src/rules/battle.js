// 실행 단계: 높은 시기부터 하나씩 처리하고 턴을 넘긴다.

import { runBeat, startBeat } from './beat.js';
import { queueNext } from './again.js';
import { loadPreps } from './cast.js';
import { chargeOf } from './damage.js';
import { resolveTogether } from './resolve.js';
import { openResponse, resolveResponses } from './respond.js';
import { addLog, aliveUnits, isBeat, planOf, record, resetPlans, unitLabel } from './state.js';
import { actualTiming, checkExample, endExample, startRivalries } from './synergy.js';
import { markZones, openZones } from './zones.js';

export function startBattle(state) {
  if (state.phase !== 'plan' || state.winner) return false;
  if (isBeat(state)) return startBeat(state);
  // 충전 단계는 계획 시점 기준으로 고정 (이후 시기가 미뤄져도 늘지 않음)
  for (const u of aliveUnits(state)) {
    const p = planOf(state, u);
    if (!p) continue;
    p.charge = chargeOf(state, u);
    p.timing = actualTiming(state, u);
  }
  state.events = [];
  state.watches = [];
  state.detected = false;
  state.reselect = null;
  state.bonus = null;
  for (const z of state.zones) z.marked = []; // 표식은 확정할 때 이미 쓰임
  state.phase = 'execute';
  addLog(state, `⚔ ${state.turn}턴 전투 시작`);
  startRivalries(state);
  const timings = new Set(aliveUnits(state).map((u) => planOf(state, u)?.timing).filter(Boolean));
  state.ticks = [...timings].sort((a, b) => b - a);
  return true;
}

/**
 * 실행 단계에서 다음 행동 시기 하나를 처리한다. 처리할 게 없으면 null.
 * 감시 대응이 열리면(state.response) 그 시기의 행동 직전에 멈춘다. 대응을 고른 뒤 다시 부르면
 * 고른 대응을 처리하고, 한 번 더 부르면 그 시기를 이어서 처리한다 (고른 대응이 없으면 바로 이어짐).
 */
export function runNextTick(state) {
  if (state.phase !== 'execute') return null;
  if (isBeat(state)) return runBeat(state);
  if (state.response) {
    if (!resolveResponses(state)) return finishTick(state);
    if (state.winner) state.phase = 'over';
    else state.resume = true;
    return state.currentTick;
  }
  if (state.resume) {
    state.resume = false;
    state.events = [];
    return finishTick(state);
  }
  if (!state.ticks.length) {
    state.events = [];
    endRound(state);
    return null;
  }
  const timing = state.ticks.shift();
  state.currentTick = timing;
  state.events = [];
  const actors = aliveUnits(state).filter((u) => planOf(state, u)?.timing === timing);
  if (actors.some((u) => planOf(state, u).action !== 'none')) addLog(state, `[시기 ${timing}]`);

  checkExample(state, timing, true);
  openZones(state, actors, timing);
  endExample(state);
  if (openResponse(state, actors, timing)) return timing;
  return finishTick(state);
}

/** 감시 구역을 갱신한 뒤의 나머지. 대응으로 지연·취소된 행동을 빼기 위해 행동할 캐릭터를 다시 고름 */
function finishTick(state) {
  const timing = state.currentTick;
  checkExample(state, timing, false);
  resolveTogether(state, aliveUnits(state).filter((u) => planOf(state, u)?.timing === timing), timing);
  endExample(state);
  if (!state.winner) queueNext(state, timing);

  if (state.winner) state.phase = 'over';
  else if (!state.ticks.length) endRound(state);
  return timing;
}

function endRound(state) {
  state.currentTick = null;
  for (const u of state.units) {
    if (u.cooldown > 0) u.cooldown -= 1;
    if (u.cooldown2 > 0) u.cooldown2 -= 1;
    u.exposed = false;
    u.stunned = false;
    if (u.shield && u.shield.until <= state.turn) u.shield = null;
    u.fx = null;
    // 충전 준비는 턴이 끝날 때 완료 (교란탄에 취소됐으면 plan.action 이 none)
    const p = planOf(state, u);
    if (u.hp > 0 && p?.action === 'skill' && p.skill === 'windup') {
      u.windup = { ...p.target, seen: state.revealed.includes(u.id) };
      addLog(state, `  ⚡ ${unitLabel(state, u)}: 충전 완료`);
      record(state, 'status', { unitId: u.id, text: '충전 완료' });
    }
  }
  state.watches = [];
  state.rivalries = [];
  state.fired = [];
  state.revealed = [];
  markZones(state);
  state.barriers = (state.barriers ?? []).filter((b) => b.until > state.turn);
  state.turn += 1;
  const limit = state.data.rules.maxTurns;
  if (limit && state.turn > limit) {
    state.winner = 'draw';
    state.phase = 'over';
    addLog(state, `${limit}턴이 지나 무승부`);
    return;
  }
  state.phase = 'plan';
  resetPlans(state);
  loadPreps(state);
  addLog(state, `— ${state.turn}턴 계획 단계 —`);
}
