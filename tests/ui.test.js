// 화면 시험: 가짜 캔버스에 모든 화면을 그려 보고, 여러 화면 크기에서 버튼이 화면 안에 있고 누를 만한 크기인지 확인
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GAME_DATA } from '../data/index.js';
import { setFx } from '../src/app/fx.js';
import { chooseAction, cancelCommand, closeFocus, focusUnit, tapTile, targetTiles } from '../src/app/commands.js';
import { confirmTurn, openSetup, startFight } from '../src/app/flow.js';
import { planning, unordered } from '../src/app/phase.js';
import { applyOverrides, applySettings, loadOverrides, openSettings, stepDraft } from '../src/app/settings.js';
import { lastCrew, showDetail, toggleCrew } from '../src/app/setup.js';
import { app } from '../src/app/store.js';
import { CREW } from './help.js';
import { skillBlocks, statCells } from '../src/app/unit-text.js';
import { openMenu } from '../src/app/windows.js';
import { tileAt, tilePoint, zoomBoard } from '../src/board/camera.js';
import { drawFrame, resetFrame } from '../src/frame.js';
import { planSide, runNextTurn, startBattle } from '../src/rules/index.js';
import { boardFrame } from '../src/screens/board-frame.js';
import { pickLayout } from '../src/screens/layout.js';
import { closeShot, scenePlaying, skipShot } from '../src/stage/player.js';
import { stage } from '../src/stage/index.js';
import { hitAt, ui } from '../src/ui/index.js';

const gradient = { addColorStop() {} };
const fakeCtx = () => new Proxy({ font: '14px x', globalAlpha: 1 }, {
  get(t, k) {
    if (k in t) return t[k];
    if (k === 'measureText') return (s) => ({ width: [...s].length * parseFloat(t.font.match(/([\d.]+)px/)[1]) * 0.9 });
    if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => gradient;
    return () => {};
  },
  set(t, k, v) { t[k] = v; return true; },
});
globalThis.document ??= { createElement: () => ({ getContext: fakeCtx }) };

// [너비, 높이, 노치 위·오른쪽·아래·왼쪽]
const SCREENS = {
  '작은 휴대폰 세로': [320, 568, 0, 0, 0, 0], '아이폰 SE 가로': [667, 375, 0, 0, 0, 0],
  '아이폰 세로': [390, 844, 47, 0, 34, 0], '아이폰 가로': [844, 390, 0, 47, 21, 47],
  '태블릿 세로': [768, 1024, 20, 0, 20, 0], '태블릿 가로': [1024, 768, 20, 0, 20, 0],
  '노트북': [1440, 900, 0, 0, 0, 0], '큰 모니터': [2560, 1440, 0, 0, 0, 0],
};

function draw([w, h, t, r, b, l]) {
  const { mode, s } = pickLayout(w, h);
  Object.assign(ui, { ctx: fakeCtx(), W: w / s, H: h / s, s, dpr: 1, safe: { t: t / s, r: r / s, b: b / s, l: l / s }, reduced: true });
  app.reduced = true;
  drawFrame(mode, 0, { held: true });
  return { mode, rect: app.menu ? null : boardFrame(mode).rect };
}
const begin = (map = 'b2') => { app.onNewGame = resetFrame; openSetup(map, map === 'b2' ? CREW : GAME_DATA.maps.find((m) => m.id === map).tiles.flatMap((r, y) => [...r].flatMap((c, x) => (c === 'o' ? [{ x, y }] : []))).slice(0, 4).map((c, i) => ({ ...c, character: GAME_DATA.roster[i] }))); startFight(); app.logOpen = false; };

/** 스크롤 영역 밖의 버튼이 모두 안전 영역 안에 있고 손가락으로 누를 크기인지 */
function checkButtons([w, h, t, r, b, l], where) {
  const { s } = ui;
  const scrolls = [...ui.scrolls.values()].filter((x) => x.seen === ui.now);
  let count = 0;
  for (const k of ui.hits) {
    if (k.cursor !== 'pointer') continue;
    count++;
    const inScroll = scrolls.some((x) => k.x0 >= x.x0 - 3 && k.x1 <= x.x1 + 3 && k.y0 >= x.y0 - 1 && k.y1 <= x.y1 + 1);
    const at = `${where} ${k.id}`;
    assert.ok(k.x0 * s >= l - 1 && k.x1 * s <= w - r + 1, `${at}: 가로로 벗어남`);
    assert.ok(k.y0 * s >= t - 1 && k.y1 * s <= h - b + 1, `${at}: 세로로 벗어남`);
    if (!inScroll) assert.ok((k.y1 - k.y0) * s >= 28 && (k.x1 - k.x0) * s >= 34, `${at}: 너무 작음`);
  }
  assert.ok(count > 0, `${where}: 버튼 없음`);
}

