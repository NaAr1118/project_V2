// 전장의 캐릭터 그리기. 방식(app/look.js)에 따라 문양 장기말, 문양 + SD, 서 있는 캐릭터 중 하나.

import { targetTiles } from '../app/commands.js';
import { fx } from '../app/fx.js';
import { onField } from '../app/look.js';
import { app, human, sideColor } from '../app/store.js';
import { HEX, px, tileAt, toScreen } from '../board/camera.js';
import { drawBadges, drawHalo, drawHp } from '../board/token-view.js';
import { tokenOf } from '../board/tokens.js';
import { stats, unitById } from '../rules/index.js';
import { glow, label, PAL, tint, ui } from '../ui/index.js';
import { drawEmblem } from './emblems.js';
import { motionPose } from './field-figure.js';
import { drawFigure, headOf } from './figures.js';

const FIGURE = HEX * 2.4; // 전장에 선 캐릭터의 키 100 의 길이

/** spot: 지금 행동하는 캐릭터 id 들, cast: 지금 장면에 나오는 캐릭터 id 들 (나머지는 흐리게) */
export function drawUnit(u, spot, cast) {
  const tk = tokenOf(u.id);
  if (!tk || tk.a <= 0.02) return;
  const { ctx } = ui;
  const at = toScreen(tk.cx + (tk.ox ?? 0), tk.cy + (tk.oy ?? 0));
  ctx.save();
  ctx.globalAlpha *= tk.a * (cast && !cast.includes(u.id) ? 0.42 : 1);
  if (onField()) standing(u, tk, at, spot);
  else piece(u, tk, at, spot);
  ctx.restore();
}

// ---------- 워 게임형: 장기말 ----------

/** 여덟모 장기말. 적은 여섯모 */
function slabPath(x, y, r, mine) {
  const { ctx } = ui;
  const n = mine ? 8 : 6;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = ((i + (mine ? 0.5 : 0)) / n) * Math.PI * 2 - Math.PI / 2;
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
}

function piece(u, tk, c, spot) {
  const { ctx } = ui;
  const ground = c.y;
  c.y -= px(tk.lift ?? 0);
  const r = px(HEX * 0.76 * (tk.scale ?? 1));
  const mine = u.side === human();
  const color = sideColor(u.side);
  const sd = fx.piece === 'sd';
  ctx.beginPath();
  ctx.ellipse(c.x, ground + r * 0.75, r * 1.05, r * 0.45, 0, 0, 7);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  drawHalo(u, tk, c, r, spot);
  const face = (y, size, fill, edge) => {
    slabPath(c.x, y, size, mine);
    ctx.fillStyle = fill;
    ctx.fill();
    if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = Math.max(1, px(1.4)); ctx.stroke(); }
  };
  const thick = px(6);
  face(c.y + thick * 0.6, r * 1.04, tint(color, 0.3), PAL.ink);
  const top = c.y - thick * 0.4;
  const rim = ctx.createLinearGradient(c.x, top - r, c.x, top + r);
  rim.addColorStop(0, mine ? PAL.brassHi : '#a99b92');
  rim.addColorStop(1, mine ? PAL.brassLo : '#3d322e');
  face(top, r * 1.04, rim, PAL.ink);
  const plate = ctx.createLinearGradient(c.x, top - r, c.x, top + r);
  plate.addColorStop(0, tint(color, 1.05));
  plate.addColorStop(1, tint(color, 0.5));
  face(top, r * 0.86, plate, tint(color, 0.3));
  if (tk.flash > 0) face(top, r * 1.04, `rgba(255,244,224,${(0.85 * tk.flash).toFixed(3)})`);
  if (sd) {
    // 받침 위의 SD 캐릭터와 앞쪽의 작은 문양
    const m = motionPose(u);
    drawFigure(ctx, u.character, { x: c.x, y: top + r * 0.42, size: r * 2.15, ...m, t: ui.reduced ? 0 : ui.now + u.id * 400, big: 1.5, white: tk.flash > 0.3 });
    ctx.beginPath();
    ctx.arc(c.x - r * 0.62, c.y + r * 0.5, r * 0.37, 0, 7);
    ctx.fillStyle = tint(color, 0.55);
    ctx.fill();
    ctx.strokeStyle = PAL.brassHi;
    ctx.lineWidth = Math.max(1, px(1.2));
    ctx.stroke();
    drawEmblem(ctx, u.character, c.x - r * 0.62, c.y + r * 0.5, r * 0.24, '#fff3d8', tint(color, 0.55));
  } else {
    drawEmblem(ctx, u.character, c.x, top + r * 0.05, r * 0.52, 'rgba(0,0,0,.55)', tint(color, 0.7));
    drawEmblem(ctx, u.character, c.x, top - r * 0.01, r * 0.52, '#fff3d8', tint(color, 0.7));
  }
  drawHp(u, tk, c, r);
  if (tk.hp > 0) drawBadges(u, tk, c, r);
}

