// 지뢰(기술 kind: 'mine'): 빈 칸에 놓고, 상대가 그 칸에 들어오면(걷기·도약의 도착, 돌진이 지나갈 때, 밀려나거나 끌려올 때) 터진다.
// 상대는 어디에 있는지 모르므로 적의 판단(ai.js)에서도 쓰지 않는다.

import { applyHits } from './hits.js';
import { addLog, aliveUnits, record, stats, unitAt, unitById, unitLabel } from './state.js';

/** 지뢰를 놓는다. 한 명이 max 개까지, 넘으면 먼저 놓은 것이 사라짐 */
export function layMine(state, a, { power, max }, { x, y }) {
  if (unitAt(state, x, y) || state.mines.some((m) => m.x === x && m.y === y)) {
    addLog(state, '    빈 칸이 아니라 놓지 못함');
    record(state, 'status', { unitId: a.id, text: '놓지 못함', by: a.id });
    return;
  }
  const own = state.mines.filter((m) => m.by === a.id);
  if (own.length >= max) state.mines = state.mines.filter((m) => m !== own[0]);
  state.mines.push({ x, y, side: a.side, by: a.id, power });
  addLog(state, `    지뢰를 놓음 (${Math.min(max, own.length + 1)}/${max})`);
}

/** 지금 지뢰 위에 있는 상대를 맞힌다. 캐릭터의 위치가 바뀔 때마다 부를 것 */
export function springMines(state) {
  for (const m of [...state.mines]) {
    const v = aliveUnits(state).find((u) => u.x === m.x && u.y === m.y && u.side !== m.side);
    if (!v) continue;
    state.mines = state.mines.filter((o) => o !== m);
    addLog(state, `  ${unitLabel(state, v)}: ${stats(state, unitById(state, m.by)).name}의 지뢰를 밟음`);
    applyHits(state, [{ a: unitById(state, m.by), victim: v, damage: m.power, mine: true }]);
  }
}
