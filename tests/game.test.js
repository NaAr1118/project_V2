// 규칙 테스트: `npm test` (GitHub 에 push 하면 Actions 에서도 자동 실행)
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_DATA } from '../data/index.js';
import {
  createGame, key, planMove, planAttack, setTiming, startBattle, runNextTick, planOf, unitAt,
  reachableTiles, stats,
} from '../src/rules/index.js';
import { hexDistance, hexNeighbors } from '../src/hex.js';
import { planSide } from '../src/rules/index.js';

// 이 파일의 이전 규칙 테스트는 이전 기본값 기준. 세 지정 유형은 아래쪽 typedGame 에서 따로 켠다
Object.assign(GAME_DATA.rules, { turnMode: 'classic', aimMode: 'tile' });
GAME_DATA.relations = []; // 시너지는 tests/synergy.test.js 에서 따로 켠다

const fresh = (id = 'skirmish') => createGame(GAME_DATA, id);
const runAll = (g) => { startBattle(g); while (g.phase === 'execute') runNextTick(g); };

test('모든 맵이 오류 없이 로드된다', () => {
  for (const m of GAME_DATA.maps) {
    const g = createGame(GAME_DATA, m.id);
    const spots = new Set();
    for (const u of g.units) {
      assert.ok(u.x < g.width && u.y < g.height, `${m.id}: 캐릭터가 맵 밖`);
      spots.add(key(u.x, u.y));
    }
    assert.equal(spots.size, g.units.length, `${m.id}: 같은 칸에 캐릭터 두 명`);
  }
});

test('모든 캐릭터 데이터에 필수 값이 있다', () => {
  for (const [id, c] of Object.entries(GAME_DATA.characters)) {
    for (const f of ['hp', 'speed', 'damage']) assert.ok(c[f] > 0, `${id}.${f}`);
    assert.ok(c.range[0] <= c.range[1], `${id}.range`);
  }
});

test('헥스 이웃은 6개이고 모두 거리 1', () => {
  for (const [x, y] of [[3, 2], [3, 3]]) {
    const ns = hexNeighbors(x, y);
    assert.equal(ns.length, 6);
    for (const n of ns) assert.equal(hexDistance({ x, y }, n), 1);
  }
});

test('행동 시기는 1 ~ 속도 사이로 제한된다', () => {
  const g = fresh();
  const u = g.units[0];
  setTiming(g, u, 99);
  assert.equal(planOf(g, u).timing, stats(g, u).speed);
  setTiming(g, u, -3);
  assert.equal(planOf(g, u).timing, 1);
});

test('이동은 인접 1칸만 가능', () => {
  const g = fresh();
  const u = g.units[0];
  for (const k of reachableTiles(g, u).keys()) {
    const [x, y] = k.split(',').map(Number);
    assert.ok(hexDistance(u, { x, y }) <= GAME_DATA.rules.moveRange);
  }
  assert.equal(planMove(g, u, u.x + 2, u.y), false);
});

test('높은 시기가 먼저: 빠른 이동이 늦은 공격을 피한다', () => {
  const g = fresh();
  const a = g.units[0]; const b = g.units.find((u) => u.side === 'enemy');
  b.x = 2; b.y = 1; a.x = 1; a.y = 1;
  planAttack(g, b, a.x, a.y); setTiming(g, b, 1);
  planMove(g, a, 0, 1); setTiming(g, a, 3);
  const hp = a.hp;
  runAll(g);
  assert.equal(a.hp, hp, '먼저 피했으므로 피해 없음');
});

test('같은 시기의 공격은 동시에 처리된다 (서로 쓰러뜨릴 수 있음)', () => {
  const g = fresh();
  const a = g.units[0]; const b = g.units.find((u) => u.side === 'enemy');
  a.x = 1; a.y = 1; b.x = 2; b.y = 1; a.hp = 1; b.hp = 1;
  planAttack(g, a, b.x, b.y); setTiming(g, a, 3);
  planAttack(g, b, a.x, a.y); setTiming(g, b, 3);
  runAll(g);
  assert.equal(a.hp, 0);
  assert.equal(b.hp, 0);
});

test('같은 칸으로 동시에 이동하면 둘 다 멈춘다', () => {
  const g = fresh();
  const a = g.units[0]; const b = g.units.find((u) => u.side === 'enemy');
  a.x = 2; a.y = 2; b.x = 4; b.y = 2;
  planMove(g, a, 3, 2); setTiming(g, a, 2);
  planMove(g, b, 3, 2); setTiming(g, b, 2);
  runAll(g);
  assert.ok(!unitAt(g, 3, 2));
});

test('AI끼리 붙여도 게임이 끝난다', () => {
  for (const m of GAME_DATA.maps) {
    const g = createGame(GAME_DATA, m.id);
    let guard = 0;
    while (!g.winner && guard++ < 200) {
      planSide(g, 'player');
      planSide(g, 'enemy');
      runAll(g);
    }
    assert.ok(g.winner, `${m.id}: 승부가 나지 않음`);
  }
});

// ---------- 기술 ----------
import { planSkill, skillReady } from '../src/rules/index.js';

const byChar = (g, c) => g.units.find((u) => u.character === c);
const enemies = (g) => g.units.filter((u) => u.side === 'enemy');

test('과열 사격: 목표와 주변 적에게 피해', () => {
  const g = fresh();
  const s = byChar(g, 'sweeper');
  const [e1, e2] = enemies(g);
  s.x = 1; s.y = 2; e1.x = 3; e1.y = 2; e2.x = 4; e2.y = 2;
  const h1 = e1.hp; const h2 = e2.hp;
  assert.ok(planSkill(g, s, 3, 2));
  runAll(g);
  assert.ok(e1.hp < h1 && e2.hp < h2);
  assert.equal(skillReady(g, s), false, '재사용 대기 중');
});

test('교란탄: 아직 행동 전인 적의 시기를 늦춘다', () => {
  const g = fresh();
  const d = byChar(g, 'disruptor');
  const e = enemies(g)[0];
  d.x = 2; d.y = 2; e.x = 4; e.y = 2;
  planSkill(g, d, 4, 2); setTiming(g, d, 7);
  planAttack(g, e, 3, 2); setTiming(g, e, 3); // 시기 3 → -1 이므로 취소
  runAll(g);
  assert.ok(g.log.some((l) => l.includes('취소')));
});

test('교란탄: 4 늦춘 시기가 1 이상이면 그 시기에 행동', () => {
  const g = fresh();
  const d = byChar(g, 'disruptor');
  const e = byChar(g, 'hound'); // 속도 6
  e.x = 4; e.y = 2; d.x = 2; d.y = 2;
  planSkill(g, d, 4, 2); setTiming(g, d, 7);
  planMove(g, e, 5, 2); setTiming(g, e, 5);
  startBattle(g);
  runNextTick(g); // 시기 7: 교란탄
  assert.equal(planOf(g, e).timing, 1);
  while (g.phase === 'execute') runNextTick(g);
  assert.equal(e.x, 5, '시기 1에 결국 이동');
});

test('현장 수리: 아군 체력 회복 (최대치 넘지 않음)', () => {
  const g = fresh();
  const m = byChar(g, 'mender');
  const ally = byChar(g, 'sweeper');
  m.x = 2; m.y = 2; ally.x = 3; ally.y = 2; ally.hp = 2;
  assert.ok(planSkill(g, m, 3, 2));
  runAll(g);
  assert.equal(ally.hp, 7);
});

/** 캐릭터 데이터 일부를 바꾼 새 게임 (원본 데이터는 그대로) */
function withChars(patch, id = 'skirmish') {
  const chars = JSON.parse(JSON.stringify(GAME_DATA.characters));
  for (const [c, v] of Object.entries(patch)) Object.assign(chars[c], v);
  return createGame({ ...GAME_DATA, characters: chars }, id);
}

test('증기 장막(barrier 기술): 그 칸으로 이동할 수 없고 다음 턴 끝에 사라짐', () => {
  const g = withChars({ watcher: { skill: { name: '증기 장막', kind: 'barrier', range: [1, 4], duration: 1, cooldown: 1 } } });
  const w = byChar(g, 'watcher');
  const e = enemies(g)[0];
  w.x = 0; w.y = 2; e.x = 4; e.y = 2;
  planSkill(g, w, 3, 2); setTiming(g, w, 5);
  planMove(g, e, 3, 2); setTiming(g, e, 1);
  runAll(g);
  assert.equal(e.x, 4, '장막에 막혀 이동 실패');
  assert.equal(reachableTiles(g, e).has('3,2'), false);
  runAll(g); // 2턴
  assert.equal(g.barriers.length, 0);
});

// ---------- 속도 · 충전 공격 ----------
import { chargeOf, computeDamage, speedOf } from '../src/rules/index.js';

test('모든 캐릭터 속도는 1~9', () => {
  for (const [id, c] of Object.entries(GAME_DATA.characters)) assert.ok(c.speed >= 1 && c.speed <= 9, id);
});

test('속도가 9를 넘어도 행동 시기는 9까지', () => {
  const g = withChars({ sweeper: { speed: 12 } });
  const s = byChar(g, 'sweeper');
  assert.equal(speedOf(g, s), 9);
  setTiming(g, s, 12);
  assert.equal(planOf(g, s).timing, 9);
});

test('충전 공격: 시기를 낮출수록 피해 증가, 최대 단계까지', () => {
  const g = fresh();
  const s = byChar(g, 'sweeper'); // 속도 4
  const e = enemies(g)[0];
  s.x = 2; s.y = 2; e.x = 3; e.y = 2;
  planAttack(g, s, 3, 2);
  const base = computeDamage(g, s, e);
  assert.equal(chargeOf(g, s), 0);
  setTiming(g, s, 2);
  assert.equal(chargeOf(g, s), 2);
  assert.equal(computeDamage(g, s, e), base + 2 * GAME_DATA.rules.charge.perStage);
  setTiming(g, s, 1);
  assert.equal(chargeOf(g, s), Math.min(3, GAME_DATA.rules.charge.maxStage));
});