test('화면 요소는 HTML 이 아니라 캔버스 하나에 그린다', () => {
  const body = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/<body>([\s\S]*)<\/body>/)[1];
  assert.deepEqual([...body.matchAll(/<([a-z]+)/g)].map((m) => m[1]), ['canvas', 'script']);
});

const tapOn = (id) => { const h = ui.hits.findLast((x) => x.id === id); assert.ok(h?.onTap, `${id} 버튼`); h.onTap(); };

for (const [name, size] of Object.entries(SCREENS)) {
  test(`${name}: 전투를 고르고, 캐릭터를 골라 배치하고, 시작한다`, () => {
    for (const map of GAME_DATA.maps) {
      app.onNewGame = resetFrame;
      app.state = null;
      openMenu();
      draw(size);
      if (ui.hits.some((h) => h.id === `map-${map.id}`)) tapOn(`map-${map.id}`); // 작은 화면에서는 아래로 끌어야 보임
      openSetup(map.id, []);
      const { rect } = draw(size);
      checkButtons(size, '전투 준비');
      assert.ok(!ui.hits.findLast((h) => h.id === 'setup-start').onTap, '아무도 없으면 시작할 수 없음');
      for (const c of app.state.zone) { const p = tilePoint(c.x, c.y); assert.ok(p.x > rect.x && p.x < rect.x + rect.w && p.y > rect.y && p.y < rect.y + rect.h); assert.equal(hitAt(p).id, 'board', '배치 칸이 가리지 않음'); }
      for (const id of GAME_DATA.roster.slice(0, map.crew + 1)) { tapOn(`crew-${id}`); draw(size); }
      assert.deepEqual(app.state.units.slice(0, map.crew).map((u) => u.character), GAME_DATA.roster.slice(0, map.crew), '인원을 넘으면 놓지 않음');
      const [first] = GAME_DATA.roster;
      tapOn(`crew-${first}`);
      const free = app.state.zone.find((c) => !app.state.units.some((u) => u.x === c.x && u.y === c.y));
      tapTile(free);
      assert.deepEqual([app.state.units[0].x, app.state.units[0].y], [free.x, free.y], '고른 캐릭터를 옮김');
      toggleCrew();
      assert.equal(app.state.units.filter((u) => u.side === 'player').length, map.crew - 1);
      toggleCrew();
      for (const id of [...GAME_DATA.roster, ...map.foes.map((f) => f.character)]) {
        app.setup = { pick: id, open: true };
        draw(size);
        checkButtons(size, `${id} 정보`);
      }
      tapTile(map.foes[0]);
      assert.deepEqual([app.setup.pick, app.setup.open], [map.foes[0].character, true]);
      showDetail(false);
      draw(size);
      tapOn('setup-start');
      assert.equal(app.state.phase, 'plan');
      draw(size);
      checkButtons(size, '시작');
      assert.ok(ui.hits.some((h) => h.id === 'go') && !ui.hits.some((h) => h.id === 'setup-start'));
      assert.equal(lastCrew(map.id).length, map.crew);
    }
  });

  test(`${name}: 모든 화면의 버튼이 안전 영역 안에 있다`, () => {
    setFx('piece', 'sd');
    openMenu();
    draw(size);
    checkButtons(size, '메뉴');
    openSettings();
    draw(size);
    checkButtons(size, '설정');
    begin();
    draw(size);
    checkButtons(size, '전장');
    const [mine, foe] = ['player', 'enemy'].map((side) => app.state.units.find((u) => u.side === side));
    for (const u of [mine, foe]) {
      focusUnit(u);
      draw(size);
      checkButtons(size, u === mine ? '행동 패널' : '적 정보');
    }
    focusUnit(mine);
    chooseAction('move');
    draw(size);
    assert.ok(ui.hits.some((h) => h.id === 'cancel'), '범위를 고르는 중에는 취소 버튼이 보임');
    checkButtons(size, '범위 선택');
    cancelCommand();
    app.logOpen = true;
    draw(size);
    checkButtons(size, '기록');
    app.logOpen = false;
  });

  test(`${name}: 시간표와 패널이 안전 영역 안에 있다`, () => {
    begin();
    draw(size);
    checkButtons(size, '시간표');
    assert.ok(ui.hits.some((h) => h.id === 'go'));
    const units = app.state.units.filter((u) => u.side === 'player');
    for (const round of ['처음', '충전 중', '그만둔 뒤']) {
      for (const u of units) {
        focusUnit(u);
        if (round === '그만둔 뒤') chooseAction('drop');
        draw(size);
        checkButtons(size, `${round} ${u.character}`);
        closeFocus();
      }
      if (round !== '처음') continue;
      focusUnit(units[0]);
      chooseAction('move');
      draw(size);
      checkButtons(size, '범위 선택');
      cancelCommand();
      planSide(app.state, 'player');
      planSide(app.state, 'enemy');
      startBattle(app.state);
      while (app.state.phase === 'execute') {
        runNextTurn(app.state);
        draw(size);
        checkButtons(size, '진행');
      }
    }
  });

  test(`${name}: 전장이 자리 안에 다 들어오고 누른 칸을 찾는다`, () => {
    for (const map of GAME_DATA.maps.map((m) => m.id)) {
      begin(map);
      const { rect } = draw(size);
      const { width, height } = app.state;
      for (const [x, y] of [[0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1]]) {
        const p = tilePoint(x, y);
        assert.ok(p.x > rect.x && p.x < rect.x + rect.w && p.y > rect.y && p.y < rect.y + rect.h, `${x},${y}`);
        const hit = tileAt(p);
        assert.deepEqual([hit.x, hit.y], [x, y]);
      }
    }
  });
}

