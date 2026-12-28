// 입력: 누르기·끌기·휠·키보드. 누를 수 있는 영역은 그리면서 등록한 ui.hits 에서 찾습니다.

import { cancelCommand } from './app/commands.js';
import { confirmTurn } from './app/flow.js';
import { app } from './app/store.js';
import { setTimeline } from './app/windows.js';
import { zoomBoard } from './board/camera.js';
import { isBeat } from './rules/index.js';
import { unlockSound } from './sound.js';
import { clamp, hitAt, pressDown, pressUp, scrollAt, ui } from './ui/index.js';

const REPEAT_WAIT = 420; // 누르고 있으면 반복하는 버튼(설정의 - / +)이 반복을 시작할 때까지
const REPEAT_EVERY = 90;

let press = null; // 누르고 있는 것 { pid, id, hit, start, last, moved, slop, scroll, scrollY, pan, repeated, timer }

let pinch = null; // 두 손가락으로 전장을 확대하는 중 { points: Map<포인터 id, 위치> }

/** 전장을 끌거나 확대하는 중인지 */
export const panning = () => !!press?.pan || !!pinch;
/** 마우스가 다른 것에 가리지 않은 전장을 가리키는 중인지 (끄는 중은 제외) */
export const pointingBoard = () => !!ui.pointer && !press?.moved && ui.hoverId === 'board';

/** 방금 그린 화면에 맞춰 마우스가 올라간 것과 커서를 고친다. 올라간 것이 바뀌었으면 true */
export function updateHover(canvas) {
  const h = ui.pointer ? hitAt(ui.pointer) : null;
  const id = h?.id ?? null;
  canvas.style.cursor = press?.pan ? 'grabbing' : h?.cursor === 'grab' && app.targeting ? 'crosshair' : h?.cursor ?? 'default';
  if (id === ui.hoverId) return false;
  ui.hoverId = id;
  return true;
}

/** canvas 의 입력을 받기 시작한다. redraw: 화면을 다시 그려 달라고 부르는 함수 */
export function listen(canvas, redraw) {
  const pointOf = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / ui.s, y: (e.clientY - r.top) / ui.s };
  };
  const release = () => {
    clearTimeout(press.timer);
    pressUp(press.id);
    press = null;
    pinch = null;
    ui.pressId = null;
  };

  // ---------- 누르기 · 끌기 ----------

  canvas.addEventListener('pointerdown', (e) => {
    canvas.focus({ preventScroll: true });
    unlockSound();
    if (startPinch(e, pointOf(e))) return;
    if (press || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const p = pointOf(e);
    ui.pointer = e.pointerType === 'mouse' ? p : null;
    const h = hitAt(p);
    if (!h) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* 이미 끝난 포인터 */ }
    const scroll = h.onDown ? null : scrollAt(p);
    press = { pid: e.pointerId, id: h.id, hit: h, start: p, last: p, moved: false, slop: (e.pointerType === 'mouse' ? 6 : 10) / ui.s, scroll, scrollY: scroll?.y };
    ui.pressId = h.id;
    pressDown(h.id);
    h.onDown?.(p);
    if (h.repeat) press.timer = setTimeout(repeatPress, REPEAT_WAIT);
    redraw();
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = pointOf(e);
    if (e.pointerType === 'mouse') ui.pointer = p;
    if (!press) return redraw();
    if (pinch) {
      movePinch(e.pointerId, p);
      return redraw();
    }
    if (e.pointerId !== press.pid) return;
    press.last = p;
    if (press.hit.onDrag) return press.hit.onDrag(p);
    dragTo(p);
    redraw();
  });

  canvas.addEventListener('pointerup', (e) => {
    unlockSound(); // 터치는 손을 뗄 때부터 소리가 허용됨
    if (pinch?.points.has(e.pointerId)) {
      release(); // 한 손가락을 떼면 끝. 남은 손가락은 다시 눌러야 함
      return redraw();
    }
    if (!press || e.pointerId !== press.pid) return;
    const { id, moved, repeated, hit: from } = press;
    release();
    const p = pointOf(e);
    // 끌기가 끝난 자리에서는 아무것도 눌리지 않음
    if (!moved && !repeated && !from.onDrag) {
      const h = hitAt(p);
      if (h?.id === id) h.onTap?.(p);
    }
    redraw();
  });
  canvas.addEventListener('pointercancel', (e) => {
    if (!press || (e.pointerId !== press.pid && !pinch?.points.has(e.pointerId))) return;
    release();
    redraw();
  });
  canvas.addEventListener('pointerleave', () => {
    ui.pointer = null;
    redraw();
  });

  // ---------- 휠 · 우클릭 · 키보드 ----------

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = pointOf(e);
    const s = scrollAt(p);
    const dy = e.deltaY * (e.deltaMode === 1 ? 20 : 1);
    if (s) s.y = clamp(s.y + dy / ui.s, 0, s.max);
    else if (canZoom(hitAt(p))) zoomBoard(p, Math.exp(-dy * 0.0016));
    else return;
    redraw();
  }, { passive: false });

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
      if (isBeat(app.state)) confirmTurn();
      else setTimeline(!app.tl.open);
    }
    if (e.key === 'Escape') cancelCommand();
    if (e.key === 'Enter' && app.tl.open) confirmTurn();
  });
}