test('충전 공격: 실제 피해에 반영되고 기술에는 적용되지 않음', () => {
  const g = fresh();
  const s = byChar(g, 'sweeper');
  const e = enemies(g)[0];
  s.x = 2; s.y = 2; e.x = 3; e.y = 2; e.hp = 50;
  planAttack(g, s, 3, 2); setTiming(g, s, 1);
  const expect = computeDamage(g, s, e);
  runAll(g);
  assert.equal(50 - e.hp, expect);
  assert.ok(expect > computeDamage(g, s, e, 0));
  planSkill(g, s, 3, 2); setTiming(g, s, 1);
  assert.equal(chargeOf(g, s), 0);
});

test('충전 단계는 계획 시점 기준: 교란탄으로 미뤄져도 늘지 않음', () => {
  // 적(경비대)이 와해꾼의 교란탄을 쓰는 상황을 만들어 플레이어 공격을 미룸
  const g = fresh();
  const s = byChar(g, 'sweeper'); // 속도 4
  const e = enemies(g)[0];
  s.x = 2; s.y = 2; e.x = 3; e.y = 2;
  e.character = 'disruptor'; e.hp = 50;
  planOf(g, e).timing = 7;
  planSkill(g, e, 2, 2);
  planAttack(g, s, 3, 2); setTiming(g, s, 4); // 충전 0
  // 시기 4 → 0 이면 취소되므로 power 를 1로 낮춤
  g.data = { ...g.data, characters: { ...g.data.characters, disruptor: { ...g.data.characters.disruptor, skill: { ...g.data.characters.disruptor.skill, power: 1 } } } };
  startBattle(g);
  runNextTick(g);
  assert.equal(planOf(g, s).timing, 3);
  assert.equal(chargeOf(g, s), 0, '미뤄졌지만 충전은 그대로');
});

// ---------- 주시자의 예측 ----------
const watchDev = (mode, extra = {}) => ({ watcher: { skill: { name: '예측', kind: 'watch', mode, range: [0, 4], radius: 1, cooldown: 0, ...extra } } });

test('구역형(진입): 구역으로 들어오려던 적 전원이 이동 정지', () => {
  const g = withChars(watchDev('zone'));
  const w = byChar(g, 'watcher');
  const [e1, e2] = enemies(g);
  w.x = 1; w.y = 3; e1.x = 5; e1.y = 2; e2.x = 5; e2.y = 4;
  assert.ok(planSkill(g, w, 3, 3, { watchAct: 'move' })); setTiming(g, w, 5);
  planMove(g, e1, 4, 2); setTiming(g, e1, 2); // (4,2)는 (3,3) 이웃
  planMove(g, e2, 4, 3); setTiming(g, e2, 3); // (4,3)도 구역
  runAll(g);
  assert.deepEqual([e1.x, e1.y, e2.x, e2.y], [5, 2, 5, 4]);
});

test('구역형: 다른 행동이나 구역 밖은 걸리지 않음', () => {
  const g = withChars(watchDev('zone'));
  const w = byChar(g, 'watcher');
  const e = enemies(g)[0];
  w.x = 1; w.y = 3; e.x = 6; e.y = 2;
  assert.ok(planSkill(g, w, 3, 3, { watchAct: 'attack' })); setTiming(g, w, 5);
  planMove(g, e, 5, 2); setTiming(g, e, 2);
  runAll(g);
  assert.equal(e.x, 5);
});

test('주시는 주시자의 시기부터 켜짐: 그보다 먼저 행동한 적은 걸리지 않음', () => {
  const g = withChars(watchDev('zone'));
  const w = byChar(g, 'watcher');
  const e = enemies(g)[0];
  w.x = 1; w.y = 3; e.x = 5; e.y = 2;
  assert.ok(planSkill(g, w, 3, 3, { watchAct: 'move' })); setTiming(g, w, 1);
  planMove(g, e, 4, 2); setTiming(g, e, 3);
  runAll(g);
  assert.equal(e.x, 4);
});

test('구역형(공격): 구역 안에서 공격한 적에게 주시자가 반격', () => {
  const g = withChars(watchDev('zone'));
  const w = byChar(g, 'watcher');
  const m = byChar(g, 'mender');
  const e = enemies(g)[0];
  w.x = 1; w.y = 2; m.x = 3; m.y = 2; e.x = 4; e.y = 2; e.hp = 50;
  assert.ok(planSkill(g, w, 4, 2, { watchAct: 'attack' })); setTiming(g, w, 5);
  planAttack(g, e, 3, 2); setTiming(g, e, 2);
  runAll(g);
  assert.equal(50 - e.hp, computeDamage(g, w, e, 0));
  assert.ok(m.hp < stats(g, m).hp, '공격 자체는 들어감');
});

test('시기형: 주시자와 같은 시기에 행동한 적은 대가, 다른 시기는 무사', () => {
  const g = withChars(watchDev('timing'));
  const w = byChar(g, 'watcher');
  const [e1, e2] = enemies(g);
  w.x = 0; w.y = 0; e1.x = 5; e1.y = 2; e2.x = 5; e2.y = 4;
  assert.ok(planSkill(g, w, 0, 0)); setTiming(g, w, 2);
  planMove(g, e1, 4, 2); setTiming(g, e1, 2);
  planMove(g, e2, 4, 4); setTiming(g, e2, 1);
  runAll(g);
  assert.equal(e1.x, 5, '시기 2 → 정지');
  assert.equal(e2.x, 4, '시기 1 → 통과');
});

test('표적형: 지정 아군을 노린 공격은 공격자에게 반사', () => {
  const g = withChars(watchDev('target'));
  const w = byChar(g, 'watcher');
  const m = byChar(g, 'mender');
  const e = enemies(g)[0];
  w.x = 1; w.y = 2; m.x = 3; m.y = 2; e.x = 4; e.y = 2; e.hp = 50;
  assert.equal(planSkill(g, w, 4, 4), false, '빈 칸은 지정 불가');
  assert.ok(planSkill(g, w, 3, 2)); setTiming(g, w, 5);
  planAttack(g, e, 3, 2); setTiming(g, e, 1);
  const mhp = m.hp;
  runAll(g);
  assert.equal(m.hp, mhp);
  assert.ok(e.hp < 50);
});

test('노출: 이번 턴 받는 피해 증가, 턴이 끝나면 풀림', () => {
  const g = withChars(watchDev('timing', { penalty: { move: 'expose' } }));
  const w = byChar(g, 'watcher');
  const s = byChar(g, 'sweeper');
  const e = enemies(g)[0];
  w.x = 0; w.y = 0; s.x = 2; s.y = 2; e.x = 4; e.y = 2; e.hp = 50;
  planSkill(g, w, 0, 0); setTiming(g, w, 3);
  planMove(g, e, 3, 2); setTiming(g, e, 3);
  planAttack(g, s, 3, 2); setTiming(g, s, 1);
  const normal = computeDamage(g, s, e);
  runAll(g);
  assert.equal(50 - e.hp, normal + GAME_DATA.rules.watch.exposeBonus);
  assert.equal(e.exposed, false);
});

// ---------- 주시자의 감시 구역 ----------
import { zoneOf, isMarked, confirmPlans } from '../src/rules/index.js';

/** 감시 시험용 배치: 주시자와 적 하나만 의미 있게 두고 나머지 적은 멀리. 적 체력은 넉넉하게 */
function surveil(mode, foe = 'guard') {
  const g = withChars(watchDev(mode), 'field');
  const w = byChar(g, 'watcher');
  const e = byChar(g, foe);
  w.x = 2; w.y = 2; e.x = 5; e.y = 2; e.hp = 50;
  return { g, w, e };
}

test('감시: 턴이 지나도 유지되고, 대기하면 그대로, 이동·공격하면 그 시기에 꺼짐', () => {
  const { g, w } = surveil('basic');
  assert.ok(planSkill(g, w, 5, 2)); setTiming(g, w, 4);
  runAll(g);
  assert.equal(zoneOf(g, w).x, 5);
  runAll(g); // 대기
  assert.ok(zoneOf(g, w));
  planMove(g, w, 1, 2); setTiming(g, w, 3);
  startBattle(g);
  while (g.currentTick !== 4 && g.ticks[0] > 3) runNextTick(g);
  assert.ok(zoneOf(g, w), '시기 3 전까지는 유효');
  runNextTick(g);
  assert.equal(zoneOf(g, w), null);
});

test('감시 연속 사용: 시기에 따라 두 구역 모두에서 충전이 빠짐', () => {
  const { g, w, e } = surveil('basic', 'hound');
  const f = byChar(g, 'sniper');
  const m = byChar(g, 'mender');
  const d = byChar(g, 'disruptor');
  planSkill(g, w, 5, 2); runAll(g);
  m.x = 4; m.y = 2; m.hp = 50; d.x = 5; d.y = 6; d.hp = 50;
  f.x = 3; f.y = 6; f.hp = 50;
  planSkill(g, w, 3, 6); // 거리 4
  setTiming(g, w, 4);
  planAttack(g, e, 4, 2); setTiming(g, e, 5);
  planAttack(g, f, 5, 6); setTiming(g, f, 2);
  runAll(g);
  assert.equal(50 - m.hp, computeDamage(g, e, m, 0));
  assert.equal(50 - d.hp, computeDamage(g, f, d, 0));
  assert.deepEqual([zoneOf(g, w).x, zoneOf(g, w).y], [3, 6]);
});

