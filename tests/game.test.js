// 규칙 테스트: `npm test` (GitHub 에 push 하면 Actions 에서도 자동 실행)
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_DATA } from '../data/index.js';
import {
  createGame, key, planMove, planAttack, setTiming, startBattle, runNextTick, planOf, unitAt,
  reachableTiles, stats,
} from '../src/game.js';
import { hexDistance, hexNeighbors } from '../src/hex.js';
import { planSide } from '../src/ai.js';

const fresh = (id = 'skirmish') => createGame(GAME_DATA, id);
const runAll = (g) => { startBattle(g); while (g.phase === 'execute') runNextTick(g); };

test('모든 맵이 오류 없이 로드된다', () => {
  for (const m of GAME_DATA.maps) {
    const g = createGame(GAME_DATA, m.id);
    const spots = new Set();
    for (const u of g.units) {
      assert.ok(u.x < g.width && u.y < g.height, `${m.id}: 캐릭터가 맵 밖`);
      spots.add(key(u.x, u.y));
    }
    assert.equal(spots.size, g.units.length, `${m.id}: 같은 칸에 캐릭터 두 명`);
  }
});

test('모든 캐릭터 데이터에 필수 값이 있다', () => {
  for (const [id, c] of Object.entries(GAME_DATA.characters)) {
    for (const f of ['hp', 'speed', 'damage']) assert.ok(c[f] > 0, `${id}.${f}`);
    assert.ok(c.range[0] <= c.range[1], `${id}.range`);
  }
});

test('헥스 이웃은 6개이고 모두 거리 1', () => {
  for (const [x, y] of [[3, 2], [3, 3]]) {
    const ns = hexNeighbors(x, y);
    assert.equal(ns.length, 6);
    for (const n of ns) assert.equal(hexDistance({ x, y }, n), 1);
  }
});

test('행동 시기는 1 ~ 속도 사이로 제한된다', () => {
  const g = fresh();
  const u = g.units[0];
  setTiming(g, u, 99);
  assert.equal(planOf(g, u).timing, stats(g, u).speed);
  setTiming(g, u, -3);
  assert.equal(planOf(g, u).timing, 1);
});

test('이동은 인접 1칸만 가능', () => {
  const g = fresh();
  const u = g.units[0];
  for (const k of reachableTiles(g, u).keys()) {
    const [x, y] = k.split(',').map(Number);
    assert.ok(hexDistance(u, { x, y }) <= GAME_DATA.rules.moveRange);
  }
  assert.equal(planMove(g, u, u.x + 2, u.y), false);
});

test('높은 시기가 먼저: 빠른 이동이 늦은 공격을 피한다', () => {
  const g = fresh();
  const a = g.units[0]; const b = g.units.find((u) => u.side === 'enemy');
  b.x = 2; b.y = 1; a.x = 1; a.y = 1;
  planAttack(g, b, a.x, a.y); setTiming(g, b, 1);
  planMove(g, a, 0, 1); setTiming(g, a, 3);
  const hp = a.hp;
  runAll(g);
  assert.equal(a.hp, hp, '먼저 피했으므로 피해 없음');
});

test('같은 시기의 공격은 동시에 처리된다 (서로 쓰러뜨릴 수 있음)', () => {
  const g = fresh();
  const a = g.units[0]; const b = g.units.find((u) => u.side === 'enemy');
  a.x = 1; a.y = 1; b.x = 2; b.y = 1; a.hp = 1; b.hp = 1;
  planAttack(g, a, b.x, b.y); setTiming(g, a, 3);
  planAttack(g, b, a.x, a.y); setTiming(g, b, 3);
  runAll(g);
  assert.equal(a.hp, 0);
  assert.equal(b.hp, 0);
});

test('같은 칸으로 동시에 이동하면 둘 다 멈춘다', () => {
  const g = fresh();
  const a = g.units[0]; const b = g.units.find((u) => u.side === 'enemy');
  a.x = 2; a.y = 2; b.x = 4; b.y = 2;
  planMove(g, a, 3, 2); setTiming(g, a, 2);
  planMove(g, b, 3, 2); setTiming(g, b, 2);
  runAll(g);
  assert.ok(!unitAt(g, 3, 2));
});

