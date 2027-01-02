// 전투 연출 순서표 시험: 연출을 끝까지 재생한 모습이 규칙의 결과와 같은지, 읽을 수 있는 순서인지
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_DATA } from '../data/index.js';
import { planSide, startBattle, runNextTurn, unitById, stats } from '../src/rules/index.js';
import { fight, planRandom } from './help.js';
import { buildScene } from '../src/stage/scene.js';

const shown = (g) => Object.fromEntries(g.units.map((u) => [u.id, { x: u.x, y: u.y, hp: u.hp }]));
const styleOf = (g) => (id) => stats(g, unitById(g, id)).strike;
const mark = (name) => ({ type: 'mark', name });
const hit = (attackerId, victimId, damage) => ({ type: 'hit', attackerId, victimId, damage });
const at = (scene, type, id) => scene.cues.find((c) => c.type === type && (id == null || c.unitId === id))?.at;

/** 순서표대로 바꾼 뒤의 모습 */
function replay(units, { cues }) {
  const out = structuredClone(units);
  for (const c of cues) {
    const u = out[c.unitId];
    if (c.type === 'path') Object.assign(u, { x: c.cells.at(-1).x, y: c.cells.at(-1).y });
    if (c.type === 'hit') u.hp = Math.max(0, u.hp - c.damage);
    if (c.type === 'heal') u.hp += c.amount;
    if (c.type === 'fall') u.hp = 0;
  }
  return out;
}

test('연출을 끝까지 재생하면 위치와 체력이 규칙의 결과와 같다', () => {
  let scenes = 0;
  let close = 0;
  for (const map of GAME_DATA.maps) {
    for (let game = 0; game < 16; game++) {
      let seed = game + 1;
      const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
      const g = fight(map.id, GAME_DATA.roster.slice(game % 2 ? 0 : 4).concat(GAME_DATA.roster.slice(0, 4)));
      for (const u of g.units) u.hp += game % 6; // 판마다 조금씩 다르게
      while (!g.winner) {
        if (g.phase === 'plan') {
          for (const side of ['player', 'enemy']) (game < 6 ? planSide(g, side) : planRandom(g, side, rnd)); // 뒤의 판은 모든 기술을 아무렇게나
          startBattle(g);
        }
        const before = shown(g);
        runNextTurn(g);
        const scene = buildScene(g.events, before, { styleOf: styleOf(g), finale: !!g.winner, heavy: game % 2 ? g.heavy : [] });
        assert.deepEqual(replay(before, scene), shown(g), `${map.id} ${g.turn}턴`);
        assert.ok(scene.cues.every((c, i) => c.at >= (scene.cues[i - 1]?.at ?? 0) && c.at <= scene.length));
        const falls = scene.cues.filter((c) => c.type === 'fall').map((c) => c.unitId).sort();
        assert.deepEqual(falls, g.units.filter((u) => u.hp <= 0 && before[u.id].hp > 0).map((u) => u.id).sort());
        assert.ok(scene.length < 14000, `너무 김: ${scene.length}`);
        scenes++;
        close += scene.cues.filter((c) => c.type === 'close').length;
      }
    }
  }
  assert.ok(scenes > 100 && close > 5);
});

const duel = { 1: { x: 1, y: 1, hp: 5 }, 2: { x: 2, y: 1, hp: 5 }, 3: { x: 3, y: 1, hp: 9 } };

test('같은 턴의 공격은 한 명씩 보여주고, 서로 쓰러뜨리면 둘 다 공격한 뒤에 함께 쓰러진다', () => {
  const s = buildScene([mark('moves'), mark('pushes'), mark('actions'), hit(1, 2, 5), hit(2, 1, 5), mark('after')], duel);
  const [a, b] = s.cues.filter((c) => c.type === 'act');
  assert.deepEqual([a.unitId, b.unitId], [1, 2]);
  assert.ok(b.at > at(s, 'hit', 2), '앞 공격이 맞은 뒤에 다음 공격');
  assert.equal(at(s, 'fall', 1), at(s, 'fall', 2));
  assert.ok(at(s, 'fall', 1) > at(s, 'hit', 1));
});

test('이동은 모두 함께 보여준다', () => {
  const move = (unitId) => ({ type: 'move', unitId, path: [{ x: duel[unitId].x, y: 1 }, { x: duel[unitId].x, y: 2 }] });
  const s = buildScene([mark('moves'), move(1), move(2), mark('actions'), mark('after')], duel);
  assert.equal(at(s, 'path', 1), at(s, 'path', 2));
});

test('돌진: 달리고 부딪히고 쓰러진 칸으로 들어가는 순서로 보여준다. 같은 턴에 행동이 남은 적은 그 뒤에 쓰러진다', () => {
  const run = (from, to) => ({ type: 'move', unitId: 1, dash: true, path: [{ x: from, y: 1 }, { x: to, y: 1 }] });
  const events = [mark('moves'), hit(1, 2, 3), hit(1, 2, 3), run(1, 2), mark('pushes'), mark('actions')];
  const s = buildScene([...events, mark('after')], duel);
  assert.ok(at(s, 'hit', 2) < at(s, 'fall', 2) && at(s, 'fall', 2) < at(s, 'path', 1));
  assert.equal(s.cues.filter((c) => c.type === 'fall').length, 1);
  const both = buildScene([...events, hit(2, 3, 1), mark('after')], duel);
  assert.ok(at(both, 'fall', 2) > at(both, 'hit', 3));
});

test('피해가 클수록 오래 멈추고 크게 흔들린다', () => {
  const [weak, strong] = [2, 8].map((n) => buildScene([mark('actions'), hit(1, 3, n)], duel).cues.find((c) => c.type === 'impact'));
  assert.ok(strong.stop > weak.stop && strong.shake > weak.shake);
});

test('클로즈업: 큰 기술을 쓴 캐릭터만 나오고, 맞힌 상대와 피해를 함께 보여준다', () => {
  const shot = (events, heavy) => buildScene(events, duel, { heavy }).cues.find((c) => c.type === 'close');
  const big = shot([mark('actions'), hit(1, 2, 3), hit(1, 3, 2), hit(2, 3, 1)], [1]);
  assert.equal(big.unitId, 1);
  assert.deepEqual(big.cast.map((c) => [c.id, c.damage]), [[2, 3], [3, 2]]);
  assert.ok(0 < big.actAt && big.actAt < big.hitAt && big.hitAt < big.ms);
  assert.equal(shot([mark('actions'), hit(1, 2, 3)], []), undefined, '큰 기술이 아님');
  assert.equal(shot([mark('actions'), { type: 'miss', attackerId: 1, x: 5, y: 5 }], [1]), undefined, '빗나감');
});

test('이동은 앞의 공격과 쓰러짐을 다 보여준 뒤에 나온다', () => {
  const move = { type: 'move', unitId: 3, path: [{ x: 3, y: 1 }, { x: 3, y: 2 }] };
  const s = buildScene([mark('pushes'), mark('actions'), hit(1, 2, 5), mark('after'), mark('next'), mark('moves'), move, mark('actions'), mark('after')], duel);
  assert.ok(at(s, 'fall', 2) < at(s, 'path', 3));
});

test('아무 일도 없으면 기다리지 않는다', () => {
  assert.equal(buildScene([mark('moves'), mark('pushes'), mark('actions'), mark('after')], duel).length, 0);
});
