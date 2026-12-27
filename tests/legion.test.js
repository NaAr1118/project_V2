// 시험판(legion, 8명 대 5기)의 규칙과 화면: 메이저·마이너, 둘째 기술, 엘리트의 두 번 행동, 아군 목록, 전장 확대
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_DATA } from '../data/index.js';
import {
  createGame, planAttack, planCharge, planMove, planOf, planSide, planSkill, reachableTiles, runNextTick,
  setTiming, startBattle, stats,
} from '../src/rules/index.js';
import { hexDistance } from '../src/hex.js';

GAME_DATA.relations = [];

const legion = () => {
  const g = createGame(structuredClone(GAME_DATA), 'legion');
  g.units.forEach((u, i) => { u.x = u.side === 'player' ? 0 : 14; u.y = u.side === 'player' ? i : i - 8; });
  const put = (id, x, y) => Object.assign(g.units.find((u) => u.character === id), { x, y });
  return { g, put };
};
const run = (g) => { startBattle(g); while (g.phase === 'execute' && !g.response) runNextTick(g); };
const lost = (g, u) => stats(g, u).hp - u.hp;

test('아군은 네 역할군마다 메이저 하나, 마이너 하나. 적은 다섯이고 엘리트가 둘', () => {
  const g = createGame(GAME_DATA, 'legion');
  const mine = g.units.filter((u) => u.side === 'player').map((u) => stats(g, u));
  const byRole = Object.groupBy(mine, (c) => c.role);
  assert.deepEqual(Object.keys(byRole).sort(), ['수선인', '와해꾼', '주시자', '청소부']);
  for (const [role, two] of Object.entries(byRole)) {
    assert.deepEqual(two.map((c) => c.grade).sort(), ['major', 'minor'], role);
    for (const c of two) {
      if (c.grade === 'minor') assert.notEqual(c.second?.role ?? role, role, `${c.name}: 마이너의 둘째 기술은 다른 역할군`);
      else assert.equal(c.second?.role ?? role, role, `${c.name}: 메이저의 둘째 기술은 자기 역할군`);
    }
  }
  const foes = g.units.filter((u) => u.side === 'enemy').map((u) => stats(g, u));
  assert.equal(foes.length, 5);
  assert.equal(foes.filter((c) => c.elite).length, 2);
});

test('둘째 기술은 시험판에서만 쓰고, 재사용 대기를 따로 센다', () => {
  const { g, put } = legion();
  const b = put('breaker', 5, 5);
  const e = put('colossus', 7, 5);
  assert.ok(planSkill(g, b, 7, 5, { skill: 'second' }));
  run(g);
  assert.equal(lost(g, e), 4);
  assert.ok(b.cooldown2 > 0);
  assert.equal(b.cooldown, 0);
  assert.equal(planSkill(g, b, 7, 5, { skill: 'second' }), false, '재사용 대기 중');

  const old = createGame(GAME_DATA, 'field');
  const o = old.units.find((u) => u.character === 'mender');
  assert.equal(planSkill(old, o, o.x + 1, o.y, { skill: 'second' }), false, '기존 전투에는 없음');
});

test('공격이 없는 메이저는 공격을 고를 수 없다', () => {
  for (const id of ['medic', 'oracle']) {
    const { g, put } = legion();
    const u = put(id, 5, 5);
    const e = put('guard', 6, 5);
    assert.equal(planAttack(g, u, e.x, e.y), false, id);
  }
});

test('약점 조명: 대상과 주변의 적이 이번 턴 동안 더 아프게 맞는다', () => {
  const hit = (mark) => {
    const { g, put } = legion();
    const o = put('oracle', 3, 5);
    const r = put('riveter', 5, 5);
    const e = put('colossus', 7, 5);
    if (mark) assert.ok(planSkill(g, o, 7, 5, { skill: 'second' }));
    assert.ok(planAttack(g, r, 6, 5));
    setTiming(g, r, 1);
    run(g);
    return lost(g, e);
  };
  assert.equal(hit(true), hit(false) + 2);
});

test('지렛대 밀치기: 피해를 주고 밀어내며, 뒤가 막혀 있으면 기절시켜 행동을 없앤다', () => {
  for (const blocked of [false, true]) {
    const { g, put } = legion();
    const b = put('breaker', 5, 5);
    const e = put('guard', 6, 5);
    if (blocked) put('hound', 7, 5);
    assert.ok(planAttack(g, e, 5, 5));
    assert.ok(planSkill(g, b, 6, 5));
    run(g);
    assert.equal(lost(g, e), 2);
    assert.deepEqual([e.x, e.y], blocked ? [6, 5] : [7, 5]);
    assert.equal(lost(g, b), 0, '밀려나거나 기절해 때리지 못함');
  }
});

