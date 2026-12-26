// 배경.

import { bigGear, ui } from '../ui/index.js';

let backdrop = null;

/** 어두운 철판과 톱니 그림자. 크기가 바뀔 때만 새로 그림 */
export function drawBackdrop() {
  const { ctx, W, H, s, dpr } = ui;
  const k = `${W}|${H}|${s}|${dpr}`;
  if (backdrop?.k !== k) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(W * s);
    c.height = Math.ceil(H * s);
    const main = ui.ctx;
    const b = c.getContext('2d');
    ui.ctx = b;
    b.scale(s, s);
    b.fillStyle = '#211a15';
    b.fillRect(0, 0, W, H);
    const R = Math.max(W, H);
    bigGear(W * 0.04, H * 0.18, R * 0.24, 18, 0.1, '#2c231b');
    bigGear(W * 0.98, H * 0.86, R * 0.3, 22, 0.05, '#2a211a');
    bigGear(W * 0.86, H * 0.1, R * 0.13, 12, 0.2, '#281f18');
    const g = b.createRadialGradient(W / 2, H / 2, R * 0.12, W / 2, H / 2, R * 0.72);
    g.addColorStop(0, 'rgba(120,82,42,.28)');
    g.addColorStop(0.55, 'rgba(20,14,10,.15)');
    g.addColorStop(1, 'rgba(5,3,2,.82)');
    b.fillStyle = g;
    b.fillRect(0, 0, W, H);
    ui.ctx = main;
    backdrop = { k, c };
  }
  ctx.drawImage(backdrop.c, 0, 0, W, H);
}
