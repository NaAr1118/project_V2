// 이동할 수 있는 칸과 경로. 세 이동 유형의 처리는 moves.js

import { hexDistance, hexLine, hexNeighbors } from '../hex.js';
import { lineDir, linePath } from './aim.js';
import { isDodging, moveOf, planMoveOf } from './skills.js';
import { barrierAt, cellOf, inBounds, key, tilesWhere, unitAt } from './state.js';

function moveCost(state, x, y) {
  if (barrierAt(state, x, y)) return Infinity;
  return state.data.terrain[state.grid[y][x]].moveCost ?? Infinity;
}

/** 한 칸씩 걸을 때 from 다음으로 고를 수 있는 칸들 */
export const nextSteps = (state, from) =>
  hexNeighbors(from.x, from.y).filter((c) => inBounds(state, c.x, c.y) && moveCost(state, c.x, c.y) < Infinity);

/**
 * 걸어서 이동 가능한 칸 (다른 캐릭터 위치는 계획 시점에 무시 — 실행 때 막히면 그 자리에서 멈춤).
 * Map<"x,y", { cost, prev }>
 */
export function reachableTiles(state, unit, budget = moveOf(state, unit).range) {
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

/** 대응 이동은 바로 하므로 빈 칸으로만. 함께 피하는 다른 아군이 고른 칸도 제외 */
function canDodgeTo(state, unit, c) {
  if (unitAt(state, c.x, c.y)) return false;
  return !Object.entries(state.response.plans).some(([id, p]) => Number(id) !== unit.id && p.path.some((d) => d.x === c.x && d.y === c.y));
}

/** 이동으로 고를 수 있는 칸들. 일반형은 걸어서 닿는 칸, 도약형은 거리 안의 칸, 돌진형은 6방향의 길 위 */
export function moveTiles(state, unit) {
  const { type, range } = moveOf(state, unit);
  if (type === 'dash') return [0, 1, 2, 3, 4, 5].flatMap((dir) => linePath(state, unit, dir, range));
  if (type === 'leap') {
    return tilesWhere(state, (x, y) => {
      const d = hexDistance(unit, { x, y });
      return d >= 1 && d <= range && moveCost(state, x, y) < Infinity;
    });
  }
  const cells = [...reachableTiles(state, unit).keys()].map(cellOf).filter((c) => c.x !== unit.x || c.y !== unit.y);
  return isDodging(state) ? cells.filter((c) => canDodgeTo(state, unit, c)) : cells;
}

/** 고를 수 있는 이동: [{ x, y: 멈출 칸, to: 고를 칸, rams: 돌진으로 부딪히는 횟수 }]. 제자리는 이동하지 않음 */
export function moveChoices(state, u) {
  const { type, range } = moveOf(state, u);
  const stay = { x: u.x, y: u.y, to: u, rams: 0 };
  if (type !== 'dash') return [stay, ...moveTiles(state, u).filter((c) => type !== 'leap' || !unitAt(state, c.x, c.y)).map((c) => ({ ...c, to: c, rams: 0 }))];
  return [stay, ...[0, 1, 2, 3, 4, 5].flatMap((dir) => {
    const path = linePath(state, u, dir, range);
    const wall = path.findIndex((c) => unitAt(state, c.x, c.y));
    const free = wall < 0 ? path : path.slice(0, wall);
    const rams = wall >= 0 && unitAt(state, path[wall].x, path[wall].y).side !== u.side ? range - wall : 0;
    return free.length || rams ? [{ ...(free.at(-1) ?? { x: u.x, y: u.y }), to: path[0], rams }] : [];
  })];
}

/**
 * (x, y) 로 가는 이동의 계획 { path, dir }. 고를 수 없는 칸이면 null
 * steps: 일반형에서 한 칸씩 직접 고른 경로. 없으면 가장 짧은 길
 */
export function routeTo(state, unit, x, y, steps) {
  const { type, range } = moveOf(state, unit);
  if (type === 'walk' && steps) {
    const linked = steps.every((c, i) => nextSteps(state, steps[i - 1] ?? unit).some((n) => n.x === c.x && n.y === c.y));
    return steps.length && steps.length <= range && linked ? { path: steps.map((c) => ({ x: c.x, y: c.y })) } : null;
  }
  if (!moveTiles(state, unit).some((c) => c.x === x && c.y === y)) return null;
  if (type === 'leap') return { path: hexLine(unit, { x, y }) };
  if (type === 'walk') return { path: pathFrom(reachableTiles(state, unit), unit, x, y) };
  const dir = lineDir(state, unit, x, y, range);
  return { path: linePath(state, unit, dir, range), dir };
}

/** 위치가 바뀐 뒤(밀려남, 추가 이동)의 이동 경로. 도착 칸에 닿지 않으면 null. 돌진은 방향만 정하므로 늘 이어짐 */
export function reroute(state, unit, plan) {
  const def = planMoveOf(state, unit, plan);
  if (def.type === 'dash') {
    const path = linePath(state, unit, plan.dir, def.range);
    return path.length ? path : null;
  }
  const dest = plan.path.at(-1);
  if (def.type === 'walk' && hexDistance(unit, plan.path[0]) === 1) return plan.path; // 고른 길을 그대로 이어 감
  if (dest.x === unit.x && dest.y === unit.y) return null;
  if (def.type === 'leap') return hexDistance(unit, dest) <= def.range ? hexLine(unit, dest) : null;
  const tiles = reachableTiles(state, unit, def.range - (plan.walked ?? 0));
  return tiles.has(key(dest.x, dest.y)) ? pathFrom(tiles, unit, dest.x, dest.y) : null;
}

/** 시기 timing 에 출발하면 실제로 걷는 칸 수. 시기마다 1칸이라 시기 1 뒤에 남는 칸은 버림 (일반형만) */
export const walkSteps = (plan, timing) => Math.min(plan.path.length, Math.floor(timing));