const overlayOpen = () => app.menu || app.settings || app.result;

/** 손으로 확대할 수 있는 자리인지: 캐릭터를 고르지 않은 평소 전장 */
const canZoom = (h) => h?.id === 'board' && !!app.state && app.focusId == null;

/** 전장을 누른 채 두 번째 손가락이 전장에 닿으면 확대를 시작한다 */
function startPinch(e, p) {
  if (!press || pinch || e.pointerType !== 'touch' || !canZoom(press.hit) || !canZoom(hitAt(p))) return false;
  pinch = { points: new Map([[press.pid, press.last], [e.pointerId, p]]) };
  press.moved = true; // 손을 떼도 칸이 눌리지 않게
  press.pan = null;
  ui.pressId = null;
  return true;
}

/** 두 손가락 사이가 벌어진 만큼 확대하고, 가운데가 움직인 만큼 옮긴다 */
function movePinch(id, p) {
  if (!pinch.points.has(id)) return;
  const shape = () => {
    const [a, b] = [...pinch.points.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) };
  };
  const from = shape();
  pinch.points.set(id, p);
  const to = shape();
  app.pan.x += to.x - from.x;
  app.pan.y += to.y - from.y;
  zoomBoard(to, to.d / from.d);
}

/** 누르고 있는 동안 반복 */
function repeatPress() {
  if (!press || press.moved) return;
  const h = ui.hits.findLast((x) => x.id === press.id);
  if (!h?.onTap) return;
  press.repeated = true;
  pressDown(h.id);
  h.onTap(press.last);
  press.timer = setTimeout(repeatPress, REPEAT_EVERY);
}

/** 누른 채 p 로 움직임: 조금 움직인 것은 무시하고, 스크롤하거나 전장을 옮긴다 */
function dragTo(p) {
  const dx = p.x - press.start.x;
  const dy = p.y - press.start.y;
  if (!press.moved) {
    if (Math.hypot(dx, dy) < press.slop) return;
    press.moved = true;
    ui.pressId = null;
    pressUp(press.id);
    if (press.hit.pan && app.state) {
      const target = app.focusId != null ? app.zoomPan : app.pan;
      press.pan = { target, x: target.x, y: target.y };
    }
  }
  if (press.scroll) {
    press.scroll.y = clamp(press.scrollY - dy, 0, press.scroll.max);
  } else if (press.pan) {
    press.pan.target.x = clamp(press.pan.x + dx, -ui.W * 0.6 * app.zoom, ui.W * 0.6 * app.zoom);
    press.pan.target.y = clamp(press.pan.y + dy, -ui.H * 0.6 * app.zoom, ui.H * 0.6 * app.zoom);
  }
}
