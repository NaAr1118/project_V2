// 작은 턴 전투의 규칙 시험
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_DATA } from '../data/index.js';
import {
  aliveUnits, createGame, dropAct, isIdle, isSeen, keepOn, moveOf, planAttack, planMove, planOf, planSide, planSkill, planWait, runNextTick, secondOf, startBattle, stats, turnsLeft, turnsSpent,
} from '../src/rules/index.js';

/** place: { 캐릭터: [x, y] }. 적지 않은 캐릭터는 빼 둠 */
function setup(place) {
  const g = createGame(GAME_DATA, 'beat4');
  for (const u of g.units) {
    if (place[u.character]) [u.x, u.y] = place[u.character];
    else { u.hp = 0; u.x = u.y = -1; }
  }
  const seen = new Set();
  for (const u of g.units) if (u.hp > 0) { if (seen.has(u.character)) u.hp = 0; seen.add(u.character); }
  return [g, (id) => g.units.find((u) => u.character === id && u.hp > 0)];
}
/** turns 턴을 흘려보낸다. 멈추면 정하지 않은 캐릭터는 기다림 */
function pass(g, turns) {
  const end = g.turn + turns;
  while (g.turn < end && !g.winner) {
    if (g.phase === 'plan') startBattle(g);
    runNextTick(g);
  }
}

test('행동마다 정해진 턴 수만큼 충전한 뒤 발동하고, 먼저 끝난 캐릭터만 다음 행동을 정한다', () => {
  const [g, of] = setup({ sweeper: [3, 3], watcher: [1, 5], golem: [5, 3] });
  const [s, w, foe] = [of('sweeper'), of('watcher'), of('golem')];
  assert.ok(planSkill(g, s, foe.x, foe.y)); // 과열 포격 5턴
  assert.ok(planAttack(g, w, 4, 5)); // 전기 불꽃 3턴
  assert.equal(turnsLeft(g, s), 5);
  startBattle(g);
  pass(g, 2);
  assert.equal(foe.hp, stats(g, foe).hp);
  pass(g, 1);
  assert.equal(g.phase, 'plan');
  assert.ok(isIdle(g, w) && !isIdle(g, s));
  assert.deepEqual([turnsLeft(g, s), turnsSpent(g, s)], [2, 3]);
  pass(g, 1);
  assert.equal(foe.hp, stats(g, foe).hp);
  pass(g, 1);
  assert.equal(foe.hp, stats(g, foe).hp - secondOf(g, s).power + 6); // 16 - 6 = 10 피해
  assert.ok(isIdle(g, s));
});

test('걷는 이동은 한 턴 준비한 뒤 턴마다 한 칸씩 걷는다', () => {
  const [g, of] = setup({ mender: [1, 3], golem: [8, 3] });
  const m = of('mender');
  assert.ok(planMove(g, m, 3, 3));
  assert.equal(turnsLeft(g, m), 3);
  const xs = [];
  for (let i = 0; i < 3; i++) { pass(g, 1); xs.push(m.x); }
  assert.deepEqual(xs, [1, 2, 3]);
  assert.ok(isIdle(g, m));
});

test('그만둔 충전은 시간이 흐르기 전에는 되돌릴 수 있고, 새로 정하지 않으면 저절로 이어진다', () => {
  const [g, of] = setup({ sweeper: [3, 3], watcher: [1, 5], golem: [6, 3] });
  const [s, w] = [of('sweeper'), of('watcher')];
  planSkill(g, s, 6, 3);
  planWait(g, w, 1);
  pass(g, 1);
  assert.equal(g.phase, 'plan');
  assert.ok(dropAct(g, s));
  assert.ok(isIdle(g, s) && keepOn(g, s));
  assert.equal(turnsLeft(g, s), 4);
  dropAct(g, s);
  pass(g, 1);
  assert.equal(turnsLeft(g, s), 3);
  dropAct(g, s);
  planAttack(g, s, 4, 3);
  pass(g, 1);
  assert.deepEqual([planOf(g, s).action, turnsLeft(g, s)], ['attack', 2]);
});

test('교란탄은 발동을 3턴 늦추고, 같은 충전에는 한 번만 통한다', () => {
  const [g, of] = setup({ disruptor: [3, 3], mender: [0, 0], golem: [5, 3] });
  const [d, foe] = [of('disruptor'), of('golem')];
  planSide(g, 'enemy');
  g.plans[foe.id] = { ...planOf(g, foe), action: 'none' };
  assert.ok(planSkill(g, foe, 3, 3));
  const before = turnsLeft(g, foe);
  assert.ok(planSkill(g, d, 5, 3));
  pass(g, 1);
  assert.equal(turnsLeft(g, foe), before - 1 + 3);
  d.cooldown = 0;
  assert.ok(planSkill(g, d, 5, 3));
  pass(g, 1);
  assert.equal(turnsLeft(g, foe), before - 2 + 3);
});

test('밀려난 적은 충전을 잃고, 밀린 아군은 지킨다', () => {
  for (const [who, kept] of [['golem', false], ['sweeper', true]]) {
    const [g, of] = setup({ disruptor: [3, 3], [who]: [4, 3], mender: [0, 0], ...(who === 'golem' ? {} : { golem: [8, 3] }) });
    const [d, v] = [of('disruptor'), of(who)];
    const id = who === 'golem' ? [3, 3] : [6, 3];
    assert.ok(planSkill(g, v, ...id));
    assert.ok(planSkill(g, d, 4, 3, { skill: 'push' }));
    pass(g, 2);
    assert.deepEqual([v.x, v.y], [5, 3]);
    assert.equal(planOf(g, v).action === 'skill', kept);
    assert.equal(isIdle(g, v), !kept);
  }
});