test('AI끼리 붙여도 게임이 끝난다', () => {
  for (const m of GAME_DATA.maps) {
    const g = createGame(GAME_DATA, m.id);
    let guard = 0;
    while (!g.winner && guard++ < 200) {
      planSide(g, 'player');
      planSide(g, 'enemy');
      runAll(g);
    }
    assert.ok(g.winner, `${m.id}: 승부가 나지 않음`);
  }
});

// ---------- 장치 ----------
import { planDevice, deviceReady } from '../src/game.js';

const byChar = (g, c) => g.units.find((u) => u.character === c);
const enemies = (g) => g.units.filter((u) => u.side === 'enemy');

test('과열 사격: 목표와 주변 적에게 피해', () => {
  const g = fresh();
  const s = byChar(g, 'sweeper');
  const [e1, e2] = enemies(g);
  s.x = 1; s.y = 2; e1.x = 3; e1.y = 2; e2.x = 4; e2.y = 2;
  const h1 = e1.hp; const h2 = e2.hp;
  assert.ok(planDevice(g, s, 3, 2));
  runAll(g);
  assert.ok(e1.hp < h1 && e2.hp < h2);
  assert.equal(deviceReady(g, s), false, '재충전 중');
});

test('교란탄: 아직 행동 전인 적의 시기를 늦춘다', () => {
  const g = fresh();
  const d = byChar(g, 'disruptor');
  const e = enemies(g)[0];
  d.x = 2; d.y = 2; e.x = 4; e.y = 2;
  planDevice(g, d, 4, 2); setTiming(g, d, 7);
  planAttack(g, e, 3, 2); setTiming(g, e, 3); // 시기 3 → -1 이므로 취소
  runAll(g);
  assert.ok(g.log.some((l) => l.includes('취소')));
});

test('교란탄: 4 늦춘 시기가 1 이상이면 그 시기에 행동', () => {
  const g = fresh();
  const d = byChar(g, 'disruptor');
  const e = byChar(g, 'hound'); // 속도 6
  e.x = 4; e.y = 2; d.x = 2; d.y = 2;
  planDevice(g, d, 4, 2); setTiming(g, d, 7);
  planMove(g, e, 5, 2); setTiming(g, e, 5);
  startBattle(g);
  runNextTick(g); // 시기 7: 교란탄
  assert.equal(planOf(g, e).timing, 1);
  while (g.phase === 'execute') runNextTick(g);
  assert.equal(e.x, 5, '시기 1에 결국 이동');
});

test('현장 수리: 아군 체력 회복 (최대치 넘지 않음)', () => {
  const g = fresh();
  const m = byChar(g, 'mender');
  const ally = byChar(g, 'sweeper');
  m.x = 2; m.y = 2; ally.x = 3; ally.y = 2; ally.hp = 2;
  assert.ok(planDevice(g, m, 3, 2));
  runAll(g);
  assert.equal(ally.hp, 7);
});

/** 캐릭터 데이터 일부를 바꾼 새 게임 (원본 데이터는 그대로) */
function withChars(patch, id = 'skirmish') {
  const chars = JSON.parse(JSON.stringify(GAME_DATA.characters));
  for (const [c, v] of Object.entries(patch)) Object.assign(chars[c], v);
  return createGame({ ...GAME_DATA, characters: chars }, id);
}

test('증기 장막(barrier 장치): 그 칸으로 이동할 수 없고 다음 턴 끝에 사라짐', () => {
  const g = withChars({ watcher: { device: { name: '증기 장막', kind: 'barrier', range: [1, 4], duration: 1, cooldown: 1 } } });
  const w = byChar(g, 'watcher');
  const e = enemies(g)[0];
  w.x = 0; w.y = 2; e.x = 4; e.y = 2;
  planDevice(g, w, 3, 2); setTiming(g, w, 5);
  planMove(g, e, 3, 2); setTiming(g, e, 1);
  runAll(g);
  assert.equal(e.x, 4, '장막에 막혀 이동 실패');
  assert.equal(reachableTiles(g, e).has('3,2'), false);
  runAll(g); // 2턴
  assert.equal(g.barriers.length, 0);
});

// ---------- 속도 · 충전 공격 ----------
import { chargeOf, computeDamage, speedOf } from '../src/game.js';

