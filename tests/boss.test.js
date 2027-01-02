// 보스전 시험: 부위마다 따로 행동하고, 부서지면 쓸 수 없는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_DATA } from '../data/index.js';
import { hexDistance } from '../src/hex.js';
import {
  aliveUnits, apart, cellsOf, isIdle, isSeen, planAttack, planMove, planOf, planSide, planSkill, planWait, runNextTurn, startBattle, stats, unitAt,
} from '../src/rules/index.js';
import { fight } from './help.js';

/** place: { 캐릭터: [x, y] } */
function boss(place) {
  const g = fight('boss', Object.keys(place).map((character, i) => ({ character, x: i % 3, y: 2 + Math.floor(i / 3) })));
  const of = (id) => g.units.find((u) => u.character === id);
  for (const [id, [x, y]] of Object.entries(place)) Object.assign(of(id), { x, y });
  return [g, of, () => g.units.filter((u) => u.body)];
}
function pass(g, turns) {
  const end = g.turn + turns;
  while (g.turn < end && !g.winner) {
    if (g.phase === 'plan') startBattle(g);
    runNextTurn(g);
  }
}

test('부위마다 혼자 하는 행동이 있고, 차지한 칸은 이어져 있으며 서로 겹치지 않는다', () => {
  const [g, , parts] = boss({ sweeper: [0, 4] });
  const all = parts().flatMap((u) => cellsOf(u).map((c) => `${c.x},${c.y}`));
  assert.equal(parts().length, 4);
  assert.equal(new Set(all).size, all.length);
  for (const u of parts()) {
    assert.ok(stats(g, u).attack);
    assert.deepEqual([u.x, u.y], [u.cells[0].x, u.cells[0].y]);
    for (const c of u.cells) { assert.equal(unitAt(g, c.x, c.y), u); assert.ok(u.cells.some((d) => hexDistance(c, d) === 1)); }
    assert.ok(parts().some((v) => v !== u && apart(u, v) === 1), '몸에 붙어 있음');
  }
  assert.equal(parts().filter((u) => stats(g, u).core).length, 1);
});

test('한 턴에 여러 부위가 함께 발동하고, 한 부위가 기절해도 나머지는 그대로 한다', () => {
  const [g, of] = boss({ mender: [7, 4], disruptor: [5, 1] });
  const m = of('mender');
  assert.ok(planAttack(g, of('bossRight'), 7, 4)); // 4턴, 6 피해
  assert.ok(planAttack(g, of('bossLegs'), 8, 4)); // 4턴, 5 피해
  planWait(g, m, 9);
  planWait(g, of('disruptor'), 9);
  pass(g, 4);
  assert.equal(stats(g, m).hp - m.hp, 11);
  m.hp = 20;
  assert.ok(planAttack(g, of('bossRight'), 7, 4));
  assert.ok(planAttack(g, of('bossLegs'), 8, 4));
  Object.assign(g.plans[of('disruptor').id], { at: g.turn });
  g.plans[of('disruptor').id] = { action: 'none', path: [] };
  assert.ok(planAttack(g, of('disruptor'), 7, 2)); // 4턴: 같은 턴이면 그대로 나가므로 한 턴 당김
  planOf(g, of('disruptor')).at -= 1;
  pass(g, 4);
  assert.equal(stats(g, m).hp - m.hp, 5, '오른팔만 막힘');
});

test('범위 공격은 걸친 부위마다 한 번씩만 맞힌다', () => {
  const [g, of, parts] = boss({ sweeper: [6, 4] });
  assert.ok(planSkill(g, of('sweeper'), 8, 4, { skill: 'second' })); // 보일러 폭발 16, 2칸 안 8
  const before = parts().map((u) => u.hp);
  pass(g, 8);
  assert.deepEqual(parts().map((u, i) => before[i] - u.hp), [8, 8, 16, 8]);
});

test('관통탄은 한 줄에 있는 부위를 한 번씩, 산탄이 아닌 탄환은 앞의 부위만 맞힌다', () => {
  for (const [act, want] of [['skill', [0, 0, 11, 11]], ['attack', [0, 0, 7, 0]]]) {
    const [g, of, parts] = boss({ gunner: [4, 4] });
    assert.ok((act === 'skill' ? planSkill : planAttack)(g, of('gunner'), 5, 4));
    const before = parts().map((u) => u.hp);
    for (const u of parts()) planWait(g, u, 20);
    pass(g, act === 'skill' ? 7 : 4);
    assert.deepEqual(parts().map((u, i) => before[i] - u.hp), want);
  }
});

