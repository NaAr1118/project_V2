// 전투 상태(state)와 그것을 읽는 기본 함수. 규칙 파일이 모두 이 위에 놓입니다.
//
// state.events 는 이번에 일어난 일을 처리한 순서대로 적은 것으로, 화면 연출(src/stage/)에만 쓰고 규칙에는 쓰지 않습니다.
// 적을 때는 record 를 쓰고, 종류는 아래와 같습니다. by 는 그 일을 일으킨 캐릭터
//   mark    { name }                             처리 순서의 경계: moves → pushes → actions → after
//   move    { unitId, path, leap, dash }         lunge { unitId, path }          knock { unitId, x, y, by }
//   hit     { attackerId, victimId, damage }     miss  { attackerId, x, y }      heal  { unitId, amount, by }
//   cast    { attackerId, kind, x, y, ... }      crash { unitId, x, y, by }      skill { unitId, name, stage }
//   status  { unitId, text, by?, stage? }        synergy { unitId, text }
// 위치나 체력을 바꾸는 규칙은 반드시 사건도 적어야 합니다 (빠지면 tests/scene.test.js 가 실패)

import { hexDistance } from '../hex.js';

export const key = (x, y) => `${x},${y}`;
/** key 를 다시 칸으로 */
export const cellOf = (k) => {
  const [x, y] = k.split(',').map(Number);
  return { x, y };
};

/** 그 전투에서 쓰는 데이터. 충전 전투와 작은 턴 전투는 캐릭터의 기술이 다름 (data/cast.js, data/beat.js) */
export function battleData(data, mapId) {
  const mode = data.maps.find((m) => m.id === mapId)?.turnMode;
  const kits = data.kits[mode];
  if (!kits) return data;
  const characters = Object.fromEntries(Object.entries(data.characters).map(([id, c]) => [id, { ...c, ...kits[id] }]));
  // 시너지는 '한 턴에 모두 한 번씩 행동'을 바탕으로 하므로 작은 턴 전투에서는 쓰지 않음
  return { ...data, characters, relations: mode === 'beat' ? [] : data.relations };
}

export function createGame(allData, mapId) {
  const map = allData.maps.find((m) => m.id === mapId) ?? allData.maps[0];
  const data = battleData(allData, map.id);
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
    return { id: i, character: u.character, side: u.side, x: u.x, y: u.y, hp: c.hp, cooldown: 0, cooldown2: 0, stage: 0 };
  });

  const state = {
    data, mapId: map.id, mapName: map.name, width, height, grid, units,
    // 이 게임의 전투 구조와 지정 방식 (설정을 바꿔도 진행 중인 게임은 그대로)
    turnMode: map.turnMode ?? data.rules.turnMode ?? 'classic', aimMode: map.turnMode ? 'typed' : data.rules.aimMode ?? 'tile',
    grades: !!map.grades, // 메이저·마이너 구성의 전투인지 (둘째 기술을 씀)
    turn: 1, phase: 'plan', winner: null, log: [],
    plans: {}, // 캐릭터 id → 행동 계획
    // 실행 단계: 남은 시기들, 지금 시기, 방금 일어난 일
    ticks: [], currentTick: null, events: [],
    // 장막, 예측(그 턴), 감시 구역(턴이 지나도 유지)
    barriers: [], watches: [], zones: [],
    // 감지: 이번 턴에 공개했는지, 공개된 캐릭터, 재선택하는 쪽, 추가 행동
    detected: false, revealed: [], reselect: null, bonus: null,
    // 감시 대응을 고르는 중인지, 대응을 처리해 그 시기를 이어서 할 차례인지
    response: null, resume: false,
    // 시너지: 이번 턴의 과열 경쟁, 쌓인 승점, 이번 턴에 본보기가 된 캐릭터
    rivalries: [], scores: {}, fired: [],
  };
  resetPlans(state);
  addLog(state, `${map.name} — 1턴 계획 단계`);
  return state;
}

export const addLog = (state, text) => state.log.push(text);
/** 화면에 보여줄 사건을 적는다 (종류는 파일 머리말) */
export const record = (state, type, fields) => state.events.push({ type, ...fields });
export const sideName = (state, side) => state.data.rules.sides[side]?.name ?? side;
export const stats = (state, unit) => state.data.characters[unit.character];
export const inBounds = (state, x, y) => x >= 0 && y >= 0 && x < state.width && y < state.height;
export const aliveUnits = (state) => state.units.filter((u) => u.hp > 0);
export const unitAt = (state, x, y) => state.units.find((u) => u.hp > 0 && u.x === x && u.y === y);
export const unitById = (state, id) => state.units.find((u) => u.id === id);
export const unitLabel = (state, u) => `${sideName(state, u.side)} ${stats(state, u).name}`;

/** 조건에 맞는 칸들 */
export function tilesWhere(state, test) {
  const out = [];
  for (let y = 0; y < state.height; y++) for (let x = 0; x < state.width; x++) if (test(x, y)) out.push({ x, y });
  return out;
}
/** 실제로 고를 수 있는 가장 높은 시기 (속도, 단 rules.maxSpeed 를 넘지 않음) */
export const speedOf = (state, unit) => Math.max(1, Math.min(state.data.rules.maxSpeed ?? 9, stats(state, unit).speed));
export const maxSpeed = (state) => Math.max(...state.units.map((u) => speedOf(state, u)));

/**
 * 행동 계획: { action: 'none' | 'move' | 'attack' | 'skill' | 'charge', path, target: {x,y}, timing,
 *             skill (기술 자리를 쓰는 다른 기술: 'second' | 'push' | 'windup' | 'fire', 없으면 고유 기술),
 *             next (한 턴에 두 번 행동하는 엘리트의 두 번째 계획. again.js),
 *             boost (강화 이동), dir (방향 지정·돌진의 방향), walked (걷기 시작한 뒤 지나온 칸 수), going (걷는 중인 이동의 정의),
 *             ready (충전 전투: 이번 턴에 충전하는 행동), hold (한 턴 더 충전), release (지난 턴에 충전한 행동을 발동). cast.js
 *             busy, since, cost, wait (작은 턴 전투). beat.js
 *             watchAct (구역형 예측의 지정 행동), allyId (표적형 예측의 아군), charge (전투 시작 때 고정) }
 */
export function defaultPlan(state, unit) {
  return { action: 'none', path: [], target: null, timing: speedOf(state, unit) };
}

export function resetPlans(state) {
  state.plans = {};
  for (const u of aliveUnits(state)) state.plans[u.id] = defaultPlan(state, u);
}

/** 행동 대부분을 한 턴 충전하는 전투인지 (cast.js) */
export const isCast = (state) => state.turnMode === 'cast';
/** 작은 턴 단위로 시간이 흐르는 전투인지 (beat.js) */
export const isBeat = (state) => state.turnMode === 'beat';

/** 작은 턴 전투: 턴을 행동 시기로 바꾼 값과 그 반대. 시기는 높을수록 먼저이므로 뒤집음 */
const LAST_TURN = 10000;
export const timeOf = (turn) => LAST_TURN - turn;
export const turnOf = (timing) => LAST_TURN - timing;

export const planOf = (state, unit) => state.plans[unit.id];
export const barrierAt = (state, x, y) => (state.barriers ?? []).some((b) => b.x === x && b.y === y);

export const foesNear = (state, unit, radius = 1, center = unit) =>
  aliveUnits(state).filter((v) => v.side !== unit.side && hexDistance(center, v) <= radius);

export const alliesNear = (state, unit) => aliveUnits(state).filter((v) => v.side === unit.side && hexDistance(unit, v) <= 1);
