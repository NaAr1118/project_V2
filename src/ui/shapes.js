// 도형: 놋쇠 판, 파인 칸, 톱니, 아이콘.

import { PAL, ui } from './core.js';
import { label, textWidth } from './text.js';

/** 모서리를 비스듬히 깎은 판 모양 */
export function cutPath(x, y, w, h, cut) {
  const { ctx } = ui;
  const c = Math.min(cut, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.lineTo(x, y + c);
  ctx.closePath();
}

export function vertical(y, h, ...stops) {
  const g = ui.ctx.createLinearGradient(0, y, 0, y + h);
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
  return g;
}

export function fillRect(x, y, w, h, color) {
  if (ui.measuring) return;
  ui.ctx.fillStyle = color;
  ui.ctx.fillRect(x, y, w, h);
}

/** 놋쇠 테두리를 두른 무쇠 판. rivets: 모서리 못 */
export function plate(x, y, w, h, { cut = 12, rivets = true, edge = PAL.brass, alpha = 0.96 } = {}) {
  if (ui.measuring) return;
  const { ctx } = ui;
  ctx.save();
  cutPath(x + 1, y + 5, w - 2, h, cut);
  ctx.fillStyle = 'rgba(0,0,0,.45)';
  ctx.fill();
  ctx.globalAlpha *= alpha;
  cutPath(x, y, w, h, cut);
  ctx.fillStyle = vertical(y, h, PAL.iron3, PAL.iron, '#15110f');
  ctx.fill();
  ctx.restore();
  cutPath(x + 1.5, y + 1.5, w - 3, h - 3, cut - 0.6);
  ctx.strokeStyle = vertical(y, h, PAL.brassHi, edge, PAL.brassLo);
  ctx.lineWidth = 3;
  ctx.stroke();
  cutPath(x + 5.5, y + 5.5, w - 11, h - 11, cut - 2.5);
  ctx.strokeStyle = 'rgba(0,0,0,.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (rivets) {
    const d = cut * 0.55 + 6;
    for (const [px, py] of [[x + d, y + d], [x + w - d, y + d], [x + d, y + h - d], [x + w - d, y + h - d]]) rivet(px, py);
  }
}

function rivet(x, y, r = 2.6) {
  const { ctx } = ui;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  ctx.fillStyle = PAL.brassLo;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x - r * 0.25, y - r * 0.3, r * 0.55, 0, 7);
  ctx.fillStyle = PAL.brassHi;
  ctx.fill();
}

/** 안쪽으로 파인 칸 */
export function well(x, y, w, h, { cut = 6, edge = PAL.edge, fill = 'rgba(10,8,7,.72)' } = {}) {
  if (ui.measuring) return;
  const { ctx } = ui;
  cutPath(x, y, w, h, cut);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function chip(str, x, y, color, { size = 11, h = 17 } = {}) {
  const w = textWidth(str, { size, bold: 800 }) + 12;
  if (!ui.measuring) {
    cutPath(x, y - h / 2, w, h, 4);
    ui.ctx.fillStyle = color;
    ui.ctx.fill();
    label(str, x + w / 2, y, { size, bold: 800, align: 'center', color: '#17110c' });
  }
  return w;
}

/** 톱니바퀴 모양 경로 */
export function gearPath(ctx, cx, cy, r, teeth, rot = 0, depth = 0.16) {
  const step = (Math.PI * 2) / teeth;
  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a = rot + i * step;
    for (const [da, k] of [[0, 1 - depth], [0.16, 1], [0.46, 1], [0.62, 1 - depth]]) {
      ctx.lineTo(cx + Math.cos(a + da * step) * r * k, cy + Math.sin(a + da * step) * r * k);
    }
  }
  ctx.closePath();
}

/** 배경용 큰 톱니 (바퀴살 포함) */
export function bigGear(cx, cy, r, teeth, rot, color, alpha = 1) {
  const { ctx } = ui;
  ctx.save();
  ctx.globalAlpha *= alpha;
  gearPath(ctx, cx, cy, r, teeth, rot, 0.11);
  ctx.moveTo(cx + r * 0.68, cy);
  ctx.arc(cx, cy, r * 0.68, 0, Math.PI * 2, true);
  ctx.fillStyle = color;
  ctx.fill('evenodd');
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  for (let i = 0; i < 5; i++) {
    ctx.rotate((Math.PI * 2) / 5);
    ctx.fillRect(r * 0.16, -r * 0.055, r * 0.56, r * 0.11);
  }
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.22, 0, 7);
  ctx.moveTo(r * 0.09, 0);
  ctx.arc(0, 0, r * 0.09, 0, Math.PI * 2, true);
  ctx.fill('evenodd');
  ctx.restore();
}

