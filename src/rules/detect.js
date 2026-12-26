// 확정과 감지: 양쪽이 확정한 뒤 감지된 적의 행동만 공개하고, 감지한 쪽이 다시 고르거나 추가 행동을 한다.

import { startBattle } from './battle.js';
import { chargeOf } from './damage.js';
import { pathFrom, reachableTiles } from './paths.js';
import { BONUS_TIMING, bonusPlan, canStillAct } from './plan.js';
import { resolveTogether } from './resolve.js';
import { isDetect, stageOf } from './skills.js';
import { addLog, aliveUnits, record, unitById, unitLabel } from './state.js';
import { threatens } from './threat.js';
import { openZones } from './zones.js';

/**
 * 양쪽이 행동 선택을 확정했을 때 부른다. 감시 표식이 붙은 적이 있으면 그 적의 확정된 행동을 공개한다 (턴마다 한 번).
 * 반환값
 *   'detected' — 공개됨. 효과에 따라 state.reselect(감지한 쪽 전원 재선택) 또는 state.bonus(노려진 아군의
 *                추가 행동)가 열림. 둘 다 없으면 노려진 아군이 없는 것. 고른 뒤 다시 부른다
 *   'bonus'    — 고른 추가 행동을 처리함. 승부가 나지 않았으면 다시 불러 전투를 시작한다
 *   'battle'   — 전투 시작
 */
export function confirmPlans(state) {
  if (state.phase !== 'plan' || state.winner) return null;
  if (!state.detected && detect(state)) return 'detected';
  if (state.bonus && Object.values(state.bonus.plans).some((p) => p.action !== 'none')) {
    resolveBonus(state);
    return 'bonus';
  }
  startBattle(state);
  return 'battle';
}

function detect(state) {
  const hits = state.zones.filter((z) => isDetect(z.effect) && z.marked.some((id) => unitById(state, id).hp > 0));
  if (!hits.length) return false;
  state.detected = true;
  state.revealed = [...new Set(hits.flatMap((z) => z.marked))];
  for (const id of state.revealed) {
    const u = unitById(state, id);
    if (u.windup) u.windup.seen = true; // 충전해 둔 목표 칸도 드러남
  }
  for (const id of state.revealed) addLog(state, `◉ ${unitLabel(state, unitById(state, id))} 감지됨: 행동 공개`);
  const full = hits.filter((z) => z.effect === 'detect');
  if (full.length) {
    state.reselect = { sides: [...new Set(full.map((z) => z.side))] };
    return true;
  }
  const plans = {};
  for (const z of hits) {
    const threats = z.marked.map((id) => unitById(state, id));
    for (const u of aliveUnits(state)) {
      if (u.side === z.side && threats.some((e) => threatens(state, e, u))) plans[u.id] = bonusPlan();
    }
  }
  if (Object.keys(plans).length) state.bonus = { moveOnly: hits.every((z) => z.effect === 'detectMove'), plans };
  return true;
}

/** 추가 행동을 모두 함께 처리한 뒤, 할 수 없게 된 원래 행동을 취소한다. */
function resolveBonus(state) {
  const main = state.plans;
  const actors = aliveUnits(state).filter((u) => (state.bonus.plans[u.id]?.action ?? 'none') !== 'none');
  // 충전은 확정한 시점 기준 (추가 행동으로 시기가 늦춰져도 늘지 않도록 먼저 고정)
  for (const u of aliveUnits(state)) main[u.id].charge = chargeOf(state, u);
  state.plans = { ...main, ...Object.fromEntries(actors.map((u) => [u.id, state.bonus.plans[u.id]])) };
  state.bonus = null;
  state.events = [];
  addLog(state, '[추가 행동]');
  openZones(state, actors, BONUS_TIMING);
  resolveTogether(state, actors, BONUS_TIMING);
  state.plans = main;
  for (const u of actors) {
    if (u.hp <= 0) continue;
    const p = main[u.id];
    if (u.stunned) p.action = 'none'; // 추가 행동 중에 기절
    const formGone = (p.stage ?? 0) !== stageOf(state, u) && (p.boost || ['attack', 'device'].includes(p.action)); // 충전을 추가 행동에 써 버림
    const usedDevice = p.action === 'device' && !p.skill && u.cooldown > 1;
    if (usedDevice || formGone || !canStillAct(state, u, u)) {
      p.action = 'none';
      addLog(state, `  ${unitLabel(state, u)}: ${usedDevice ? '장치 재충전 중이라' : formGone ? '충전을 써 버려' : '위치가 바뀌어'} 원래 행동 취소`);
      record(state, 'status', { unitId: u.id, text: '원래 행동 취소' });
    } else if (p.action === 'move') {
      const dest = p.path.at(-1);
      p.path = pathFrom(reachableTiles(state, u, p.boost), u, dest.x, dest.y);
    }
  }
  if (state.winner) state.phase = 'over';
}