test('기본 행동만: 구역 밖에서는 충전이 그대로 적용', () => {
  const { g, w, e } = surveil('basic', 'hound');
  const m = byChar(g, 'mender');
  m.x = 7; m.y = 2; m.hp = 50; e.x = 8;
  planSkill(g, w, 5, 2);
  planAttack(g, e, 7, 2); setTiming(g, e, 3);
  runAll(g);
  assert.equal(50 - m.hp, computeDamage(g, e, m, 3));
});

test('기본 행동만: 범위 기술은 목표 칸 피해만, 수리는 효과 없음', () => {
  const { g, w, e } = surveil('basic', 'golem');
  const guard = byChar(g, 'guard');
  const m = byChar(g, 'mender');
  const s = byChar(g, 'sweeper');
  m.x = 4; m.y = 2; m.hp = 50; s.x = 3; s.y = 2;
  guard.x = 6; guard.y = 2; guard.hp = 3;
  const shp = s.hp;
  assert.ok(planSkill(g, w, 5, 2)); setTiming(g, w, 5);
  assert.ok(planSkill(g, e, 4, 2));
  assert.ok(planSkill(g, guard, 6, 2));
  runAll(g);
  assert.ok(m.hp < 50, '목표 칸 피해는 들어감');
  assert.equal(s.hp, shp, '주변 피해 없음');
  assert.equal(guard.hp, 3, '수리 안 됨');
});

test('주시자가 쓰러지면 감시 구역도 사라짐', () => {
  const { g, w, e } = surveil('basic', 'hound');
  e.x = 3; w.hp = 1;
  planSkill(g, w, 2, 2);
  planAttack(g, e, 2, 2); setTiming(g, e, 1);
  runAll(g);
  assert.equal(g.zones.length, 0);
});

/** 감지 표식이 붙은 다음 턴 계획 단계까지 진행 */
function marked(foe = 'guard', mode = 'detect') {
  const r = surveil(mode, foe);
  planSkill(r.g, r.w, 5, 2);
  runAll(r.g);
  assert.ok(isMarked(r.g, r.e));
  return r;
}

test('감지: 구역을 정한 턴에는 표식만 붙고, 표식이 없으면 바로 전투 시작', () => {
  const { g, w, e } = surveil('detect');
  planSkill(g, w, 5, 2);
  assert.equal(confirmPlans(g), 'battle');
  while (g.phase === 'execute') runNextTick(g);
  assert.ok(isMarked(g, e));
  assert.deepEqual(g.revealed, []);
});

test('감지: 확정하면 표식 적만 공개되고 선택 단계로 돌아가 행동과 시기를 다시 고름', () => {
  const { g, e } = marked();
  const s = byChar(g, 'sweeper');
  const golem = byChar(g, 'golem');
  s.x = 3; s.y = 2;
  planMove(g, s, 3, 1); setTiming(g, s, 4);
  planMove(g, e, 6, 2); setTiming(g, e, 1);
  assert.equal(confirmPlans(g), 'detected');
  assert.equal(g.phase, 'plan');
  assert.deepEqual(g.revealed, [e.id]);
  assert.equal(planOf(g, s).action, 'move', '이전 선택은 남아 있음');
  assert.ok(planAttack(g, s, 5, 2));
  assert.ok(setTiming(g, s, 2));
  assert.equal(planMove(g, e, 5, 1), false, '감지된 적은 잠김');
  assert.equal(setTiming(g, golem, 1), false, '감지되지 않은 적도 잠김');
  assert.equal(confirmPlans(g), 'battle', '재선택은 한 번');
  const dmg = computeDamage(g, s, e, 2);
  while (g.phase === 'execute') runNextTick(g);
  assert.equal(50 - e.hp, dmg);
  assert.deepEqual(g.revealed, []);
  assert.equal(g.reselect, null);
});

test('감지: 턴이 끝나기 전에 구역을 벗어나면 표식이 붙지 않음', () => {
  const { g, e } = marked('hound');
  e.x = 6;
  planMove(g, e, 7, 2);
  confirmPlans(g); confirmPlans(g);
  while (g.phase === 'execute') runNextTick(g);
  assert.equal(isMarked(g, e), false);
  assert.equal(confirmPlans(g), 'battle');
});

test('감지: 양쪽이 서로 감지하면 둘 다 다시 고르되 공개된 캐릭터는 잠김', () => {
  const { g, w, e } = marked();
  const golem = byChar(g, 'golem');
  g.zones.push({ ...g.zones[0], side: 'enemy', watcherId: golem.id, marked: [w.id] });
  confirmPlans(g);
  assert.equal(setTiming(g, w, 1), false);
  assert.equal(setTiming(g, e, 1), false);
  assert.ok(setTiming(g, golem, 1));
  assert.ok(setTiming(g, byChar(g, 'sweeper'), 1));
});

/** 감지된 경비병이 수선인을 공격하는 턴의 계획 단계 */
function threatened(mode) {
  const r = marked('guard', mode);
  const m = byChar(r.g, 'mender');
  m.x = 4; m.y = 2; m.hp = 50;
  planAttack(r.g, r.e, 4, 2); setTiming(r.g, r.e, 3);
  return { ...r, m };
}
const finish = (g) => { while (g.phase === 'execute') runNextTick(g); };

test('추가 이동: 노려진 아군만, 이동만 가능. 피하면 원래 공격은 범위를 벗어나 취소', () => {
  const { g, e, m } = threatened('detectMove');
  planAttack(g, m, 5, 2); setTiming(g, m, 1);
  assert.equal(confirmPlans(g), 'detected');
  assert.deepEqual(Object.keys(g.bonus.plans), [String(m.id)]);
  assert.equal(planMove(g, byChar(g, 'sweeper'), 2, 2), false, '노려지지 않은 아군은 불가');
  assert.equal(planAttack(g, m, 5, 2), false, '이동만');
  assert.equal(planSkill(g, m, 4, 2), false, '이동만');
  assert.equal(setTiming(g, m, 2), false, '원래 시기는 잠김');
  assert.ok(planMove(g, m, 3, 2));
  assert.equal(planOf(g, m).action, 'attack', '원래 행동은 남아 있음');
  assert.equal(confirmPlans(g), 'bonus');
  assert.deepEqual([m.x, planOf(g, m).action], [3, 'none']);
  assert.equal(confirmPlans(g), 'battle');
  finish(g);
  assert.equal(m.hp, 50, '느려도 피함');
  assert.equal(e.hp, 50);
});

test('추가 이동: 범위 안에 남으면 원래 공격과 충전이 그대로', () => {
  const { g, e, m } = threatened('detectMove');
  planAttack(g, m, 5, 2); setTiming(g, m, 1);
  confirmPlans(g);
  const near = hexNeighbors(5, 2).find((n) => hexDistance(n, m) === 1);
  assert.ok(planMove(g, m, near.x, near.y));
  confirmPlans(g); confirmPlans(g);
  const dmg = computeDamage(g, m, e, 2);
  finish(g);
  assert.equal(50 - e.hp, dmg);
});

test('추가 이동: 원래 이동은 새 위치에서 닿을 때만 이어감', () => {
  const { g, m } = threatened('detectMove');
  const bonus = hexNeighbors(4, 2).find((n) => hexDistance(n, { x: 3, y: 2 }) === 1);
  planMove(g, m, 3, 2);
  confirmPlans(g);
  planMove(g, m, bonus.x, bonus.y);
  confirmPlans(g); confirmPlans(g); finish(g);
  assert.deepEqual([m.x, m.y], [3, 2]);
});

test('추가 행동을 고르지 않으면 원래 행동만으로 바로 전투', () => {
  const { g, m } = threatened('detectMove');
  confirmPlans(g);
  assert.equal(confirmPlans(g), 'battle');
  finish(g);
  assert.ok(m.hp < 50);
});

test('추가 이동: 감지된 적이 아무도 노리지 않으면 공개만', () => {
  const { g, e } = threatened('detectMove');
  planMove(g, e, 6, 2);
  assert.equal(confirmPlans(g), 'detected');
  assert.equal(g.bonus, null);
  assert.deepEqual(g.revealed, [e.id]);
  assert.equal(planMove(g, byChar(g, 'mender'), 3, 2), false);
  assert.equal(confirmPlans(g), 'battle');
});

test('추가 행동: 전투 전에 공격하고 원래 공격도 함. 추가 공격은 충전 없음', () => {
  const { g, e, m } = threatened('detectAct');
  planAttack(g, m, 5, 2); setTiming(g, m, 1);
  confirmPlans(g);
  assert.ok(planAttack(g, m, 5, 2));
  assert.equal(confirmPlans(g), 'bonus');
  assert.equal(50 - e.hp, computeDamage(g, m, e, 0));
  const both = computeDamage(g, m, e, 0) + computeDamage(g, m, e, 2);
  confirmPlans(g); finish(g);
  assert.equal(50 - e.hp, both);
});

test('추가 행동: 재사용 대기이 있는 기술을 먼저 쓰면 원래 기술 행동은 취소', () => {
  const { g, m } = threatened('detectAct');
  m.hp = 3;
  planSkill(g, m, 4, 2);
  confirmPlans(g);
  assert.ok(planSkill(g, m, 4, 2));
  confirmPlans(g);
  assert.equal(m.hp, 8);
  assert.equal(planOf(g, m).action, 'none');
});

test('추가 행동: 교란탄으로 미뤄도 적의 충전은 늘지 않음', () => {
  const { g, e, m } = threatened('detectAct');
  m.character = 'disruptor';
  g.data.characters.disruptor.skill.power = 2;
  confirmPlans(g);
  assert.ok(planSkill(g, m, 5, 2));
  confirmPlans(g); confirmPlans(g);
  assert.equal(planOf(g, e).timing, 1);
  assert.equal(chargeOf(g, e), 0);
  assert.ok(g.ticks.includes(1));
});

