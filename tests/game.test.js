// 규칙 테스트: `node --test` 로 실행 (GitHub Actions 에서도 자동 실행)
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_DATA } from '../data/index.js';
import {
  createGame, reachableTiles, computeDamage, attack, endTurn, moveUnit, key, aliveUnits,
} from '../src/game.js';
import { aiStep } from '../src/ai.js';

test('모든 맵이 오류 없이 로드된다', () => {
  for (const m of GAME_DATA.maps) {
    const g = createGame(GAME_DATA, m.id);
    for (const u of g.units) {
      assert.ok(u.x < g.width && u.y < g.height, `${m.id}: 유닛이 맵 밖에 있음`);
      assert.notEqual(g.grid[u.y][u.x], 'water', `${m.id}: 유닛이 물 위에 있음`);
    }
    const spots = new Set(g.units.map((u) => key(u.x, u.y)));
    assert.equal(spots.size, g.units.length, `${m.id}: 같은 칸에 유닛 두 개`);
  }
});

test('이동은 이동력과 지형 비용을 따른다', () => {
  const g = createGame(GAME_DATA, 'skirmish');
  const soldier = g.units.find((u) => u.type === 'soldier' && u.side === 'player');
  const tiles = reachableTiles(g, soldier);
  for (const cost of tiles.values()) assert.ok(cost <= GAME_DATA.units.soldier.move);
  assert.ok(tiles.has(key(soldier.x, soldier.y)));
});

test('피해는 최소 피해 이상이다', () => {
  const g = createGame(GAME_DATA, 'skirmish');
  const [a, b] = [g.units[0], g.units[3]];
  assert.ok(computeDamage(g, a, b) >= GAME_DATA.rules.minDamage);
});

test('창병은 기병에게 추가 피해를 준다', () => {
  const g = createGame(GAME_DATA, 'skirmish');
  const spear = g.units.find((u) => u.type === 'spear');
  const cav = g.units.find((u) => u.type === 'cavalry');
  const soldier = g.units.find((u) => u.type === 'soldier' && u.side === 'player');
  assert.ok(computeDamage(g, spear, cav) > computeDamage(g, spear, soldier));
});

test('공격과 반격', () => {
  const g = createGame(GAME_DATA, 'skirmish');
  const cav = g.units.find((u) => u.type === 'cavalry');
  const enemy = g.units.find((u) => u.type === 'soldier' && u.side === 'enemy');
  cav.x = enemy.x - 1; cav.y = enemy.y;
  const res = attack(g, cav, enemy);
  assert.ok(res.damage > 0);
  assert.ok(cav.acted);
});

test('턴 종료 시 진영이 바뀌고 한 바퀴 돌면 턴이 오른다', () => {
  const g = createGame(GAME_DATA, 'skirmish');
  endTurn(g);
  assert.equal(g.currentSide, 'enemy');
  endTurn(g);
  assert.equal(g.currentSide, 'player');
  assert.equal(g.turn, 2);
});

test('AI끼리 붙여도 게임이 끝난다', () => {
  for (const m of GAME_DATA.maps) {
    const g = createGame(GAME_DATA, m.id);
    let guard = 0;
    while (!g.winner && guard++ < 10000) {
      if (!aiStep(g)) endTurn(g);
    }
    assert.ok(g.winner, `${m.id}: 승부가 나지 않음`);
  }
});

test('이동 불가 칸으로는 못 간다', () => {
  const g = createGame(GAME_DATA, 'river-crossing');
  const u = g.units[0];
  assert.equal(moveUnit(g, u, 8, 0), false); // 물
  assert.ok(aliveUnits(g).length > 0);
});
