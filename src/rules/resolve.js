// 같은 턴에 발동하는 행동을 함께 처리한다: 밀치기 → 공격·기술 → 이동.
// 이동이 마지막이라 공격이 발동하는 턴에 떠나는 것으로는 피할 수 없음

import { settleAims } from './acting.js';
import { collapseBodies } from './body.js';
import { springMines } from './mines.js';
import { resolveMoves } from './moves.js';
import { resolvePushes } from './shove.js';
import { isPushing, isSurveying, usesSkill } from './skills.js';
import { addLog, aliveUnits, planOf, record, sideName } from './state.js';
import { applyResults, resolveActions } from './strikes.js';

/** 한 턴의 행동을 처리한다. 감시는 그 전에 resolveScans 로 적용 */
export function resolveTogether(state, actors) {
  // 밀치기·공격에서 생긴 피해는 함께, 수리·기절은 피해를 모두 적용한 뒤에 처리
  const results = { hits: [], heals: [], stuns: [], recoils: [] };
  const pushers = actors.filter((u) => isPushing(state, u));
  record(state, 'mark', { name: 'pushes' });
  settleAims(state, pushers);
  resolvePushes(state, pushers.filter((u) => isPushing(state, u)), results);

  const strikers = actors.filter((u) => usesSkill(planOf(state, u)) && !isPushing(state, u) && !isSurveying(state, u));
  record(state, 'mark', { name: 'actions' });
  settleAims(state, strikers);
  resolveActions(state, strikers.filter((u) => usesSkill(planOf(state, u))), results);
  applyResults(state, results);
  springMines(state); // 밀려나거나 끌려와 지뢰를 밟은 적
  collapseBodies(state); // 몸통이 부서진 보스는 걷지 못함

  moveLast(state, actors.filter((u) => u.hp > 0 && planOf(state, u).action === 'move'));
  checkWinner(state);
}

/** 공격을 모두 처리한 뒤의 이동. 돌진의 피해는 부딪힐 때마다, 도착 수리는 모두 움직인 뒤에 적용 */
function moveLast(state, movers) {
  if (!movers.length) return;
  record(state, 'mark', { name: 'next' });
  record(state, 'mark', { name: 'moves' });
  const heals = resolveMoves(state, movers);
  record(state, 'mark', { name: 'actions' });
  applyResults(state, { hits: [], heals, stuns: [] });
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
