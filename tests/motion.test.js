// 움직임 시험: 준비 → 이동 → 가까워지기 순서, 도중에 뒤집어도 튀지 않는지, 자주 쓰는 조작이 느려지지 않는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { focusUnit } from '../src/app/commands.js';
import { startGame } from '../src/app/flow.js';
import { app } from '../src/app/store.js';
import { openMenu, setTimeline, TL_OPEN_MS } from '../src/app/windows.js';
import { drawFrame, resetFrame } from '../src/frame.js';
import { pickLayout } from '../src/screens/layout.js';
import { stage } from '../src/stage/index.js';
import { hitAt, keyDepth, machine, MECH, odometer, pressDown, pressUp, REEL, ui } from '../src/ui/index.js';

let clock = 1000;
performance.now = () => clock;

const gradient = { addColorStop() {} };
const fakeCtx = () => new Proxy({ font: '14px x', globalAlpha: 1 }, {
  get(t, k) {
    if (k in t) return t[k];
    if (k === 'measureText') return (s) => ({ width: [...s].length * parseFloat(t.font.match(/([\d.]+)px/)[1]) * 0.9 });
    if (k.startsWith('create')) return () => gradient;
    return () => {};
  },
  set(t, k, v) {
    if (typeof v === 'number') assert.ok(Number.isFinite(v), `${k}: ${v}`);
    t[k] = v;
    return true;
  },
});
globalThis.document ??= { createElement: () => ({ getContext: fakeCtx }) };

const SIZES = { 세로: [390, 844], 가로: [844, 390], 데스크톱: [1440, 900] };
let mode;
function resize([w, h]) {
  const layout = pickLayout(w, h);
  mode = layout.mode;
  Object.assign(ui, { ctx: fakeCtx(), W: w / layout.s, H: h / layout.s, s: layout.s, dpr: 1, safe: { t: 0, r: 0, b: 0, l: 0 }, reduced: false });
  app.reduced = false;
}
/** ms 동안 화면을 이어 그림 */
function run(ms, step = 16) {
  for (const end = clock + ms; clock < end;) {
    clock += step;
    drawFrame(mode, step);
  }
}
const begin = () => { app.onNewGame = resetFrame; app.onEvents = stage.play; startGame('field'); app.logOpen = false; run(2000); };
const spot = (id) => { const h = ui.hits.findLast((x) => x.id === id); return h && [h.x0, h.y0, h.x1, h.y1].map(Math.round); };

test('판은 준비 → 이동 → 가까워지기 순서로 나오고, 들어갈 때는 먼저 멀어진다', () => {
  ui.reduced = false;
  for (const [name, spec] of Object.entries(MECH)) {
    const at = (t, open) => { ui.now = clock + t; return machine(`t-${name}`, open, spec); };
    at(0, true);
    const { delay = 0, ready, travel, near, close, poke } = spec;
    if (ready) {
      const peek = at(delay + ready * 0.6, true);
      assert.ok(peek.go > 0 && peek.go <= poke + 0.001, `${name}: 준비할 때 조금만 나옴`);
      assert.ok(at(delay + ready * 0.98, true).go < peek.go, `${name}: 나왔다가 물러남`);
    }
    if (near) assert.ok(at(delay + ready + travel * 0.85, true).near === 0, `${name}: 자리를 잡기 전에는 가까워지지 않음`);
    const end = at(delay + ready + travel + near + 1, true);
    assert.deepEqual([end.go, end.near, end.moving], [1, 1, false], name);
    ui.now += 1000;
    const from = ui.now;
    machine(`t-${name}`, false, spec);
    ui.now = from + close * 0.18;
    const back = machine(`t-${name}`, false, spec);
    assert.ok(back.go > 0.99 && back.near < 0.8, `${name}: 먼저 멀어짐`);
    ui.now = from + close + 1;
    assert.equal(machine(`t-${name}`, false, spec).shown, false, name);
  }
});

test('움직이는 도중에 뒤집어도 자리가 튀지 않는다', () => {
  ui.now = clock;
  const spec = MECH.rail;
  let last = machine('flip', true, spec);
  let open = true;
  for (let i = 1; i < 900; i++) {
    ui.now += 2;
    if (i % 67 === 0) open = !open;
    const m = machine('flip', open, spec);
    assert.ok(Math.abs(m.go - last.go) < 0.06 && Math.abs(m.near - last.near) < 0.06, `${i}: ${last.go} → ${m.go}`);
    last = m;
  }
});

test('자주 여닫는 패널은 0.25초 안에 누를 수 있다', () => {
  for (const name of ['rail', 'railLate', 'sheet', 'tongue', 'key']) {
    const { delay = 0, ready, travel } = MECH[name];
    assert.ok((delay + ready + travel) * 0.8 <= 250, name);
  }
});

