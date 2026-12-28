// 충전 전투(turnMode 'cast')의 규칙: 충전 → 발동, 더 충전, 충전을 잃는 경우, 감시 구역의 공개, 적의 계획
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_DATA } from '../data/index.js';
import { hexDistance } from '../src/hex.js';
import {
  canCharge, clearPlan, createGame, isSeen, moveTiles, planAttack, planHold, planMove, planOf, planRelease, planSide, planSkill, runNextTick, setTiming, startBattle, stats,
} from '../src/rules/index.js';

GAME_DATA.relations = [];

const field = (id = 'cast8') => {
  const g = createGame(GAME_DATA, id);
  g.units.forEach((u, i) => { u.x = u.side === 'player' ? 0 : g.width - 1; u.y = u.side === 'player' ? i : i - g.units.filter((v) => v.side === 'player').length; });
  return { g, put: (c, x, y) => Object.assign(g.units.find((u) => u.character === c), { x, y }) };
};
const turn = (g) => { startBattle(g); while (g.phase === 'execute') runNextTick(g); };
const lost = (g, u) => stats(g, u).hp - u.hp;

test('기존 전투의 캐릭터 기술은 그대로이고, 충전 전투에서만 바뀐다', () => {
  assert.equal(stats(createGame(GAME_DATA, 'field'), { character: 'sweeper' }).damage, GAME_DATA.characters.sweeper.damage);
  assert.equal(stats(createGame(GAME_DATA, 'cast4'), { character: 'sweeper' }).damage, GAME_DATA.kits.cast.sweeper.damage);
});

test('행동 대부분이 충전형이고, 이동을 바로 하는 아군은 둘뿐이다. 적은 모두 충전형', () => {
  const g = createGame(GAME_DATA, 'cast8');
  const defs = (side) => g.units.filter((u) => u.side === side).map((u) => stats(g, u));
  const all = (c) => [c.move, !c.noAttack && (c.attack ?? {}), c.skill, c.second, c.push].filter(Boolean);
  const mine = defs('player');
  assert.deepEqual(mine.filter((c) => c.move.instant).map((c) => c.role), ['와해꾼', '와해꾼']);
  const acts = mine.flatMap(all);
  assert.ok(acts.filter((a) => !a.instant).length > acts.length * 0.6);
  assert.ok(defs('enemy').flatMap(all).every((a) => !a.instant));
});

test('고른 턴에는 충전만 하고, 다음 턴에 정해 둔 칸으로 저절로 발동한다', () => {
  const { g, put } = field();
  const s = put('sweeper', 4, 5);
  const e = put('colossus', 7, 5);
  assert.ok(planSkill(g, s, 7, 5));
  turn(g);
  assert.equal(lost(g, e), 0);
  assert.ok(s.prep && planOf(g, s).release);
  e.x = 10; // 비키면 빗나감: 칸이 고정됨
  turn(g);
  assert.equal(lost(g, e), 0);
  assert.equal(s.prep, null);
});

test('충전형 이동은 다음 턴에 한 번에 멀리 가고, 와해꾼은 바로 이동한다', () => {
  const { g, put } = field();
  const r = put('riveter', 3, 5);
  const p = put('disruptor', 3, 7);
  assert.ok(planMove(g, r, 7, 5));
  assert.ok(planMove(g, p, 5, 7));
  turn(g);
  assert.deepEqual([r.x, p.x], [3, 5]);
  turn(g);
  assert.equal(r.x, 7);
});

test('한 턴 더 충전하면 다른 기술로 바뀌고, 발동하면 충전이 비워진다', () => {
  const { g, put } = field();
  const s = put('sweeper', 4, 5);
  const e = put('colossus', 7, 5);
  planSkill(g, s, 7, 5);
  turn(g);
  assert.ok(planHold(g, s));
  turn(g);
  assert.equal(lost(g, e), 0);
  turn(g);
  assert.equal(lost(g, e), 14);
  assert.deepEqual([s.prep, s.stage], [null, 0]);
});

