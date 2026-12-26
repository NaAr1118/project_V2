// 상단 HUD와 아래쪽 버튼 자리.

import { cancelCommand } from '../app/commands.js';
import { confirmTurn } from '../app/flow.js';
import { fx, nextSpeed } from '../app/fx.js';
import { alertInfo, guideText, modeText, phaseText } from '../app/hud-text.js';
import { battleOrder, battling, responding } from '../app/phase.js';
import { openSettings } from '../app/settings.js';
import { app, sideColor } from '../app/store.js';
import { openMenu, setTimeline } from '../app/windows.js';
import { maxSpeed } from '../rules/index.js';
import { button, fillRect, gearPath, hit, icon, label, measure, PAL, para, plate, textWidth, ui, well } from '../ui/index.js';
import { HUD_H, SIDE_W, SLOT_H } from './layout.js';
import { iconOver } from './parts.js';

function turnGauge(cx, cy, r) {
  const { ctx } = ui;
  gearPath(ctx, cx, cy, r, 14, 0, 0.12);
  ctx.fillStyle = PAL.brass;
  ctx.fill();
  ctx.strokeStyle = PAL.ink;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.76, 0, 7);
  ctx.fillStyle = '#17110d';
  ctx.fill();
  ctx.stroke();
  label(app.showing?.turn ?? app.state.turn, cx, cy - r * 0.12, { size: r * 0.82, title: 'always', align: 'center', color: PAL.gold });
  label('턴', cx, cy + r * 0.45, { size: Math.max(9, r * 0.32), bold: 800, align: 'center', color: PAL.muted });
}

const HUD_BUTTONS = [
  ['log', '기록', () => { app.logOpen = !app.logOpen; app.onChange(); }],
  ['device', '설정', openSettings],
  ['menu', '메뉴', openMenu],
];

export function drawHud(mode) {
  const { W, H, safe, ctx } = ui;
  const [phase, sub] = phaseText();
  if (mode === 'short') {
    const cx = safe.l + SIDE_W / 2 + 2;
    turnGauge(cx, safe.t + 38, 28);
    let y = safe.t + 72;
    y += para(phase, safe.l + 4, y, SIDE_W - 4, { size: 14, title: true, align: 'center' });
    y += para(sub, safe.l + 4, y, SIDE_W - 4, { size: 12, bold: 800, color: PAL.gold, align: 'center' });
    if (!app.targeting) para(modeText(), safe.l + 4, y + 6, SIDE_W - 4, { size: 10.5, color: PAL.muted, align: 'center' });
    const x = W - safe.r - SIDE_W + 8;
    HUD_BUTTONS.forEach(([ic, name, fn], i) => button(`hud-${ic}`, x, safe.t + 10 + i * 52, SIDE_W - 16, 46, { onTap: fn, draw: iconOver(ic, name) }));
    return;
  }
  // 위쪽 놋쇠 띠
  const h = safe.t + HUD_H;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#3a2f26');
  g.addColorStop(1, '#1d1713');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, h - 6);
  fillRect(0, h - 6, W, 3, PAL.brass);
  fillRect(0, h - 3, W, 2, PAL.brassLo);
  hit('hud', 0, 0, W, h);
  const cy = safe.t + (HUD_H - 6) / 2;
  turnGauge(safe.l + 36, cy + 4, 29);
  const wide = mode === 'wide';
  const bw = wide ? 84 : 46;
  let bx = W - safe.r - 10;
  for (const [ic, name, fn] of [...HUD_BUTTONS].reverse()) {
    bx -= bw;
    button(`hud-${ic}`, bx, cy - 21, bw, 44, wide ? { iconName: ic, text: name, size: 15, onTap: fn } : { onTap: fn, draw: iconOver(ic, name) });
    bx -= 6;
  }
  const x = safe.l + 76;
  if (wide) {
    const w = label(phase, x, cy, { size: 22, title: true });
    label(sub, x + w + 12, cy + 1, { size: 15, bold: 800, color: PAL.gold });
    label(modeText(), bx - 12, cy, { size: 13, color: PAL.muted, align: 'right' });
  } else {
    label(phase, x, cy - 9, { size: 17, title: true, max: bx - x });
    label(sub, x, cy + 11, { size: 12.5, bold: 800, color: PAL.gold, max: bx - x });
  }
}