test('감시 구역 안의 적은 드러나고, 노려진 아군은 1칸 피하는 대신 충전을 잃는다', () => {
  const [g, of] = setup({ watcher: [1, 3], sweeper: [4, 3], golem: [5, 3] });
  const [w, s, foe] = [of('watcher'), of('sweeper'), of('golem')];
  assert.ok(planSkill(g, w, 5, 3));
  assert.ok(planAttack(g, foe, 5, 3)); // 지면 강타 4턴
  assert.ok(planSkill(g, s, 5, 3, { skill: 'second' })); // 보일러 폭발 8턴
  assert.ok(!isSeen(g, foe));
  startBattle(g);
  while (!g.response) {
    if (g.phase === 'plan') { planWait(g, w, 3); startBattle(g); }
    runNextTick(g);
  }
  assert.ok(isSeen(g, foe));
  assert.ok(g.response.plans[s.id]);
  const hp = s.hp;
  assert.ok(planMove(g, s, 3, 3));
  runNextTick(g);
  while (g.resume) runNextTick(g);
  assert.deepEqual([s.x, s.hp], [3, hp]);
  assert.ok(isIdle(g, s));
});

test('자동 대전이 끝까지 진행되고, 아무도 두 번 정하지 못한 채 멈추지 않는다', () => {
  const g = createGame(GAME_DATA, 'beat4');
  for (let i = 0; i < 1000 && !g.winner; i++) {
    if (g.phase === 'plan') {
      assert.ok(aliveUnits(g).some((u) => isIdle(g, u)));
      planSide(g, 'player');
      planSide(g, 'enemy');
      startBattle(g);
    } else runNextTick(g);
  }
  assert.ok(g.winner);
  assert.ok(g.turn > 9);
});

test('시너지는 작은 턴 전투에서만 꺼진다', () => {
  assert.equal(createGame(GAME_DATA, 'beat4').data.relations.length, 0);
  assert.ok(createGame(GAME_DATA, 'field').data.relations.length);
});

test('같은 턴이면 공격이 이동보다 먼저: 발동하는 턴에 떠나서는 피하지 못하고, 그 전 턴에 떠나면 피한다', () => {
  for (const [late, hurt] of [[true, true], [false, false]]) {
    const [g, of] = setup({ sweeper: [3, 3], watcher: [5, 0], golem: [6, 3], hound: [9, 6] });
    const [w, foe] = [of('watcher'), of('golem')];
    assert.ok(planSkill(g, foe, 5, 0) || planSkill(g, foe, 5, 1)); // 증기 폭발 7턴
    const start = late ? 4 : 3; // 활공 3턴
    planWait(g, w, start);
    startBattle(g);
    while (g.turn < 1 + start) { if (g.phase === 'plan') startBattle(g); runNextTick(g); }
    assert.ok(planMove(g, w, 2, 0));
    pass(g, 5);
    if (!hurt) assert.equal(w.x, 2);
    assert.equal(w.hp < stats(g, w).hp, hurt);
  }
});

test('대상 공격은 자리를 옮긴 상대를 따라가고, 사거리를 벗어나면 취소된다', () => {
  for (const [to, hurt] of [[[4, 2], true], [[1, 3], false]]) {
    const [g, of] = setup({ watcher: [4, 3], mender: [0, 7], hound: [6, 3] });
    const [w, foe] = [of('watcher'), of('hound')];
    assert.ok(planAttack(g, foe, 4, 3)); // 덮치기 3턴
    planOf(g, foe).timing -= 1; // 활공보다 1턴 늦게
    assert.ok(planMove(g, w, ...to));
    pass(g, 4);
    assert.equal(w.hp < stats(g, w).hp, hurt);
  }
});

test('이어서 이동하면 2턴 더 들고, 공격이나 기술을 쓰면 풀린다', () => {
  const [g, of] = setup({ disruptor: [3, 3], golem: [9, 3] });
  const d = of('disruptor');
  assert.equal(moveOf(g, d).cost, 2);
  planMove(g, d, 5, 3);
  pass(g, 2);
  assert.equal(moveOf(g, d).cost, 4);
  planWait(g, d, 1);
  pass(g, 1);
  assert.equal(moveOf(g, d).cost, 4);
  assert.ok(planSkill(g, d, 9, 3)); // 교란탄 1턴
  pass(g, 1);
  assert.equal(moveOf(g, d).cost, 2);
});

test('같은 턴에 밀려나거나 기절하면 그 턴의 이동도 하지 못한다', () => {
  const [g, of] = setup({ disruptor: [3, 3], mender: [0, 7], hound: [4, 3] });
  const [d, foe] = [of('disruptor'), of('hound')];
  assert.ok(planMove(g, foe, 6, 3)); // 사냥 도약 2턴
  assert.ok(planSkill(g, d, 4, 3, { skill: 'push' })); // 2턴
  pass(g, 2);
  assert.deepEqual([foe.x, foe.y], [5, 3]);
});
