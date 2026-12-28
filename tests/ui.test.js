// 화면 시험: 가짜 캔버스에 모든 화면을 그려 보고, 여러 화면 크기에서 버튼이 화면 안에 있고 누를 만한 크기인지 확인
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GAME_DATA } from '../data/index.js';
import { setFx } from '../src/app/fx.js';
import { chooseAction, cancelCommand, closeFocus, focusUnit, tapTile, targetTiles } from '../src/app/commands.js';
import { autoFlow, confirmTurn, startGame } from '../src/app/flow.js';
import { battleOrder, planning, unordered } from '../src/app/phase.js';
import { applyOverrides, loadOverrides, openSettings } from '../src/app/settings.js';
import { app } from '../src/app/store.js';
import { synergyCards } from '../src/app/synergy-text.js';
import { skillBlocks, statCells } from '../src/app/unit-text.js';
import { openMenu, setTimeline } from '../src/app/windows.js';
import { tileAt, tilePoint, zoomBoard } from '../src/board/camera.js';
import { drawFrame, resetFrame } from '../src/frame.js';
import { planSide, runNextTick, startBattle } from '../src/rules/index.js';
import { boardFrame } from '../src/screens/board-frame.js';
import { pickLayout } from '../src/screens/layout.js';
import { closeShot, scenePlaying, skipShot } from '../src/stage/player.js';
import { stage } from '../src/stage/index.js';
import { ui } from '../src/ui/index.js';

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
const begin = (map = 'field') => { app.onNewGame = resetFrame; startGame(map); app.logOpen = false; };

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

