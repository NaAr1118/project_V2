// 간단한 적 AI.
// 유닛 하나씩: 공격 가능한 위치 중 가장 이득이 큰 곳으로 가서 공격하고,
// 공격할 수 없으면 가장 가까운 적 쪽으로 이동한다.

import {
  aliveUnits, attack, key, moveCost, moveUnit, previewAttack, reachableTiles,
  inBounds, unitAt, waitUnit, stats,
} from './game.js';

/** 상대 유닛들까지의 이동 비용 지도 (상대 유닛 위치에서 거꾸로 계산). */
function distanceField(state, unit) {
  const dist = new Map();
  const queue = [];
  for (const u of aliveUnits(state)) {
    if (u.side === unit.side) continue;
    dist.set(key(u.x, u.y), 0);
    queue.push({ x: u.x, y: u.y, cost: 0 });
  }
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!inBounds(state, nx, ny)) continue;
      const cost = cur.cost + moveCost(state, unit, cur.x, cur.y);
      if (!Number.isFinite(cost)) continue;
      const k = key(nx, ny);
      if (dist.has(k) && dist.get(k) <= cost) continue;
      dist.set(k, cost);
      queue.push({ x: nx, y: ny, cost });
    }
  }
  return dist;
}

function planFor(state, unit) {
  const tiles = reachableTiles(state, unit);
  let best = null;
  for (const k of tiles.keys()) {
    const [x, y] = k.split(',').map(Number);
    const from = { ...unit, x, y };
    for (const target of aliveUnits(state)) {
      if (target.side === unit.side) continue;
      const [minR, maxR] = stats(state, unit).range;
      const d = Math.abs(x - target.x) + Math.abs(y - target.y);
      if (d < minR || d > maxR) continue;
      const p = previewAttack(state, from, target);
      const score = p.damage + (p.kills ? 10 : 0) - p.counter * 0.7;
      if (!best || score > best.score) best = { score, x, y, target };
    }
  }
  if (best) return best;

  // 공격 불가: 가장 가까운 적 방향으로 이동
  const field = distanceField(state, unit);
  let moveTo = null;
  for (const k of tiles.keys()) {
    const d = field.get(k) ?? Infinity;
    if (!moveTo || d < moveTo.d) {
      const [x, y] = k.split(',').map(Number);
      moveTo = { d, x, y };
    }
  }
  return moveTo && { x: moveTo.x, y: moveTo.y, target: null };
}

/**
 * 현재 차례인 쪽에서 아직 행동하지 않은 유닛 하나를 움직인다.
 * 움직일 유닛이 없으면 false 를 반환한다.
 */
export function aiStep(state) {
  if (state.winner) return false;
  const unit = aliveUnits(state).find((u) => u.side === state.currentSide && !u.acted);
  if (!unit) return false;
  const plan = planFor(state, unit);
  if (plan && (plan.x !== unit.x || plan.y !== unit.y)) moveUnit(state, unit, plan.x, plan.y);
  if (plan?.target && unitAt(state, plan.target.x, plan.target.y)) attack(state, unit, plan.target);
  if (!unit.acted) waitUnit(state, unit);
  return true;
}
