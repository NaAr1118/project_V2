// 말 그리기: 톱니 테두리의 원판, 체력 막대, 상태 표시.

import { isReady, planning, planVisible, waitsOrder } from '../app/phase.js';
import { app, human, sideColor } from '../app/store.js';
import { isBeat, isMarked, planOf, stats } from '../rules/index.js';
import { clamp, cutPath, ease, fillRect, gearPath, glow, hpColor, icon, label, notch, PAL, textWidth, tint, ui } from '../ui/index.js';
import { HEX, px, toScreen } from './camera.js';
import { tokenOf } from './tokens.js';

/** spot: 연출이 지금 보여주는 캐릭터 id 들 (연출 중이 아니면 null) */
export function drawToken(u, spot) {
  const { ctx } = ui;
  const tk = tokenOf(u.id);
  if (!tk || tk.a <= 0.02) return;
  const c = toScreen(tk.cx + (tk.ox ?? 0), tk.cy + (tk.oy ?? 0));
  const ground = c.y;
  c.y -= px(tk.lift ?? 0);
  const r = px(HEX * 0.7 * (tk.scale ?? 1));
  ctx.save();
  ctx.globalAlpha *= tk.a;
  ctx.beginPath();
  ctx.ellipse(c.x, ground + r * 0.82, r * 0.95, r * 0.34, 0, 0, 7);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  drawHalo(u, tk, c, r, spot);
  drawBody(u, tk, c, r);
  drawHp(u, tk, c, r);
  if (tk.hp > 0) drawBadges(u, tk, c, r);
  ctx.restore();
}

const circle = (x, y, r) => {
  ui.ctx.beginPath();
  ui.ctx.arc(x, y, r, 0, 7);
};

/** 지금 행동하는 중 / 추가 행동·대응을 고를 수 있음 / 감지됨 */
export function drawHalo(u, tk, c, r, spot) {
  const { state } = app;
  const { ctx } = ui;
  const alive = tk.hp > 0;
  const acting = spot ? spot.includes(u.id)
    : !isBeat(state) && alive && state.currentTick != null && planOf(state, u)?.timing === state.currentTick && planVisible(u);
  const canPick = alive && ((planning() && !!(state.bonus ?? state.response)?.plans[u.id]) || (!app.targeting && waitsOrder(u.id)));
  const seen = alive && ((state.phase === 'plan' && state.revealed.includes(u.id)) || !!state.response?.threats.some((t) => t.enemyId === u.id));
  if (!acting && !canPick && !seen) return;
  circle(c.x, c.y, r * 1.16);
  ctx.strokeStyle = seen && !canPick ? PAL.watch : PAL.gold;
  ctx.lineWidth = px(3 + 2 * glow(1000));
  ctx.stroke();
}

/** 놋쇠 톱니 테두리 + 진영 색 원판 */
function drawBody(u, tk, c, r) {
  const { ctx } = ui;
  const mine = u.side === human();
  const color = sideColor(u.side);
  gearPath(ctx, c.x, c.y, r * 1.06, mine ? 12 : 9, mine ? 0 : 0.2, 0.13);
  const rim = ctx.createLinearGradient(c.x, c.y - r, c.x, c.y + r);
  rim.addColorStop(0, mine ? PAL.brassHi : '#d9b3a0');
  rim.addColorStop(1, mine ? PAL.brassLo : '#5b3128');
  ctx.fillStyle = rim;
  ctx.fill();
  ctx.lineWidth = Math.max(1, px(1.2));
  ctx.strokeStyle = PAL.ink;
  ctx.stroke();
  const face = ctx.createRadialGradient(c.x - r * 0.25, c.y - r * 0.35, r * 0.1, c.x, c.y, r * 0.8);
  face.addColorStop(0, tint(color, 1.35));
  face.addColorStop(1, tint(color, 0.62));
  circle(c.x, c.y, r * 0.78);
  ctx.fillStyle = face;
  ctx.fill();
  ctx.stroke();
  label(stats(app.state, u).symbol, c.x, c.y - r * 0.04, { size: r * 0.86, title: 'always', align: 'center', stroke: 'rgba(0,0,0,.55)', strokeWidth: px(3) });
  if (tk.flash > 0) {
    circle(c.x, c.y, r * 1.02);
    ctx.fillStyle = `rgba(255,244,224,${(0.85 * tk.flash).toFixed(3)})`;
    ctx.fill();
  }
}

