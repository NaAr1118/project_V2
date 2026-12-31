// 관절 인형을 그리는 부품: 다각형, 원, 막대, 팔다리, 얼굴. 그리기 전에 usePen 으로 캔버스를 정할 것

import { gearPath, PAL } from '../ui/index.js';

export let pen = null; // 그리는 중인 캔버스와 번쩍임·눈 감음 { ctx, white, blink }
export const usePen = (p) => { pen = p; };
export const ink = (fill, width = 1.7) => {
  const { ctx, white } = pen;
  ctx.fillStyle = white ? '#fff6e4' : fill;
  ctx.fill();
  if (width) { ctx.strokeStyle = PAL.ink; ctx.lineWidth = width; ctx.stroke(); }
};
export const poly = (pts, fill, width) => {
  const { ctx } = pen;
  ctx.beginPath();
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.closePath();
  ink(fill, width);
};
export const disc = (x, y, r, fill, width) => { pen.ctx.beginPath(); pen.ctx.arc(x, y, r, 0, 7); ink(fill, width); };
export const cog = (x, y, r, teeth, rot, fill, width = 1.3) => { gearPath(pen.ctx, x, y, r, teeth, rot, 0.22); ink(fill, width); };
export const box = (x, y, w, h, fill, width) => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], fill, width);
/** 굵기가 변하는 막대 */
export const rod = ([ax, ay], [bx, by], wa, wb, fill) => {
  const d = Math.hypot(bx - ax, by - ay) || 1;
  const nx = -(by - ay) / d;
  const ny = (bx - ax) / d;
  const { ctx } = pen;
  const a = Math.atan2(ny, nx);
  ctx.beginPath();
  ctx.arc(ax, ay, wa / 2, a, a + Math.PI);
  ctx.arc(bx, by, wb / 2, a + Math.PI, a + Math.PI * 2);
  ctx.closePath();
  ink(fill);
};
/** 두 마디로 된 팔다리가 꺾이는 곳 */
function joint([ax, ay], [bx, by], length, bend) {
  const dx = bx - ax;
  const dy = by - ay;
  const d = Math.max(0.1, Math.hypot(dx, dy));
  const h = Math.sqrt(Math.max(0, (length / 2) ** 2 - (Math.min(d, length) / 2) ** 2)) * bend;
  return [ax + dx / 2 - (dy / d) * h, ay + dy / 2 + (dx / d) * h];
}
export const limb = (a, b, length, bend, w, upper, lower) => {
  const m = joint(a, b, length, bend);
  rod(a, m, w * 1.15, w, upper);
  rod(m, b, w, w * 0.85, lower);
};
export const at = (x, y, rot, draw) => { const { ctx } = pen; ctx.save(); ctx.translate(x, y); ctx.rotate(rot); draw(); ctx.restore(); };
export const shine = (x, y, r, color) => {
  const { ctx } = pen;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, `${color.slice(0, 7)}00`);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  ctx.fillStyle = g;
  ctx.fill();
};

// ---------- 얼굴의 부품 ----------

export function drawEye(x, y, hurt) {
  const { ctx } = pen;
  if (hurt || pen.blink) { rod([x - 1.6, y - 1.2], [x + 1.6, y + 0.8], 1.2, 1.2, PAL.ink); return; }
  ctx.beginPath();
  ctx.ellipse(x, y, 1.3, 2.3, 0, 0, 7);
  ctx.fillStyle = PAL.ink;
  ctx.fill();
}
export function drawFace(L) {
  rod([0, 1], [0.5, -4], 6, 6, L.skin);
  poly([[-8, -20], [6, -21], [9.4, -14], [10.6, -10], [8.4, -8.6], [7.4, -4], [2.5, -2], [-5, -5], [-8.5, -12]], L.skin);
}
export const drawLens = (x, y, r, color) => { disc(x, y, r, PAL.brass, 1.2); disc(x, y, r * 0.66, color, 0.7); disc(x - r * 0.2, y - r * 0.25, r * 0.18, '#fff', 0); };