test('충전한 뒤 밀려나면 충전을 잃고, 아군이 비켜 준 것이면 잃지 않는다', () => {
  const { g, put } = field();
  const e = put('guard', 6, 5);
  const m = put('mender', 5, 5);
  const b = put('breaker', 6, 4);
  planAttack(g, e, 5, 5);
  turn(g);
  assert.ok(e.prep);
  assert.ok(planSkill(g, b, 6, 5)); // 시기 6, 경비병은 3 이하
  turn(g);
  assert.equal(e.prep, null);
  assert.equal(lost(g, m), 0);

  const two = field();
  const a = two.put('sweeper', 5, 5);
  const p = two.put('disruptor', 4, 5);
  planSkill(two.g, a, 8, 5);
  turn(two.g);
  assert.ok(planSkill(two.g, p, 5, 5, { skill: 'push' }));
  assert.ok(planHold(two.g, a));
  turn(two.g);
  assert.equal(a.x, 6);
  assert.ok(a.prep);
});

test('충전을 시작하기 전에 밀려난 것은 충전을 막지 않고, 교란탄에 밀리면 다음 턴에 발동한다', () => {
  const { g, put } = field();
  const e = put('guard', 6, 5);
  const b = put('breaker', 5, 5);
  planAttack(g, e, 5, 5);
  planSkill(g, b, 6, 5);
  turn(g);
  assert.ok(e.prep);
  const p = put('disruptor', 5, 7);
  assert.ok(planSkill(g, p, e.x, e.y));
  turn(g);
  assert.ok(e.prep && planOf(g, e).release, '충전은 남음');
  assert.equal(lost(g, b), 0);
});

test('다른 행동을 하면 충전을 버리고, 되돌리면 그대로 발동한다', () => {
  const { g, put } = field();
  const s = put('sweeper', 4, 5);
  planSkill(g, s, 7, 5);
  turn(g);
  assert.ok(planAttack(g, s, 5, 5));
  assert.equal(planOf(g, s).action, 'charge');
  assert.ok(planRelease(g, s));
  assert.equal(planOf(g, s).action, 'skill');
  planAttack(g, s, 5, 5);
  turn(g);
  assert.equal(s.prep.action, 'attack');
});

test('감시 구역 안의 충전한 적은 드러나고, 드러난 행동은 바꿀 수 없다', () => {
  const { g, put } = field();
  const e = put('guard', 6, 5);
  const o = put('oracle', 1, 5);
  const m = put('mender', 5, 5);
  planAttack(g, e, 5, 5);
  assert.ok(planSkill(g, o, 6, 5));
  turn(g);
  assert.ok(isSeen(g, e));
  assert.equal(planAttack(g, e, 7, 5), false);
  assert.equal(setTiming(g, e, 1), false);
  const shown = JSON.stringify(planOf(g, e));
  planSide(g, 'enemy');
  assert.equal(JSON.stringify(planOf(g, e)), shown);
  planMove(g, o, 1, 7); // 감시는 다른 행동을 해도 유지
  turn(g);
  assert.equal(g.zones.length, 1);
  assert.equal(lost(g, m), 6);
});

test('엘리트는 발동한 턴에 다시 충전하고, 적끼리의 자동 대전이 끝까지 간다', () => {
  for (const id of ['cast4', 'cast8']) {
    const g = createGame(GAME_DATA, id);
    let again = 0;
    while (!g.winner) {
      for (const side of ['player', 'enemy']) planSide(g, side);
      const firing = g.units.filter((u) => u.hp > 0 && stats(g, u).again && planOf(g, u).release);
      turn(g);
      again += firing.filter((u) => u.prep).length;
    }
    if (id === 'cast8') assert.ok(again > 0);
  }
});

