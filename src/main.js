// 시작점: 캔버스 크기 맞추기, 화면 갱신, 누르기·끌기·휠·키보드 입력.
// 화면 요소는 모두 캔버스에 그리므로 HTML 에는 <canvas> 하나만 있습니다.

import { GAME_DATA } from '../data/index.js';
import { ui, hitAt, scrollAt, forgetTextSizes, clamp } from './ui.js';
import {
  app, applyOverrides, loadOverrides, startGame, restoreGame, openMenu, tapTile, cancelCommand, confirmTurn, setTimeline, loadFx,
} from './app.js';
import { playEvents, stepScene, resetBoard, updateView, drawBoard, tileAt, tilePoint } from './board.js';
import {
  pickLayout, boardFrame, drawBackdrop, drawHud, drawBottomSlot, drawAlert, drawUnitPanels, drawTimeline, drawLog,
  drawBanner, drawCutin, drawMenu, drawResult, drawSettings,
} from './screens.js';
import { drawCloseup } from './closeup.js';
import { unlockSound } from './sound.js';

const canvas = document.getElementById('game');
ui.ctx = canvas.getContext('2d', { alpha: false });
const MAX_PIXELS = 16e6; // iOS 의 캔버스 크기 한도
let layoutMode = 'wide';
let queued = false;
let lastFrame = 0;
let press = null; // 누르고 있는 것 { id, hit, start, last, moved, touch, scroll, scrollY, pan }
let snapView = true;

// ---------- 화면 갱신 ----------

function redraw() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(frame);
}

function resize() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  const { mode, s } = pickLayout(w, h);
  layoutMode = mode;
  const dpr = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(MAX_PIXELS / (w * h)));
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  // 노치와 홈 표시줄 영역: index.html 에서 html 의 여백으로 받아 둔 값
  const pad = getComputedStyle(document.documentElement);
  const inset = (side) => (parseFloat(pad[`padding${side}`]) || 0) / s;
  Object.assign(ui, { W: w / s, H: h / s, s, dpr, safe: { t: inset('Top'), r: inset('Right'), b: inset('Bottom'), l: inset('Left') } });
  snapView = true;
  redraw();
}

function frame(now) {
  queued = false;
  // 화면이 멈춰 있다가 다시 그릴 때 한 번에 건너뛰지 않게 간격을 제한
  const dt = clamp(now - lastFrame, 1, 50);
  lastFrame = now;
  const { ctx } = ui;
  ui.now = performance.now();
  ui.hits = [];
  ui.clip = null;
  ui.locked = false;
  ui.animating = false;
  ctx.setTransform(ui.dpr * ui.s, 0, 0, ui.dpr * ui.s, 0, 0);
  const mode = layoutMode;
  if (app.menu || !app.state) drawMenu(mode);
  else {
    drawBackdrop();
    stepScene(dt);
    const { rect, focus } = boardFrame(mode);
    updateView(rect, focus, mode === 'tall', snapView || !!press?.pan, dt);
    snapView = false;
    addBoardHit();
    const over = ui.pointer && !press?.moved && ui.hoverId === 'board' ? tileAt(ui.pointer) : null;
    drawBoard(over);
    drawHud(mode);
    drawBottomSlot(mode);
    drawAlert(mode);
    drawLog(mode);
    drawUnitPanels(mode);
    drawTimeline(mode);
    drawCloseup();
    drawCutin();
    drawResult(mode);
  }
  drawSettings(mode);
  drawBanner();
  updateHover();
  if (ui.animating) redraw();
}
const addBoardHit = () => ui.hits.push({ id: 'board', x0: 0, y0: 0, x1: ui.W, y1: ui.H, pan: true, cursor: 'grab', onTap: (p) => tapTile(tileAt(p)) });

function updateHover() {
  const h = ui.pointer ? hitAt(ui.pointer) : null;
  const id = h?.id ?? null;
  canvas.style.cursor = press?.pan ? 'grabbing' : h?.cursor === 'grab' && app.targeting ? 'crosshair' : h?.cursor ?? 'default';
  if (id !== ui.hoverId) {
    ui.hoverId = id;
    redraw();
  }
}

// ---------- 누르기 · 끌기 ----------

const pointOf = (e) => {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / ui.s, y: (e.clientY - r.top) / ui.s };
};