test('짧게 눌러도 버튼이 들어갔다가 튀어나와 제자리로 돌아온다', () => {
  ui.reduced = false;
  pressDown('b');
  clock += 5;
  pressUp('b');
  ui.now = clock + 60;
  assert.ok(keyDepth('b') > 0.9);
  const later = Array.from({ length: 30 }, (_, i) => { ui.now = clock + 80 + i * 10; return keyDepth('b'); });
  assert.ok(Math.min(...later) < 0, '튀어 오름');
  ui.now = clock + 900;
  assert.equal(keyDepth('b'), 0);
});

test('능력치 바퀴는 0 에서 기다렸다가 여러 숫자를 지나 정확한 값에 멈추고, 값이 바뀌면 다시 돈다', () => {
  resize(SIZES.세로);
  let drawn = [];
  ui.ctx = new Proxy(fakeCtx(), { get: (t, k) => (k === 'fillText' ? (s) => drawn.push(s) : t[k]), set: (t, k, v) => { t[k] = v; return true; } });
  const at = (t, text, ready = true) => { drawn = []; ui.now = clock + t; ui.frame++; odometer('reel', text, 0, 0, 20, { ready, size: 17, max: 60 }); return drawn; };
  assert.ok(at(0, '1~7', false).includes('0'));
  const seen = new Set();
  const all = REEL.wait + REEL.turn + REEL.stagger * 2;
  for (let t = 0; t < all; t += 8) for (const s of at(t, '1~7')) seen.add(s);
  assert.equal(seen.size, 11, '0~9 와 ~');
  assert.deepEqual(at(all + 1, '1~7'), ['1~7']);
  assert.ok(at(all + 20, '3').length > 1, '값이 바뀌면 다시 돎');
  ui.reduced = true;
  assert.deepEqual(at(all + 30, '5'), ['5'], '움직임 줄이기');
});

for (const [name, size] of Object.entries(SIZES)) {
  test(`${name}: 가까워지는 동안에도 버튼을 누르는 자리는 마지막 위치와 같고, 나오는 중에는 판이 누름을 막는다`, () => {
    resize(size);
    begin();
    focusUnit(app.state.units.find((u) => u.side === 'player'));
    run(130);
    const id = 'close-focus';
    assert.equal(spot(id), undefined, '아직 누를 수 없음');
    const plate = ui.hits.findLast((h) => h.id === (mode === 'tall' ? 'sheet' : 'panel-right'));
    assert.ok(plate, '판이 뒤쪽 전장 누름을 막음');
    run(120);
    const early = spot(id);
    assert.ok(early, '0.25초 뒤에는 누를 수 있음');
    run(800);
    assert.deepEqual(spot(id), early);
  });

  test(`${name}: 행동 시기 패널은 지정된 대로 움직이는 동안 막히고, 다 움직이면 더 그리지 않는다`, () => {
    resize(size);
    begin();
    setTimeline(true);
    run(TL_OPEN_MS - 40);
    assert.equal(spot('tl-start'), undefined);
    run(500);
    assert.ok(spot('tl-start'));
    assert.equal(ui.animating, false, '멈춘 화면은 다시 그리지 않음');
  });

  test(`${name}: 아무 버튼이나 연달아 눌러도 멈추지 않는다`, (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    resize(size);
    app.state = null;
    openMenu();
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    try {
      const seen = new Set();
      for (let i = 0; i < 2500; i++) {
        const gap = 16 + rnd() * (rnd() < 0.2 ? 700 : 60);
        clock += gap;
        t.mock.timers.tick(Math.round(gap));
        drawFrame(mode, Math.min(50, gap));
        const able = ui.hits.filter((h) => h.onTap && h.id !== 'set-export');
        const h = able[Math.floor(rnd() * able.length)];
        if (!h) continue;
        const p = { x: h.x0 + rnd() * (h.x1 - h.x0), y: h.y0 + rnd() * (h.y1 - h.y0) };
        const on = hitAt(p);
        if (on.id === 'set-export') continue; // 브라우저의 클립보드가 필요함
        ui.pressId = on.id;
        pressDown(on.id);
        drawFrame(mode, 16);
        ui.pressId = null;
        pressUp(on.id);
        on.onTap?.(p);
        seen.add(on.id);
      }
      for (const id of ['tl-start', 'hud-menu', 'hud-device', 'board', 'close-focus']) assert.ok(seen.has(id), `${id} 를 눌러 봄`);
    } finally {
      stage.reset();
      t.mock.timers.reset();
    }
  });
}
