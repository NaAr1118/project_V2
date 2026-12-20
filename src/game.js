// 게임 규칙 엔진 — 화면(DOM)과 무관한 순수 로직.
// 테스트(tests/)에서 그대로 불러 쓸 수 있도록 브라우저 API를 쓰지 않습니다.

export const key = (x, y) => `${x},${y}`;
export const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** 데이터와 맵 id로 새 게임 상태를 만든다. */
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
    const stats = data.units[u.type];
    if (!stats) throw new Error(`맵 "${map.id}": 알 수 없는 유닛 종류 "${u.type}"`);
    return { id: i, type: u.type, side: u.side, x: u.x, y: u.y, hp: stats.hp, moved: false, acted: false };
  });

  const state = {
    data,
    mapId: map.id,
    width,
    height,
    grid,
    units,
    turn: 1,
    currentSide: data.rules.firstSide,
    winner: null,
    log: [],
  };
  addLog(state, `${map.name} — 1턴 시작 (${sideName(state, state.currentSide)})`);
  return state;
}

export function sideName(state, side) {
  return state.data.rules.sides[side]?.name ?? side;
}

export function addLog(state, text) {
  state.log.push(text);
}

export const stats = (state, unit) => state.data.units[unit.type];
export const terrainAt = (state, x, y) => state.data.terrain[state.grid[y][x]];
export const inBounds = (state, x, y) => x >= 0 && y >= 0 && x < state.width && y < state.height;
export const aliveUnits = (state) => state.units.filter((u) => u.hp > 0);
export const unitAt = (state, x, y) => state.units.find((u) => u.hp > 0 && u.x === x && u.y === y);

/** 유닛이 (x, y)에 들어갈 때 드는 이동력. 지나갈 수 없으면 Infinity. */
export function moveCost(state, unit, x, y) {
  const terrainId = state.grid[y][x];
  const override = stats(state, unit).moveCostOverride?.[terrainId];
  const cost = override ?? state.data.terrain[terrainId].moveCost;
  return cost == null ? Infinity : cost;
}

/**
 * 이동 가능한 칸들. Map<"x,y", 남은 비용> 형태로 반환.
 * 아군은 지나갈 수 있지만 멈출 수 없고, 적은 지나갈 수 없다.
 */
export function reachableTiles(state, unit, budget = stats(state, unit).move) {
  const best = new Map([[key(unit.x, unit.y), 0]]);
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    for (const [dx, dy] of DIRS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!inBounds(state, nx, ny)) continue;
      const occupant = unitAt(state, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + moveCost(state, unit, nx, ny);
      if (cost > budget) continue;
      const k = key(nx, ny);
      if (best.has(k) && best.get(k) <= cost) continue;
      best.set(k, cost);
      queue.push({ x: nx, y: ny, cost });
    }
  }
  // 다른 유닛이 서 있는 칸에서는 멈출 수 없음
  for (const k of [...best.keys()]) {
    const [x, y] = k.split(',').map(Number);
    const occupant = unitAt(state, x, y);
    if (occupant && occupant !== unit) best.delete(k);
  }
  return best;
}

/** from 위치에서 unit 이 공격할 수 있는 적 목록. */
export function targetsFrom(state, unit, from = unit) {
  const [minR, maxR] = stats(state, unit).range;
  return aliveUnits(state).filter((u) => {
    if (u.side === unit.side) return false;
    const d = distance(from, u);
    return d >= minR && d <= maxR;
  });
}

export function canReach(state, attacker, defender, from = attacker) {
  const [minR, maxR] = stats(state, attacker).range;
  const d = distance(from, defender);
  return d >= minR && d <= maxR;
}

/** attacker 가 defender 를 칠 때의 피해량 (상태를 바꾸지 않음). */
export function computeDamage(state, attacker, defender, multiplier = 1) {
  const rules = state.data.rules;
  const a = stats(state, attacker);
  const d = stats(state, defender);
  let power = a.attack + (a.bonusVs?.[defender.type] ?? 0);
  if (rules.damageScalesWithHp) power = Math.ceil((power * attacker.hp) / a.hp);
  const raw = power - d.defense - terrainAt(state, defender.x, defender.y).defense;
  return Math.max(rules.minDamage, Math.floor(raw * multiplier));
}

