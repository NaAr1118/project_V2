// 전투 상태(state)와 그것을 읽는 기본 함수. 규칙 파일이 모두 이 위에 놓입니다.
//
// state.events 는 이번에 일어난 일을 처리한 순서대로 적은 것으로, 화면 연출(src/stage/)에만 쓰고 규칙에는 쓰지 않습니다.
// 적을 때는 record 를 쓰고, 종류는 아래와 같습니다. by 는 그 일을 일으킨 캐릭터
//   mark    { name }                             처리 순서의 경계: pushes → actions → after → (이동이 있으면) next → moves → actions → after
//   move    { unitId, path, leap, dash }         lunge { unitId, path }          knock { unitId, x, y, by }
//   hit     { attackerId, victimId, damage }     miss  { attackerId, x, y }      heal  { unitId, amount, by }
//   cast    { attackerId, kind, x, y, ... }      crash { unitId, x, y, by }
//   status  { unitId, text, by?, lost? }         lost: 충전을 잃었음      mine { unitId, x, y, damage } 지뢰를 밟음
//   stride  { unitId, steps: [{ unitId, path }] } 보스가 걸음: 남은 부위가 함께 움직임      collapse { unitId } 몸통이 부서져 함께 무너짐
// 위치나 체력을 바꾸는 규칙은 반드시 사건도 적어야 합니다 (빠지면 tests/scene.test.js 가 실패)

import { hexDistance } from '../hex.js';

export const key = (x, y) => `${x},${y}`;
/** key 를 다시 칸으로 */
export const cellOf = (k) => {
  const [x, y] = k.split(',').map(Number);
  return { x, y };
};

/** 캐릭터 하나. id: 아군은 ROSTER 의 순서, 적은 FOE_ID 부터 */
export const newUnit = (data, id, character, side, { x, y, cells }) => {
  const c = data.characters[character];
  if (!c) throw new Error(`알 수 없는 캐릭터 "${character}"`);
  const u = { id, character, side, x, y, hp: c.hp, cooldown: 0, cooldown2: 0, cooldown3: 0 };
  return cells ? { ...u, body: c.body, cells: cells.map(([cx, cy]) => ({ x: cx, y: cy })) } : u; // 보스의 부위 (body.js)
};

/** 차지한 칸들. 여러 칸을 차지하는 것은 보스의 부위뿐이고, 그때 (x, y)는 그중 가운데 칸 */
export const cellsOf = (u) => u.cells ?? [u];
/** 캐릭터나 칸 사이의 거리. 여러 칸이면 가장 가까운 칸끼리 */
export function apart(a, b) {
  let best = Infinity;
  for (const p of cellsOf(a)) for (const q of cellsOf(b)) best = Math.min(best, hexDistance(p, q));
  return best;
}
/** 같은 몸에 붙은 것인지 (보스의 부위끼리, 또는 자기 자신) */
export const sameBody = (a, b) => a === b || (!!a.body && a.body === b.body && a.side === b.side);
const FOE_ID = 100;

/** 적만 놓인 상태(phase 'setup')로 만든다. 아군의 배치와 시작은 deploy.js */
export function createGame(data, mapId) {
  const map = data.maps.find((m) => m.id === mapId) ?? data.maps[0];
  const charToTerrain = {};
  for (const [id, t] of Object.entries(data.terrain)) charToTerrain[t.char] = id;

  const height = map.tiles.length;
  const width = Math.max(...map.tiles.map((row) => row.length));
  const grid = map.tiles.map((row, y) =>
    Array.from({ length: width }, (_, x) => {
      const c = row[x] ?? '.';
      const id = c === data.rules.deployChar ? 'ground' : charToTerrain[c];
      if (!id) throw new Error(`맵 "${map.id}" ${y}행 ${x}열: 알 수 없는 지형 글자 "${c}"`);
      return id;
    }),
  );

  const foeSide = Object.keys(data.rules.sides).find((s) => s !== data.rules.humanSide);
  const units = map.foes.map((u, i) => newUnit(data, FOE_ID + i, u.character, foeSide, u));

  const state = {
    data, mapId: map.id, mapName: map.name, width, height, grid, units,
    turn: 1, phase: 'setup', winner: null, log: [],
    zone: map.tiles.flatMap((row, y) => [...row].flatMap((c, x) => (c === data.rules.deployChar ? [{ x, y }] : []))), crew: map.crew, // 배치할 수 있는 칸과 인원
    mines: [], // 놓인 지뢰 [{ x, y, side, by, power }]
    plans: {}, // 캐릭터 id → 행동 계획
    events: [], // 방금 일어난 일
    heavy: [], // 방금 큰 기술을 발동한 캐릭터 id 들 (연출에서 크게 보여줌)
  };
  for (const u of units) state.plans[u.id] = defaultPlan();
  return state;
}

export const addLog = (state, text) => state.log.push(text);
/** 화면에 보여줄 사건을 적는다 (종류는 파일 머리말) */
export const record = (state, type, fields) => state.events.push({ type, ...fields });
export const sideName = (state, side) => state.data.rules.sides[side]?.name ?? side;
export const stats = (state, unit) => state.data.characters[unit.character];
export const inBounds = (state, x, y) => x >= 0 && y >= 0 && x < state.width && y < state.height;
export const aliveUnits = (state) => state.units.filter((u) => u.hp > 0);
export const unitAt = (state, x, y) => state.units.find((u) => u.hp > 0 && cellsOf(u).some((c) => c.x === x && c.y === y));
export const unitById = (state, id) => state.units.find((u) => u.id === id);
export const unitLabel = (state, u) => `${sideName(state, u.side)} ${stats(state, u).name}`;

/** 조건에 맞는 칸들 */
export function tilesWhere(state, test) {
  const out = [];
  for (let y = 0; y < state.height; y++) for (let x = 0; x < state.width; x++) if (test(x, y)) out.push({ x, y });
  return out;
}

/**
 * 행동 계획. 행동이 끝날 때까지 남는다.
 * { action: 'none' | 'move' | 'attack' | 'skill', skill: 고유 기술이 아니면 'second' | 'third' | 'push',
 *   target: {x,y}, targetId (대상 지정), dir (방향 지정·돌진의 방향),
 *   path, move: 이동의 정의, steps: 걷는 칸 수(일반형이 아니면 0), walked: 지나온 칸 수,
 *   busy: 충전 중인지, since: 정한 턴, cost: 드는 턴, at: 발동하는 턴 (걷는 중이면 다음 칸으로 가는 턴),
 *   wait: 일부러 기다리는 중, delayed: 교란탄에 늦춰졌는지, seen: 상대의 감시로 공개되었는지,
 *   spot: 대상이 여러 칸이면 노린 칸이 몇 번째인지,
 *   ticks: 되풀이하는 기술을 한 횟수, broken: 되풀이가 끊겼는지 }
 */
export const defaultPlan = () => ({ action: 'none', path: [], target: null });

export const planOf = (state, unit) => state.plans[unit.id];

export const foesNear = (state, unit, radius = 1, center = unit) =>
  aliveUnits(state).filter((v) => v.side !== unit.side && apart(center, v) <= radius);

export const alliesNear = (state, unit) => aliveUnits(state).filter((v) => v.side === unit.side && apart(unit, v) <= 1);
