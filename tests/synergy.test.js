// 관계와 시너지 규칙 (data/synergies.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_DATA } from '../data/index.js';
import {
  createGame, planMove, planAttack, planDevice, planCharge, setTiming, startBattle, runNextTick, planOf, unitById,
  rivalPairs, rivalScore, sharedTargets, plannedFx, actualTiming, topTiming, computeDamage, clearPlan,
} from '../src/rules/index.js';

const finish = (g) => { while (g.phase === 'execute') runNextTick(g); };
const runAll = (g) => { startBattle(g); finish(g); };

/** 라이벌(청소부 3,2 · 와해꾼 4,1 근처)과 경비병 하나가 맞붙은 자리. 다른 캐릭터는 멀리 */
function arena() {
  const g = createGame(GAME_DATA, 'field');
  const by = (c) => g.units.find((u) => u.character === c);
  const put = (u, x, y) => Object.assign(u, { x, y });
  const s = put(by('sweeper'), 3, 2);
  const d = put(by('disruptor'), 5, 2);
  const m = put(by('mender'), 0, 6);
  const w = put(by('watcher'), 0, 0);
  const foes = g.units.filter((u) => u.side === 'enemy');
  foes.forEach((u, i) => put(u, 11, i));
  const e = put(by('guard'), 4, 2);
  e.hp = 50;
  return { g, s, d, m, w, e, golem: by('golem'), hound: by('hound') };
}
const score = (g, u) => rivalScore(g, rivalPairs(g)[0], u);

test('과열 경쟁: 같은 적을 노리면 고를 수 있는 최대 속도가 늘고, 고른 시기는 그대로', () => {
  const { g, s, d, e } = arena();
  assert.ok(planAttack(g, s, 4, 2)); setTiming(g, s, 2);
  assert.deepEqual(plannedFx(g, s), { speed: 0, damage: 0 }, '혼자 노리면 발생하지 않음');
  assert.ok(planAttack(g, d, 4, 2));
  assert.deepEqual(sharedTargets(g, rivalPairs(g)[0]), [e]);
  assert.deepEqual([topTiming(g, s), topTiming(g, d)], [5, 8]);
  assert.deepEqual([actualTiming(g, s), actualTiming(g, d)], [2, 7], '고른 시기는 옮겨지지 않음');
  setTiming(g, d, 9);
  const base = computeDamage(g, s, e) + computeDamage(g, d, e);
  startBattle(g);
  assert.deepEqual([planOf(g, s).timing, planOf(g, d).timing], [2, 8], '늘어난 최대값까지 고를 수 있음');
  finish(g);
  assert.equal(50 - e.hp, base - 2);
  assert.equal(s.fx, null, '효과는 이번 턴만');
});

test('과열 경쟁: 먼저 행동해 처치하면 승점 1, 다음 경쟁에서 앞선 쪽은 시기 -1, 피해 +1', () => {
  const { g, s, d, e, golem } = arena();
  e.hp = 1;
  planAttack(g, s, 4, 2); planAttack(g, d, 4, 2);
  runAll(g);
  assert.equal(e.hp, 0);
  assert.deepEqual([score(g, d), score(g, s)], [1, 0]);
  Object.assign(golem, { x: 4, y: 2, hp: 50 });
  planAttack(g, s, 4, 2); planAttack(g, d, 4, 2);
  assert.deepEqual(plannedFx(g, d), { speed: -1, damage: 1 });
  assert.deepEqual(plannedFx(g, s), { speed: 1, damage: -1 });
  assert.deepEqual([topTiming(g, d), topTiming(g, s)], [6, 5]);
  assert.equal(actualTiming(g, d), 6, '최대값보다 높게 고른 시기는 최대값으로');
  startBattle(g);
  assert.deepEqual([planOf(g, d).timing, planOf(g, s).timing], [6, 4]);
});

test('과열 경쟁: 나중에 행동했거나 동시에 처치하면 승점 없음', () => {
  const late = arena();
  late.e.hp = 2; // 핀치의 피해 3 - 방어 1 - 경쟁 1 = 1
  planAttack(late.g, late.s, 4, 2); planAttack(late.g, late.d, 4, 2);
  runAll(late.g);
  assert.equal(late.e.hp, 0);
  assert.deepEqual([score(late.g, late.s), score(late.g, late.d)], [0, 0]);
  const same = arena();
  same.e.hp = 1;
  planAttack(same.g, same.s, 4, 2); planAttack(same.g, same.d, 4, 2); setTiming(same.g, same.d, 4);
  runAll(same.g);
  assert.deepEqual([score(same.g, same.s), score(same.g, same.d)], [0, 0]);
});

test('과열 경쟁: 대상은 효과 적용 범위로 본다 (범위 장치의 주변 칸 포함)', () => {
  const { g, s, d, e, golem } = arena();
  Object.assign(golem, { x: 5, y: 3 });
  assert.ok(planDevice(g, s, 4, 2));
  assert.ok(planAttack(g, d, golem.x, golem.y));
  const near = sharedTargets(g, rivalPairs(g)[0]);
  assert.equal(near.includes(golem), false, '(5,3)은 (4,2)의 옆 칸이 아님');
  Object.assign(golem, { x: 4, y: 3 });
  clearPlan(g, d);
  assert.ok(planAttack(g, d, 4, 3));
  assert.deepEqual(sharedTargets(g, rivalPairs(g)[0]), [golem]);
  assert.ok(e.hp > 0);
});

