// 스킬체크 전투(skillcheck/)의 규칙 시험
import test from 'node:test';
import assert from 'node:assert/strict';
import { CHECKS, FIGHTERS, PARTS } from '../skillcheck/data.js';
import { enemyStrikes, heroStrikes, judge, makeChecks, newBattle } from '../skillcheck/rules.js';

test('공격 한 번에 모든 부위가 적어도 한 번씩, 판정이 겹치지 않게 함께 뜬다', () => {
  for (let n = 0; n < 300; n++) {
    const cs = makeChecks();
    assert.equal(cs.length, CHECKS.count);
    assert.deepEqual([...new Set(cs.map((c) => c.part))].sort(), Object.keys(PARTS).sort());
    cs.forEach((c, i) => {
      assert.ok(c.at - c.from >= CHECKS.again, '고리를 볼 시간이 있음');
      if (!i) return;
      assert.ok(c.at - c.window - cs[i - 1].until >= CHECKS.apart[0] - 1, '판정은 서로 떨어져 있음');
      assert.ok(c.from >= cs[i - 1].from, '먼저 올 고리가 먼저 나타남');
      const same = cs.slice(0, i).find((d) => d.part === c.part);
      assert.ok(!same || c.from > same.until, '같은 부위에 고리가 둘 뜨지 않음');
    });
    assert.ok(cs.some((c) => cs.filter((d) => d.from <= c.from && d.until >= c.from).length >= 3), '여러 고리가 함께 떠 있음');
    assert.ok(cs.at(-1).until < 6500, '한 번의 공격이 너무 길지 않음');
  }
});

test('누른 때의 부위를 때리고, 범위의 끝까지 맞은 것으로 본다', () => {
  for (const [i, c] of makeChecks().entries()) {
    for (const d of [-c.window, 0, c.window]) assert.deepEqual([judge([c], c.at + d).hit, judge([c], c.at + d).part], [true, c.part], `${i}`);
    assert.equal(judge([c], c.at - c.window - 1).hit, false);
    assert.equal(judge([c], c.at + c.window + 1).hit, false);
  }
});

test('어느 때에 눌러도 맞는 부위는 많아야 하나이고, 빗나가면 판정이 가장 가까운 부위로 본다', () => {
  for (let n = 0; n < 50; n++) {
    const cs = makeChecks();
    for (let t = 0; t < cs.at(-1).until + 200; t += 5) assert.ok(cs.filter((c) => Math.abs(t - c.at) <= c.window).length <= 1);
    assert.equal(judge(cs, CHECKS.ready), null, '한참 일찍 누른 것은 세지 않음');
    const late = judge(cs, cs[0].until + 20);
    assert.deepEqual([late.index, late.hit, late.off > 0], [0, false, true]);
    const early = judge(cs, cs[1].at - cs[1].window - 20);
    assert.deepEqual([early.index, early.hit, early.off < 0], [1, false, true]);
  }
});

test('맞춘 부위의 피해를 주고, 빗나가거나 누르지 않으면 0', () => {
  const b = newBattle();
  const cs = makeChecks();
  const i = cs.findIndex((c) => c.part === 'head');
  assert.equal(heroStrikes(b, cs, judge(cs, cs[i].at)), PARTS.head.damage);
  assert.equal(heroStrikes(b, cs, judge(cs, cs[i].at + cs[i].window + 20)), 0);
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