canvas.addEventListener('pointerdown', (e) => {
  canvas.focus({ preventScroll: true });
  unlockSound();
  if (press || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const p = pointOf(e);
  ui.pointer = e.pointerType === 'mouse' ? p : null;
  const h = hitAt(p);
  if (!h) return;
  try { canvas.setPointerCapture(e.pointerId); } catch { /* 이미 끝난 포인터 */ }
  const scroll = h.onDown ? null : scrollAt(p);
  press = { pid: e.pointerId, id: h.id, hit: h, start: p, last: p, moved: false, slop: (e.pointerType === 'mouse' ? 6 : 10) / ui.s, scroll, scrollY: scroll?.y };
  ui.pressId = h.id;
  h.onDown?.(p);
  if (h.repeat) press.timer = setTimeout(repeatPress, 420);
  redraw();
});

/** 누르고 있는 동안 반복 (설정의 - / +) */
function repeatPress() {
  if (!press || press.moved) return;
  const h = ui.hits.findLast((x) => x.id === press.id);
  if (!h?.onTap) return;
  press.repeated = true;
  h.onTap(press.last);
  press.timer = setTimeout(repeatPress, 90);
}

canvas.addEventListener('pointermove', (e) => {
  const p = pointOf(e);
  if (e.pointerType === 'mouse') ui.pointer = p;
  if (!press) return redraw();
  if (e.pointerId !== press.pid) return;
  press.last = p;
  const dx = p.x - press.start.x;
  const dy = p.y - press.start.y;
  if (press.hit.onDrag) return press.hit.onDrag(p);
  if (!press.moved) {
    if (Math.hypot(dx, dy) < press.slop) return;
    press.moved = true;
    ui.pressId = null;
    if (press.hit.pan && app.state) {
      const target = app.focusId != null ? app.zoomPan : app.pan;
      press.pan = { target, x: target.x, y: target.y };
    }
  }
  if (press.scroll) {
    press.scroll.y = clamp(press.scrollY - dy, 0, press.scroll.max);
  } else if (press.pan) {
    press.pan.target.x = clamp(press.pan.x + dx, -ui.W * 0.6, ui.W * 0.6);
    press.pan.target.y = clamp(press.pan.y + dy, -ui.H * 0.6, ui.H * 0.6);
  }
  redraw();
});

canvas.addEventListener('pointerup', (e) => {
  unlockSound(); // 터치는 손을 뗄 때부터 소리가 허용됨
  if (!press || e.pointerId !== press.pid) return;
  const { id, moved, repeated, hit: from, timer } = press;
  clearTimeout(timer);
  press = null;
  ui.pressId = null;
  const p = pointOf(e);
  // 끌기가 끝난 자리에서는 아무것도 눌리지 않음
  if (!moved && !repeated && !from.onDrag) {
    const h = hitAt(p);
    if (h?.id === id) h.onTap?.(p);
  }
  redraw();
});
canvas.addEventListener('pointercancel', (e) => {
  if (!press || e.pointerId !== press.pid) return;
  clearTimeout(press.timer);
  press = null;
  ui.pressId = null;
  redraw();
});
canvas.addEventListener('pointerleave', () => {
  ui.pointer = null;
  redraw();
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const s = scrollAt(pointOf(e));
  if (!s) return;
  s.y = clamp(s.y + (e.deltaY * (e.deltaMode === 1 ? 20 : 1)) / ui.s, 0, s.max);
  redraw();
}, { passive: false });

const overlayOpen = () => app.menu || app.settings || app.result;
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (!app.state || overlayOpen() || e.pointerType === 'touch') return;
  if (app.tl.open) setTimeline(false);
  else cancelCommand();
});

window.addEventListener('keydown', (e) => {
  unlockSound();
  if (e.key === 'Escape' && app.settings) {
    app.settings = false;
    return redraw();
  }
  if (!app.state || overlayOpen() || e.repeat) return;
  if (e.code === 'Space') {
    e.preventDefault();
    setTimeline(!app.tl.open);
  }
  if (e.key === 'Escape') cancelCommand();
  if (e.key === 'Enter' && app.tl.open) confirmTurn();
});

// ---------- 시작 ----------

app.onChange = redraw;
app.onEvents = (done) => { playEvents(done); redraw(); };
app.onNewGame = () => {
  resetBoard();
  ui.scrolls.delete('log');
  window.game = app.state; // 브라우저 콘솔에서 상태 확인용
};
// 화면 요소가 HTML 이 아니므로, 콘솔이나 자동 시험에서 위치를 찾을 때 사용
window.gameUi = { ui, app, tilePoint };

const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
const syncMotion = () => { ui.reduced = app.reduced = motion.matches; redraw(); };
motion.addEventListener?.('change', syncMotion);
syncMotion();

new ResizeObserver(resize).observe(canvas);
window.addEventListener('resize', resize); // 확대 배율(devicePixelRatio)만 바뀐 경우
window.addEventListener('orientationchange', () => setTimeout(resize, 300));
document.fonts?.addEventListener?.('loadingdone', () => { forgetTextSizes(); redraw(); });
resize();

loadFx();
applyOverrides(loadOverrides());

// Claude 미리보기에서 새 버전이 올라와도 진행 중인 게임을 이어가기 위한 처리
const hot = window.claude?.hot;
hot?.snapshot?.(() => {
  if (!app.state) return {};
  const { data, ...rest } = app.state;
  return { game: rest };
});
function boot(saved) {
  const urlMap = new URLSearchParams(location.search).get('map');
  const g = saved?.game;
  if (g?.units && g.phase === 'plan' && GAME_DATA.maps.some((m) => m.id === g.mapId)) restoreGame(g);
  else if (urlMap && GAME_DATA.maps.some((m) => m.id === urlMap)) startGame(urlMap);
  else openMenu();
}
if (hot?.ready) hot.ready(boot);
else boot(hot?.data);
