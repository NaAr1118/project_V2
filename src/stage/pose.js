// 연출 중인 말의 자세: 이동, 달려들기, 반동, 밀림, 쓰러짐. 겹치면 더해집니다.

import { HEX } from '../board/camera.js';
import { hexCenter } from '../hex.js';
import { clamp, easeOut, mixNum, ui } from '../ui/index.js';
import { time } from './clock.js';

/** 말마다 지금 하는 움직임. moves: [{ kind, t0, ms, back?, ... }] */
let acts = new WeakMap();
const actOf = (tk) => {
  if (!acts.has(tk)) acts.set(tk, { moves: [], flashAt: null, fallAt: null, fallMs: 0 });
  return acts.get(tk);
};
export const resetPoses = () => { acts = new WeakMap(); };

/** 움직임을 더한다. 움직임 줄이기에서는 하지 않음 */
export function addMove(tk, move) {
  if (!ui.reduced) actOf(tk).moves.push({ t0: time.clock, ...move });
}
export const stopMoves = (tk) => { actOf(tk).moves = []; };
export const flashToken = (tk) => { actOf(tk).flashAt = time.clock; };
export const fallToken = (tk, ms) => Object.assign(actOf(tk), { fallAt: time.clock, fallMs: ms });

/** 맵 좌표에서 a → b 방향 */
export function toward(a, b) {
  const p = hexCenter(a.x, a.y, 1);
  const q = hexCenter(b.x, b.y, 1);
  const d = Math.hypot(q.cx - p.cx, q.cy - p.cy) || 1;
  return { dx: (q.cx - p.cx) / d, dy: (q.cy - p.cy) / d };
}

/** 두 칸 가운데 사이의 거리 (HEX 의 배수) */
export function cellGap(a, b) {
  const p = hexCenter(a.x, a.y, 1);
  const q = hexCenter(b.x, b.y, 1);
  return Math.hypot(q.cx - p.cx, q.cy - p.cy);
}

/** 지금 시각의 위치·기울기를 정한다 */
export function poseToken(tk) {
  const act = actOf(tk);
  const at = hexCenter(tk.x, tk.y, HEX);
  Object.assign(tk, { cx: at.cx, cy: at.cy, ox: 0, oy: 0, lift: 0, scale: 1 });
  act.moves = act.moves.filter((m) => time.clock < m.t0 + m.ms + (m.back ?? 0));
  for (const m of act.moves) {
    const el = time.clock - m.t0;
    const t = clamp(el / m.ms, 0, 1);
    const push = (d) => { tk.ox += m.dx * d * HEX; tk.oy += m.dy * d * HEX; };
    if (m.kind === 'path') {
      const s = (m.leap ? t : easeInOut(t)) * (m.cells.length - 1);
      const i = Math.min(m.cells.length - 2, Math.floor(s));
      const a = hexCenter(m.cells[i].x, m.cells[i].y, HEX);
      const b = hexCenter(m.cells[i + 1].x, m.cells[i + 1].y, HEX);
      tk.cx = mixNum(a.cx, b.cx, s - i);
      tk.cy = mixNum(a.cy, b.cy, s - i);
      if (m.leap) tk.lift = Math.sin(Math.PI * t) * HEX * 0.9;
      else tk.lift = Math.abs(Math.sin(Math.PI * s)) * HEX * 0.12;
    } else if (m.kind === 'lunge') {
      // 뒤로 물러났다가 달려들고, 때린 뒤 돌아옴
      push(el > m.ms ? 0.62 * (1 - easeOut((el - m.ms) / m.back)) : t < 0.45 ? -0.24 * easeOut(t / 0.45) : mixNum(-0.24, 0.62, ((t - 0.45) / 0.55) ** 2));
    } else if (m.kind === 'rush') {
      const home = clamp((el - m.ms - 300) / (m.back - 300), 0, 1);
      push(m.dist * (el > m.ms ? 1 - easeInOut(home) : easeOut(clamp(t / 0.7, 0, 1))));
    } else if (m.kind === 'recoil') push(-0.26 * (el > m.ms ? 1 - easeOut((el - m.ms) / m.back) : easeOut(t)));
    else if (m.kind === 'spin') tk.scale = 1 + 0.2 * Math.sin(Math.PI * t);
    else if (m.kind === 'jolt') push(0.3 * (1 - t) ** 2 * Math.cos(t * 9));
    else if (m.kind === 'bump') push(0.42 * Math.sin(Math.PI * Math.min(1, t * 1.6)) * (1 - t));
  }
  tk.flash = act.flashAt == null ? 0 : clamp(1 - (time.clock - act.flashAt) / 130, 0, 1);
  if (act.fallAt != null) {
    const t = clamp((time.clock - act.fallAt) / act.fallMs, 0, 1);
    tk.a = 1 - t;
    tk.scale = 1 - 0.35 * t;
  }
}
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
