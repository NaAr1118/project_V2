// 전장의 시점: 맵 좌표 ↔ 화면 좌표, 확대와 이동. 세로 화면에서는 맵을 왼쪽으로 90도 돌려
// 아군이 아래, 적이 위에 오게 합니다 (글자는 똑바로).

import { onField } from '../app/look.js';
import { app } from '../app/store.js';
import { hexCenter } from '../hex.js';
import { unitById } from '../rules/index.js';
import { ui } from '../ui/index.js';

/** 맵 좌표에서 헥스 반지름 */
export const HEX = 34;
const FOCUS_ZOOM = 1.5;

export const view = { k: 1, x: 0, y: 0, turned: false, ready: false, tilt: 1 }; // tilt: 세로로 눌러 비스듬히 내려다보는 정도 (림버스 컴퍼니형)
export const resetView = () => { view.ready = false; };

export const mapSize = () => {
  const { state } = app;
  return { w: Math.sqrt(3) * HEX * (state.width + 0.5), h: HEX * 1.5 * (state.height - 1) + HEX * 2 };
};

/** 맵 좌표 → (돌린) 맵 좌표 */
const turn = (cx, cy) => (view.turned ? { x: cy, y: mapSize().w - cx } : { x: cx, y: cy });

export const toScreen = (cx, cy) => {
  const p = turn(cx, cy);
  return { x: p.x * view.k + view.x, y: p.y * view.k * view.tilt + view.y };
};

/** 칸의 화면 위치 */
export const tilePoint = (x, y) => {
  const { cx, cy } = hexCenter(x, y, HEX);
  return toScreen(cx, cy);
};
/** 맵 좌표의 길이 → 화면 길이 */
export const px = (v) => v * view.k;

/**
 * 전장이 놓일 자리(rect)와 확대했을 때의 가운데(focus)에 맞춰 시점을 정한다. spot: 연출이 다가가서 보여줄 칸 { x, y, zoom } 또는 맵 좌표 { cx, cy, zoom }
 * 손으로 끄는 중(held)이거나 화면 크기가 바뀐 직후에는 바로, 나머지는 부드럽게 움직임
 */
export function updateView(rect, focus, turned, held, dt, spot = null) {
  if (view.turned !== turned) { view.turned = turned; view.ready = false; }
  const m = mapSize();
  view.tilt = !onField() ? 1 : turned ? 0.84 : 0.72;
  const headroom = onField() ? HEX * 1.1 : 0; // 뒷줄 캐릭터의 머리가 올라올 자리
  const mw = turned ? m.h : m.w;
  const mh = (turned ? m.w : m.h) * view.tilt + headroom;
  const fit = Math.min(rect.w / mw, rect.h / mh, 2);
  /** 그 칸이 (x, y) 에 오는 시점 */
  const lookAt = (cell, k, x, y) => {
    const { cx, cy } = cell.cx == null ? hexCenter(cell.x, cell.y, HEX) : cell;
    const c = turn(cx, cy);
    return { k, x: x - c.x * k, y: y - (c.y * view.tilt - headroom * 0.6) * k };
  };
  const u = app.focusId == null ? null : unitById(app.state, app.focusId);
  let goal;
  if (spot) goal = lookAt(spot, fit * spot.zoom, rect.x + rect.w / 2, rect.y + rect.h / 2);
  else if (u) {
    goal = lookAt(u, Math.max(fit, 0.75) * FOCUS_ZOOM, focus.x, focus.y);
    goal.x += app.zoomPan.x;
    goal.y += app.zoomPan.y;
  } else goal = { k: fit, x: rect.x + (rect.w - mw * fit) / 2 + app.pan.x, y: rect.y + (rect.h - mh * fit) / 2 + headroom * fit + app.pan.y };
  const near = Math.abs(goal.x - view.x) + Math.abs(goal.y - view.y) + Math.abs(goal.k - view.k) * 400 < 0.6;
  if (!view.ready || held || ui.reduced || near) Object.assign(view, goal, { ready: true });
  else {
    const t = 1 - Math.exp(-dt / (spot ? 130 : 85));
    for (const f of ['k', 'x', 'y']) view[f] += (goal[f] - view[f]) * t;
    ui.animating = true;
  }
}

/** 화면 위치에 있는 칸 (맵 밖이면 null) */
export function tileAt(p) {
  let best = null;
  for (let y = 0; y < app.state.height; y++) {
    for (let x = 0; x < app.state.width; x++) {
      const c = tilePoint(x, y);
      const d = Math.hypot(p.x - c.x, (p.y - c.y) / view.tilt);
      if (d <= px(HEX) && (!best || d < best.d)) best = { x, y, d };
    }
  }
  return best;
}
