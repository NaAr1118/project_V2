// 전장의 시점: 맵 좌표 ↔ 화면 좌표, 확대와 이동. 세로 화면에서는 맵을 왼쪽으로 90도 돌려
// 아군이 아래, 적이 위에 오게 합니다 (글자는 똑바로).

import { app } from '../app/store.js';
import { hexCenter } from '../hex.js';
import { unitById } from '../rules/index.js';
import { clamp, ui } from '../ui/index.js';

/** 맵 좌표에서 헥스 반지름 */
export const HEX = 34;
const FOCUS_ZOOM = 1.5;

export const view = { k: 1, x: 0, y: 0, turned: false, ready: false };
const MAX_ZOOM = 2.6;
const middle = { x: 0, y: 0 }; // 전장이 놓인 자리의 가운데
export const resetView = () => { view.ready = false; };

const mapSize = () => {
  const { state } = app;
  return { w: Math.sqrt(3) * HEX * (state.width + 0.5), h: HEX * 1.5 * (state.height - 1) + HEX * 2 };
};

/** 맵 좌표 → (돌린) 맵 좌표 */
const turn = (cx, cy) => (view.turned ? { x: cy, y: mapSize().w - cx } : { x: cx, y: cy });

export const toScreen = (cx, cy) => {
  const p = turn(cx, cy);
  return { x: p.x * view.k + view.x, y: p.y * view.k + view.y };
};

/** 칸의 화면 위치 */
export const tilePoint = (x, y) => {
  const { cx, cy } = hexCenter(x, y, HEX);
  return toScreen(cx, cy);
};
/** 맵 좌표의 길이 → 화면 길이 */
export const px = (v) => v * view.k;

/**
 * 전장이 놓일 자리(rect)와 확대했을 때의 가운데(focus)에 맞춰 시점을 정한다. spot: 연출이 다가가서 보여줄 칸 { x, y, zoom }
 * 손으로 끄는 중(held)이거나 화면 크기가 바뀐 직후에는 바로, 나머지는 부드럽게 움직임
 */
export function updateView(rect, focus, turned, held, dt, spot = null) {
  if (view.turned !== turned) { view.turned = turned; view.ready = false; }
  const m = mapSize();
  const [mw, mh] = turned ? [m.h, m.w] : [m.w, m.h];
  const fit = Math.min(rect.w / mw, rect.h / mh, 2);
  const wide = fit * app.zoom;
  Object.assign(middle, { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 });
  /** 그 칸이 (x, y) 에 오는 시점 */
  const lookAt = (cell, k, x, y) => {
    const { cx, cy } = hexCenter(cell.x, cell.y, HEX);
    const c = turn(cx, cy);
    return { k, x: x - c.x * k, y: y - c.y * k };
  };
  const u = app.focusId == null ? null : unitById(app.state, app.focusId);
  let goal;
  if (spot) goal = lookAt(spot, fit * spot.zoom, rect.x + rect.w / 2, rect.y + rect.h / 2);
  else if (u) {
    goal = lookAt(u, Math.max(fit, 0.75) * FOCUS_ZOOM, focus.x, focus.y);
    goal.x += app.zoomPan.x;
    goal.y += app.zoomPan.y;
  } else goal = { k: wide, x: middle.x - (mw * wide) / 2 + app.pan.x, y: middle.y - (mh * wide) / 2 + app.pan.y };
  const near = Math.abs(goal.x - view.x) + Math.abs(goal.y - view.y) + Math.abs(goal.k - view.k) * 400 < 0.6;
  if (!view.ready || held || ui.reduced || near) Object.assign(view, goal, { ready: true });
  else {
    const t = 1 - Math.exp(-dt / 85);
    for (const f of ['k', 'x', 'y']) view[f] += (goal[f] - view[f]) * t;
    ui.animating = true;
  }
}

/** 평소 화면을 ratio 배로 확대한다. 화면의 p 에 보이던 곳은 그대로 p 에 둠 */
export function zoomBoard(p, ratio) {
  const zoom = clamp(app.zoom * ratio, 1, MAX_ZOOM);
  const k = zoom / app.zoom;
  app.zoom = zoom;
  for (const f of ['x', 'y']) app.pan[f] = p[f] - middle[f] - (p[f] - middle[f] - app.pan[f]) * k;
  if (zoom === 1) app.pan.x = app.pan.y = 0;
}

/** 화면 위치에 있는 칸 (맵 밖이면 null) */
export function tileAt(p) {
  let best = null;
  for (let y = 0; y < app.state.height; y++) {
    for (let x = 0; x < app.state.width; x++) {
      const c = tilePoint(x, y);
      const d = Math.hypot(p.x - c.x, p.y - c.y);
      if (d <= px(HEX) && (!best || d < best.d)) best = { x, y, d };
    }
  }
  return best;
}