/** 공격 결과 미리보기: { damage, counter, kills } */
export function previewAttack(state, attacker, defender) {
  const damage = Math.min(defender.hp, computeDamage(state, attacker, defender));
  const kills = damage >= defender.hp;
  let counter = 0;
  if (!kills && state.data.rules.counterAttack && canReach(state, defender, attacker)) {
    const hurt = { ...defender, hp: defender.hp - damage };
    counter = Math.min(attacker.hp, computeDamage(state, hurt, attacker, state.data.rules.counterMultiplier));
  }
  return { damage, counter, kills };
}

// ---------- 상태를 바꾸는 동작 ----------

export function moveUnit(state, unit, x, y) {
  if (state.winner || unit.side !== state.currentSide || unit.moved || unit.acted) return false;
  if (!reachableTiles(state, unit).has(key(x, y))) return false;
  unit.prevPos = { x: unit.x, y: unit.y };
  unit.x = x;
  unit.y = y;
  unit.moved = true;
  return true;
}

/** 이동 후 아직 행동하지 않았다면 원래 자리로 되돌린다. */
export function undoMove(state, unit) {
  if (!unit.moved || unit.acted || !unit.prevPos) return false;
  unit.x = unit.prevPos.x;
  unit.y = unit.prevPos.y;
  unit.moved = false;
  delete unit.prevPos;
  return true;
}

export function waitUnit(state, unit) {
  unit.moved = true;
  unit.acted = true;
  delete unit.prevPos;
}

export function attack(state, attacker, defender) {
  if (state.winner || attacker.acted || attacker.side !== state.currentSide) return null;
  if (!canReach(state, attacker, defender)) return null;
  const aName = `${sideName(state, attacker.side)} ${stats(state, attacker).name}`;
  const dName = `${sideName(state, defender.side)} ${stats(state, defender).name}`;

  const damage = computeDamage(state, attacker, defender);
  defender.hp = Math.max(0, defender.hp - damage);
  addLog(state, `${aName} → ${dName}: ${damage} 피해${defender.hp === 0 ? ' (격파!)' : ''}`);

  let counter = 0;
  if (defender.hp > 0 && state.data.rules.counterAttack && canReach(state, defender, attacker)) {
    counter = computeDamage(state, defender, attacker, state.data.rules.counterMultiplier);
    attacker.hp = Math.max(0, attacker.hp - counter);
    addLog(state, `  ↳ 반격: ${counter} 피해${attacker.hp === 0 ? ' (격파!)' : ''}`);
  }
  waitUnit(state, attacker);
  checkWinner(state);
  return { damage, counter };
}

export function checkWinner(state) {
  const sides = new Set(aliveUnits(state).map((u) => u.side));
  if (sides.size === 1) {
    state.winner = [...sides][0];
    addLog(state, `🏆 ${sideName(state, state.winner)} 승리!`);
  } else if (sides.size === 0) {
    state.winner = 'draw';
  }
  return state.winner;
}

export function sideOrder(state) {
  return Object.keys(state.data.rules.sides);
}

export function endTurn(state) {
  if (state.winner) return;
  for (const u of state.units) {
    u.moved = false;
    u.acted = false;
    delete u.prevPos;
  }
  const order = sideOrder(state);
  const idx = order.indexOf(state.currentSide);
  const next = order[(idx + 1) % order.length];
  if (next === state.data.rules.firstSide) {
    state.turn += 1;
    const max = state.data.rules.maxTurns;
    if (max && state.turn > max) {
      state.winner = 'draw';
      addLog(state, `${max}턴이 지나 무승부`);
      return;
    }
  }
  state.currentSide = next;
  addLog(state, `— ${state.turn}턴: ${sideName(state, next)} 차례 —`);

  // 회복 지형에서 턴을 시작한 유닛 회복
  for (const u of aliveUnits(state)) {
    if (u.side !== next) continue;
    const heal = terrainAt(state, u.x, u.y).heal;
    const max = stats(state, u).hp;
    if (heal && u.hp < max) {
      const amount = Math.min(heal, max - u.hp);
      u.hp += amount;
      addLog(state, `${stats(state, u).name} ${amount} 회복`);
    }
  }
}