test('다시 준비하면 마지막으로 시작한 구성과 자리가 놓여 있다', () => {
  begin('b2');
  openSetup('b2');
  assert.equal(app.state.phase, 'setup');
  assert.deepEqual(app.state.units.filter((u) => u.side === 'player').map(({ character, x, y }) => ({ character, x, y })), CREW);
});

test('설정: 바꾼 값만 저장해 새 게임에 적용하고, V1.0 전투 이전에 저장한 값은 쓰지 않는다', () => {
  const saved = globalThis.localStorage;
  let text = JSON.stringify({ version: 4, turnMode: 'push', sweeper: { hp: 50, damage: 9 } });
  globalThis.localStorage = { getItem: () => text, setItem: (k, v) => { text = v; } };
  try {
    applyOverrides(loadOverrides());
    assert.equal(GAME_DATA.characters.sweeper.hp, 14);
    openSettings();
    app.draftId = 'sweeper';
    for (const [f, d] of [['hp', 3], ['attackCost', 1], ['range0', 5], ['skillPower', -2]]) stepDraft(f, d);
    applySettings();
    assert.deepEqual(JSON.parse(text).characters, { sweeper: { hp: 17, range0: 6, range1: 6, attackCost: 4, skillPower: 8 } });
    applyOverrides(loadOverrides());
    const { hp, attack, skill } = app.state.data.characters.sweeper;
    assert.deepEqual([hp, attack.cost, attack.range, attack.damage, skill.power], [17, 4, [6, 6], 5, 8]);
  } finally {
    globalThis.localStorage = saved;
    applyOverrides({});
  }
});

test('캐릭터 패널: 충전에 관한 숫자만 칸에 보여주고, 공격의 거리와 피해는 기술 설명에 있다', () => {
  begin();
  const [mine, foe] = ['player', 'enemy'].map((side) => app.state.units.find((u) => u.side === side));
  assert.deepEqual(statCells(mine), [['충전', '-']]);
  planSide(app.state, 'player');
  planSide(app.state, 'enemy');
  startBattle(app.state);
  runNextTurn(app.state);
  assert.deepEqual(statCells(mine).map(([name]) => name), ['발동까지', '충전한 턴']);
  assert.deepEqual(statCells(foe), [['충전한 턴', '1']], '드러나지 않은 적');
  assert.ok(skillBlocks(foe).some((b) => /피해 \d/.test(b.text)));
});

