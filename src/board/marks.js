// 전장 위에 표시를 그리는 부품: 칸, 선, 고리, 범위, 이름표.

import { app } from '../app/store.js';
import { hexDistance } from '../hex.js';
import { tilesWhere } from '../rules/index.js';
import { clamp, label, PAL, textWidth, ui } from '../ui/index.js';
import { HEX, px, tilePoint, view } from './camera.js';

function hexPath(c, size) {
  const { ctx } = ui;
  const r = px(size);
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - (view.turned ? 0 : 30));
    ctx.lineTo(c.x + r * Math.cos(a), c.y + r * Math.sin(a) * view.tilt);
  }
  ctx.closePath();
}

export function hexMark(x, y, inset, { fill, stroke, width = 2, dash = [], alpha = 1 }) {
  const { ctx } = ui;
  hexPath(tilePoint(x, y), HEX - inset);
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(1, px(width));
    ctx.setLineDash(dash.map(px));
    ctx.stroke();
  }
  ctx.restore();
}

export function wire(a, b, color, width, dash = []) {
  const { ctx } = ui;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = px(width);
  ctx.lineCap = 'round';
  ctx.setLineDash(dash.map(px));
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.restore();
}

export function ring(c, r, color, dash = [5, 4]) {
  const { ctx } = ui;
  ctx.save();
  ctx.beginPath();
  ctx.arc(c.x, c.y, px(r), 0, 7);
  ctx.fillStyle = `${color}33`;
  ctx.fill();
  ctx.setLineDash(dash.map(px));
  ctx.strokeStyle = color;
  ctx.lineWidth = px(2.5);
  ctx.stroke();
  ctx.restore();
}

/** 가운데 칸에서 radius 칸 안까지 퍼지는 효과의 범위 */
export function drawAround(center, radius, col) {
  const near = tilesWhere(app.state, (x, y) => { const d = hexDistance(center, { x, y }); return d >= 1 && d <= radius; });
  for (const { x, y } of near) hexMark(x, y, 8, { fill: `${col}1c`, stroke: `${col}99`, width: 1.5, dash: [3, 3] });
}

// 이름표는 말에 가리지 않게 모아 두었다가 맨 위에 그린다. 겹치면 위로 밀어 올림
let tags = [];
export const tag = (str, c, dy, color) => tags.push({ str, x: c.x, y: c.y + px(HEX * dy), color });
/** draw 가 붙이는 이름표를 버림 */
export function withoutTags(draw) {
  const kept = tags.length;
  draw();
  tags.length = kept;
}

export function drawTags() {
  const size = clamp(px(11.5), 11, 18);
  const placed = [];
  for (const t of tags) {
    const w = textWidth(t.str, { size, bold: 800 });
    const x = clamp(t.x, w / 2 + 6, ui.W - w / 2 - 6);
    let { y } = t;
    for (let i = 0; i < 4; i++) {
      const over = placed.find((o) => Math.abs(o.x - x) < (o.w + w) / 2 + 2 && Math.abs(o.y - y) < size);
      if (!over) break;
      y = over.y - size * 1.05;
    }
    placed.push({ x, y, w });
    label(t.str, x, y, { size, bold: 800, align: 'center', color: t.color, stroke: PAL.ink, strokeWidth: 4 });
  }
  tags = [];
}
