// 전투 연출 순서표 시험: 연출을 끝까지 재생한 모습이 규칙의 결과와 같은지, 읽을 수 있는 순서인지
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_DATA } from '../data/index.js';
import { createGame, planSide, startBattle, runNextTick, unitById, stats } from '../src/rules/index.js';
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
  }
  return out;
}

test('모든 전투 구조에서 연출을 끝까지 재생하면 위치와 체력이 규칙의 결과와 같다', () => {
  const { turnMode, aimMode } = GAME_DATA.rules;
  let scenes = 0;
  try {
    for (const mode of ['stage', 'classic', 'push', 'windup']) {
      for (const aim of ['typed', 'tile']) {
        for (const map of GAME_DATA.maps) {
          for (let stage = 0; stage < 3; stage++) {
            Object.assign(GAME_DATA.rules, { turnMode: mode, aimMode: aim });
            const g = createGame(GAME_DATA, map.id);
            while (!g.winner && g.turn < 12) {
              if (mode === 'stage' && stage) for (const u of g.units) u.stage = stage;
              for (const side of ['player', 'enemy']) planSide(g, side);
              startBattle(g);
              while (g.phase === 'execute') {
                const before = shown(g);
                runNextTick(g);
                const scene = buildScene(g.events, before, { styleOf: styleOf(g), finale: !!g.winner, closeup: ['all', 'big', 'off'][g.turn % 3] });
                assert.deepEqual(replay(before, scene), shown(g), `${mode} ${aim} ${map.id} ${g.turn}턴`);
                assert.ok(scene.cues.every((c, i) => c.at >= (scene.cues[i - 1]?.at ?? 0) && c.at <= scene.length));
                const falls = scene.cues.filter((c) => c.type === 'fall').map((c) => c.unitId).sort();
                assert.deepEqual(falls, g.units.filter((u) => u.hp <= 0 && before[u.id].hp > 0).map((u) => u.id).sort());
                assert.ok(scene.length < 14000, `너무 김: ${scene.length}`);
                scenes++;
              }
            }
          }
        }
      }
    }
  } finally { Object.assign(GAME_DATA.rules, { turnMode, aimMode }); }
  assert.ok(scenes > 200);
});

const duel = { 1: { x: 1, y: 1, hp: 5 }, 2: { x: 2, y: 1, hp: 5 }, 3: { x: 3, y: 1, hp: 9 } };

test('같은 시기의 공격은 한 명씩 보여주고, 서로 쓰러뜨리면 둘 다 공격한 뒤에 함께 쓰러진다', () => {
  const s = buildScene([mark('moves'), mark('pushes'), mark('actions'), hit(1, 2, 5), hit(2, 1, 5), mark('after')], duel);
  const [a, b] = s.cues.filter((c) => c.type === 'act');
  assert.deepEqual([a.unitId, b.unitId], [1, 2]);
  assert.ok(b.at > at(s, 'hit', 2), '앞 공격이 맞은 뒤에 다음 공격');
  assert.equal(at(s, 'fall', 1), at(s, 'fall', 2));
  assert.ok(at(s, 'fall', 1) > at(s, 'hit', 1));
});

test('이동은 모두 함께, 공격보다 먼저 보여준다', () => {
  const move = (unitId, y) => ({ type: 'move', unitId, path: [{ x: duel[unitId].x, y: 1 }, { x: duel[unitId].x, y }] });
  const s = buildScene([mark('moves'), move(1, 2), move(2, 2), mark('pushes'), mark('actions'), hit(3, 1, 2), mark('after')], duel);
  assert.equal(at(s, 'path', 1), at(s, 'path', 2));
  assert.ok(at(s, 'act', 3) > at(s, 'path', 1));
});