test('세로 화면에서는 아군이 아래, 적이 위', () => {
  begin();
  draw(SCREENS['아이폰 세로']);
  const at = (side) => { const u = app.state.units.find((v) => v.side === side); return tilePoint(u.x, u.y); };
  assert.ok(at('player').y > at('enemy').y);
});

test('전장을 확대해도 누른 곳이 그대로 있고, 다시 줄이면 처음 자리로 돌아온다', () => {
  begin();
  const size = SCREENS['아이폰 세로'];
  draw(size);
  const at = tilePoint(4, 5);
  zoomBoard(at, 2);
  draw(size);
  const now = tilePoint(4, 5);
  assert.ok(Math.hypot(now.x - at.x, now.y - at.y) < 1);
  const far = tilePoint(5, 5);
  assert.deepEqual([tileAt(far).x, tileAt(far).y], [5, 5]);
  zoomBoard(at, 0.1);
  assert.deepEqual([app.zoom, app.pan.x, app.pan.y], [1, 0, 0]);
});

test('캐릭터 선택 → 행동 → 칸 선택으로 이동이 확정되고, 범위 밖을 누르면 취소된다', () => {
  begin();
  const u = app.state.units[0];
  tapTile({ x: u.x, y: u.y });
  assert.equal(app.focusId, u.id);
  chooseAction('move');
  tapTile([...targetTiles()].map((k) => k.split(',').map(Number)).map(([x, y]) => ({ x, y }))[0]);
  assert.equal(app.state.plans[u.id].action, 'move');
  tapTile({ x: u.x, y: u.y });
  chooseAction('move');
  tapTile({ x: 11, y: 7 });
  assert.equal(app.targeting, null);
  assert.equal(app.state.plans[u.id].action, 'none');
});

test('여러 칸을 걷는 이동은 한 칸씩 고르고, 다시 누르거나 버튼으로 거기까지 확정한다', () => {
  const pick = () => {
    begin();
    const u = app.state.units.find((v) => v.character === 'mender');
    focusUnit(u);
    chooseAction('move');
    return u;
  };
  let u = pick();
  const [a, b, c] = [1, 2, 3].map((n) => ({ x: u.x + n, y: u.y }));
  tapTile(a);
  assert.deepEqual(app.targeting.steps, [a], '아직 고르는 중');
  tapTile(b);
  tapTile(c);
  assert.equal(app.targeting, null, '다 고르면 확정');
  assert.deepEqual(app.state.plans[u.id].path, [a, b, c]);
  u = pick();
  tapTile(a);
  tapTile(a);
  assert.deepEqual(app.state.plans[u.id].path, [a]);
  for (const [name, size] of Object.entries(SCREENS)) {
    u = pick();
    tapTile(a);
    draw(size);
    checkButtons(size, `${name} 경로`);
    ui.hits.find((h) => h.id === 'steps-done').onTap();
    assert.deepEqual(app.state.plans[u.id].path, [a]);
  }
  u = pick();
  tapTile(a);
  tapTile({ x: 11, y: 7 });
  assert.deepEqual([app.targeting, app.state.plans[u.id].action], [null, 'none'], '범위 밖은 취소');
});

for (const piece of ['crest', 'sd']) test(`${piece}: 전투를 한 판 끝까지 연출과 함께 진행한다: 조작이 막히고, 끝나면 실제 상태와 같아진다`, (t) => {
  setFx('piece', piece);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  app.onEvents = stage.play;
  try {
    for (const [i, [name, size]] of Object.entries(SCREENS).entries()) {
      for (const [speed, strong] of [[1, true], [2.5, false]]) {
        setFx('speed', speed);
        setFx('strong', strong);
        begin();
        const last = 24; // 이 턴까지만 진행
        let played = 0;
        for (let step = 0; step < 6000 && !app.result && app.state.turn < last; step++) {
          if (planning()) {
            assert.ok(!scenePlaying());
            planSide(app.state, 'player');
            confirmTurn();
          }
          t.mock.timers.tick(50);
          ui.reduced = false;
          stage.step(50);
          if (step % 9 === 0) {
            draw(size);
            if (scenePlaying() && !app.state.winner) { checkButtons(size, `${name} 전투`); played++; }
          }
          if (scenePlaying()) assert.ok(!planning(), '연출 중에는 조작할 수 없음');
        }
        assert.ok(played > 3, `${name}: 연출이 재생됨`);
        assert.ok(app.result || app.state.turn >= last, `${name}: 멈추지 않고 진행됨`);
      }
    }
  } finally {
    app.onEvents = (done) => done();
    setFx('speed', 1);
    setFx('strong', true);
    setFx('piece', 'crest');
    begin(); // 남은 예약을 지움
    t.mock.timers.reset();
  }
});

