// 게임 규칙 엔진 — 화면(DOM)과 무관한 순수 로직. tests/ 에서 그대로 불러 씁니다.
//
// 한 턴의 흐름
//   1) 계획 단계(plan): 모든 캐릭터가 [이동] 또는 [공격] 하나와 행동 시기(1 ~ 속도)를 정함
//   2) 전투 시작 → 실행 단계(execute): 행동 시기가 높은 것부터 한 단계씩 처리
//      같은 시기의 행동은 동시에 처리 (이동을 먼저 함께 처리한 뒤, 공격 피해를 한꺼번에 적용)
//   3) 모든 시기가 끝나면 다음 턴의 계획 단계로

import { hexDistance, hexNeighbors } from './hex.js';

export const key = (x, y) => `${x},${y}`;

export function createGame(data, mapId) {
  const map = data.maps.find((m) => m.id === mapId) ?? data.maps[0];
  const charToTerrain = {};
  for (const [id, t] of Object.entries(data.terrain)) charToTerrain[t.char] = id;

  const height = map.tiles.length;
  const width = Math.max(...map.tiles.map((row) => row.length));
  const grid = map.tiles.map((row, y) =>
    Array.from({ length: width }, (_, x) => {
      const c = row[x] ?? '.';
      const id = charToTerrain[c];
      if (!id) throw new Error(`맵 "${map.id}" ${y}행 ${x}열: 알 수 없는 지형 글자 "${c}"`);
      return id;
    }),
  );

  const units = map.units.map((u, i) => {
    const c = data.characters[u.character];
    if (!c) throw new Error(`맵 "${map.id}": 알 수 없는 캐릭터 "${u.character}"`);
    return { id: i, character: u.character, side: u.side, x: u.x, y: u.y, hp: c.hp };
  });

  const state = {
    data, mapId: map.id, mapName: map.name, width, height, grid, units,
    turn: 1, phase: 'plan', plans: {}, ticks: [], currentTick: null, winner: null, log: [],
  };
  resetPlans(state);
  addLog(state, `${map.name} — 1턴 계획 단계`);
  return state;
}

export const addLog = (state, text) => state.log.push(text);
export const sideName = (state, side) => state.data.rules.sides[side]?.name ?? side;
export const stats = (state, unit) => state.data.characters[unit.character];
export const terrainAt = (state, x, y) => state.data.terrain[state.grid[y][x]];
export const inBounds = (state, x, y) => x >= 0 && y >= 0 && x < state.width && y < state.height;
export const aliveUnits = (state) => state.units.filter((u) => u.hp > 0);
export const unitAt = (state, x, y) => state.units.find((u) => u.hp > 0 && u.x === x && u.y === y);
export const unitById = (state, id) => state.units.find((u) => u.id === id);
export const unitLabel = (state, u) => `${sideName(state, u.side)} ${stats(state, u).name}`;
export const maxSpeed = (state) => Math.max(...state.units.map((u) => stats(state, u).speed));

// ---------- 계획 단계 ----------

/** 행동 계획: { action: 'none' | 'move' | 'attack', path, target: {x,y}, timing } */
export function defaultPlan(state, unit) {
  return { action: 'none', path: [], target: null, timing: stats(state, unit).speed };
}

export function resetPlans(state) {
  state.plans = {};
  for (const u of aliveUnits(state)) state.plans[u.id] = defaultPlan(state, u);
}

export const planOf = (state, unit) => state.plans[unit.id];

export function moveCost(state, unit, x, y) {
  const t = state.data.terrain[state.grid[y][x]];
  return t.moveCost == null ? Infinity : t.moveCost;
}

/**
 * 이동 가능한 칸 (다른 캐릭터 위치는 계획 시점에 무시 — 실행 때 막히면 그 자리에서 멈춤).
 * Map<"x,y", { cost, prev }>
 */
export function reachableTiles(state, unit) {
  const budget = stats(state, unit).move;
  const best = new Map([[key(unit.x, unit.y), { cost: 0, prev: null }]]);
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    for (const n of hexNeighbors(cur.x, cur.y)) {
      if (!inBounds(state, n.x, n.y)) continue;
      const cost = cur.cost + moveCost(state, unit, n.x, n.y);
      if (cost > budget) continue;
      const k = key(n.x, n.y);
      if (best.has(k) && best.get(k).cost <= cost) continue;
      best.set(k, { cost, prev: key(cur.x, cur.y) });
      queue.push({ x: n.x, y: n.y, cost });
    }
  }
  return best;
}

/** 공격 가능한 칸 (사거리 안의 모든 칸). */
export function attackableTiles(state, unit) {
  const [minR, maxR] = stats(state, unit).range;
  const out = [];
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const d = hexDistance(unit, { x, y });
      if (d >= minR && d <= maxR) out.push({ x, y });
    }
  }
  return out;
}

export function inAttackRange(state, unit, x, y) {
  const [minR, maxR] = stats(state, unit).range;
  const d = hexDistance(unit, { x, y });
  return d >= minR && d <= maxR;
}

const canPlan = (state, unit) => state.phase === 'plan' && unit.hp > 0 && !!state.plans[unit.id];

export function planMove(state, unit, x, y) {
  if (!canPlan(state, unit)) return false;
  const tiles = reachableTiles(state, unit);
  if (!tiles.has(key(x, y))) return false;
  const plan = planOf(state, unit);
  if (x === unit.x && y === unit.y) {
    plan.action = 'none';
    plan.path = [];
    plan.target = null;
    return true;
  }
  const path = [];
  for (let k = key(x, y); k && k !== key(unit.x, unit.y); k = tiles.get(k).prev) {
    const [px, py] = k.split(',').map(Number);
    path.unshift({ x: px, y: py });
  }
  Object.assign(plan, { action: 'move', path, target: null });
  return true;
}