test('과열 경쟁: 대상을 바꿔 풀리면 최대 속도도 돌아오고, 다시 걸리면 고른 시기가 살아남', () => {
  const { g, s, d } = arena();
  planAttack(g, s, 4, 2); planAttack(g, d, 4, 2);
  setTiming(g, d, 8);
  assert.equal(actualTiming(g, d), 8);
  clearPlan(g, s);
  assert.deepEqual([topTiming(g, d), actualTiming(g, d)], [7, 7]);
  planAttack(g, s, 4, 2);
  assert.equal(actualTiming(g, d), 8);
  clearPlan(g, s);
  startBattle(g);
  assert.equal(planOf(g, d).timing, 7, '풀린 채 시작하면 원래 최대 속도로');
});

test('과열 경쟁: 최대 속도는 1 아래로 내려가지 않는다', () => {
  const { g, s, d } = arena();
  g.data = structuredClone(g.data);
  g.data.characters.sweeper.speed = 1;
  g.scores[rivalPairs(g)[0].key] = { [s.id]: 1 };
  planAttack(g, s, 4, 2); planAttack(g, d, 4, 2);
  assert.equal(topTiming(g, s), 1);
});

test('본보기: 혼자 행동하면 충전 1단계 높은 행동이 되고, 동경하는 캐릭터는 이후 피해 +1', () => {
  const { g, d, m, e } = arena();
  Object.assign(m, { x: 3, y: 2 });
  g.units.find((u) => u.character === 'sweeper').x = 0;
  assert.ok(planAttack(g, m, 4, 2)); setTiming(g, m, 3);
  planAttack(g, d, 4, 2); setTiming(g, d, 1);
  const solo = computeDamage(g, m, e) + GAME_DATA.characters.mender.attackForms[0].plus;
  const after = computeDamage(g, d, e) + 1;
  runAll(g);
  assert.equal(50 - e.hp, solo + after);
  assert.equal(m.stage, 0);
});

test('본보기: 최대로 충전했어도 한 단계 더 높게 처리', () => {
  const { g, m, e, s } = arena();
  Object.assign(m, { x: 3, y: 2, stage: 2 }); s.x = 0;
  assert.ok(planAttack(g, m, 3, 2), '충전하면 주변에 쓰는 기술');
  runAll(g);
  assert.equal(50 - e.hp, 3 + 4 + GAME_DATA.rules.chargeAction.overflow - 1);
  assert.equal(m.stage, 0, '쌓은 단계는 평소처럼 사라짐');
});

test('본보기: 같은 시기에 적이나 아군이 행동하면 발생하지 않고, 대기는 행동으로 세지 않음', () => {
  const run = (setup) => {
    const a = arena();
    planCharge(a.g, a.m); setTiming(a.g, a.m, 3);
    setup(a);
    startBattle(a.g);
    while (a.g.phase === 'execute' && a.g.ticks[0] >= 3) runNextTick(a.g);
    return a.g.fired.includes(a.m.id);
  };
  assert.equal(run(() => {}), true, '대기 중인 경비병은 세지 않음');
  assert.equal(run(({ g, e }) => planCharge(g, e)), false, '적의 충전');
  assert.equal(run(({ g, w }) => { planMove(g, w, 1, 0); setTiming(g, w, 3); }), false, '아군의 이동');
});

test('본보기: 이동과 충전에는 강화가 없지만 동경하는 캐릭터는 효과를 받음', () => {
  const { g, m, d, e } = arena();
  planCharge(g, m); setTiming(g, m, 3);
  planAttack(g, d, 4, 2); setTiming(g, d, 2);
  const dmg = computeDamage(g, d, e) + 1;
  runAll(g);
  assert.equal(m.stage, 1);
  assert.equal(50 - e.hp, dmg);
});

test('본보기: 동경하는 캐릭터가 쓰러졌거나 관계가 없으면 발생하지 않음', () => {
  const { g, m, d } = arena();
  d.hp = 0;
  planCharge(g, m); startBattle(g);
  runNextTick(g);
  while (g.currentTick > 3) runNextTick(g);
  assert.deepEqual(g.fired, []);
  assert.equal(unitById(g, m.id).stage, 1);
});

test('본보기: 동경받는 주시자의 감시 구역도 한 단계 넓어짐', () => {
  const kept = GAME_DATA.relations;
  GAME_DATA.relations = [{ type: 'admire', from: 'disruptor', to: 'watcher' }];
  try {
    const { g, w } = arena();
    assert.ok(planDevice(g, w, 2, 0));
    runAll(g);
    assert.equal(g.zones[0].radius, 2);
  } finally { GAME_DATA.relations = kept; }
});