test('추가 행동으로 마지막 적을 쓰러뜨리면 바로 승리', () => {
  const { g, e, m } = threatened('detectAct');
  for (const u of enemies(g)) if (u !== e) u.hp = 0;
  e.hp = 1;
  confirmPlans(g);
  planAttack(g, m, 5, 2);
  confirmPlans(g);
  assert.equal(g.winner, 'player');
  assert.equal(g.phase, 'over');
});

test('노려짐: 범위 기술의 주변 칸에 있는 아군도 포함', () => {
  const { g } = marked('golem', 'detectMove');
  const golem = byChar(g, 'golem');
  const a = byChar(g, 'mender');
  const b = byChar(g, 'sweeper');
  a.x = 4; a.y = 2; b.x = 3; b.y = 2;
  assert.ok(planSkill(g, golem, 4, 2));
  confirmPlans(g);
  assert.deepEqual(Object.keys(g.bonus.plans).map(Number).sort(), [a.id, b.id].sort());
});

// ---------- 적 AI의 기술과 충전 ----------

test('적 AI: aiSpecials 면 수리·범위 기술·충전을 쓰고, 끄면 쓰지 않음', () => {
  const setup = (aiSpecials) => {
    const g = createGame({ ...GAME_DATA, rules: { ...GAME_DATA.rules, aiSpecials } }, 'field');
    const golem = byChar(g, 'golem');
    const guard = byChar(g, 'guard');
    const m = byChar(g, 'mender');
    const s = byChar(g, 'sweeper');
    golem.x = 5; golem.y = 2; m.x = 4; m.y = 2; s.x = 3; s.y = 2;
    guard.hp = 1;
    const hounds = g.units.filter((u) => u.character === 'hound');
    hounds[0].x = 4; hounds[0].y = 1;
    planSide(g, 'enemy');
    return { g, golem, guard, hound: hounds[0] };
  };
  const on = setup(true);
  assert.equal(planOf(on.g, on.golem).action, 'skill');
  assert.equal(planOf(on.g, on.guard).action, 'skill');
  const off = setup(false);
  for (const u of enemies(off.g)) {
    assert.notEqual(planOf(off.g, u).action, 'skill');
    assert.equal(planOf(off.g, u).timing, speedOf(off.g, u));
  }
  on.g.turn = on.hound.id % 2 === 0 ? 1 : 2;
  planSide(on.g, 'enemy');
  assert.ok(chargeOf(on.g, on.hound) > 0);
});

// ---------- 턴 충전 구조와 밀치기 ----------
import { skillTiles, pushDest } from '../src/rules/index.js';

/** 청소부(3,2)·와해꾼·골렘을 떼어 놓은 전장. foe 는 (x, y)에 HP 50 */
function windupGame(turnMode = 'windup', mode = 'basic') {
  const data = structuredClone(GAME_DATA);
  data.rules.turnMode = turnMode;
  data.characters.watcher.skill.mode = mode;
  const g = createGame(data, 'field');
  const s = byChar(g, 'sweeper');
  const p = byChar(g, 'disruptor');
  const e = byChar(g, 'golem');
  s.x = 3; s.y = 2; p.x = 3; p.y = 6; e.x = 8; e.y = 6; e.hp = 50;
  return { g, s, p, e };
}
const prepare = (r, x = 5, y = 2) => {
  assert.ok(planSkill(r.g, r.s, x, y));
  assert.equal(planOf(r.g, r.s).skill, 'windup');
  runAll(r.g);
  assert.ok(r.s.windup);
};

test('턴 충전: 준비 턴에는 시기가 없고 턴 끝에 완료, 다음 턴에 고정한 칸으로만 발사', () => {
  const r = windupGame();
  const { g, s, e } = r;
  planSkill(g, s, 5, 2);
  assert.equal(planOf(g, s).timing, 0);
  assert.equal(setTiming(g, s, 3), false);
  e.x = 5; e.y = 2;
  runAll(g);
  assert.equal(e.hp, 50, '준비 턴에는 피해 없음');
  assert.deepEqual(skillTiles(g, s), [{ x: 5, y: 2 }]);
  assert.equal(planSkill(g, s, 4, 2, { skill: 'fire' }), false, '다시 조준할 수 없음');
  assert.ok(planSkill(g, s, 5, 2));
  assert.ok(setTiming(g, s, 2));
  runAll(g);
  assert.equal(50 - e.hp, 16);
  assert.equal(s.windup, null);
});

test('턴 충전: 중심에서 비켜난 적은 절반 피해, 밀어 넣으면 전부', () => {
  for (const push of [false, true]) {
    const r = windupGame();
    const { g, s, p, e } = r;
    prepare(r);
    e.x = 4; e.y = 2; p.x = 3; p.y = 2; s.x = 3; s.y = 3; // 적은 중심(5,2)의 옆 칸
    assert.deepEqual(pushDest(g, p, e), { x: 5, y: 2 });
    if (push) assert.ok(planSkill(g, p, 4, 2, { skill: 'push' }));
    planSkill(g, s, 5, 2); setTiming(g, s, 4);
    runAll(g);
    assert.equal(50 - e.hp, (push ? 16 : 8));
  }
});

test('턴 충전: 대기하면 유지, 이동·공격하면 풀림, 준비로 되돌리면 시기가 돌아옴', () => {
  const r = windupGame();
  const { g, s } = r;
  prepare(r);
  runAll(g);
  assert.ok(s.windup, '대기는 유지');
  planMove(g, s, 3, 1);
  runAll(g);
  assert.equal(s.windup, null);
  planSkill(g, s, 4, 1);
  planAttack(g, s, 4, 1);
  assert.equal(planOf(g, s).timing, stats(g, s).speed);
  assert.equal(planOf(g, s).skill, null);
});

/** 골렘 편에서 청소부에게 교란탄을 쏘는 상황을 만든다 */
function jam(g, s) {
  const j = g.units.find((u) => u.character === 'disruptor');
  j.side = 'enemy'; j.x = 3; j.y = 4; j.cooldown = 0;
  assert.ok(planSkill(g, j, s.x, s.y));
}

test('턴 충전: 준비 중 교란탄을 맞으면 그 턴의 준비만 실패, 발사가 취소되면 충전은 남음', () => {
  const a = windupGame();
  planSkill(a.g, a.s, 5, 2);
  jam(a.g, a.s);
  runAll(a.g);
  assert.ok(!a.s.windup);

  const b = windupGame();
  prepare(b);
  planSkill(b.g, b.s, 5, 2);
  jam(b.g, b.s);
  runAll(b.g);
  assert.ok(b.s.windup);
});

test('턴 충전: 시기를 늦춰도 공격이 강해지지 않음. 다른 구조에는 큰 기술이 없음', () => {
  const { g, s } = windupGame();
  planAttack(g, s, 4, 2); setTiming(g, s, 1);
  assert.equal(chargeOf(g, s), 0);
  const c = windupGame('classic');
  planAttack(c.g, c.s, 4, 2); setTiming(c.g, c.s, 1);
  assert.equal(chargeOf(c.g, c.s), 3);
  assert.equal(planSkill(c.g, c.s, 4, 2, { skill: 'windup' }), false);
  c.p.x = 3; c.p.y = 3;
  assert.equal(planSkill(c.g, c.p, 4, 3, { skill: 'push' }), false);
  const only = windupGame('push');
  assert.ok(planSkill(only.g, only.p, 4, 6, { skill: 'push' }));
  assert.equal(planSkill(only.g, only.s, 4, 2, { skill: 'windup' }), false);
});

test('밀치기: 뒤가 막히면 그대로, 밀려난 적의 이동은 닿지 않으면 실패하고 순간이동하지 않음', () => {
  const { g, s, p, e } = windupGame();
  p.x = 3; p.y = 2; s.x = 3; s.y = 4; e.x = 4; e.y = 2;
  const g2 = byChar(g, 'guard'); g2.x = 5; g2.y = 2;
  planSkill(g, p, 4, 2, { skill: 'push' });
  runAll(g);
  assert.equal(e.x, 4, '막혀서 그대로');
  g2.x = 10; g2.y = 7;
  planSkill(g, p, 4, 2, { skill: 'push' });
  planMove(g, e, 3, 3); // (5,2)에서는 닿지 않음
  runAll(g);
  assert.deepEqual([e.x, e.y], [5, 2]);
});

test('감지: 충전해 둔 목표 칸이 공개되고 충전이 끝날 때까지 남음', () => {
  const { g, e } = windupGame('windup', 'detect');
  const w = byChar(g, 'watcher');
  w.x = 5; w.y = 6; e.windup = { x: 7, y: 6, seen: false };
  planSkill(g, w, 8, 6);
  runAll(g);
  assert.equal(e.windup.seen, false);
  assert.equal(confirmPlans(g), 'detected');
  assert.equal(e.windup.seen, true);
});

test('추가 이동: 발사 전에 움직이면 충전이 풀리고 발사도 취소', () => {
  const r = windupGame('windup', 'detectMove');
  const { g, s, e } = r;
  prepare(r);
  const w = byChar(g, 'watcher');
  w.x = 3; w.y = 4; e.x = 4; e.y = 2;
  g.zones.push({ watcherId: w.id, side: 'player', effect: 'detectMove', timing: 1, x: 4, y: 2, radius: 1, marked: [e.id] });
  planAttack(g, e, s.x, s.y);
  planSkill(g, s, 5, 2);
  assert.equal(confirmPlans(g), 'detected');
  assert.ok(planMove(g, s, 3, 1));
  assert.equal(confirmPlans(g), 'bonus');
  assert.equal(s.windup, null);
  assert.equal(planOf(g, s).action, 'none');
});