export function planAttack(state, unit, x, y) {
  if (!canPlan(state, unit) || !inAttackRange(state, unit, x, y)) return false;
  Object.assign(planOf(state, unit), { action: 'attack', path: [], target: { x, y } });
  return true;
}

export function clearPlan(state, unit) {
  if (!canPlan(state, unit)) return false;
  const timing = planOf(state, unit).timing;
  state.plans[unit.id] = { ...defaultPlan(state, unit), timing };
  return true;
}

/** 행동 시기를 정한다 (1 ~ 캐릭터 속도 사이로 자동 제한). */
export function setTiming(state, unit, timing) {
  if (!canPlan(state, unit)) return false;
  planOf(state, unit).timing = Math.max(1, Math.min(stats(state, unit).speed, Math.round(timing)));
  return true;
}

export function computeDamage(state, attacker, defender) {
  const a = stats(state, attacker);
  const d = stats(state, defender);
  const raw = a.damage - (d.defense ?? 0) - terrainAt(state, defender.x, defender.y).defense;
  return Math.max(state.data.rules.minDamage, raw);
}

// ---------- 실행 단계 ----------

export function startBattle(state) {
  if (state.phase !== 'plan' || state.winner) return false;
  const timings = new Set(aliveUnits(state).map((u) => planOf(state, u)?.timing).filter(Boolean));
  state.ticks = [...timings].sort((a, b) => b - a);
  state.phase = 'execute';
  addLog(state, `⚔ ${state.turn}턴 전투 시작`);
  return true;
}

/** 실행 단계에서 다음 행동 시기 하나를 처리한다. 처리할 게 없으면 null. */
export function runNextTick(state) {
  if (state.phase !== 'execute') return null;
  if (!state.ticks.length) {
    endRound(state);
    return null;
  }
  const timing = state.ticks.shift();
  state.currentTick = timing;
  const actors = aliveUnits(state).filter((u) => planOf(state, u)?.timing === timing);
  if (actors.some((u) => planOf(state, u).action !== 'none')) addLog(state, `[시기 ${timing}]`);

  resolveMoves(state, actors.filter((u) => planOf(state, u).action === 'move'));
  resolveAttacks(state, actors.filter((u) => planOf(state, u).action === 'attack'));
  checkWinner(state);

  if (state.winner) state.phase = 'over';
  else if (!state.ticks.length) endRound(state);
  return timing;
}

/** 같은 시기의 이동을 한 칸씩 동시에 진행. 같은 칸을 노리면 둘 다 멈춘다. */
function resolveMoves(state, movers) {
  const progress = new Map(movers.map((u) => [u, 0]));
  const longest = Math.max(0, ...movers.map((u) => planOf(state, u).path.length));
  for (let step = 0; step < longest; step++) {
    let pending = movers.filter((u) => progress.get(u) === step && step < planOf(state, u).path.length);
    let changed = true;
    while (changed && pending.length) {
      changed = false;
      const claims = new Map();
      for (const u of pending) {
        const next = planOf(state, u).path[step];
        if (unitAt(state, next.x, next.y)) continue;
        const k = key(next.x, next.y);
        claims.set(k, [...(claims.get(k) ?? []), u]);
      }
      for (const [k, us] of claims) {
        if (us.length !== 1) continue;
        const [x, y] = k.split(',').map(Number);
        us[0].x = x;
        us[0].y = y;
        progress.set(us[0], step + 1);
        pending = pending.filter((p) => p !== us[0]);
        changed = true;
      }
    }
    for (const u of pending) addLog(state, `  ${unitLabel(state, u)}: 길이 막혀 멈춤`);
  }
  for (const u of movers) {
    if (progress.get(u) > 0) addLog(state, `  ${unitLabel(state, u)} 이동`);
  }
}

/** 같은 시기의 공격은 피해를 모두 계산한 뒤 한꺼번에 적용 (서로 쓰러뜨릴 수 있음). */
function resolveAttacks(state, attackers) {
  const hits = [];
  for (const a of attackers) {
    const { target } = planOf(state, a);
    const victim = unitAt(state, target.x, target.y);
    if (!victim || (victim.side === a.side && !state.data.rules.friendlyFire)) {
      addLog(state, `  ${unitLabel(state, a)}의 공격이 빗나감 (빈 칸)`);
      continue;
    }
    hits.push({ a, victim, damage: computeDamage(state, a, victim) });
  }
  for (const h of hits) {
    h.victim.hp = Math.max(0, h.victim.hp - h.damage);
    addLog(state, `  ${unitLabel(state, h.a)} → ${unitLabel(state, h.victim)}: ${h.damage} 피해${h.victim.hp === 0 ? ' (쓰러짐!)' : ''}`);
  }
}

export function checkWinner(state) {
  const sides = new Set(aliveUnits(state).map((u) => u.side));
  if (sides.size === 1) {
    state.winner = [...sides][0];
    addLog(state, `🏆 ${sideName(state, state.winner)} 승리!`);
  } else if (sides.size === 0) {
    state.winner = 'draw';
    addLog(state, '모두 쓰러져 무승부');
  }
  return state.winner;
}

function endRound(state) {
  state.currentTick = null;
  for (const u of aliveUnits(state)) {
    const heal = terrainAt(state, u.x, u.y).heal;
    const max = stats(state, u).hp;
    if (heal && u.hp < max) {
      const amount = Math.min(heal, max - u.hp);
      u.hp += amount;
      addLog(state, `  ${unitLabel(state, u)} ${amount} 회복`);
    }
  }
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
  addLog(state, `— ${state.turn}턴 계획 단계 —`);
}
