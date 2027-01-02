// 규칙 시험: `npm test` (GitHub 에 push 하면 Actions 에서도 자동 실행)
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_DATA } from '../data/index.js';
import { fight } from './help.js';
import { hexDistance, hexNeighbors } from '../src/hex.js';
import {
  aliveUnits, attackOf, beginBattle, createGame, crewOf, deployUnit, withdrawUnit, dropAct, isIdle, isSeen, keepOn, key, lineHits, moveOf, planAttack, planMove, planOf, planSide, planSkill, planWait, runNextTurn, skillOf, startBattle, stats, turnsLeft, turnsSpent,
} from '../src/rules/index.js';

/** place: { 캐릭터: [x, y] }. 적은 캐릭터만 있는 전투 */
function setup(place) {
  const g = fight();
  g.units = Object.entries(place).map(([character, [x, y]], id) => ({
    id, character, side: GAME_DATA.roster.includes(character) ? 'player' : 'enemy', x, y, hp: GAME_DATA.characters[character].hp, cooldown: 0, cooldown2: 0, cooldown3: 0,
  }));
  g.plans = Object.fromEntries(g.units.map((u) => [u.id, { action: 'none', path: [], target: null }]));
  return [g, (id) => g.units.find((u) => u.character === id && u.hp > 0)];
}
/** turns 턴을 흘려보낸다. 멈추면 정하지 않은 캐릭터는 기다림 */
function pass(g, turns) {
  const end = g.turn + turns;
  while (g.turn < end && !g.winner) {
    if (g.phase === 'plan') startBattle(g);
    runNextTurn(g);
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
  assert.equal(foe.hp, stats(g, foe).hp - skillOf(g, s).power);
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

test('감시: 발동하는 순간 범위 안의 적이 충전하던 행동만 공개하고, 구역은 남지 않는다', () => {
  const [g, of] = setup({ watcher: [1, 3], golem: [5, 3], sniper: [10, 3] });
  const [w, foe, far] = [of('watcher'), of('golem'), of('sniper')];
  assert.ok(planSkill(g, w, 5, 3));
  assert.ok(planAttack(g, foe, 5, 3)); // 지면 강타 4턴
  assert.ok(planAttack(g, far, 9, 3)); // 고압탄 5턴
  assert.ok(!isSeen(g, foe));
  pass(g, 1);
  assert.deepEqual([isSeen(g, foe), isSeen(g, far)], [true, false]);
  foe.x = 9; // 범위를 떠나도 그 행동은 계속 보이고, 나중에 들어온 적은 보이지 않음
  far.x = 5;
  pass(g, 2);
  assert.deepEqual([isSeen(g, foe), isSeen(g, far)], [true, false]);
  foe.x = 5;
  pass(g, 1);
  assert.ok(planAttack(g, foe, 5, 3)); // 새로 정한 행동은 보이지 않음
  pass(g, 1);
  assert.ok(!isSeen(g, foe));
});

test('감시는 적의 충전을 막지 않고, 노려진 아군도 그대로 맞는다', () => {
  const [g, of] = setup({ watcher: [1, 3], sweeper: [4, 3], golem: [5, 3] });
  const [w, s, foe] = [of('watcher'), of('sweeper'), of('golem')];
  assert.ok(planSkill(g, w, 5, 3));
  assert.ok(planAttack(g, foe, 5, 3));
  assert.ok(planSkill(g, s, 5, 3, { skill: 'second' }));
  pass(g, 1);
  assert.ok(isSeen(g, foe));
  assert.equal(turnsLeft(g, foe), 3);
  assert.ok(dropAct(g, foe)); // 공개된 행동도 그만둘 수 있음
  assert.ok(!isSeen(g, foe));
  assert.ok(keepOn(g, foe));
  assert.ok(isSeen(g, foe));
  pass(g, 3); // 멈추지 않고 발동
  assert.equal(s.hp, stats(g, s).hp - attackOf(g, foe).damage);
  assert.deepEqual([planOf(g, s).skill, turnsLeft(g, s)], ['second', 4]);
});

test('자동 대전이 끝까지 진행되고, 아무도 두 번 정하지 못한 채 멈추지 않는다', () => {
  const g = fight();
  for (let i = 0; i < 1000 && !g.winner; i++) {
    if (g.phase === 'plan') {
      assert.ok(aliveUnits(g).some((u) => isIdle(g, u)));
      planSide(g, 'player');
      planSide(g, 'enemy');
      startBattle(g);
    } else runNextTurn(g);
  }
  assert.ok(g.winner);
  assert.ok(g.turn > 9);
});

test('같은 턴이면 공격이 이동보다 먼저: 발동하는 턴에 떠나서는 피하지 못하고, 그 전 턴에 떠나면 피한다', () => {
  for (const [late, hurt] of [[true, true], [false, false]]) {
    const [g, of] = setup({ sweeper: [3, 3], watcher: [5, 0], golem: [6, 3], hound: [9, 6] });
    const [w, foe] = [of('watcher'), of('golem')];
    assert.ok(planSkill(g, foe, 5, 0) || planSkill(g, foe, 5, 1)); // 증기 폭발 7턴
    const start = late ? 4 : 3; // 활공 3턴
    planWait(g, w, start);
    startBattle(g);
    while (g.turn < 1 + start) { if (g.phase === 'plan') startBattle(g); runNextTurn(g); }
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
    planOf(g, foe).at += 1; // 활공보다 1턴 늦게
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

// ---------- 데이터와 헥스 ----------

test('모든 전투가 오류 없이 만들어지고, 크기와 적의 구성이 서로 다르며, 이름은 전투 1부터 차례로 짓는다', () => {
  assert.match(GAME_DATA.version, /^V\d+\.\d+$/);
  assert.deepEqual(GAME_DATA.maps.map((m) => m.name), [1, 2, 3, 4].map((i) => `전투 ${i}`).concat('보스전'));
  const looks = GAME_DATA.maps.filter((m) => !m.boss).map((m) => [`${m.tiles[0].length}x${m.tiles.length}`, m.foes.map((f) => f.character).sort().join()]);
  for (const i of [0, 1]) assert.equal(new Set(looks.map((l) => l[i])).size, looks.length);
  for (const m of GAME_DATA.maps) {
    const g = fight(m.id);
    assert.ok(g.zone.length > g.crew && g.units.length === m.crew + m.foes.length, `${m.id}: 배치`);
    for (const u of g.units) assert.ok(u.x < g.width && u.y < g.height, `${m.id}: 캐릭터가 맵 밖`);
    assert.equal(new Set(g.units.map((u) => key(u.x, u.y))).size, g.units.length, `${m.id}: 같은 칸에 캐릭터 두 명`);
  }
});

test('모든 캐릭터의 행동에 이름·드는 턴·지정 방식이 있고, 대상 지정은 5 이하의 약한 공격에만 쓴다', () => {
  for (const [id, c] of Object.entries(GAME_DATA.characters)) {
    assert.ok(c.hp > 0 && c.name && c.role, id);
    if (c.move || !c.body) assert.ok(c.move.name && c.move.cost > 0 && c.move.range > 0 && ['walk', 'leap', 'dash'].includes(c.move.type), `${id} 이동`);
    if (c.move?.type === 'dash') assert.ok(c.move.ram > 0, `${id} 돌진 피해`);
    for (const def of [c.attack, c.skill, c.second, c.third, c.push].filter(Boolean)) {
      assert.ok(def.name && def.cost > 0 && def.range[0] <= def.range[1], `${id} ${def.name}`);
      assert.ok(['area', 'unit', 'line', 'self'].includes(def.aim), `${id} ${def.name}`);
      if (def.aim === 'unit') assert.ok((def.damage ?? 0) <= 5 && def.kind !== 'blast', `${id} ${def.name}`);
    }
  }
});

test('헥스 이웃은 6개이고 모두 거리 1', () => {
  for (const [x, y] of [[3, 2], [3, 3]]) {
    const near = hexNeighbors(x, y);
    assert.equal(near.length, 6);
    for (const n of near) assert.equal(hexDistance({ x, y }, n), 1);
  }
});

// ---------- 이동 ----------

test('걷기: 고른 경로대로 걷고, 이어지지 않거나 너무 긴 경로는 고를 수 없다', () => {
  const [g, of] = setup({ mender: [1, 3], golem: [9, 3] });
  const m = of('mender');
  const cell = (x, y) => ({ x, y });
  assert.equal(planMove(g, m, 3, 3, [cell(3, 3)]), false);
  assert.equal(planMove(g, m, 5, 3, [2, 3, 4, 5].map((x) => cell(x, 3))), false);
  const round = [cell(2, 3), cell(3, 3), cell(2, 3)];
  assert.ok(planMove(g, m, 2, 3, round));
  pass(g, 4);
  assert.deepEqual([m.x, m.y, isIdle(g, m)], [2, 3, true]);
});

test('도약: 사이의 캐릭터를 뛰어넘고, 도착할 칸을 누가 차지하면 그 앞에 떨어진다', () => {
  for (const block of [false, true]) {
    const [g, of] = setup({ disruptor: [3, 3], mender: [4, 3], sweeper: [0, 0], golem: [9, 3] });
    const d = of('disruptor');
    assert.ok(planMove(g, d, 5, 3));
    if (block) [of('mender').x, of('sweeper').x, of('sweeper').y] = [0, 5, 3];
    pass(g, 2);
    assert.equal(d.x, block ? 4 : 5);
  }
});

test('돌진: 막는 적에게 부딪혀 피해를 주고, 쓰러지면 그 칸으로 들어간다. 아군에게는 막히기만 한다', () => {
  const [g, of] = setup({ sweeper: [3, 3], hound: [5, 3] });
  const [s, foe] = [of('sweeper'), of('hound')];
  foe.hp = 3;
  assert.ok(planMove(g, s, 4, 3));
  pass(g, 3);
  assert.ok(foe.hp <= 0);
  assert.equal(s.x, 6); // 4칸째로 전진 → 쓰러뜨리고 들어감 → 한 번 더 전진
  const [g2, of2] = setup({ sweeper: [3, 3], mender: [5, 3], hound: [9, 0] });
  assert.ok(planMove(g2, of2('sweeper'), 4, 3));
  pass(g2, 3);
  assert.deepEqual([of2('sweeper').x, of2('mender').hp], [4, stats(g2, of2('mender')).hp]);
});

test('같은 칸으로 함께 이동하면 아무도 그 칸을 차지하지 못한다', () => {
  const [g, of] = setup({ watcher: [2, 3], sniper: [6, 3] });
  assert.ok(planMove(g, of('watcher'), 4, 3)); // 둘 다 3턴
  assert.ok(planMove(g, of('sniper'), 4, 3));
  pass(g, 3);
  assert.deepEqual([of('watcher').x, of('sniper').x], [3, 5]);
});

// ---------- 지정 방식과 효과 ----------

test('방향 지정: 투사체형은 처음 만나는 캐릭터 하나만, 범위형은 길 위의 모두가 맞는다 (아군도)', () => {
  const [g, of] = setup({ sniper: [8, 3], hound: [6, 3], sweeper: [3, 3], mender: [4, 3] });
  const [a, s] = [of('sniper'), of('sweeper')];
  assert.ok(planAttack(g, a, 7, 3));
  assert.deepEqual(lineHits(g, a, planOf(g, a)).map((u) => u.character), ['hound'], '자기 편이 막음');
  assert.ok(planAttack(g, s, 4, 3));
  assert.deepEqual(lineHits(g, s, planOf(g, s)).map((u) => u.character).sort(), ['hound', 'mender']);
  pass(g, 3);
  assert.equal(of('mender').hp, stats(g, of('mender')).hp - attackOf(g, s).damage);
});

test('범위 지정: 목표 칸에 전부, 주변의 적에게만 일부 피해. 밀려나 사거리를 벗어나면 취소', () => {
  const [g, of] = setup({ sweeper: [2, 3], mender: [5, 4], golem: [5, 3], guard: [6, 3] });
  assert.ok(planSkill(g, of('sweeper'), 5, 3));
  pass(g, 5);
  assert.equal(of('golem').hp, stats(g, of('golem')).hp - 10);
  assert.equal(of('guard').hp, stats(g, of('guard')).hp - 5);
  assert.equal(of('mender').hp, stats(g, of('mender')).hp);
  const [g2, of2] = setup({ sweeper: [2, 3], golem: [6, 3] });
  assert.ok(planSkill(g2, of2('sweeper'), 6, 3));
  of2('sweeper').x = 1;
  pass(g2, 5);
  assert.equal(of2('golem').hp, stats(g2, of2('golem')).hp);
});

test('보호막은 정해진 턴 동안 피해를 먼저 막는다', () => {
  const [g, of] = setup({ mender: [3, 3], sweeper: [4, 3], golem: [9, 7] });
  const [m, s] = [of('mender'), of('sweeper')];
  assert.ok(planSkill(g, m, 4, 3, { skill: 'second' }));
  pass(g, 1);
  assert.equal(s.shield.amount, 6);
  pass(g, 5);
  assert.equal(s.shield, null);
  assert.equal(planSkill(g, m, 4, 3, { skill: 'second' }), false, '재사용 대기');
});

test('정밀 수리: 옆 칸의 아군만, 체력이 다 찰 때까지 다시 묻지 않고 매 턴 회복한다', () => {
  const [g, of] = setup({ mender: [3, 3], sweeper: [4, 3], watcher: [5, 3], golem: [11, 7] });
  const [m, s] = [of('mender'), of('sweeper')];
  const { power } = skillOf(g, m);
  const full = stats(g, s).hp;
  assert.equal(planSkill(g, m, 3, 3), false, '자신은 안 됨');
  assert.equal(planSkill(g, m, 5, 3), false, '2칸은 안 됨');
  s.hp = full - power * 2 - 1;
  assert.ok(planSkill(g, m, 4, 3));
  pass(g, 1);
  assert.deepEqual([s.hp, isIdle(g, m)], [full - power - 1, false]);
  pass(g, 1);
  assert.deepEqual([s.hp, isIdle(g, m)], [full - 1, false]);
  pass(g, 1);
  assert.deepEqual([s.hp, isIdle(g, m)], [full, true]);
});

test('정밀 수리는 그만두거나, 대상이 떨어지거나 쓰러지거나, 기절하면 끝난다', () => {
  for (const how of ['그만둠', '떨어짐', '쓰러짐', '기절']) {
    const [g, of] = setup({ mender: [3, 3], sweeper: [4, 3], golem: [11, 7] });
    const [m, s] = [of('mender'), of('sweeper')];
    s.hp = 1;
    assert.ok(planSkill(g, m, 4, 3));
    pass(g, 2);
    const { hp } = s;
    if (how === '그만둠') assert.ok(dropAct(g, m) && planWait(g, m, 1));
    if (how === '떨어짐') s.x = 6;
    if (how === '쓰러짐') s.hp = 0;
    if (how === '기절') m.stunned = true;
    pass(g, how === '기절' ? 3 : 1);
    assert.equal(s.hp, how === '쓰러짐' ? 0 : how === '기절' ? hp + skillOf(g, m).power : hp, how);
    assert.ok(isIdle(g, m), how);
  }
});

test('가속: 받을 때 이미 수치 이하로 남은 충전은 시간이 흐르지 않고 바로 발동한다', () => {
  const [g, of] = setup({ mender: [3, 3], sweeper: [4, 3], golem: [7, 3] });
  const [m, s, foe] = [of('mender'), of('sweeper'), of('golem')];
  assert.equal(planSkill(g, m, 3, 3, { skill: 'third' }), false, '자신은 안 됨');
  assert.ok(planAttack(g, s, 5, 3)); // 산탄 3턴
  assert.ok(planSkill(g, m, 4, 3, { skill: 'third' }));
  const { cost, power, cooldown } = skillOf(g, m, 'third');
  pass(g, cost);
  assert.deepEqual([g.turn, s.haste, foe.hp, g.phase], [1 + cost, power, stats(g, foe).hp, 'execute'], '이어서 발동할 것이 있으면 멈추지 않음');
  runNextTurn(g);
  assert.deepEqual([g.turn, s.haste, foe.hp, g.phase], [1 + cost, 0, stats(g, foe).hp - attackOf(g, s).damage, 'plan']);
  assert.ok(isIdle(g, s) && isIdle(g, m));
  assert.equal(m.cooldown3, cooldown);
});

test('가속은 쓸 때까지 남고, 긴 충전은 가속 수치만큼 남았을 때, 짧은 행동은 고르자마자 발동한다', () => {
  const [g, of] = setup({ mender: [3, 3], sweeper: [4, 3], disruptor: [2, 3], golem: [7, 3] });
  const [m, s, d, foe] = [of('mender'), of('sweeper'), of('disruptor'), of('golem')];
  assert.ok(planSkill(g, m, 4, 3, { skill: 'third' }));
  pass(g, 4);
  assert.equal(s.haste, 3);
  assert.ok(isIdle(g, s));
  assert.ok(planSkill(g, s, 7, 3, { skill: 'second' })); // 보일러 폭발 8턴
  const from = g.turn;
  while (foe.hp === stats(g, foe).hp) { if (g.phase === 'plan') startBattle(g); runNextTurn(g); }
  assert.equal(g.turn - from, 5);
  d.haste = 3;
  const at = g.turn;
  assert.ok(planSkill(g, d, 6, 3) || (Object.assign(d, { x: 5 }), planSkill(g, d, 7, 3))); // 교란탄: 재사용 대기도 그대로 4턴
  startBattle(g);
  runNextTurn(g);
  assert.deepEqual([g.turn, d.haste, d.cooldown], [at, 0, 4]);
});

test('같은 턴의 공격은 함께 처리되어 서로 쓰러뜨릴 수 있고, 모두 쓰러지면 무승부', () => {
  const [g, of] = setup({ sweeper: [3, 3], guard: [4, 3] });
  const [s, foe] = [of('sweeper'), of('guard')];
  s.hp = foe.hp = 2;
  assert.ok(planAttack(g, s, 4, 3) && planAttack(g, foe, 3, 3));
  pass(g, 3);
  assert.deepEqual([s.hp, foe.hp, g.winner], [0, 0, 'draw']);
});

test('밀치기 충돌: 뒤가 막혀 있으면 밀리지 않고 기절해 2턴 동안 움직이지 못한다', () => {
  const [g, of] = setup({ disruptor: [3, 3], mender: [0, 0], golem: [4, 3], guard: [5, 3] });
  const foe = of('golem');
  assert.ok(planAttack(g, foe, 4, 3));
  assert.ok(planSkill(g, of('disruptor'), 4, 3, { skill: 'push' }));
  pass(g, 2);
  assert.deepEqual([foe.x, foe.stunned, planOf(g, foe).action], [4, true, 'none']);
  pass(g, 2);
  assert.ok(isIdle(g, foe));
});

// ---------- 전투 준비 ----------

test('배치: 정해진 칸에, 정해진 인원까지만 놓고, 같은 캐릭터를 다시 놓으면 자리를 옮긴다', () => {
  const g = createGame(GAME_DATA, 'b1');
  const [a, b, c, d] = g.zone;
  assert.equal(beginBattle(g), false, '아무도 없으면 시작하지 않음');
  assert.equal(deployUnit(g, 'sweeper', { x: 5, y: 3 }), false, '배치 칸이 아님');
  assert.equal(deployUnit(g, 'golem', a), false, '적은 고를 수 없음');
  assert.ok(deployUnit(g, 'sweeper', a) && deployUnit(g, 'gunner', b));
  assert.equal(deployUnit(g, 'mender', a), false, '찬 칸');
  assert.ok(deployUnit(g, 'sweeper', c));
  assert.deepEqual(crewOf(g).map((u) => [u.character, u.x, u.y]), [['sweeper', c.x, c.y], ['gunner', b.x, b.y]]);
  assert.ok(deployUnit(g, 'mender', a));
  assert.equal(deployUnit(g, 'warden', d), false, '3명까지');
  withdrawUnit(g, 'gunner');
  assert.ok(deployUnit(g, 'warden', d));
  assert.ok(beginBattle(g));
  assert.equal(g.phase, 'plan');
  assert.equal(deployUnit(g, 'watcher', b), false, '시작한 뒤에는 바꿀 수 없음');
  assert.equal(new Set(g.units.map((u) => u.id)).size, g.units.length);
});

test('캐릭터마다 가진 기술의 종류가 서로 다르다 (색이나 수치만 다른 캐릭터가 없게)', () => {
  const kit = (id) => { const c = GAME_DATA.characters[id]; return [c.move.type, c.attack.aim, c.skill, c.second, c.third, c.push].map((d) => d?.kind ?? d?.name ?? d ?? '').join(); };
  assert.equal(new Set(GAME_DATA.roster.map(kit)).size, GAME_DATA.roster.length);
});

// ---------- V1.5 에 더한 기술 ----------

test('관통탄은 한 줄을 모두 맞히고, 반동 사격은 처음 만나는 하나만 맞히고 뒤로 물러난다', () => {
  const [g, of] = setup({ gunner: [2, 3], golem: [4, 3], guard: [9, 3] });
  assert.ok(planSkill(g, of('gunner'), 3, 3));
  pass(g, 7);
  for (const id of ['golem', 'guard']) assert.equal(of(id).hp, stats(g, of(id)).hp - skillOf(g, of('gunner')).power, id);
  assert.ok(planSkill(g, of('gunner'), 3, 3, { skill: 'second' }));
  const { hp } = of('guard');
  pass(g, 2);
  assert.deepEqual([of('gunner').x, of('guard').hp], [1, hp]);
  assert.equal(of('golem').hp, stats(g, of('golem')).hp - 11 - 5);
});

test('끌어당기기: 처음 만나는 캐릭터를 바로 앞으로 옮긴다. 적은 충전을 잃고 아군은 지킨다', () => {
  for (const [who, kept] of [['golem', false], ['sweeper', true]]) {
    const [g, of] = setup({ chainer: [2, 3], [who]: [6, 3], mender: [0, 0], ...(who === 'golem' ? {} : { golem: [9, 3] }) });
    const v = of(who);
    assert.ok(who === 'golem' ? planSkill(g, v, 4, 3) : planSkill(g, v, 9, 3));
    assert.ok(planSkill(g, of('chainer'), 3, 3));
    pass(g, 2);
    assert.deepEqual([v.x, v.y, planOf(g, v).action === 'skill'], [3, 3, kept]);
    assert.equal(v.hp, stats(g, v).hp - (kept ? 0 : skillOf(g, of('chainer')).power));
    assert.equal(of('chainer').cooldown, 3);
  }
});

test('자리 바꾸기는 같은 턴의 공격보다 먼저: 노려진 아군 대신 맞고, 아군의 충전은 이어진다', () => {
  const [g, of] = setup({ chainer: [1, 3], sweeper: [5, 3], golem: [6, 3] });
  const [c, s, foe] = [of('chainer'), of('sweeper'), of('golem')];
  assert.ok(planAttack(g, foe, 6, 3)); // 지면 강타 4턴
  assert.ok(planSkill(g, s, 6, 3, { skill: 'second' })); // 보일러 폭발 8턴
  planWait(g, c, 3);
  pass(g, 3);
  assert.ok(planSkill(g, c, 5, 3, { skill: 'second' }));
  pass(g, 1);
  assert.deepEqual([c.x, s.x], [5, 1]);
  assert.deepEqual([c.hp, s.hp], [stats(g, c).hp - 7, stats(g, s).hp]);
  assert.equal(planOf(g, s).action, 'skill');
});

test('증기 치료는 자신과 주변의 아군을 모두 회복한다', () => {
  const [g, of] = setup({ warden: [3, 3], sweeper: [4, 3], mender: [6, 3], golem: [11, 7] });
  for (const id of ['warden', 'sweeper', 'mender']) of(id).hp = 5;
  assert.ok(planSkill(g, of('warden'), 3, 3));
  pass(g, 3);
  assert.deepEqual(['warden', 'sweeper', 'mender'].map((id) => of(id).hp), [9, 9, 5]);
});

test('대신 맞기: 정해진 턴 동안 아군의 피해를 대신 받고, 끝나거나 쓰러지면 그만둔다', () => {
  const [g, of] = setup({ warden: [1, 3], sweeper: [4, 3], golem: [5, 3] });
  const [w, s, foe] = [of('warden'), of('sweeper'), of('golem')];
  assert.ok(planSkill(g, w, 4, 3, { skill: 'second' }));
  assert.ok(planAttack(g, foe, 5, 3)); // 4턴
  pass(g, 4);
  assert.deepEqual([w.hp, s.hp], [stats(g, w).hp - 7, stats(g, s).hp]);
  pass(g, 3);
  assert.ok(!s.cover, '6턴이 지남');
  s.cover = { by: w.id, until: 99 };
  w.hp = 0;
  assert.ok(planAttack(g, foe, 5, 3));
  pass(g, 4);
  assert.equal(s.hp, stats(g, s).hp - 7);
});

test('지뢰: 적이 들어오면 한 번 터지고, 아군은 밟지 않으며, 빈 칸에만 세 개까지 놓는다', () => {
  const [g, of] = setup({ trapper: [1, 3], mender: [0, 0], hound: [6, 3] });
  const [t, foe] = [of('trapper'), of('hound')];
  assert.ok(planSkill(g, t, 4, 3));
  pass(g, 2);
  assert.equal(g.mines.length, 1);
  Object.assign(of('mender'), { x: 4, y: 3 });
  pass(g, 1);
  assert.equal(g.mines.length, 1, '아군');
  Object.assign(of('mender'), { x: 0, y: 0 });
  foe.hp = 20;
  assert.ok(planMove(g, foe, 4, 3));
  pass(g, 2);
  assert.deepEqual([foe.hp, g.mines.length], [12, 0]);
  t.cooldown = 0;
  assert.ok(planSkill(g, t, 4, 3));
  pass(g, 2);
  assert.equal(g.mines.length, 0, '찬 칸에는 놓지 못함');
  for (const y of [1, 2, 3, 4]) { t.cooldown = 0; assert.ok(planSkill(g, t, 3, y)); pass(g, 2); }
  assert.deepEqual(g.mines.map((m) => m.y), [2, 3, 4], '먼저 놓은 것이 사라짐');
});

test('돌진하는 적은 지나가는 칸의 지뢰도 밟고, 밀려나거나 끌려와도 밟는다', () => {
  const [g, of] = setup({ trapper: [0, 0], chainer: [1, 3], guard: [7, 3] });
  const foe = of('guard');
  g.mines = [6, 2].map((x) => ({ x, y: 3, side: 'player', by: of('trapper').id, power: 3 }));
  assert.ok(planMove(g, foe, 6, 3));
  pass(g, 3);
  assert.deepEqual([foe.x, foe.hp], [5, stats(g, foe).hp - 3]);
  assert.ok(planSkill(g, of('chainer'), 2, 3));
  pass(g, 2);
  assert.deepEqual([foe.x, foe.hp], [2, stats(g, foe).hp - 3 - 3 - 2]);
});

test('전역 관측은 거리와 상관없이 모든 적의 행동을 공개한다', () => {
  const [g, of] = setup({ trapper: [0, 0], golem: [11, 7], sniper: [11, 0] });
  assert.ok(planSkill(g, of('trapper'), 0, 0, { skill: 'second' }));
  assert.ok(planAttack(g, of('golem'), 11, 7) && planAttack(g, of('sniper'), 10, 0));
  pass(g, 3);
  assert.ok(isSeen(g, of('golem')) && isSeen(g, of('sniper')));
});

test('자폭 인형은 주변을 터뜨리고 자신도 쓰러지며, 먼저 쓰러뜨리거나 기절시키면 터지지 않는다', () => {
  for (const stop of [false, true]) {
    const [g, of] = setup({ mender: [3, 3], watcher: [0, 0], bomber: [4, 3], golem: [11, 7] });
    const [m, foe] = [of('mender'), of('bomber')];
    assert.ok(planAttack(g, foe, 4, 3));
    pass(g, 3);
    if (stop) foe.hp = 0;
    pass(g, 1);
    assert.deepEqual([m.hp, foe.hp], [stats(g, m).hp - (stop ? 0 : 9), 0]);
  }
});