test('모든 전투 구조에서 AI끼리 붙여도 게임이 끝나고, 턴 충전에서는 적이 실제로 발사함', () => {
  for (const turnMode of ['classic', 'push', 'windup']) {
    let fired = 0;
    for (const m of GAME_DATA.maps) {
      const g = createGame({ ...GAME_DATA, rules: { ...GAME_DATA.rules, turnMode } }, m.id);
      while (!g.winner) {
        planSide(g, 'player');
        planSide(g, 'enemy');
        fired += Object.values(g.plans).filter((p) => p.skill === 'fire').length;
        runAll(g);
      }
      assert.notEqual(g.winner, null);
    }
    assert.equal(fired > 0, turnMode === 'windup', turnMode);
  }
});

// ---------- 행동의 세 지정 유형 (rules.aimMode 'typed') ----------

import { aimCell, attackableTiles } from '../src/rules/index.js';

/** 모두 구석으로 치운 전장. put 으로 필요한 캐릭터만 배치 */
function typedGame(turnMode = 'push', mode = 'basic') {
  const data = structuredClone(GAME_DATA);
  Object.assign(data.rules, { turnMode, aimMode: 'typed' });
  data.characters.watcher.skill.mode = mode;
  const g = createGame(data, 'field');
  g.units.forEach((u, i) => { u.x = u.side === 'player' ? 0 : 11; u.y = i % 9; if (u.side === 'enemy') u.y = i - 4; });
  const put = (id, x, y) => { const u = byChar(g, id); u.x = x; u.y = y; return u; };
  return { g, put };
}

test('범위 지정: 밀려나도 목표 칸이 사거리 안이면 유지, 벗어나면 취소', () => {
  for (const [[x, y], used] of [[[6, 3], true], [[5, 4], false]]) {
    const { g, put } = typedGame();
    const p = put('disruptor', 5, 4);
    const e = put('golem', 6, 4); // 기술 사거리 1. (7,4)로 밀려남
    assert.ok(planSkill(g, p, 6, 4, { skill: 'push' }));
    assert.ok(planSkill(g, e, x, y));
    runAll(g);
    assert.deepEqual([e.x, e.y], [7, 4]);
    assert.equal(e.cooldown > 0, used, `목표 ${x},${y}`); // 실제로 쓰면 재사용 대기에 들어감
  }
});

test('대상 지정: 대상이 사거리 안에서 움직이면 맞고, 벗어나면 취소', () => {
  for (const [dest, hit] of [[[5, 3], true], [[7, 4], false]]) {
    const { g, put } = typedGame();
    const a = put('mender', 5, 4);
    const e = put('hound', 6, 4);
    assert.equal(planAttack(g, a, 5, 3), false, '빈 칸은 고를 수 없음');
    assert.ok(planAttack(g, a, 6, 4));
    const near = hexNeighbors(5, 4).filter((c) => hexDistance(c, e) === 1);
    const [x, y] = hit ? [near[0].x, near[0].y] : dest;
    assert.ok(planMove(g, e, x, y));
    runAll(g);
    assert.equal(e.hp < stats(g, e).hp, hit);
  }
});

test('대상 지정: 최소 사거리 안쪽으로 들어와도 취소, 대상이 먼저 쓰러져도 취소', () => {
  const { g, put } = typedGame();
  g.data.characters.watcher.aim = 'unit';
  const w = put('watcher', 5, 4);
  const e = put('hound', 7, 4);
  assert.ok(planAttack(g, w, 7, 4));
  assert.ok(planMove(g, e, 6, 4));
  runAll(g);
  assert.equal(e.hp, stats(g, e).hp);
  const s = put('mender', 7, 4);
  e.hp = 1;
  const d = put('disruptor', 5, 5);
  assert.ok(planAttack(g, d, 6, 4));
  assert.ok(planAttack(g, s, 6, 4));
  runAll(g);
  assert.equal(e.hp, 0);
  assert.ok(g.log.some((l) => l.includes('대상이 쓰러져 행동 취소')));
});

test('대상 지정: 수리는 움직인 아군도 따라가고, 공격은 턴 내 충전되지 않음', () => {
  const { g, put } = typedGame();
  const m = put('mender', 5, 4);
  const s = put('sweeper', 6, 4);
  s.hp = 1;
  assert.ok(planSkill(g, m, 6, 4));
  const near = hexNeighbors(5, 4).find((c) => hexDistance(c, s) === 1);
  assert.ok(planMove(g, s, near.x, near.y));
  runAll(g);
  assert.equal(s.hp, 6);
  const e = put('hound', 4, 4);
  planAttack(g, m, e.x, e.y);
  setTiming(g, m, 1);
  assert.equal(chargeOf(g, m), 0);
});

test('방향 지정: 밀려나면 새 위치에서 같은 방향으로 나가고 취소되지 않음', () => {
  const { g, put } = typedGame();
  const p = put('disruptor', 4, 4);
  const e = put('sniper', 5, 4); // 오른쪽으로 밀려 (6,4)
  const [dx, dy] = [6, 3]; // 짝수 행 (5,4)의 이웃: (5,3)·(4,3)
  assert.ok(planSkill(g, p, 5, 4, { skill: 'push' }));
  assert.ok(planAttack(g, e, 5, 3)); // 오른쪽 위
  const v = put('mender', dx, dy); // 밀려난 뒤의 오른쪽 위
  runAll(g);
  assert.deepEqual([e.x, e.y], [6, 4]);
  assert.ok(v.hp < stats(g, v).hp);
});

test('방향 지정 투사체형: 처음 만나는 캐릭터 하나만 맞고, 아군도 막고 맞음', () => {
  for (const [front, side] of [['hound', 'enemy'], ['mender', 'player']]) {
    const { g, put } = typedGame();
    const s = put('sweeper', 3, 4);
    const f = put(front, 4, 4);
    const e = put('golem', 5, 4);
    assert.equal(f.side, side);
    assert.equal(attackableTiles(g, s).length, 12, '6방향 × 2칸');
    assert.ok(planAttack(g, s, 5, 4), '막혀 있어도 방향은 고를 수 있음');
    assert.deepEqual(aimCell(g, s, planOf(g, s)), { x: 4, y: 4 });
    assert.equal(attackReaches(g, s, e), false, 'AI 는 막힌 적을 노리지 않음');
    runAll(g);
    assert.equal(f.hp, Math.max(0, stats(g, f).hp - 7), front);
    assert.equal(e.hp, stats(g, e).hp, '뒤의 적은 맞지 않음');
  }
});

test('방향 지정 범위형: 길 위의 모두가 맞고 밀려나며, AI 는 아군이 더 적게 맞을 때만 씀', () => {
  const { g, put } = typedGame('stage');
  const s = put('sweeper', 3, 4);
  const m = put('mender', 4, 4);
  const e = put('golem', 6, 4);
  s.stage = 2;
  assert.equal(attackReaches(g, s, e), false, '적 1명에 아군 1명');
  const h = put('guard', 5, 4);
  assert.ok(attackReaches(g, s, e), '적 2명에 아군 1명');
  assert.ok(planAttack(g, s, 4, 4));
  runAll(g);
  assert.deepEqual([m, h, e].map((v) => stats(g, v).hp - v.hp), [13, 12, 13], '체력 12인 경비병은 쓰러짐');
  assert.deepEqual([e.x, m.x], [7, 5], '아군도 함께 밀려남');
});

test('밀치기 충돌: 뒤에 오브젝트가 있으면 밀리지 않고 예정 행동 취소. 맵 끝은 취소 없음', () => {
  const { g, put } = typedGame();
  const p = put('disruptor', 5, 4);
  const v = put('mender', 4, 4);
  const e = put('golem', 6, 4);
  const wall = put('guard', 7, 4);
  planSkill(g, p, 6, 4, { skill: 'push' });
  planAttack(g, e, 5, 4);
  startBattle(g);
  runNextTick(g);
  assert.ok(e.stunned && !wall.stunned, '밀려나던 쪽만 기절');
  while (g.phase === 'execute') runNextTick(g);
  assert.ok(!e.stunned, '턴이 끝나면 풀림');
  assert.deepEqual([e.x, wall.x], [6, 7]);
  assert.equal(p.hp, stats(g, p).hp, '골렘의 공격이 취소됨');
  wall.x = 0; wall.y = 7; v.x = 0; v.y = 6;
  p.x = 10; e.x = 11;
  for (const u of g.units) if (u !== e && u.x === 11 && u.y === 4) u.y = 7;
  planSkill(g, p, 11, 4, { skill: 'push' });
  planAttack(g, e, 10, 4);
  runAll(g);
  assert.ok(p.hp < stats(g, p).hp, '맵 끝에서는 그대로 공격');
});

test('턴 충전: 추가 이동 뒤에도 목표 칸이 사거리 안이면 발사, 벗어나면 취소되고 충전은 남음', () => {
  for (const [to, fires] of [[[3, 4], true], [[1, 4], false]]) {
    const { g, put } = typedGame('windup', 'detectMove');
    const s = put('sweeper', 2, 4);
    const e = put('golem', 2, 5);
    const w = byChar(g, 'watcher');
    s.windup = { x: 4, y: 4 };
    g.zones.push({ watcherId: w.id, side: 'player', effect: 'detectMove', timing: 1, x: 2, y: 5, radius: 1, marked: [e.id] });
    assert.ok(planAttack(g, e, s.x, s.y));
    assert.ok(planSkill(g, s, 4, 4));
    assert.equal(confirmPlans(g), 'detected');
    assert.ok(planMove(g, s, ...to));
    assert.equal(confirmPlans(g), 'bonus');
    assert.ok(s.windup);
    assert.equal(planOf(g, s).action, fires ? 'skill' : 'none');
    runAll(g);
    assert.equal(!s.windup, fires);
  }
});