/** 아래쪽 버튼 자리: 행동 시기 버튼, 범위 고르는 중에는 안내와 취소 */
export function drawBottomSlot(mode) {
  const { W, H, safe } = ui;
  if (app.state.winner) return;
  const { tl } = app;
  const battle = battling() && (app.showing || !responding());
  const showButton = !tl.open && !tl.anim;
  const alert = alertInfo();
  if (mode === 'short') {
    if (app.targeting) {
      const [name, what] = guideText();
      const y = safe.t + 128;
      const w = SIDE_W - 2;
      const h = measure(() => para(what, 0, 0, w - 14, { size: 13, bold: 800 })) + 34;
      well(safe.l + 3, y, w, h, { edge: PAL.gold });
      label(name, safe.l + 3 + w / 2, y + 15, { size: 11.5, align: 'center', color: PAL.soft, max: w - 10 });
      para(what, safe.l + 10, y + 26, w - 14, { size: 13, bold: 800, color: PAL.gold, align: 'center' });
      button('cancel', safe.l + 5, H - safe.b - 56, w - 4, 46, { iconName: 'close', iconSize: 13, text: '취소', onTap: cancelCommand });
    }
    if (battle) speedButton(W - safe.r - SIDE_W + 8, H - safe.b - 124, SIDE_W - 16, 44);
    if (showButton) {
      button('tl-toggle', W - safe.r - SIDE_W + 4, H - safe.b - 74, SIDE_W - 8, 64, { primary: true, onTap: () => setTimeline(true), draw: (x, y, w, h) => {
        icon('clock', x + w / 2, y + h * 0.36, 24, '#fff8e6');
        label('행동 시기', x + w / 2, y + h * 0.76, { size: 13, title: true, align: 'center', color: '#fff8e6', stroke: '#6b3c0b', strokeWidth: 3 });
      } });
    }
    return;
  }
  const y = H - safe.b - SLOT_H + 6;
  if (app.targeting) {
    const [name, what] = guideText();
    const text = `${name}: ${what}`;
    const w = Math.min(W - safe.l - safe.r - 24, textWidth(text, { size: 16, bold: 800 }) + 142);
    const gy = mode === 'wide' ? safe.t + HUD_H + 6 : y;
    const h = mode === 'wide' ? 42 : 50;
    const x = W / 2 - w / 2;
    plate(x, gy, w, h, { cut: 9, rivets: false });
    label(text, x + 18, gy + h / 2, { size: 16, bold: 800, color: PAL.gold, max: w - 124 });
    button('cancel', x + w - 92, gy + 5, 86, h - 9, { iconName: 'close', iconSize: 12, text: '취소', size: 14, onTap: cancelCommand });
    if (mode === 'tall') return;
  }
  if (!showButton) return;
  if (battle) {
    const w = Math.min(W - safe.l - safe.r - 24, 520);
    const x = W / 2 - w / 2;
    button('tl-toggle', x, y, w - 74, 52, { onTap: () => setTimeline(true), draw: orderBar });
    speedButton(x + w - 66, y, 66, 52);
    return;
  }
  if (alert && mode === 'tall') {
    const w = Math.min(W - safe.l - safe.r - 24, 440);
    const x = W / 2 - w / 2;
    const left = responding() ? 0 : w * 0.42;
    if (left) button('tl-toggle', x, y, left - 8, 52, { iconName: 'clock', text: '행동 시기', onTap: () => setTimeline(true) });
    button('alert-go', x + left, y, w - left, 52, { primary: true, text: alert.button, size: 17, onTap: confirmTurn });
    return;
  }
  const w = mode === 'tall' ? 190 : 210;
  button('tl-toggle', W / 2 - w / 2, y, w, 52, { primary: true, iconName: 'clock', iconSize: 22, text: '행동 시기', size: 19, onTap: () => setTimeline(true) });
}

const speedButton = (x, y, w, h) => button('fx-speed', x, y, w, h, { onTap: nextSpeed, draw: (bx, by, bw, bh) => {
  label(`×${fx.speed}`, bx + bw / 2, by + bh * 0.38, { size: 17, title: true, align: 'center', color: PAL.gold });
  label('배속', bx + bw / 2, by + bh * 0.76, { size: 11, bold: 800, align: 'center', color: PAL.soft });
} });

/** 전투 중의 행동 순서: 왼쪽(높은 시기)부터 실행. 지금 시기를 밝게, 지난 시기를 어둡게 */
function orderBar(x, y, w, h) {
  const order = battleOrder();
  const now = app.showing?.tick ?? app.state.currentTick;
  const n = Math.max(maxSpeed(app.state), ...order.map((o) => o.timing));
  const cw = (w - 14) / n;
  for (let i = 0; i < n; i++) {
    const timing = n - i;
    const cx = x + 7 + cw * (i + 0.5);
    const on = timing === now;
    const past = now != null && timing > now;
    if (on) well(cx - cw / 2 + 1, y + 4, cw - 2, h - 8, { cut: 5, fill: '#5a4120', edge: PAL.gold });
    label(timing, cx, y + h * 0.3, { size: on ? 17 : 14, title: 'always', align: 'center', color: on ? PAL.gold : PAL.soft, alpha: past ? 0.35 : 1 });
    const here = order.filter((o) => o.timing === timing);
    const r = Math.min(6.5, cw * 0.19);
    const gap = here.length > 1 ? Math.min(r * 2 + 1, (cw - 4 - r * 2) / (here.length - 1)) : 0;
    ui.ctx.save();
    if (past) ui.ctx.globalAlpha *= 0.3;
    here.forEach(({ unit }, j) => {
      const dx = cx + (j - (here.length - 1) / 2) * gap;
      ui.ctx.beginPath();
      ui.ctx.arc(dx, y + h * 0.7, r, 0, 7);
      ui.ctx.fillStyle = sideColor(unit.side);
      ui.ctx.fill();
      ui.ctx.strokeStyle = '#fff';
      ui.ctx.lineWidth = 1;
      ui.ctx.stroke();
    });
    ui.ctx.restore();
  }
}
