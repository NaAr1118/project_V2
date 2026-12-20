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
