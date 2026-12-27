// 전장의 말: 문양이 새겨진 장기말, 또는 받침 위의 SD 캐릭터 (fx.piece). 패널에 쓰는 문양도 여기서 그림.

import { fx } from '../app/fx.js';
import { app, human, sideColor } from '../app/store.js';
import { HEX, px, toScreen } from '../board/camera.js';
import { drawBadges, drawHalo, drawHp } from '../board/token-view.js';
import { tokenOf } from '../board/tokens.js';
import { stats } from '../rules/index.js';
import { PAL, tint, ui } from '../ui/index.js';
import { drawEmblem } from './emblems.js';
import { drawFigure } from './figures.js';
import { motionPose } from './sd-motion.js';

/** spot: 지금 행동하는 캐릭터 id 들 (연출 중이 아니면 null) */
export function drawPiece(u, spot) {
  const tk = tokenOf(u.id);
  if (!tk || tk.a <= 0.02) return;
  const { ctx } = ui;
  const at = toScreen(tk.cx + (tk.ox ?? 0), tk.cy + (tk.oy ?? 0));
  ctx.save();
  ctx.globalAlpha *= tk.a;
  piece(u, tk, at, spot);
  ctx.restore();
}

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
  const { elite } = stats(app.state, u);
  const r = px(HEX * (elite ? 0.94 : 0.76) * (tk.scale ?? 1));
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
  rim.addColorStop(0, elite ? '#ffe9a8' : mine ? PAL.brassHi : '#a99b92');
  rim.addColorStop(1, elite ? '#b8741c' : mine ? PAL.brassLo : '#3d322e');
  face(top, r * 1.04, rim, PAL.ink);
  const plate = ctx.createLinearGradient(c.x, top - r, c.x, top + r);
  plate.addColorStop(0, tint(color, 1.05));
  plate.addColorStop(1, tint(color, 0.5));
  face(top, r * 0.86, plate, tint(color, 0.3));
  if (elite) {
    // 여섯 모서리의 금색 못
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.arc(c.x + Math.cos(a) * r * 0.95, top + Math.sin(a) * r * 0.95, r * 0.13, 0, 7);
      ctx.fillStyle = PAL.gold;
      ctx.fill();
      ctx.strokeStyle = PAL.ink;
      ctx.lineWidth = Math.max(1, px(1));
      ctx.stroke();
    }
  }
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

/** 패널과 행동 시기 표에서 글자 대신 그리는 문양. size: 글자 크기 */
export const drawMark = (character, x, y, size) => drawEmblem(ui.ctx, character, x, y, size * 0.6, '#fff3d8', 'rgba(20,14,10,.75)');