test('모든 캐릭터 속도는 1~9', () => {
  for (const [id, c] of Object.entries(GAME_DATA.characters)) assert.ok(c.speed >= 1 && c.speed <= 9, id);
});

test('속도가 9를 넘어도 행동 시기는 9까지', () => {
  const g = withChars({ sweeper: { speed: 12 } });
  const s = byChar(g, 'sweeper');
  assert.equal(speedOf(g, s), 9);
  setTiming(g, s, 12);
  assert.equal(planOf(g, s).timing, 9);
});

test('충전 공격: 시기를 낮출수록 피해 증가, 최대 단계까지', () => {
  const g = fresh();
  const s = byChar(g, 'sweeper'); // 속도 4
  const e = enemies(g)[0];
  s.x = 2; s.y = 2; e.x = 3; e.y = 2;
  planAttack(g, s, 3, 2);
  const base = computeDamage(g, s, e);
  assert.equal(chargeOf(g, s), 0);
  setTiming(g, s, 2);
  assert.equal(chargeOf(g, s), 2);
  assert.equal(computeDamage(g, s, e), base + 2 * GAME_DATA.rules.charge.perStage);
  setTiming(g, s, 1);
  assert.equal(chargeOf(g, s), Math.min(3, GAME_DATA.rules.charge.maxStage));
});

test('충전 공격: 실제 피해에 반영되고 장치에는 적용되지 않음', () => {
  const g = fresh();
  const s = byChar(g, 'sweeper');
  const e = enemies(g)[0];
  s.x = 2; s.y = 2; e.x = 3; e.y = 2; e.hp = 50;
  planAttack(g, s, 3, 2); setTiming(g, s, 1);
  const expect = computeDamage(g, s, e);
  runAll(g);
  assert.equal(50 - e.hp, expect);
  assert.ok(expect > computeDamage(g, s, e, 0));
  planDevice(g, s, 3, 2); setTiming(g, s, 1);
  assert.equal(chargeOf(g, s), 0);
});

test('충전 단계는 계획 시점 기준: 교란탄으로 미뤄져도 늘지 않음', () => {
  // 적(경비대)이 와해꾼의 교란탄을 쓰는 상황을 만들어 플레이어 공격을 미룸
  const g = fresh();
  const s = byChar(g, 'sweeper'); // 속도 4
  const e = enemies(g)[0];
  s.x = 2; s.y = 2; e.x = 3; e.y = 2;
  e.character = 'disruptor'; e.hp = 50;
  planOf(g, e).timing = 7;
  planDevice(g, e, 2, 2);
  planAttack(g, s, 3, 2); setTiming(g, s, 4); // 충전 0
  // 시기 4 → 0 이면 취소되므로 power 를 1로 낮춤
  g.data = { ...g.data, characters: { ...g.data.characters, disruptor: { ...g.data.characters.disruptor, device: { ...g.data.characters.disruptor.device, power: 1 } } } };
  startBattle(g);
  runNextTick(g);
  assert.equal(planOf(g, s).timing, 3);
  assert.equal(chargeOf(g, s), 0, '미뤄졌지만 충전은 그대로');
});

// ---------- 주시자의 예측 ----------
const watchDev = (mode, extra = {}) => ({ watcher: { device: { name: '예측', kind: 'watch', mode, range: [0, 4], radius: 1, cooldown: 0, ...extra } } });

test('구역형(진입): 구역으로 들어오려던 적 전원이 이동 정지', () => {
  const g = fresh();
  const w = byChar(g, 'watcher');
  const [e1, e2] = enemies(g);
  w.x = 1; w.y = 3; e1.x = 5; e1.y = 2; e2.x = 5; e2.y = 4;
  assert.ok(planDevice(g, w, 3, 3, { watchAct: 'move' })); setTiming(g, w, 5);
  planMove(g, e1, 4, 2); setTiming(g, e1, 2); // (4,2)는 (3,3) 이웃
  planMove(g, e2, 4, 3); setTiming(g, e2, 3); // (4,3)도 구역
  runAll(g);
  assert.deepEqual([e1.x, e1.y, e2.x, e2.y], [5, 2, 5, 4]);
});