test('추가 이동: 원래 행동이 충전이면 옮긴 자리에서 그대로 충전', () => {
  for (const aimMode of ['typed', 'tile']) {
    const { g, put } = typedGame('stage', 'detectMove');
    g.aimMode = aimMode;
    const s = put('sweeper', 2, 4);
    const e = put('guard', 3, 4);
    g.zones.push({ watcherId: byChar(g, 'watcher').id, side: 'player', effect: 'detectMove', timing: 1, x: 3, y: 4, radius: 1, marked: [e.id] });
    assert.ok(planAttack(g, e, s.x, s.y));
    assert.ok(planCharge(g, s));
    assert.equal(confirmPlans(g), 'detected');
    assert.ok(planMove(g, s, 1, 4));
    assert.equal(confirmPlans(g), 'bonus');
    assert.equal(planOf(g, s).action, 'charge');
    runAll(g);
    assert.equal(s.stage, 1);
  }
});

test('노려짐: 투사체형은 처음 만나는 아군만, 범위형은 길 위의 아군 모두', () => {
  const { g, put } = typedGame('push', 'detectMove');
  const w = byChar(g, 'watcher');
  const e = put('sniper', 7, 4);
  const a = put('mender', 6, 4);
  const b = put('sweeper', 5, 4);
  const c = put('disruptor', 7, 5);
  g.zones.push({ watcherId: w.id, side: 'player', effect: 'detectMove', timing: 1, x: 7, y: 4, radius: 1, marked: [e.id] });
  assert.ok(planAttack(g, e, 6, 4));
  confirmPlans(g);
  assert.deepEqual(Object.keys(g.bonus.plans).map(Number), [a.id]);
  assert.ok(!(c.id in g.bonus.plans));
  g.turnMode = 'stage';
  e.stage = 1; // 관통탄
  assert.deepEqual([a, b, c].map((v) => threatens(g, e, v)), [true, true, false]);
});

/** 작은 턴 전투는 턴을 잘게 세므로 제한이 따로 있음 */
const turnLimit = (map) => (map.turnMode === 'beat' ? GAME_DATA.rules.beat : GAME_DATA.rules).maxTurns;

test('세 유형에서도 모든 전투 구조의 AI 대전이 무승부 제한 전에 끝남', () => {
  for (const turnMode of ['classic', 'push', 'windup']) {
    for (const m of GAME_DATA.maps) {
      const g = createGame({ ...GAME_DATA, rules: { ...GAME_DATA.rules, turnMode, aimMode: 'typed' } }, m.id);
      while (!g.winner) { planSide(g, 'player'); planSide(g, 'enemy'); runAll(g); }
      assert.ok(g.turn <= turnLimit(m), `${turnMode} ${m.id}`);
    }
  }
});

// ---------- 충전 행동 (turnMode 'stage') 과 감시 대응 (mode 'respond') ----------

import { attackReaches, planCharge, chargeBlocked } from '../src/rules/index.js';
import { threatens } from '../src/rules/threat.js';

const stageGame = () => typedGame('stage', 'respond');
const watchZone = (g, x, y, radius = 1) => g.zones.push({
  watcherId: byChar(g, 'watcher').id, side: 'player', effect: 'respond', aura: 'noCharge', timing: 1, x, y, radius, marked: [],
});
const runToResponse = (g) => { startBattle(g); while (g.phase === 'execute' && !g.response) runNextTick(g); };

test('충전 행동: 턴마다 1단계씩 최대까지 쌓이고, 쉬어도 남고, 공격하면 강해지며 모두 사라짐', () => {
  const { g, put } = stageGame();
  const s = put('sweeper', 3, 4);
  const e = put('golem', 5, 4);
  const base = computeDamage(g, s, e);
  for (const n of [1, 2]) { assert.ok(planCharge(g, s)); runAll(g); assert.equal(s.stage, n); }
  assert.equal(planCharge(g, s), false, '최대 단계');
  runAll(g);
  assert.equal(s.stage, 2, '대기');
  assert.equal(computeDamage(g, s, e), base + 6);
  assert.ok(planAttack(g, s, 5, 4));
  setTiming(g, s, 1);
  runAll(g);
  assert.equal(e.hp, stats(g, e).hp - base - 6, '시기를 늦춘 보너스는 없음');
  assert.equal(s.stage, 0);
});

test('충전 행동: 기술·밀치기·감시도 강화되고, 실행 전에 취소되면 충전이 남음', () => {
  const { g, put } = stageGame();
  const p = put('disruptor', 5, 4);
  const e = put('golem', 6, 4);
  p.stage = 1;
  assert.equal(planSkill(g, p, 6, 4, { skill: 'push' }), false, '주변에 쓰는 기술로 바뀜');
  assert.ok(planSkill(g, p, 5, 4, { skill: 'push' }));
  runAll(g);
  assert.equal(e.x, 7);
  assert.equal(stats(g, e).hp - e.hp, 2, '피해 2');
  assert.equal(p.stage, 0);
  const w = byChar(g, 'watcher');
  w.stage = 1;
  assert.ok(planSkill(g, w, w.x, w.y));
  runAll(g);
  assert.equal(g.zones[0].radius, 2);
  assert.equal(w.stage, 0);
  const m = put('mender', 6, 5);
  const h = put('hound', 6, 6);
  p.stage = 1;
  Object.assign(p, { x: 6, y: 4 });
  assert.ok(planAttack(g, p, 6, 6));
  assert.ok(planCharge(g, m));
  setTiming(g, p, 1);
  assert.ok(planMove(g, h, 6, 7));
  runAll(g);
  assert.equal(p.stage, 1, '사거리를 벗어나 취소');
});

test('감시 고유 효과: 구역 안의 적은 충전할 수 없고, 쌓아 둔 단계는 남음. 충전하는 주시자의 감시는 유지', () => {
  const { g, put } = stageGame();
  const e = put('golem', 6, 4);
  e.stage = 1;
  watchZone(g, 6, 4);
  assert.ok(chargeBlocked(g, e));
  assert.ok(planCharge(g, e));
  assert.ok(planCharge(g, byChar(g, 'watcher')));
  runAll(g);
  assert.equal(e.stage, 1);
  assert.equal(byChar(g, 'watcher').stage, 1);
  assert.equal(g.zones.length, 1);
});

test('감시 대응: 노려진 아군이 행동을 바꾸면 즉시 수행하고 원래 행동은 하지 않음', () => {
  const { g, put } = stageGame();
  const e = put('hound', 6, 4); // 시기 6, 대상 지정, 사거리 1
  const m = put('mender', 5, 4);
  watchZone(g, 6, 4);
  assert.ok(planAttack(g, e, 5, 4));
  assert.ok(planAttack(g, m, 6, 4));
  runToResponse(g);
  assert.deepEqual(g.response.threats, [{ enemyId: e.id, allyIds: [m.id] }]);
  assert.equal(m.hp, stats(g, m).hp, '적의 행동 전에 멈춤');
  assert.ok(planMove(g, m, 4, 4));
  assert.equal(setTiming(g, m, 1), false);
  runNextTick(g);
  assert.deepEqual([m.x, m.y], [4, 4]);
  finish(g);
  assert.equal(m.hp, stats(g, m).hp, '사거리를 벗어나 적의 공격 취소');
  assert.equal(e.hp, stats(g, e).hp, '원래 공격은 하지 않음');
});

test('감시 대응: 고르지 않으면 원래 행동을 그대로 하고, 다시 노려지면 다시 물음', () => {
  const { g, put } = stageGame();
  const e = put('hound', 6, 4);
  const e2 = put('guard', 5, 3);
  const m = put('mender', 5, 4);
  setTiming(g, m, 1);
  watchZone(g, 6, 4, 2);
  assert.ok(planAttack(g, e, 5, 4));
  assert.ok(planAttack(g, e2, 5, 4));
  assert.ok(planAttack(g, m, 6, 4));
  runToResponse(g);
  runNextTick(g);
  assert.ok(m.hp < stats(g, m).hp && !g.response);
  while (!g.response) runNextTick(g);
  assert.deepEqual(g.response.threats.map((t) => t.enemyId), [e2.id]);
  finish(g);
  assert.ok(e.hp < stats(g, e).hp);
});

test('감시 대응: 이미 행동한 아군, 대기 중인 아군, 구역 밖의 적에게는 열리지 않음', () => {
  for (const [acted, zone] of [['done', [6, 4]], ['wait', [6, 4]], ['pending', [0, 0]]]) {
    const { g, put } = stageGame();
    const e = put('guard', 6, 4); // 시기 3
    const p = put('disruptor', 5, 4);
    watchZone(g, ...zone);
    assert.ok(planAttack(g, e, 5, 4));
    if (acted !== 'wait') assert.ok(planAttack(g, p, 6, 4));
    if (acted === 'pending') setTiming(g, p, 1);
    startBattle(g);
    while (g.phase === 'execute') { runNextTick(g); assert.equal(g.response, null, acted); }
    assert.ok(p.hp < 8);
  }
});

test('감시 대응: 교란탄·충돌 밀치기로 감지한 행동을 늦추거나 취소할 수 있음', () => {
  for (const [skill, action] of [[undefined, 'delay'], ['push', 'stun']]) {
    const { g, put } = stageGame();
    const e = put('hound', 6, 4);
    const p = put('disruptor', 5, 4);
    put('guard', 7, 4);
    setTiming(g, p, 1);
    watchZone(g, 6, 4);
    assert.ok(planAttack(g, e, 5, 4));
    assert.ok(planCharge(g, p));
    runToResponse(g);
    assert.ok(planSkill(g, p, 6, 4, { skill }));
    runNextTick(g);
    runNextTick(g);
    assert.equal(p.hp, 8, action);
    finish(g);
    assert.equal(p.hp, action === 'delay' ? 5 : 8, '늦춰진 공격은 나중에 나감');
    assert.equal(p.stage, 0, '원래의 충전은 하지 않음');
  }
});