export function drawHp(u, tk, c, r) {
  const { ctx } = ui;
  const full = stats(app.state, u).hp;
  const ratio = tk.hp / full;
  const w = r * 1.8;
  const h = Math.max(4, px(6));
  const y = c.y + r * 0.92;
  fillRect(c.x - w / 2 - 1, y - 1, w + 2, h + 2, PAL.ink);
  // 방금 잃은 체력은 밝게 남았다가 줄어듦
  fillRect(c.x - w / 2, y, w * clamp(tk.lag / full, 0, 1), h, '#fff1d6');
  fillRect(c.x - w / 2, y, w * clamp(ratio, 0, 1), h, hpColor(ratio));
  if (tk.hp <= 0 || !(tk.shield > 0)) return;
  circle(c.x, c.y, r * 1.22);
  ctx.strokeStyle = '#9fe3ff';
  ctx.lineWidth = px(3);
  ctx.stroke();
  label(`+${tk.shield}`, c.x + w / 2 + px(3), y + h / 2, { size: Math.max(10, px(11)), bold: 800, color: '#9fe3ff', stroke: PAL.ink, strokeWidth: 3 });
}

/** 작은 턴 전투: 턴이 막 바뀌었으면 1, 한 칸 넘어가는 동안 0 으로. 시간표와 충전 표시가 함께 움직임 */
export function turnSlide() {
  const { turn } = app.state;
  return isBeat(app.state) ? clamp(turn - ease('beat-turn', turn, 360, notch), 0, 1) : 0;
}

/** 명령을 기다리는 캐릭터 위에서 오르내리는 화살표 */
function drawCall(c, r) {
  const { ctx } = ui;
  const y = c.y - r * (1.5 + 0.22 * glow(900));
  ctx.beginPath();
  ctx.moveTo(c.x, y);
  ctx.lineTo(c.x - r * 0.42, y - r * 0.52);
  ctx.lineTo(c.x + r * 0.42, y - r * 0.52);
  ctx.closePath();
  ctx.fillStyle = PAL.gold;
  ctx.fill();
  ctx.strokeStyle = PAL.ink;
  ctx.lineWidth = Math.max(1.5, px(2));
  ctx.stroke();
}

/** 준비됨·감시 표식·충전·기절 */
export function drawBadges(u, tk, c, r) {
  const { state } = app;
  const { ctx } = ui;
  const p = planOf(state, u);
  const badge = (dx, dy, fill, draw, size = 0.36) => {
    const b = { x: c.x + r * dx, y: c.y + r * dy };
    circle(b.x, b.y, r * size);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = PAL.ink;
    ctx.lineWidth = Math.max(1, px(1.5));
    ctx.stroke();
    draw(b);
  };
  const { stage } = tk;
  if (planning() && u.side === human() && isReady(u)) badge(0.8, -0.78, PAL.gold, (b) => icon('check', b.x, b.y, r * 0.5, PAL.ink, 0.2));
  if (isMarked(state, u) || state.revealed.includes(u.id)) badge(-0.8, -0.78, PAL.watch, (b) => icon('watch', b.x, b.y, r * 0.52, '#1c0f2e', 0.13));
  if (stage || u.windup || (p?.skill === 'windup' && p.action === 'skill' && planVisible(u))) {
    badge(0.86, 0.5, '#ff9d4d', (b) => {
      if (typeof stage === 'string') return label(stage, b.x, b.y, { size: r * 0.42, bold: 800, align: 'center', color: '#2b1200' });
      icon('charge', b.x - (stage ? r * 0.13 : 0), b.y, r * 0.44, '#2b1200', 0.04);
      if (stage) label(stage, b.x + r * 0.17, b.y, { size: r * 0.42, bold: 800, align: 'center', color: '#2b1200' });
    }, (stage ? 0.42 : 0.36) * (1 + 0.45 * Math.sin(Math.PI * turnSlide())));
  }
  if (!app.targeting && waitsOrder(u.id)) drawCall(c, r);
  if (!tk.stunned) return;
  const fs = Math.max(10, px(11));
  const w = textWidth('기절', { size: fs, bold: 800 }) + fs;
  cutPath(c.x - w / 2, c.y - r * 1.5, w, fs * 1.5, 3);
  ctx.fillStyle = '#f2e14e';
  ctx.fill();
  ctx.stroke();
  label('기절', c.x, c.y - r * 1.5 + fs * 0.75, { size: fs, bold: 800, align: 'center', color: '#000' });
}