for (const [name, size] of Object.entries(SCREENS)) {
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
    setTimeline(true);
    draw(size);
    assert.ok(ui.hits.some((h) => h.id === 'tl-start'));
    checkButtons(size, '행동 시기');
  });

  test(`${name}: 작은 턴 전투의 시간표와 패널이 안전 영역 안에 있다`, () => {
    setFx('auto', false);
    begin('beat4');
    draw(size);
    checkButtons(size, '작은 턴 전투');
    assert.ok(ui.hits.some((h) => h.id === 'beat-go'));
    const units = app.state.units.filter((u) => u.side === 'player');
    for (const round of ['처음', '충전 중', '그만둔 뒤']) {
      for (const u of units) {
        focusUnit(u);
        if (round === '그만둔 뒤') chooseAction('drop');
        draw(size);
        checkButtons(size, `작은 턴 전투 ${round} ${u.character}`);
        closeFocus();
      }
      if (round !== '처음') continue;
      focusUnit(units[0]);
      chooseAction('move');
      draw(size);
      checkButtons(size, '작은 턴 전투 범위 선택');
      cancelCommand();
      planSide(app.state, 'player');
      planSide(app.state, 'enemy');
      startBattle(app.state);
      while (app.state.phase === 'execute') {
        runNextTick(app.state);
        draw(size);
        checkButtons(size, '작은 턴 전투 진행');
      }
    }
    setFx('auto', true);
  });

  test(`${name}: 충전 전투의 패널과 버튼이 안전 영역 안에 있다`, () => {
    begin('cast8');
    const units = app.state.units.filter((u) => u.side === 'player');
    for (const round of ['첫 턴', '충전 중', '버린 뒤']) {
      for (const u of units) {
        focusUnit(u);
        if (round === '버린 뒤') chooseAction('drop');
        draw(size);
        checkButtons(size, `충전 전투 ${round} ${u.character}`);
        closeFocus();
      }
      if (round !== '첫 턴') continue;
      for (const side of ['player', 'enemy']) planSide(app.state, side);
      draw(size);
      startBattle(app.state);
      while (app.state.phase === 'execute') runNextTick(app.state);
      app.state.zones.push({ watcherId: units.at(-1).id, side: 'player', effect: 'reveal', timing: 1, x: 7, y: 5, radius: 9, marked: [] });
      for (const u of app.state.units.filter((v) => v.side === 'enemy')) { focusUnit(u); draw(size); checkButtons(size, u.character); }
      closeFocus();
      setTimeline(true);
      draw(size);
      checkButtons(size, '충전 전투 행동 시기');
      setTimeline(false);
    }
  });

  test(`${name}: 시험판(8명 대 5기)의 아군 목록과 모든 패널이 안전 영역 안에 있고, 목록으로 캐릭터를 고른다`, () => {
    begin('legion');
    draw(size);
    checkButtons(size, '시험판 전장');
    const mine = app.state.units.filter((u) => u.side === 'player');
    for (const u of mine) {
      draw(size);
      const key = ui.hits.find((h) => h.id === `crew-${u.id}`);
      assert.ok(key, `${u.character} 목록 버튼`);
      key.onTap();
      assert.equal(app.focusId, u.id);
      draw(size);
      checkButtons(size, `시험판 ${u.character}`);
      chooseAction('skill', null, 'second');
      draw(size);
      checkButtons(size, `시험판 ${u.character} 둘째 기술`);
      cancelCommand();
      closeFocus();
    }
    for (const u of app.state.units.filter((x) => x.side === 'enemy')) {
      focusUnit(u);
      draw(size);
      checkButtons(size, `시험판 ${u.character}`);
    }
    closeFocus();
    setTimeline(true);
    draw(size);
    checkButtons(size, '시험판 행동 시기');
  });

  test(`${name}: 전장이 자리 안에 다 들어오고 누른 칸을 찾는다`, () => {
    for (const map of ['field', 'skirmish', 'legion', 'cast4', 'cast8']) {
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

test('시너지가 걸리면 행동 시기 표에 늘어난 속도 칸까지 나오고 버튼도 화면 안에 있다', () => {
  for (const [name, size] of Object.entries(SCREENS)) {
    begin();
    const by = (c) => app.state.units.find((u) => u.character === c);
    Object.assign(by('sweeper'), { x: 3, y: 2 });
    Object.assign(by('disruptor'), { x: 5, y: 2 });
    Object.assign(by('guard'), { x: 4, y: 2 });
    for (const c of ['sweeper', 'disruptor']) {
      focusUnit(by(c));
      chooseAction('attack');
      tapTile({ x: 4, y: 2 });
    }
    focusUnit(by('mender'));
    chooseAction('charge');
    assert.deepEqual(synergyCards().map((c) => c.tone), ['on', 'maybe']);
    focusUnit(by('disruptor'));
    draw(size);
    checkButtons(size, `${name} 시너지 정보`);
    cancelCommand();
    setTimeline(true);
    draw(size);
    checkButtons(size, `${name} 시너지 행동 시기`);
  }
});

test('충전한 캐릭터의 바뀐 기술 버튼과 범위 표시가 화면 안에 있다', () => {
  for (const [name, size] of Object.entries(SCREENS)) {
    for (const stage of [1, 2]) {
      for (const c of ['sweeper', 'disruptor', 'mender', 'watcher']) {
        begin();
        const u = app.state.units.find((v) => v.character === c);
        u.stage = stage;
        focusUnit(u);
        draw(size);
        checkButtons(size, `${name} ${c} ${stage}단계`);
        for (const [act, skill] of [['move'], ['attack'], ['skill'], ...(c === 'disruptor' ? [['skill', 'push']] : [])]) {
          focusUnit(u);
          chooseAction(act, undefined, skill);
          draw(size);
          if (app.targeting) tapTile([...targetTiles()].map((k) => k.split(',').map(Number)).map(([x, y]) => ({ x, y }))[0]);
          draw(size);
        }
      }
    }
  }
});

test('칸만 지정하는 방식에서도 길을 뚫는 강화 공격의 계획이 그려진다', () => {
  const { aimMode } = GAME_DATA.rules;
  GAME_DATA.rules.aimMode = 'tile';
  try {
    begin();
    const u = app.state.units.find((v) => v.character === 'sweeper');
    u.stage = 1;
    focusUnit(u);
    chooseAction('attack');
    tapTile({ x: u.x + 1, y: u.y });
    assert.equal(app.state.plans[u.id].action, 'attack');
    draw(SCREENS['노트북']);
  } finally { GAME_DATA.rules.aimMode = aimMode; }
});

test('이전에 저장한 설정에 방어가 남아 있어도 적용되지 않는다', () => {
  applyOverrides({ sweeper: { hp: 20, defense: 5 } });
  const { sweeper } = GAME_DATA.characters;
  assert.deepEqual([sweeper.hp, sweeper.defense], [20, undefined]);
  applyOverrides({});
});

test('설정에서 관계를 바꾸면 새 게임에 적용되고, 원래 값으로 되돌릴 수 있다', () => {
  applyOverrides({ relations: { rival: 'none', admire: 'mender>watcher' } });
  assert.deepEqual(GAME_DATA.relations, [{ type: 'admire', from: 'mender', to: 'watcher' }]);
  begin();
  assert.equal(synergyCards().length, 1);
  applyOverrides({ relations: { rival: '없는 값' } });
  assert.equal(GAME_DATA.relations.length, 2);
});

test('캐릭터 패널의 능력치 칸은 충전 단계와 속도만 보여주고, 적의 공격 거리와 피해는 기술 설명에 남는다', () => {
  begin();
  const [mine, foe] = ['player', 'enemy'].map((side) => app.state.units.find((u) => u.side === side));
  assert.deepEqual(statCells(mine), [['충전 단계', '0/2'], ['속도', '4', false]]);
  mine.stage = 2;
  assert.equal(statCells(mine)[0][1], '2/2');
  assert.match(skillBlocks(foe)[0].text, /피해 \d/);
});

test('세로 화면에서는 아군이 아래, 적이 위', () => {
  begin();
  draw(SCREENS['아이폰 세로']);
  const at = (side) => { const u = app.state.units.find((v) => v.side === side); return tilePoint(u.x, u.y); };
  assert.ok(at('player').y > at('enemy').y);
});

test('전장을 확대해도 누른 곳이 그대로 있고, 다시 줄이면 처음 자리로 돌아온다', () => {
  begin('legion');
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
  tapTile({ x: u.x + 1, y: u.y });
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
    u.stage = 1;
    focusUnit(u);
    chooseAction('move', undefined, undefined, true);
    return u;
  };
  let u = pick();
  const [a, b] = [{ x: u.x + 1, y: u.y }, { x: u.x + 2, y: u.y }];
  tapTile(a);
  assert.deepEqual(app.targeting.steps, [a], '아직 고르는 중');
  tapTile(b);
  assert.equal(app.targeting, null, '다 고르면 확정');
  assert.deepEqual(app.state.plans[u.id].path, [a, b]);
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
        const map = ['field', 'skirmish', 'beat4'][i % 3];
        begin(map);
        const last = map === 'beat4' ? 24 : 7; // 이 턴까지만 진행
        if (map !== 'beat4') for (const u of app.state.units) if (u.side === 'player') u.stage = i % 3; // 강화 기술과 이름 장면까지
        let played = 0;
        for (let step = 0; step < 6000 && !app.result && app.state.turn < last; step++) {
          if (planning()) {
            assert.ok(!scenePlaying());
            planSide(app.state, 'player');
            if (app.state.response) for (const p of Object.values(app.state.response.plans)) p.action = 'none';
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
          for (const o of battleOrder()) assert.ok(o.timing >= 1);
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
    t.mock.timers.reset();
  }
});

test('클로즈업: 모든 캐릭터가 그려지고, 누르면 넘어가며, 끄면 나오지 않는다', () => {
  begin();
  const [a, b] = ['player', 'enemy'].map((side) => app.state.units.find((u) => u.side === side));
  const start = () => {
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
  setFx('closeup', 'off');
  start();
  assert.equal(closeShot(), null);
  setFx('closeup', 'all');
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
    begin('skirmish');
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
    app.result = false;
  }
});

test('이전 버전에서 저장한 설정: 고유 기술 값과 고친 체력은 이어지고, 고치지 않은 체력은 새 기본값', () => {
  const saved = globalThis.localStorage;
  const old = { version: 3, turnMode: 'push', mender: { hp: 14, damage: 5, device: { power: 9, cooldown: 0 } }, guard: { hp: 30 } };
  globalThis.localStorage = { getItem: () => JSON.stringify(old), setItem() {} };
  const { mender, guard } = GAME_DATA.characters;
  try {
    applyOverrides(loadOverrides());
    const now = GAME_DATA.characters;
    assert.deepEqual([now.mender.hp, now.mender.damage, now.mender.skill.power, now.mender.skill.cooldown], [mender.hp, 5, 9, 0]);
    assert.equal(now.guard.hp, 30);
    assert.notEqual(guard.hp, 30);
    assert.equal(GAME_DATA.rules.turnMode, 'push');
  } finally {
    globalThis.localStorage = saved;
    applyOverrides({});
  }
});

test('작은 턴 전투: 명령할 캐릭터가 차례로 크게 나오고, 닫으면 다시 열지 않으며, 다 내리면 저절로 진행한다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  app.onChange = autoFlow;
  try {
    begin('beat4');
    const ids = unordered().map((u) => u.id);
    t.mock.timers.tick(3000);
    assert.equal(app.focusId, ids[0]);
    chooseAction('wait', 3);
    t.mock.timers.tick(1000);
    assert.equal(app.focusId, ids[1]);
    closeFocus();
    t.mock.timers.tick(1000);
    assert.equal(app.focusId, ids[2]);
    chooseAction('wait', 3);
    t.mock.timers.tick(1000);
    chooseAction('wait', 3);
    t.mock.timers.tick(5000);
    assert.deepEqual([app.focusId, app.state.turn], [null, 1]);
    focusUnit(app.state.units.find((u) => u.id === ids[1]));
    chooseAction('wait', 3);
    t.mock.timers.tick(5000);
    assert.ok(app.state.turn > 1);
    setFx('focus', false);
    t.mock.timers.tick(5000);
    assert.equal(app.focusId, null);
  } finally {
    setFx('focus', true);
    app.onChange = () => {};
    t.mock.timers.reset();
  }
});