test('돌진: 달리고 부딪히고 쓰러진 칸으로 들어가는 순서로 보여준다. 같은 시기에 공격도 하는 적은 그 뒤에 쓰러진다', () => {
  const run = (from, to) => ({ type: 'move', unitId: 1, dash: true, path: [{ x: from, y: 1 }, { x: to, y: 1 }] });
  const events = [mark('moves'), hit(1, 2, 3), hit(1, 2, 3), run(1, 2), mark('pushes'), mark('actions')];
  const s = buildScene([...events, mark('after')], duel);
  assert.ok(at(s, 'hit', 2) < at(s, 'fall', 2) && at(s, 'fall', 2) < at(s, 'path', 1));
  assert.equal(s.cues.filter((c) => c.type === 'fall').length, 1);
  const both = buildScene([...events, hit(2, 3, 1), mark('after')], duel);
  assert.ok(at(both, 'fall', 2) > at(both, 'hit', 3));
});

test('2단계 기술에만 이름 장면이 나오고, 피해가 클수록 오래 멈추고 크게 흔들린다', () => {
  const by = (stage, damage) => buildScene([mark('actions'), { type: 'skill', unitId: 1, name: '기술', stage }, hit(1, 3, damage)], duel);
  assert.equal(at(by(1, 2), 'cutin'), undefined);
  assert.ok(at(by(2, 2), 'cutin') < at(by(2, 2), 'act'));
  const [weak, strong] = [by(1, 2), by(1, 8)].map((s) => s.cues.find((c) => c.type === 'impact'));
  assert.ok(strong.stop > weak.stop && strong.shake > weak.shake);
});

test('클로즈업: 그 시기에 혼자 행동하거나 2단계 기술을 쓸 때만 나온다', () => {
  const shot = (events, closeup = 'all') => buildScene(events, duel, { closeup }).cues.find((c) => c.type === 'close');
  const skill = (stage) => ({ type: 'skill', unitId: 1, name: '기술', stage });
  const move = { type: 'move', unitId: 3, path: [{ x: 3, y: 1 }, { x: 3, y: 2 }] };
  const solo = shot([mark('actions'), hit(1, 2, 3), hit(1, 3, 2)]);
  assert.equal(solo.unitId, 1);
  assert.deepEqual(solo.cast.map((c) => [c.id, c.hp, c.damage]), [[2, 5, 3], [3, 9, 2]]);
  assert.ok(0 < solo.actAt && solo.actAt < solo.hitAt && solo.hitAt < solo.ms);
  assert.equal(shot([mark('actions'), hit(1, 3, 2), hit(2, 3, 2)]), undefined, '둘이 공격');
  assert.equal(shot([mark('moves'), move, mark('actions'), hit(1, 2, 2)]), undefined, '다른 캐릭터가 이동');
  assert.equal(shot([mark('moves'), { type: 'status', unitId: 3, text: '충전 1단계', stage: 1 }, mark('actions'), hit(1, 2, 2)]), undefined, '다른 캐릭터가 충전');
  assert.equal(shot([mark('actions'), { type: 'miss', attackerId: 1, x: 5, y: 5 }]), undefined, '빗나감');
  assert.ok(shot([mark('actions'), skill(2), hit(1, 3, 2), hit(2, 3, 2)]).big, '함께 행동해도 2단계 기술');
  assert.equal(shot([mark('actions'), hit(1, 2, 3)], 'big'), undefined);
  assert.ok(shot([mark('actions'), skill(2), hit(1, 2, 3)], 'big'));
  const off = buildScene([mark('actions'), skill(2), hit(1, 2, 3)], duel, { closeup: 'off' });
  assert.ok(at(off, 'close') == null && at(off, 'cutin') != null, '끄면 이름 장면');
});

test('시너지는 두 캐릭터의 장면으로 나오고, 끄면 글로만 나온다', () => {
  const ev = [1, 2].map((unitId) => ({ type: 'synergy', unitId, text: `피해 +${unitId}` }));
  const s = buildScene(ev, duel, { closeup: 'all' });
  assert.deepEqual(s.cues.find((c) => c.type === 'duet').ids, [1, 2]);
  assert.equal(at(s, 'pop'), undefined);
  assert.equal(at(buildScene(ev, duel, { closeup: 'off' }), 'duet'), undefined);
});

test('아무 일도 없으면 기다리지 않는다', () => {
  assert.equal(buildScene([mark('moves'), mark('pushes'), mark('actions'), mark('after')], duel).length, 0);
});