test('부서진 부위는 행동하지 못하고 칸이 비며, 나머지는 계속 싸운다', () => {
  const [g, of] = boss({ mender: [7, 4] });
  const legs = of('bossLegs');
  legs.hp = 1;
  assert.ok(planAttack(g, of('mender'), 7, 4));
  planWait(g, legs, 9);
  pass(g, 3);
  assert.equal(legs.hp, 0);
  assert.equal(g.winner, null);
  assert.equal(unitAt(g, 8, 4), undefined);
  if (g.phase === 'plan') { planSide(g, 'enemy'); assert.ok(!planOf(g, legs).busy || legs.hp === 0); }
  const at = cellsOf(of('bossTorso')).map((c) => c.x);
  pass(g, 12);
  assert.deepEqual(cellsOf(of('bossTorso')).map((c) => c.x), at, '다리를 잃으면 움직이지 못함');
});

test('몸통을 부수면 나머지 부위도 무너지고 승리한다', () => {
  const [g, of, parts] = boss({ mender: [11, 4] });
  of('bossTorso').hp = 1;
  assert.ok(planAttack(g, of('mender'), 11, 4));
  pass(g, 3);
  assert.equal(g.winner, 'player');
  assert.ok(parts().every((u) => u.hp === 0));
});

test('밀거나 끌어당겨도 움직이지 않고, 맞은 부위의 충전만 끊긴다', () => {
  for (const [who, place, skill] of [['disruptor', [7, 4], 'push'], ['chainer', [5, 4], null]]) {
    const [g, of, parts] = boss({ [who]: place });
    const where = JSON.stringify(parts().map((u) => u.cells));
    assert.ok(planSkill(g, of('bossTorso'), ...place));
    assert.ok(planAttack(g, of('bossLegs'), 8, 4));
    assert.ok(planSkill(g, of(who), place[0] + 1, 4, { skill }));
    pass(g, 2);
    assert.equal(JSON.stringify(parts().map((u) => u.cells)), where);
    assert.ok(isIdle(g, of('bossLegs')));
    assert.equal(planOf(g, of('bossTorso')).action, 'skill');
  }
});

test('감시는 범위에 걸친 부위의 행동만 공개한다', () => {
  const [g, of] = boss({ watcher: [5, 0] });
  for (const u of ['bossRight', 'bossLeft']) assert.ok(planAttack(g, of(u), ...(u === 'bossRight' ? [5, 1] : [5, 1])));
  assert.ok(planSkill(g, of('watcher'), 7, 1));
  pass(g, 1);
  assert.deepEqual([isSeen(g, of('bossRight')), isSeen(g, of('bossLeft'))], [true, false]);
});

test('거신의 걸음은 몸 전체를 옮기고, 다른 부위의 충전은 이어지며, 막는 적은 부딪혀 다친다', () => {
  const [g, of, parts] = boss({ mender: [0, 0], trapper: [5, 2] });
  const before = parts().map((u) => u.x);
  g.mines.push({ x: 7, y: 4, side: 'player', by: of('trapper').id, power: 8 });
  assert.ok(planMove(g, of('bossLegs'), 7, 4));
  assert.ok(planSkill(g, of('bossTorso'), 5, 2));
  planWait(g, of('mender'), 9);
  planWait(g, of('trapper'), 9);
  pass(g, 4);
  assert.deepEqual(parts().map((u, i) => before[i] - u.x), [1, 1, 1, 1], '둘째 칸은 테오에 막힘');
  assert.equal(stats(g, of('trapper')).hp - of('trapper').hp, 3);
  assert.equal(stats(g, of('bossLegs')).hp - of('bossLegs').hp, 8, '지뢰는 밟은 부위만');
  assert.equal(planOf(g, of('bossTorso')).action, 'skill');
  assert.ok(parts().every((u) => cellsOf(u)[0].x === u.x && cellsOf(u)[0].y === u.y));
});

test('대상 지정은 고른 부위만 노리고, 닿는 칸이 하나라도 있으면 된다', () => {
  const [g, of] = boss({ trapper: [5, 4] });
  const t = of('trapper');
  assert.ok(planAttack(g, t, 9, 4));
  assert.equal(planOf(g, t).targetId, of('bossTorso').id);
  for (const u of aliveUnits(g)) if (u.body) planWait(g, u, 9);
  pass(g, 3);
  assert.equal(stats(g, of('bossTorso')).hp - of('bossTorso').hp, 3);
});

test('모든 아군이 보스전을 끝까지 치를 수 있고, 가만히 있으면 진다', () => {
  for (const crew of [GAME_DATA.roster.slice(0, 4), GAME_DATA.roster.slice(4)]) {
    for (const act of [true, false]) {
      const g = fight('boss', crew);
      while (!g.winner) {
        if (g.phase === 'plan') { if (act) planSide(g, 'player'); planSide(g, 'enemy'); startBattle(g); }
        runNextTurn(g);
      }
      if (!act) assert.equal(g.winner, 'enemy');
    }
  }
});
