// 이름 장면: 2단계 기술을 쓰기 직전, 캐릭터와 기술 이름이 지나가는 띠.

import { app, human, sideColor } from '../app/store.js';
import { stats, unitById } from '../rules/index.js';
import { bigGear, clamp, easeOut, label, medallion, PAL, textWidth, ui } from '../ui/index.js';

let cutin = null; // { unitId, name, t0, ms }
export const clearCutin = () => { cutin = null; };
export const showCutin = (unitId, name, ms) => { cutin = { unitId, name, ms, t0: performance.now() }; };

export function drawCutin() {
  const c = cutin;
  const u = c && unitById(app.state, c.unitId);
  if (!u) return;
  const t = (ui.now - c.t0) / c.ms;
  if (t >= 1) { cutin = null; return; }
  ui.animating = true;
  const { W, H, ctx } = ui;
  const mine = u.side === human();
  const size = Math.min(40, W * 0.085);
  const bh = size * 2.7;
  const cy = H * 0.4;
  const open = easeOut(clamp(t / 0.16, 0, 1)) * (t > 0.84 ? (1 - t) / 0.16 : 1);
  const slide = (1 - easeOut(clamp(t / 0.28, 0, 1))) * W * 0.5 * (mine ? -1 : 1) + (t - 0.5) * 22 * (mine ? 1 : -1);
  ctx.save();
  ctx.beginPath();
  const half = (bh / 2) * open;
  ctx.moveTo(0, cy - half + 10);
  ctx.lineTo(W, cy - half - 10);
  ctx.lineTo(W, cy + half - 10);
  ctx.lineTo(0, cy + half + 10);
  ctx.closePath();
  ctx.fillStyle = mine ? 'rgba(20,34,62,.95)' : 'rgba(66,20,18,.95)';
  ctx.fill();
  ctx.strokeStyle = PAL.brassHi;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.clip();
  bigGear(mine ? W * 0.1 : W * 0.9, cy, bh * 0.95, 16, ui.now / 900, mine ? '#4d74b8' : '#b8574a', 0.35);
  const r = size * 0.95;
  const s = stats(app.state, u);
  const opts = { size, title: true };
  const tw = Math.min(textWidth(c.name, opts), W * 0.62);
  const x0 = W / 2 - (r * 2 + 16 + tw) / 2 + slide;
  medallion(u.character, s.symbol, sideColor(u.side), x0 + r, cy, r);
  label(s.name, x0 + r * 2 + 18, cy - size * 0.62, { size: size * 0.42, bold: 800, color: PAL.soft });
  label(c.name, x0 + r * 2 + 16, cy + size * 0.2, { ...opts, color: PAL.gold, stroke: PAL.ink, strokeWidth: 6, max: W * 0.62 });
  ctx.restore();
}