test('시기를 늦춰도 피해가 늘지 않는다 (다른 충전 방식은 섞지 않음)', () => {
  const g = createGame(GAME_DATA, 'cast4');
  assert.ok(g.units.every((u) => !canCharge(g, u)));
});

/** 감시 구역 안의 경비병이 수선인을 노리고 발동하기 직전에 멈춘 전투. setup 은 그 턴의 계획을 정함 */
function ambush(setup) {
  const { g, put } = field();
  const e = put('guard', 6, 5);
  const o = put('oracle', 1, 5);
  const m = put('mender', 5, 5);
  planAttack(g, e, 5, 5);
  planSkill(g, o, 6, 5);
  setup?.first?.(g, m, put);
  turn(g);
  setup?.second?.(g, m, put);
  startBattle(g);
  while (g.phase === 'execute' && !g.response) runNextTick(g);
  return { g, e, o, m, put };
}
/** 창이 지나가는 길(5번 줄) 밖의 피할 칸 */
const aside = (g, u) => moveTiles(g, u).find((c) => c.y !== 5);
const finish = (g) => { while (g.phase === 'execute') runNextTick(g); };

test('감시 대응: 노려진 아군은 바로 1칸 피하고, 충전과 남은 행동을 모두 잃는다', () => {
  const { g, m } = ambush({ first: (s, u) => assert.ok(planAttack(s, u, u.x, u.y)), second: (s, u) => setTiming(s, u, 1) });
  assert.ok(g.response.plans[m.id]);
  assert.ok(m.prep);
  assert.equal(planAttack(g, m, m.x, m.y), false);
  assert.equal(planRelease(g, m), false);
  assert.equal(planHold(g, m), false);
  assert.ok(moveTiles(g, m).every((c) => hexDistance(c, m) === 1 && !g.units.some((u) => u.hp > 0 && u.x === c.x && u.y === c.y)));
  const to = aside(g, m);
  assert.ok(planMove(g, m, to.x, to.y));
  finish(g);
  assert.deepEqual([m.x, m.y], [to.x, to.y]);
  assert.equal(m.prep, null);
  assert.equal(lost(g, m), 0);
  assert.notEqual(planOf(g, m).release, true);
});

test('감시 대응: 피하지 않거나 고른 것을 되돌리면 충전한 행동을 그대로 발동한다', () => {
  const { g, e, m } = ambush({ first: (s, u) => planAttack(s, u, u.x, u.y), second: (s, u) => setTiming(s, u, 1) });
  assert.ok(planMove(g, m, 4, 5));
  assert.ok(clearPlan(g, m));
  assert.equal(planOf(g, m).release, true);
  finish(g);
  assert.deepEqual([m.x, m.y], [5, 5]);
  assert.ok(lost(g, m) > 0);
  assert.ok(lost(g, e) > 0);
});

test('감시 대응: 이번 턴에 막 충전을 마친 아군도 그 충전을 내놓고 피할 수 있다', () => {
  const { g, e, m } = ambush({ second: (s, u) => { planAttack(s, u, u.x, u.y); planOf(s, s.units.find((v) => v.character === 'guard')).timing = 1; } });
  assert.ok(m.prep && g.response.plans[m.id]);
  const to = aside(g, m);
  assert.ok(planMove(g, m, to.x, to.y));
  finish(g);
  assert.equal(m.prep, null);
  assert.equal(lost(g, m) + lost(g, e), 0);
});

test('감시 대응: 내놓을 것이 없는 아군과 구역 밖의 적에게는 열리지 않는다', () => {
  assert.equal(ambush().g.response, null);
  const away = ambush({ first: (s, u, put) => { planAttack(s, u, u.x, u.y); s.units.find((v) => v.character === 'oracle').x = 0; planSkill(s, s.units.find((v) => v.character === 'oracle'), 0, 5); } });
  assert.equal(away.g.response, null);
  assert.ok(lost(away.g, away.m) > 0);
});
