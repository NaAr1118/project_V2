// 전투 기록, 배너와 알림.

import { app } from '../app/store.js';
import { button, clamp, easeOut, hit, label, PAL, para, plate, scrollArea, textWidth, ui } from '../ui/index.js';
import { HUD_H, SIDE_W, SLOT_H } from './layout.js';

export function drawLog(mode) {
  if (!app.logOpen) return;
  const { W, H, safe } = ui;
  const w = Math.min(mode === 'wide' ? 360 : 340, W - safe.l - safe.r - 16);
  const top = mode === 'short' ? safe.t + 6 : safe.t + HUD_H + 8;
  const h = mode === 'short' ? H - safe.b - top - 8 : Math.min(460, (H - top - safe.b - SLOT_H) * 0.72);
  const x = W - safe.r - w - (mode === 'short' ? SIDE_W + 4 : 8);
  plate(x, top, w, h, { cut: 10, rivets: false });
  hit('log-panel', x, top, w, h);
  label('전투 기록', x + 16, top + 24, { size: 17, title: true, color: PAL.gold });
  button('log-close', x + w - 54, top + 8, 44, 36, { iconName: 'close', iconSize: 13, onTap: () => { app.logOpen = false; app.onChange(); } });
  scrollArea('log', x + 16, top + 50, w - 34, h - 62, (lx, ly, lw) => {
    const y0 = ly;
    for (const l of app.state.log) {
      const head = !l.startsWith(' ');
      ly += para(l.trim(), lx + (head ? 0 : 10), ly, lw - (head ? 0 : 10), { size: 12.5, bold: head ? 800 : 400, color: head ? PAL.brassHi : PAL.soft }) + (head ? 3 : 1);
    }
    return ly - y0;
  }, { stickEnd: true });
}

export function drawBanner() {
  const { W, H, ctx } = ui;
  const b = app.banner;
  if (b) {
    const t = (ui.now - b.t0) / 1200;
    if (t >= 1) app.banner = null;
    else {
      ui.animating = true;
      const a = t < 0.18 ? t / 0.18 : t > 0.7 ? (1 - t) / 0.3 : 1;
      const cy = H * 0.42;
      const size = Math.min(54, W * 0.115);
      ctx.save();
      ctx.globalAlpha = clamp(a, 0, 1);
      const g = ctx.createLinearGradient(0, 0, W, 0);
      g.addColorStop(0, 'rgba(10,7,5,0)');
      g.addColorStop(0.5, b.danger ? 'rgba(40,14,66,.92)' : 'rgba(18,12,8,.92)');
      g.addColorStop(1, 'rgba(10,7,5,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, cy - size, W, size * 2);
      const line = ctx.createLinearGradient(0, 0, W, 0);
      line.addColorStop(0.1, 'rgba(201,150,74,0)');
      line.addColorStop(0.5, b.danger ? PAL.watch : PAL.brassHi);
      line.addColorStop(0.9, 'rgba(201,150,74,0)');
      ctx.fillStyle = line;
      ctx.fillRect(0, cy - size, W, 2.5);
      ctx.fillRect(0, cy + size - 2.5, W, 2.5);
      const k = ui.reduced ? 1 : 1 + 0.25 * (1 - easeOut(clamp(t / 0.18, 0, 1)));
      label(b.text, W / 2, cy, { size: size * k, title: true, align: 'center', color: b.danger ? '#e4ccff' : PAL.gold, stroke: PAL.ink, strokeWidth: 7 });
      ctx.restore();
    }
  }
  const m = app.toast;
  if (!m) return;
  if (ui.now - m.t0 > 2600) { app.toast = null; return; }
  ui.animating = true;
  const w = Math.min(W - 32, textWidth(m.text, { size: 14, bold: 800 }) + 44);
  plate(W / 2 - w / 2, ui.safe.t + 16, w, 46, { cut: 9, rivets: false });
  label(m.text, W / 2, ui.safe.t + 39, { size: 14, bold: 800, align: 'center', color: PAL.gold, max: w - 28 });
}