test('구역형: 다른 행동이나 구역 밖은 걸리지 않음', () => {
  const g = fresh();
  const w = byChar(g, 'watcher');
  const e = enemies(g)[0];
  w.x = 1; w.y = 3; e.x = 6; e.y = 2;
  assert.ok(planDevice(g, w, 3, 3, { watchAct: 'attack' })); setTiming(g, w, 5);
  planMove(g, e, 5, 2); setTiming(g, e, 2);
  runAll(g);
  assert.equal(e.x, 5);
});

test('주시는 주시자의 시기부터 켜짐: 그보다 먼저 행동한 적은 걸리지 않음', () => {
  const g = fresh();
  const w = byChar(g, 'watcher');
  const e = enemies(g)[0];
  w.x = 1; w.y = 3; e.x = 5; e.y = 2;
  assert.ok(planDevice(g, w, 3, 3, { watchAct: 'move' })); setTiming(g, w, 1);
  planMove(g, e, 4, 2); setTiming(g, e, 3);
  runAll(g);
  assert.equal(e.x, 4);
});

test('구역형(공격): 구역 안에서 공격한 적에게 주시자가 반격', () => {
  const g = fresh();
  const w = byChar(g, 'watcher');
  const m = byChar(g, 'mender');
  const e = enemies(g)[0];
  w.x = 1; w.y = 2; m.x = 3; m.y = 2; e.x = 4; e.y = 2; e.hp = 50;
  assert.ok(planDevice(g, w, 4, 2, { watchAct: 'attack' })); setTiming(g, w, 5);
  planAttack(g, e, 3, 2); setTiming(g, e, 2);
  runAll(g);
  assert.equal(50 - e.hp, computeDamage(g, w, e, 0));
  assert.ok(m.hp < stats(g, m).hp, '공격 자체는 들어감');
});

test('시기형: 주시자와 같은 시기에 행동한 적은 대가, 다른 시기는 무사', () => {
  const g = withChars(watchDev('timing'));
  const w = byChar(g, 'watcher');
  const [e1, e2] = enemies(g);
  w.x = 0; w.y = 0; e1.x = 5; e1.y = 2; e2.x = 5; e2.y = 4;
  assert.ok(planDevice(g, w, 0, 0)); setTiming(g, w, 2);
  planMove(g, e1, 4, 2); setTiming(g, e1, 2);
  planMove(g, e2, 4, 4); setTiming(g, e2, 1);
  runAll(g);
  assert.equal(e1.x, 5, '시기 2 → 정지');
  assert.equal(e2.x, 4, '시기 1 → 통과');
});

test('표적형: 지정 아군을 노린 공격은 공격자에게 반사', () => {
  const g = withChars(watchDev('target'));
  const w = byChar(g, 'watcher');
  const m = byChar(g, 'mender');
  const e = enemies(g)[0];
  w.x = 1; w.y = 2; m.x = 3; m.y = 2; e.x = 4; e.y = 2; e.hp = 50;
  assert.equal(planDevice(g, w, 4, 4), false, '빈 칸은 지정 불가');
  assert.ok(planDevice(g, w, 3, 2)); setTiming(g, w, 5);
  planAttack(g, e, 3, 2); setTiming(g, e, 1);
  const mhp = m.hp;
  runAll(g);
  assert.equal(m.hp, mhp);
  assert.ok(e.hp < 50);
});

test('노출: 이번 턴 받는 피해 증가, 턴이 끝나면 풀림', () => {
  const g = withChars(watchDev('timing', { penalty: { move: 'expose' } }));
  const w = byChar(g, 'watcher');
  const s = byChar(g, 'sweeper');
  const e = enemies(g)[0];
  w.x = 0; w.y = 0; s.x = 2; s.y = 2; e.x = 4; e.y = 2; e.hp = 50;
  planDevice(g, w, 0, 0); setTiming(g, w, 3);
  planMove(g, e, 3, 2); setTiming(g, e, 3);
  planAttack(g, s, 3, 2); setTiming(g, s, 1);
  const normal = computeDamage(g, s, e);
  runAll(g);
  assert.equal(50 - e.hp, normal + GAME_DATA.rules.watch.exposeBonus);
  assert.equal(e.exposed, false);
});