test('충전 행동 구조에서도 AI 대전이 무승부 제한 전에 끝나고 적이 충전을 씀', () => {
  let charged = 0;
  for (const m of GAME_DATA.maps) {
    const g = createGame({ ...GAME_DATA, rules: { ...GAME_DATA.rules, turnMode: 'stage', aimMode: 'typed' } }, m.id);
    while (!g.winner) {
      planSide(g, 'player');
      planSide(g, 'enemy');
      charged += Object.values(g.plans).filter((p) => p.action === 'charge').length;
      runAll(g);
    }
    assert.ok(g.turn <= turnLimit(m), m.id);
  }
  assert.ok(charged > 0);
});

// ---------- 충전 단계별 기술 (forms) ----------

import { actingAt, moveOf, attackOf, skillOf } from '../src/rules/index.js';

/** 단계를 정해 두고 시작하는 전장 */
function formGame(id, stage, x = 5, y = 4) {
  const game = stageGame();
  const u = game.put(id, x, y);
  u.stage = stage;
  return { ...game, u };
}
const near = (x, y) => hexNeighbors(x, y);

test('단계별 기술: 모든 캐릭터의 이동·공격·기술에 두 단계가 있고, 지정 방식은 원래와 같거나 자기 주변', () => {
  for (const [id, c] of Object.entries(GAME_DATA.characters)) {
    for (const [def, forms] of [[c, c.moveForms], ...(c.noAttack ? [] : [[c, c.attackForms]]), ...(c.skill ? [[c.skill, c.skill.forms]] : []), ...(c.push ? [[c.push, c.push.forms]] : [])]) {
      assert.equal(forms?.length, GAME_DATA.rules.chargeAction.maxStage, id);
      let { aim } = def;
      let [lo, hi] = def.range;
      for (const f of forms) {
        assert.ok(f.name && f.description, id);
        if (forms === c.moveForms) continue;
        assert.ok(!f.aim || f.aim === aim || f.aim === 'self', `${id} ${f.name}`);
        aim = f.aim ?? aim;
        if (f.range) { assert.ok(f.range[0] <= lo && f.range[1] >= hi || f.range[0] <= def.range[0] && f.range[1] >= def.range[1] || aim === 'line', `${id} ${f.name}`); [lo, hi] = f.range; }
      }
    }
  }
});

test('강화 이동: 와해꾼은 충전하면 한 번에 3칸, 1칸만 가도 충전을 모두 씀. 충전이 없으면 1칸', () => {
  for (const x of [6, 8]) {
    const { g, u } = formGame('disruptor', 1);
    assert.equal(moveOf(g, u).range, 3);
    assert.ok(planMove(g, u, x, 4));
    assert.ok(planOf(g, u).boost);
    runAll(g);
    assert.deepEqual([u.x, u.stage], [x, 0]);
    assert.equal(moveOf(g, u).range, 1);
    assert.equal(planMove(g, u, x - 3, 4), false);
  }
});

// ---------- 이동의 세 유형 (일반형 walk · 도약형 leap · 돌진형 dash) ----------

const at = (u) => [u.x, u.y];
const cells = (...list) => list.map(([x, y]) => ({ x, y }));

test('이동 데이터: 모든 강화 이동에 유형이 있고, 돌진형에는 돌진 피해가 있음', () => {
  for (const [id, c] of Object.entries(GAME_DATA.characters)) {
    for (const f of c.moveForms) {
      assert.ok(['walk', 'leap', 'dash'].includes(f.type), `${id} ${f.name}`);
      assert.equal(f.ram > 0, f.type === 'dash', `${id} ${f.name}`);
    }
  }
});

test('일반형: 고른 경로를 시기마다 1칸씩 걷고, 충전은 출발할 때 한 번 쓰고, 도착 효과는 끝에서 한 번', () => {
  const { g, put, u } = formGame('mender', 1, 3, 4);
  const s = put('sweeper', 5, 3);
  s.hp = u.hp = 3;
  const route = cells([4, 4], [4, 3]);
  assert.ok(planMove(g, u, 4, 3, route));
  setTiming(g, u, 3);
  startBattle(g);
  while (g.currentTick !== 3) runNextTick(g);
  assert.deepEqual([...at(u), u.stage, u.hp], [4, 4, 0, 3], '첫 칸');
  assert.equal(planOf(g, u).timing, 2);
  runNextTick(g);
  assert.deepEqual([...at(u), u.hp, s.hp], [4, 3, 6, 6], '둘째 칸에 도착해 수리');
});

test('일반형: 이어지지 않거나 너무 긴 경로는 고를 수 없고, 되돌아오는 경로는 됨', () => {
  const { g, u } = formGame('sniper', 1, 5, 4);
  assert.equal(planMove(g, u, 7, 4, cells([7, 4])), false);
  assert.equal(planMove(g, u, 8, 4, cells([6, 4], [7, 4], [8, 4])), false);
  assert.equal(planMove(g, u, 5, 4, []), false);
  assert.ok(planMove(g, u, 5, 4, cells([6, 4], [5, 4])));
  runAll(g);
  assert.deepEqual([...at(u), u.stage], [5, 4, 0]);
});

test('일반형: 시기 1까지 걷고 남은 칸은 버림. 앞이 막히면 거기서 멈춤', () => {
  let { g, put, u } = formGame('guard', 2, 8, 4);
  assert.ok(planMove(g, u, 5, 4));
  setTiming(g, u, 2);
  runAll(g);
  assert.deepEqual(at(u), [6, 4], '시기 2, 1에 1칸씩');

  ({ g, put, u } = formGame('guard', 2, 8, 4));
  put('golem', 6, 4);
  assert.ok(planMove(g, u, 5, 4, cells([7, 4], [6, 4], [5, 4])));
  runAll(g);
  assert.deepEqual(at(u), [7, 4]);
});

test('일반형: 걷는 도중에 교란탄을 맞으면 남은 칸이 늦춰지고, 기절하면 거기서 끝남', () => {
  for (const [skill, stage] of [[null, 0], ['push', 2]]) {
    const { g, put, u } = formGame('hound', 1, 8, 4);
    const p = put('disruptor', 5, 4);
    p.stage = stage; // 2단계 밀치기는 주변 적을 기절시킴
    assert.ok(planMove(g, u, 6, 3, cells([7, 4], [6, 4], [6, 3])));
    if (skill) assert.ok(planSkill(g, p, 5, 4, { skill }));
    else {
      put('golem', 4, 4);
      assert.ok(planSkill(g, p, 4, 4));
      planOf(g, p).targetId = u.id; // 계획할 때는 멀지만 걸어서 들어옴
    }
    setTiming(g, p, 5);
    runAll(g);
    assert.notDeepEqual(at(u), [6, 3], '마지막 칸까지 가지 못함');
    if (!skill) assert.deepEqual(at(u), [6, 4], '시기 5까지 2칸, 남은 1칸은 시기 4에서 4 늦춰져 사라짐');
  }
});

test('걷는 이동은 걷는 시기마다 행동하는 것으로 세고, 걷는 중에는 감시 대응을 받지 못함', () => {
  const { g, put, u } = formGame('mender', 1, 3, 4);
  assert.ok(planMove(g, u, 5, 4));
  setTiming(g, u, 3);
  assert.deepEqual([4, 3, 2, 1].map((t) => actingAt(g, t).includes(u)), [false, true, true, false]);

  const e = put('hound', 4, 4);
  watchZone(g, 4, 4);
  const side = near(3, 4).find((c) => hexDistance(c, e) === 1); // 첫 칸을 걸은 뒤에도 적의 옆
  assert.ok(planMove(g, u, 3, 4, [side, { x: 3, y: 4 }]));
  setTiming(g, u, 3);
  assert.ok(planAttack(g, e, 3, 4));
  setTiming(g, e, 2);
  runToResponse(g);
  assert.equal(g.response, null);
  assert.ok(g.log.some((l) => l.includes('태엽 사냥개 →') && l.includes('3 피해')), '맞기는 함');
});

test('감시 대응으로 여러 칸을 걸으면 첫 칸은 바로, 나머지는 다음 시기부터', () => {
  const { g, put } = stageGame();
  const e = put('hound', 6, 4);
  const m = put('mender', 5, 4);
  m.stage = 1;
  watchZone(g, 6, 4);
  assert.ok(planAttack(g, e, 5, 4));
  assert.ok(planAttack(g, m, 5, 4));
  runToResponse(g);
  assert.ok(planMove(g, m, 3, 4));
  runNextTick(g);
  assert.deepEqual(at(m), [4, 4]);
  runNextTick(g);
  assert.deepEqual([...at(m), m.hp], [4, 4, stats(g, m).hp], '사거리 밖이라 공격이 취소됨');
  runNextTick(g);
  assert.deepEqual(at(m), [3, 4], '시기 5');
});

test('도약형: 사이를 뛰어넘어 한 번에 이동하고, 도착 칸에 누가 있으면 그 앞에 떨어짐', () => {
  for (const [blocks, x] of [[[], 8], [[8], 7], [[7, 8], 6], [[6, 7, 8], 5]]) {
    const { g, put, u } = formGame('disruptor', 1);
    ['mender', 'golem', 'sweeper'].forEach((id, i) => blocks[i] && put(id, blocks[i], 4));
    assert.ok(planMove(g, u, 8, 4));
    startBattle(g);
    runNextTick(g);
    assert.deepEqual([u.x, u.stage], [x, x === 5 ? 1 : 0], '제자리면 충전이 남음');
  }
});

