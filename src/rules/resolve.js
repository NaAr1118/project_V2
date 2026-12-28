// 같은 때 행동하는 캐릭터들을 함께 처리한다: 충전 → 이동 → 밀치기 → 공격·기술.
// 작은 턴 전투에서는 이동이 마지막: 공격이 발동하는 턴에 떠나는 것으로는 피할 수 없음

import { chargeUp, dropPreps, spendPreps } from './cast.js';
import { settleAims } from './acting.js';
import { typed } from './aim.js';
import { resolveMoves } from './moves.js';
import { armWatches } from './predict.js';
import { resolvePushes } from './shove.js';
import { isPushing, isWatching, maxStage, stageOf, usesSkill } from './skills.js';
import { addLog, aliveUnits, isBeat, isCast, planOf, record, sideName, unitLabel } from './state.js';
import { resolveActions } from './strikes.js';
import { chargeBlocked, dropOrphanZones } from './zones.js';

/** 같은 때 행동하는 캐릭터들을 함께 처리 (한 시기, 감지로 얻은 추가 행동, 감시 대응). openZones 다음에 부름 */
export function resolveTogether(state, actors, timing) {
  const doing = (test) => actors.filter((u) => test(planOf(state, u), u));
  const releasing = dropPreps(state, actors);
  (isCast(state) ? chargeUp : resolveCharges)(state, doing((p) => p.action === 'charge'));
  armWatches(state, doing((p, u) => isWatching(state, u)), timing);
  dropWindups(state, actors);
  // 이동·밀치기에서 생긴 피해는 공격과 함께, 수리·밀어내기·기절·노출은 피해를 모두 적용한 뒤에 처리
  const hits = [];
  const after = { heals: [], knocks: [], stuns: [], exposes: [] };

  const movers = doing((p) => p.action === 'move');
  if (!isBeat(state)) travel(state, movers, timing, hits, after);

  record(state, 'mark', { name: 'pushes' });
  settleAims(state, doing((p, u) => isPushing(state, u)));
  resolvePushes(state, doing((p, u) => isPushing(state, u)), timing, hits, after);

  record(state, 'mark', { name: 'actions' });
  const strikes = (p, u) => usesSkill(p) && !isWatching(state, u) && !isPushing(state, u);
  settleAims(state, doing(strikes));
  resolveActions(state, doing(strikes), timing, hits, after);

  if (isBeat(state)) moveLast(state, movers.filter((u) => u.hp > 0 && planOf(state, u).action === 'move'), timing);

  spendPreps(releasing);
  dropOrphanZones(state);
  checkWinner(state);
}

function travel(state, movers, timing, hits, after) {
  record(state, 'mark', { name: 'moves' });
  resolveMoves(state, movers, timing, hits, after);
}

/** 공격을 모두 처리한 뒤의 이동. 돌진의 피해와 도착 수리는 여기서 따로 적용 */
function moveLast(state, movers, timing) {
  if (!movers.length) return;
  const hits = [];
  const after = { heals: [], knocks: [], stuns: [], exposes: [] };
  record(state, 'mark', { name: 'next' });
  travel(state, movers, timing, hits, after);
  record(state, 'mark', { name: 'actions' });
  resolveActions(state, [], timing, hits, after);
}

function resolveCharges(state, actors) {
  for (const u of actors) {
    if (chargeBlocked(state, u)) {
      addLog(state, `  ◉ ${unitLabel(state, u)}: 감시 구역 안이라 충전 실패`);
      record(state, 'status', { unitId: u.id, text: '감시: 충전 불가' });
      continue;
    }
    u.stage = Math.min(maxStage(state), stageOf(state, u) + 1);
    addLog(state, `  ⚡ ${unitLabel(state, u)}: 충전 ${u.stage}단계`);
    record(state, 'status', { unitId: u.id, text: `충전 ${u.stage}단계`, stage: u.stage });
  }
}

/**
 * 충전을 끝낸 캐릭터가 발사가 아닌 행동을 하면 그 시기에 충전이 풀린다 (대기하면 유지).
 */
function dropWindups(state, actors) {
  for (const u of actors) {
    const p = planOf(state, u);
    if (!u.windup || p.action === 'none' || p.skill === 'fire') continue;
    if (typed(state) && p.bonus && p.action === 'move') continue; // 범위 지정이라 추가 이동으로는 풀리지 않음
    u.windup = null;
    addLog(state, `  ${unitLabel(state, u)}: 다른 행동을 해서 충전이 풀림`);
  }
}

/** 한쪽만 남았거나 모두 쓰러졌으면 승부를 정한다 */
function checkWinner(state) {
  const sides = new Set(aliveUnits(state).map((u) => u.side));
  if (sides.size === 1) {
    state.winner = [...sides][0];
    addLog(state, `🏆 ${sideName(state, state.winner)} 승리!`);
  } else if (sides.size === 0) {
    state.winner = 'draw';
    addLog(state, '모두 쓰러져 무승부');
  }
}
