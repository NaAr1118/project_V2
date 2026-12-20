// 간단한 AI: 계획 단계에서 한 진영의 행동을 정한다.
// - 사거리 안에 적이 있으면 그 칸을 공격 (체력이 낮은 적 우선)
// - 없으면 가장 가까운 적 쪽으로 이동
// - 행동 시기는 기본적으로 자기 속도 (가장 빠르게)

import { aliveUnits, planAttack, planMove, reachableTiles, setTiming, stats, inAttackRange } from './game.js';
import { hexDistance } from './hex.js';

export function planSide(state, side) {
  const mine = aliveUnits(state).filter((u) => u.side === side);
  const foes = aliveUnits(state).filter((u) => u.side !== side);
  const taken = new Set();
  for (const u of mine) {
    setTiming(state, u, stats(state, u).speed);
    const inRange = foes.filter((f) => inAttackRange(state, u, f.x, f.y)).sort((a, b) => a.hp - b.hp);
    if (inRange.length) {
      planAttack(state, u, inRange[0].x, inRange[0].y);
      continue;
    }
    const target = foes.slice().sort((a, b) => hexDistance(u, a) - hexDistance(u, b))[0];
    if (!target) continue;
    const [, maxR] = stats(state, u).range;
    let best = null;
    for (const [k] of reachableTiles(state, u)) {
      if (taken.has(k)) continue;
      const [x, y] = k.split(',').map(Number);
      const d = hexDistance({ x, y }, target);
      const score = Math.abs(d - maxR);
      if (!best || score < best.score) best = { score, x, y, k };
    }
    if (best) {
      taken.add(best.k);
      planMove(state, u, best.x, best.y);
    }
  }
}