test('클로즈업: 모든 캐릭터가 그려지고, 누르면 넘어가며, 끄면 나오지 않는다', () => {
  begin();
  const [a, b] = ['player', 'enemy'].map((side) => app.state.units.find((u) => u.side === side));
  const start = () => {
    app.state.heavy = [a.id];
    app.state.events = [{ type: 'mark', name: 'actions' }, { type: 'hit', attackerId: a.id, victimId: b.id, damage: 3 }];
    ui.reduced = false;
    stage.play(() => {});
    stage.step(50);
  };
  for (const c of Object.keys(GAME_DATA.characters)) {
    a.character = c;
    for (const size of Object.values(SCREENS)) {
      resetFrame();
      start();
      while (closeShot()) { draw(size); assert.equal(ui.hits.at(-1).id, 'close-skip'); stage.step(150); }
    }
  }
  resetFrame();
  start();
  skipShot();
  for (let i = 0; i < 5; i++) stage.step(50);
  assert.equal(closeShot(), null);
  resetFrame();
  setFx('closeup', false);
  start();
  assert.equal(closeShot(), null);
  setFx('closeup', true);
  resetFrame();
});

test('연출을 통째로 바꿔도 게임이 끝까지 진행된다 (아무것도 보여주지 않는 연출)', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const original = { ...stage };
  Object.assign(stage, {
    play: (done) => done(),
    step() {},
    reset() {},
    boardLook: () => ({ spot: null, zoomTo: null, pose: null, shake: null, drawEffects() {} }),
    drawFront() {},
  });
  try {
    begin();
    app.onEvents = stage.play;
    for (let i = 0; i < 3000 && !app.result; i++) {
      if (planning()) { planSide(app.state, 'player'); confirmTurn(); }
      t.mock.timers.tick(200);
      if (i % 20 === 0) draw(SCREENS['노트북']);
    }
    assert.ok(app.state.winner && app.result);
    draw(SCREENS['노트북']);
  } finally {
    Object.assign(stage, original);
    app.onEvents = () => {};
    begin();
    t.mock.timers.reset();
  }
});

test('명령할 캐릭터는 직접 눌러야 크게 나오고, 확인을 눌러야 진행한다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  app.onEvents = (done) => done();
  const wait = () => t.mock.timers.tick(60000);
  const order = (id, turns) => {
    focusUnit(app.state.units.find((u) => u.id === id));
    chooseAction('wait', { turns });
  };
  try {
    begin();
    const ids = unordered().map((u) => u.id);
    wait();
    assert.equal(app.focusId, null, '새 게임');
    for (const id of ids) {
      order(id, 3);
      wait();
      assert.equal(app.focusId, null, '다음 캐릭터로 넘어가지 않음');
    }
    assert.deepEqual([app.state.turn, unordered().length, planning()], [1, 0, true]);
    order(ids[1], 1); // 확인하기 전에는 고른 행동을 바꿀 수 있음
    confirmTurn();
    assert.deepEqual([app.state.turn, app.turnMark.turn], [2, 2]);
    wait();
    assert.deepEqual([app.focusId, unordered().map((u) => u.id)], [null, [ids[1]]], '턴이 지난 뒤');
  } finally {
    t.mock.timers.reset();
  }
});

test('설정: V1.3 까지 저장한 값은 이어 쓰되, 뜻이 바뀐 수선인의 수리 값만 버린다', () => {
  const real = globalThis.localStorage;
  const text = JSON.stringify({ version: 5, characters: { mender: { hp: 30, skillPower: 7 }, sweeper: { hp: 20 } } });
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => text, setItem() {} }, configurable: true, writable: true });
  try {
    assert.deepEqual(loadOverrides(), { version: 6, characters: { mender: { hp: 30 }, sweeper: { hp: 20 } } });
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { value: real, configurable: true, writable: true });
  }
});