const ICONS = {
  move: (c) => { c.moveTo(-0.38, 0); c.lineTo(0.36, 0); c.moveTo(0.08, -0.28); c.lineTo(0.38, 0); c.lineTo(0.08, 0.28); },
  attack: (c) => { c.arc(0, 0, 0.27, 0, 7); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(x * 0.14, y * 0.14); c.lineTo(x * 0.46, y * 0.46); } },
  gear: (c) => { gearPath(c, 0, 0, 0.45, 8, 0, 0.24); c.moveTo(0.15, 0); c.arc(0, 0, 0.15, 0, 7); },
  push: (c) => { c.moveTo(-0.42, -0.34); c.lineTo(-0.42, 0.34); c.moveTo(-0.26, 0); c.lineTo(0.4, 0); c.moveTo(0.14, -0.26); c.lineTo(0.42, 0); c.lineTo(0.14, 0.26); },
  pull: (c) => { c.moveTo(0.42, -0.34); c.lineTo(0.42, 0.34); c.moveTo(0.26, 0); c.lineTo(-0.4, 0); c.moveTo(-0.14, -0.26); c.lineTo(-0.42, 0); c.lineTo(-0.14, 0.26); },
  swap: (c) => { for (const d of [1, -1]) { c.moveTo(-0.4 * d, -0.18 * d); c.lineTo(0.4 * d, -0.18 * d); c.lineTo(0.18 * d, -0.4 * d); } },
  shield: (c) => { c.moveTo(-0.36, -0.4); c.lineTo(0.36, -0.4); c.lineTo(0.36, 0.06); c.quadraticCurveTo(0.28, 0.34, 0, 0.46); c.quadraticCurveTo(-0.28, 0.34, -0.36, 0.06); c.closePath(); },
  mine: (c) => { gearPath(c, 0, 0, 0.46, 10, 0, 0.32); c.moveTo(0.12, 0); c.arc(0, 0, 0.12, 0, 7); },
  watch: (c) => { c.moveTo(-0.46, 0); c.quadraticCurveTo(0, -0.5, 0.46, 0); c.quadraticCurveTo(0, 0.5, -0.46, 0); c.moveTo(0.14, 0); c.arc(0, 0, 0.14, 0, 7); },
  haste: (c) => { for (const x of [-0.36, 0.02]) { c.moveTo(x, -0.36); c.lineTo(x + 0.36, 0); c.lineTo(x, 0.36); } },
  charge: (c) => { c.moveTo(0.1, -0.46); c.lineTo(-0.24, 0.08); c.lineTo(0.02, 0.08); c.lineTo(-0.1, 0.46); c.lineTo(0.26, -0.1); c.lineTo(0, -0.1); c.closePath(); },
  wait: (c) => { c.moveTo(-0.28, -0.42); c.lineTo(0.28, -0.42); c.lineTo(-0.28, 0.42); c.lineTo(0.28, 0.42); c.closePath(); },
  clock: (c) => { c.arc(0, 0, 0.42, 0, 7); c.moveTo(0, -0.26); c.lineTo(0, 0); c.lineTo(0.2, 0.12); },
  log: (c) => { c.rect(-0.34, -0.42, 0.68, 0.84); for (const y of [-0.2, 0, 0.2]) { c.moveTo(-0.17, y); c.lineTo(0.17, y); } },
  menu: (c) => { for (const y of [-0.28, 0, 0.28]) { c.moveTo(-0.38, y); c.lineTo(0.38, y); } },
  close: (c) => { c.moveTo(-0.28, -0.28); c.lineTo(0.28, 0.28); c.moveTo(0.28, -0.28); c.lineTo(-0.28, 0.28); },
  check: (c) => { c.moveTo(-0.3, 0.02); c.lineTo(-0.06, 0.26); c.lineTo(0.32, -0.24); },
  left: (c) => { c.moveTo(0.14, -0.28); c.lineTo(-0.16, 0); c.lineTo(0.14, 0.28); },
  right: (c) => { c.moveTo(-0.14, -0.28); c.lineTo(0.16, 0); c.lineTo(-0.14, 0.28); },
  down: (c) => { c.moveTo(-0.28, -0.14); c.lineTo(0, 0.16); c.lineTo(0.28, -0.14); },
  minus: (c) => { c.moveTo(-0.28, 0); c.lineTo(0.28, 0); },
  plus: (c) => { c.moveTo(-0.28, 0); c.lineTo(0.28, 0); c.moveTo(0, -0.28); c.lineTo(0, 0.28); },
};

export function icon(name, x, y, size, color = PAL.text, width = 0.1) {
  if (ui.measuring) return;
  const { ctx } = ui;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.beginPath();
  // 이어 그리지 않게 원은 시작점으로 옮긴 뒤 그림
  if (name === 'attack') ctx.moveTo(0.27, 0);
  if (name === 'clock') ctx.moveTo(0.42, 0);
  ICONS[name](ctx);
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.stroke();
  if (name === 'charge') ctx.fill();
  ctx.restore();
}