test('원격 수리는 떨어진 아군을, 연결 수리는 그 주변까지 고치고, 증기 방벽은 피해를 막는다', () => {
  const { g, put } = legion();
  const m = put('medic', 3, 5);
  const a = put('sweeper', 6, 5);
  const b = put('disruptor', 7, 5);
  a.hp = 2; b.hp = 2;
  assert.ok(planSkill(g, m, 6, 5));
  run(g);
  assert.deepEqual([a.hp, b.hp], [8, 2]);
  m.stage = 1; a.hp = 2;
  assert.ok(planSkill(g, m, 6, 5));
  run(g);
  assert.deepEqual([a.hp, b.hp], [8, 8]);

  const e = put('guard', 6, 6);
  assert.equal(hexDistance(a, e), 1);
  assert.ok(planSkill(g, m, 6, 5, { skill: 'second' }));
  assert.ok(planAttack(g, e, 6, 5));
  run(g);
  assert.equal(a.hp, 8, '피해 4는 방벽 6에 막힘');
});

test('대형 렌즈는 움직여도 유지되고, 이졸데의 감시는 움직이면 끝난다', () => {
  for (const [id, keeps] of [['oracle', true], ['watcher', false]]) {
    const { g, put } = legion();
    const u = put(id, 3, 5);
    assert.ok(planSkill(g, u, 6, 5));
    run(g);
    assert.equal(g.zones.length, 1, id);
    const [x, y] = [...reachableTiles(g, u).keys()].map((k) => k.split(',').map(Number)).find((c) => c[0] !== u.x || c[1] !== u.y);
    assert.ok(planMove(g, u, x, y));
    run(g);
    assert.equal(g.zones.length, keeps ? 1 : 0, id);
  }
});

/** 거상이 시기 4에 앞을 때리고, 시기 1에 다시 때리게 */
function twice() {
  const { g, put } = legion();
  const e = put('colossus', 6, 5);
  const m = put('mender', 5, 5);
  assert.ok(planAttack(g, e, 5, 5));
  const second = { ...planOf(g, e), timing: 1 };
  setTiming(g, e, 4);
  planOf(g, e).next = second;
  return { g, put, e, m };
}

test('엘리트는 한 턴에 두 번 행동한다', () => {
  const { g, m } = twice();
  run(g);
  assert.equal(lost(g, m), 10);
});

test('엘리트의 첫 행동이 늦춰져 취소되어도 두 번째는 남는다. 첫 행동이 시기 1로 밀리면 두 번째가 사라진다', () => {
  for (const [first, attacks] of [[4, 1], [5, 1], [6, 2]]) {
    const { g, put, e, m } = twice();
    g.data.characters.colossus.speed = 6;
    planOf(g, e).timing = first; // 시기 4면 취소, 5면 1로, 6이면 2로 밀림
    const p = put('disruptor', 6, 3);
    assert.ok(planSkill(g, p, 6, 5));
    run(g);
    assert.equal(lost(g, m), attacks * 5, `시기 ${first}`);
  }
});

test('엘리트를 기절시키면 그 턴에 남은 행동이 모두 사라진다', () => {
  const { g, put, m } = twice();
  const b = put('breaker', 7, 5); // 밀려날 칸을 오토가 막고 있음
  assert.ok(planSkill(g, b, 6, 5));
  setTiming(g, b, 3);
  run(g);
  assert.equal(lost(g, m), 5, '시기 4의 첫 공격만 맞음');
});

test('충전을 믿고 정한 두 번째 행동은 충전이 막히면 취소된다', () => {
  const { g, put } = legion();
  const e = put('duelist', 6, 5);
  const m = put('mender', 5, 5);
  e.stage = 1;
  assert.ok(planAttack(g, e, 5, 5));
  const boosted = { ...planOf(g, e), timing: 3 };
  e.stage = 0;
  g.plans[e.id] = undefined;
  g.plans[e.id] = { ...boosted, action: 'charge', stage: 0, next: { ...boosted, stage: 1 }, timing: 7 };
  g.zones.push({ watcherId: g.units.find((u) => u.character === 'oracle').id, side: 'player', effect: 'respond', aura: 'noCharge', timing: 9, x: 6, y: 5, radius: 1, marked: [] });
  run(g);
  assert.equal(e.stage, 0);
  assert.equal(lost(g, m), 0);
});

test('적의 계획: 엘리트만 두 번째 행동을 갖고, 두 번째가 더 늦다', () => {
  const g = createGame(GAME_DATA, 'legion');
  for (let i = 0; i < 6 && g.phase !== 'over'; i++) {
    planSide(g, 'enemy');
    for (const u of g.units.filter((x) => x.side === 'enemy' && x.hp > 0)) {
      const p = planOf(g, u);
      if (p.next) { assert.ok(stats(g, u).elite); assert.ok(p.next.timing < p.timing && p.next.timing <= stats(g, u).again); }
    }
    run(g);
  }
});