test('도약형: 같은 칸으로 함께 뛰면 둘 다 그 앞에 떨어지고, 2단계 와해꾼은 주변 적의 시기를 늦춤', () => {
  let { g, put, u } = formGame('disruptor', 1, 3, 4);
  const h = put('hound', 9, 4);
  h.stage = 2;
  assert.ok(planMove(g, u, 6, 4));
  assert.ok(planMove(g, h, 6, 4));
  setTiming(g, u, 6);
  runAll(g);
  assert.deepEqual([u.x, h.x], [5, 7]);

  ({ g, put, u } = formGame('disruptor', 2));
  const e = put('golem', 9, 4);
  assert.ok(planCharge(g, e));
  assert.ok(planMove(g, u, 8, 4));
  runAll(g);
  assert.deepEqual([u.x, e.stage], [8, 0], '시기 2 - 2 는 취소');
});

test('돌진형: 빈 길은 이동 횟수만큼 달리고, 적이 막으면 횟수를 다 쓸 때까지 부딪힘', () => {
  let { g, put, u } = formGame('sweeper', 2, 3, 4);
  assert.equal(planMove(g, u, 5, 3), false, '6방향이 아님');
  assert.ok(planMove(g, u, 4, 4), '방향만 고름');
  runAll(g);
  assert.deepEqual([...at(u), u.stage], [6, 4, 0]);

  ({ g, put, u } = formGame('sweeper', 2, 3, 4)); // 3번, 피해 4
  const e = put('golem', 5, 4);
  assert.ok(planMove(g, u, 6, 4));
  runAll(g);
  assert.deepEqual([u.x, e.x, stats(g, e).hp - e.hp], [4, 5, 8], '1칸 가고 2번 부딪힘');
});

test('돌진형: 막던 적이 쓰러지면 그 칸으로 들어가 남은 횟수만큼 더 가고, 아군에게는 막히기만 함', () => {
  let { g, put, u } = formGame('sweeper', 2, 3, 4);
  const e = put('hound', 4, 4);
  e.hp = 4;
  assert.ok(planMove(g, u, 4, 4));
  runAll(g);
  assert.deepEqual([e.hp, u.x], [0, 6]);

  ({ g, put, u } = formGame('sweeper', 1, 3, 4));
  const m = put('mender', 4, 4);
  assert.ok(planMove(g, u, 4, 4));
  runAll(g);
  assert.deepEqual([u.x, m.hp, u.stage], [3, stats(g, m).hp, 1], '한 번도 전진하거나 부딪히지 못하면 충전이 남음');
});

test('돌진형: 같은 시기에 쓰러진 적도 자기 공격은 하고, 밀려나도 방향은 그대로', () => {
  let { g, put, u } = formGame('sweeper', 1, 3, 4);
  const e = put('hound', 4, 4);
  e.hp = 2;
  assert.ok(planMove(g, u, 4, 4));
  assert.ok(planAttack(g, e, 3, 4));
  setTiming(g, e, 4);
  runAll(g);
  assert.deepEqual([e.hp, u.x], [0, 5]);
  assert.equal(u.hp, 8);

  ({ g, put, u } = formGame('golem', 1, 7, 4));
  const p = put('disruptor', 7, 5);
  assert.ok(planMove(g, u, 6, 4));
  assert.ok(planSkill(g, p, 7, 4, { skill: 'push' }));
  startBattle(g);
  runNextTick(g);
  const pushed = { x: u.x, y: u.y };
  while (g.phase === 'execute') runNextTick(g);
  assert.equal(u.y, 3);
  assert.equal(hexDistance(u, pushed), 2, '밀려난 자리에서 같은 방향으로 2칸');
});

test('강화 이동: 도착 수리, 감시 유지', () => {
  let { g, put, u } = formGame('mender', 1, 3, 4);
  const s = put('sweeper', 6, 4);
  s.hp = 5; u.hp = 5;
  assert.ok(planMove(g, u, 5, 4));
  runAll(g);
  assert.deepEqual([s.hp, u.hp], [8, 8]);

  ({ g, u } = formGame('watcher', 1));
  watchZone(g, 8, 4);
  assert.ok(planMove(g, u, 3, 4));
  runAll(g);
  assert.deepEqual([g.zones.length, u.x], [1, 3], '걷는 동안에도 감시 유지');
  assert.ok(planMove(g, u, 4, 4));
  runAll(g);
  assert.equal(g.zones.length, 0, '평소 이동은 감시를 끝냄');
});

test('강화 공격: 관통·밀어내기 충돌, 연쇄와 기절, 주변 공격, 노출', () => {
  let { g, put, u } = formGame('sweeper', 2, 3, 4);
  const front = put('golem', 4, 4);
  const back = put('sniper', 5, 4);
  assert.ok(planAttack(g, u, 4, 4));
  startBattle(g);
  runNextTick(g); while (g.phase === 'execute' && u.stage) runNextTick(g);
  assert.ok(front.hp < stats(g, front).hp && back.hp <= 0);
  assert.equal(front.x, 5, '뒤의 적이 먼저 쓰러져 빈 칸으로 밀림');

  ({ g, put, u } = formGame('disruptor', 2, 3, 4));
  const a = put('hound', 5, 4);
  const b = put('golem', 7, 4);
  put('mender', 4, 4);
  assert.ok(planAttack(g, a, 4, 4));
  assert.ok(planAttack(g, u, 5, 4));
  runAll(g);
  assert.equal(stats(g, b).hp - b.hp, 5, '2칸 안의 다른 적에게 이어짐');
  assert.equal(byChar(g, 'mender').hp, stats(g, byChar(g, 'mender')).hp, '기절해 공격이 취소됨');

  ({ g, put, u } = formGame('mender', 1));
  const [p, q] = near(5, 4);
  const [h, k] = [put('hound', p.x, p.y), put('guard', q.x, q.y)];
  assert.equal(planAttack(g, u, p.x, p.y), false);
  assert.ok(planAttack(g, u, 5, 4));
  runAll(g);
  assert.deepEqual([h, k].map((v) => stats(g, v).hp - v.hp), [5, 5]);

  ({ g, put, u } = formGame('watcher', 1, 2, 4));
  const e = put('golem', 5, 4);
  const s = put('sweeper', 4, 4);
  assert.ok(planAttack(g, u, 5, 4));
  assert.ok(planAttack(g, s, 5, 4));
  runAll(g);
  assert.equal(stats(g, e).hp - e.hp, 6 + (7 + 2), '주시자가 먼저 맞히면 이후 피해 +2');
});

test('강화 공격: 뛰어드는 공격은 대상 옆으로 이동한 뒤 맞힘', () => {
  const { g, put, u } = formGame('hound', 1, 7, 4);
  const m = put('watcher', 4, 4);
  assert.ok(planAttack(g, u, 4, 4));
  runAll(g);
  assert.equal(hexDistance(u, m), 1);
  assert.equal(m.hp, 4);
});

test('강화 기술: 폭발이 밀어내고, 교란이 퍼지고, 보호막이 다음 턴 끝까지 피해를 막음', () => {
  let { g, put, u } = formGame('sweeper', 1, 3, 4);
  const mid = put('golem', 5, 4);
  const side = put('guard', 6, 4);
  assert.ok(planSkill(g, u, 5, 4));
  runAll(g);
  assert.deepEqual([mid.x, side.x], [5, 7], '가운데의 적은 밀리지 않음');

  ({ g, put, u } = formGame('disruptor', 1, 3, 4));
  const [x, y] = [put('golem', 5, 4), put('guard', 6, 4)];
  for (const e of [x, y]) assert.ok(planCharge(g, e));
  assert.ok(planSkill(g, u, 5, 4));
  runAll(g);
  assert.deepEqual([x.stage, y.stage], [0, 0]);

  ({ g, put, u } = formGame('mender', 2));
  const s = put('sweeper', 6, 4);
  assert.ok(planSkill(g, u, 5, 4));
  runAll(g);
  assert.equal(s.shield.amount, 4);
  const e = put('hound', 7, 4);
  assert.ok(planAttack(g, e, 6, 4));
  runAll(g);
  assert.equal(s.hp, 11, '피해 2 를 모두 막음');
  assert.equal(s.shield, null, '다음 턴이 끝나면 사라짐');
});

test('강화 감시: 2단계 구역 안의 적은 늘 받는 피해 +2', () => {
  const { g, put, u } = formGame('watcher', 2, 2, 4);
  const e = put('golem', 5, 4);
  const s = put('sweeper', 4, 4);
  const base = computeDamage(g, s, e);
  assert.ok(planSkill(g, u, 5, 4));
  runAll(g);
  assert.equal(computeDamage(g, s, e), base + 2);
  assert.equal(skillOf(g, u).radius, 1, '쓴 뒤에는 원래 기술');
});

test('감시 대응: 길 위의 아군에게 부딪히는 돌진과 주변 공격도 아군을 노리는 행동으로 봄', () => {
  for (const act of ['move', 'attack']) {
    const { g, put, u } = formGame('golem', 1, 7, 4);
    const m = put('mender', act === 'move' ? 5 : 6, 4);
    watchZone(g, 7, 4);
    if (act === 'move') assert.ok(planMove(g, u, 5, 4));
    else assert.ok(planAttack(g, u, 7, 4));
    assert.ok(planCharge(g, m));
    setTiming(g, m, 1);
    runToResponse(g);
    assert.deepEqual(g.response?.threats, [{ enemyId: u.id, allyIds: [m.id] }], act);
  }
});
