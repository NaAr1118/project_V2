// 이동할 수 있는 칸과 경로.

import { hexNeighbors } from '../hex.js';
import { moveOf } from './skills.js';
import { barrierAt, cellOf, inBounds, key } from './state.js';

function moveCost(state, x, y) {
  if (barrierAt(state, x, y)) return Infinity;
  return state.data.terrain[state.grid[y][x]].moveCost ?? Infinity;
}

/**
 * 이동 가능한 칸 (다른 캐릭터 위치는 계획 시점에 무시 — 실행 때 막히면 그 자리에서 멈춤).
 * Map<"x,y", { cost, prev }>
 */
export function reachableTiles(state, unit, boost = false) {
  const budget = moveOf(state, unit, boost).range;
  const best = new Map([[key(unit.x, unit.y), { cost: 0, prev: null }]]);
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    for (const n of hexNeighbors(cur.x, cur.y)) {
      if (!inBounds(state, n.x, n.y)) continue;
      const cost = cur.cost + moveCost(state, n.x, n.y);
      if (cost > budget) continue;
      const k = key(n.x, n.y);
      if (best.has(k) && best.get(k).cost <= cost) continue;
      best.set(k, { cost, prev: key(cur.x, cur.y) });
      queue.push({ x: n.x, y: n.y, cost });
    }
  }
  return best;
}

/** reachableTiles 결과에서 (x, y) 까지의 경로 */
export function pathFrom(tiles, unit, x, y) {
  const path = [];
  for (let k = key(x, y); k !== key(unit.x, unit.y); k = tiles.get(k).prev) {
    path.unshift(cellOf(k));
  }
  return path;
}