// ---------- 림버스 컴퍼니형: 전장에 선 캐릭터 ----------

function standing(u, tk, c, spot) {
  const { ctx } = ui;
  const r = px(HEX * 0.7);
  const color = sideColor(u.side);
  // 발밑의 진영 색 고리
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, r * 1.02, r * 0.6, 0, 0, 7);
  ctx.fillStyle = `${color}55`;
  ctx.fill();
  const lit = spot ? spot.includes(u.id) : app.targeting?.unitId === u.id;
  ctx.strokeStyle = lit ? PAL.gold : color;
  ctx.lineWidth = px(lit ? 3 + 1.5 * glow(900) : 2.4);
  ctx.stroke();
  if (!spot) drawHalo(u, tk, { x: c.x, y: c.y - px(FIGURE * 0.42) }, r, spot);
  drawFigure(ctx, u.character, {
    x: c.x, y: c.y + r * 0.12 - px(tk.lift ?? 0), size: px(FIGURE), ...motionPose(u), t: ui.reduced ? 0 : ui.now + u.id * 400, big: 1.28, white: tk.flash > 0.3,
  });
  drawHp(u, tk, { x: c.x, y: c.y - r * 0.42 }, r);
  if (tk.hp > 0) drawBadges(u, tk, { x: c.x, y: c.y - px(FIGURE * 0.5) }, r);
  if (!ui.reduced) ui.animating = true;
}

/** 그리는 순서: 림버스형은 화면 아래쪽(앞)이 나중, 장기말은 행동하는 것이 나중 */
export function unitDepth(u, spot) {
  const tk = tokenOf(u.id);
  if (onField()) return tk ? toScreen(tk.cx + (tk.ox ?? 0), tk.cy + (tk.oy ?? 0)).y : 0;
  return spot?.includes(u.id) ? 1 : 0;
}

/** 누른 곳의 칸. 서 있는 캐릭터의 몸을 누르면 그 캐릭터의 칸 */
export function pickTile(p) {
  const tile = tileAt(p);
  if (!onField()) return tile;
  const body = app.state.units.filter((u) => u.hp > 0 && tokenOf(u.id)).map((u) => {
    const tk = tokenOf(u.id);
    return { u, at: toScreen(tk.cx, tk.cy) };
  }).filter(({ u, at }) => Math.abs(p.x - at.x) < px(HEX * 0.6) && p.y < at.y + px(HEX * 0.35) && p.y > at.y - headOf(u.character, px(FIGURE)).y - px(HEX * 0.35))
    .sort((a, b) => b.at.y - a.at.y)[0]?.u;
  if (!body) return tile;
  // 뒤에 선 캐릭터의 발밑이 앞 캐릭터의 머리와 겹치면 칸 가운데에 가까운 쪽
  const own = tile && app.state.units.some((u) => u.hp > 0 && u.x === tile.x && u.y === tile.y);
  if (own && tile.d < px(HEX * 0.6)) return tile;
  if (app.targeting) {
    const can = targetTiles();
    if (tile && can.has(`${tile.x},${tile.y}`)) return tile;
    return can.has(`${body.x},${body.y}`) ? { x: body.x, y: body.y } : tile;
  }
  return { x: body.x, y: body.y };
}

// ---------- 화면 곳곳의 캐릭터 표시 (패널, 행동 시기 표) ----------

/** 글자 대신 문양(워 게임형)이나 얼굴(림버스형)을 그린다. size: 글자 크기 */
export function drawMark(character, x, y, size) {
  const { ctx } = ui;
  if (!onField()) return drawEmblem(ctx, character, x, y, size * 0.6, '#fff3d8', 'rgba(20,14,10,.75)');
  const r = size * 0.92;
  const full = r * (character === 'hound' ? 3.6 : character === 'golem' ? 4 : 5.4);
  const head = headOf(character, full);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  ctx.clip();
  drawFigure(ctx, character, { x: x - head.x, y: y + head.y, size: full });
  ctx.restore();
}
export const nameTag = (id, x, y, size) => label(stats(app.state, unitById(app.state, id)).name, x, y, { size, bold: 800, align: 'center', color: PAL.text, stroke: PAL.ink, strokeWidth: 4 });
