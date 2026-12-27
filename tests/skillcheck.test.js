// 스킬체크 전투(skillcheck/)의 규칙 시험
import test from 'node:test';
import assert from 'node:assert/strict';
import { CHECKS, FIGHTERS, PARTS } from '../skillcheck/data.js';
import { enemyStrikes, heroStrikes, judge, makeChecks, newBattle } from '../skillcheck/rules.js';

test('공격 한 번에 모든 부위가 적어도 한 번씩, 겹치지 않고 지나간다', () => {
  for (let n = 0; n < 300; n++) {
    const cs = makeChecks();
    assert.equal(cs.length, CHECKS.count);
    assert.deepEqual([...new Set(cs.map((c) => c.part))].sort(), Object.keys(PARTS).sort());
    cs.forEach((c, i) => {
      assert.ok(c.from < c.at - c.window, '판정이 시작되기 전에 고리가 보임');
      assert.ok(!i || c.from > cs[i - 1].until);
    });
    assert.ok(cs.at(-1).until < 7500, '한 번의 공격이 너무 길지 않음');
  }
});

test('누른 때의 부위를 때리고, 범위의 끝까지 맞은 것으로 본다', () => {
  for (const [i, c] of makeChecks().entries()) {
    for (const d of [-c.window, 0, c.window]) assert.deepEqual([judge([c], c.at + d).hit, judge([c], c.at + d).part], [true, c.part], `${i}`);
    assert.equal(judge([c], c.at - c.window - 1).hit, false);
    assert.equal(judge([c], c.at + c.window + 1).hit, false);
  }
});

test('첫 고리가 나타나기 전에 누른 것은 세지 않고, 고리 사이에 누르면 앞의 것이 늦은 것', () => {
  const cs = makeChecks();
  assert.equal(judge(cs, cs[0].from - 1), null);
  const r = judge(cs, cs[1].from - 1);
  assert.deepEqual([r.index, r.hit, r.off > 0], [0, false, true]);
});

test('맞춘 부위의 피해를 주고, 빗나가거나 누르지 않으면 0', () => {
  const b = newBattle();
  const cs = makeChecks();
  const i = cs.findIndex((c) => c.part === 'head');
  assert.equal(heroStrikes(b, cs, judge(cs, cs[i].at)), PARTS.head.damage);
  assert.equal(heroStrikes(b, cs, judge(cs, cs[i].from)), 0);
  assert.equal(heroStrikes(b, cs, null), 0);
  assert.equal(b.enemy, FIGHTERS.enemy.hp - PARTS.head.damage);
  assert.equal(b.attacks.length, 3);
});

test('아픈 부위일수록 판정이 좁다', () => {
  const list = Object.values(PARTS).sort((a, b) => a.damage - b.damage);
  list.forEach((p, i) => assert.ok(!i || p.window < list[i - 1].window));
});

test('체력이 다하면 승부가 난다', () => {
  const b = newBattle();
  while (!b.winner) enemyStrikes(b);
  assert.deepEqual([b.winner, b.hero], ['enemy', 0]);
  const c = newBattle();
  c.enemy = 1;
  const cs = makeChecks();
  heroStrikes(c, cs, judge(cs, cs[0].at));
  assert.equal(c.winner, 'hero');
});
