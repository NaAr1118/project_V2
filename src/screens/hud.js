// 상단 HUD와 아래쪽 버튼 자리.

import { cancelCommand, finishSteps } from '../app/commands.js';
import { confirmTurn } from '../app/flow.js';
import { fx, nextSpeed } from '../app/fx.js';
import { alertInfo, guideText, modeText, phaseText } from '../app/hud-text.js';
import { battleOrder, battling, responding } from '../app/phase.js';
import { openSettings } from '../app/settings.js';
import { app, sideColor } from '../app/store.js';
import { openMenu, setTimeline } from '../app/windows.js';
import { isBeat, maxSpeed } from '../rules/index.js';
import {
  button, counter, ease, fillRect, flip, gearPath, hit, icon, label, machine, measure, MECH, mounted, notch, PAL, para, plate, textWidth, ui, well,
} from '../ui/index.js';
import { drawBeatBar, goKey } from './beat-bar.js';
import { HUD_H, SIDE_W, SLOT_H } from './layout.js';
import { iconOver } from './parts.js';

/** 턴이 바뀌면 톱니가 뒤로 당겨졌다가 한 칸 넘어가고 숫자 바퀴가 굴러감 */
function turnGauge(cx, cy, r) {
  const { ctx } = ui;
  const turn = app.showing?.turn ?? app.state.turn;
  gearPath(ctx, cx, cy, r, 14, ease('turn-gear', turn, 480, notch) * ((Math.PI * 2) / 14), 0.12);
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
  counter('turn', turn, cx, cy - r * 0.12, r * 1.4, r * 0.86, (n) => label(n, cx, cy - r * 0.12, { size: r * 0.82, title: 'always', align: 'center', color: PAL.gold }));
  label('턴', cx, cy + r * 0.45, { size: Math.max(9, r * 0.32), bold: 800, align: 'center', color: PAL.muted });
}

const HUD_BUTTONS = [
  ['log', '기록', () => { app.logOpen = !app.logOpen; app.onChange(); }],
  ['gear', '설정', openSettings],
  ['menu', '메뉴', openMenu],
];

/** open: 전장 화면인지. 위쪽 띠는 내려와 걸리고, 휴대폰 가로의 양옆 기둥은 옆에서 들어옴 */
export function drawHud(mode, open) {
  const m = machine('hud', open, MECH.bezel);
  if (!m.shown) return;
  const { W, H, safe } = ui;
  const [phase, sub] = phaseText();
  if (mode === 'short') {
    mounted(m, MECH.bezel, 'left', { x: 0, y: 0, w: safe.l + SIDE_W, h: H }, () => leftPillar(phase, sub));
    const x = W - safe.r - SIDE_W + 8;
    mounted(m, MECH.bezel, 'right', { x, y: 0, w: W - x, h: H }, () => HUD_BUTTONS.forEach(([ic, name, fn], i) => {
      button(`hud-${ic}`, x, safe.t + 10 + i * 52, SIDE_W - 16, 46, { onTap: fn, draw: iconOver(ic, name) });
    }));
  } else mounted(m, MECH.bezel, 'up', { x: 0, y: 0, w: W, h: safe.t + HUD_H + 6 }, () => topBar(mode === 'wide', phase, sub));
}

function leftPillar(phase, sub) {
  const { safe } = ui;
  turnGauge(safe.l + SIDE_W / 2 + 2, safe.t + 38, 28);
  let y = safe.t + 72;
  const line = (id, text, opts) => {
    const h = measure(() => para(text, 0, 0, SIDE_W - 4, opts));
    flip(id, text, y + h / 2, (t) => para(t, safe.l + 4, y, SIDE_W - 4, opts));
    y += h;
  };
  line('phase', phase, { size: 14, title: true, align: 'center' });
  line('phase-sub', sub, { size: 12, bold: 800, color: PAL.gold, align: 'center' });
  if (!app.targeting) para(modeText(), safe.l + 4, y + 6, SIDE_W - 4, { size: 10.5, color: PAL.muted, align: 'center' });
}

function topBar(wide, phase, sub) {
  const { W, safe, ctx } = ui;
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
  const bw = wide ? 84 : 46;
  let bx = W - safe.r - 10;
  for (const [ic, name, fn] of [...HUD_BUTTONS].reverse()) {
    bx -= bw;
    button(`hud-${ic}`, bx, cy - 21, bw, 44, wide ? { iconName: ic, text: name, size: 15, onTap: fn } : { onTap: fn, draw: iconOver(ic, name) });
    bx -= 6;
  }
  const x = safe.l + 76;
  if (wide) {
    const w = flip('phase', phase, cy, (t) => label(t, x, cy, { size: 22, title: true }));
    flip('phase-sub', sub, cy, (t) => label(t, x + w + 12, cy + 1, { size: 15, bold: 800, color: PAL.gold }));
    label(modeText(), bx - 12, cy, { size: 13, color: PAL.muted, align: 'right' });
  } else {
    flip('phase', phase, cy - 9, (t) => label(t, x, cy - 9, { size: 17, title: true, max: bx - x }));
    flip('phase-sub', sub, cy + 11, (t) => label(t, x, cy + 11, { size: 12.5, bold: 800, color: PAL.gold, max: bx - x }));
  }
}

/** 지금 아래쪽 자리에 있어야 하는 것: { 이름: 그릴 때 쓸 값 } */
function slotNow(mode) {
  if (app.state.winner) return {};
  const now = {};
  const battle = battling() && (app.showing || !responding());
  const free = !app.tl.open && !app.tl.anim;
  if (app.targeting) now.guide = guideText();
  if (isBeat(app.state)) return { ...now, ...beatSlots(mode, battle) };
  if (mode === 'short') {
    if (battle) now.speed = true;
    if (free) now.toggle = true;
    return now;
  }
  if (!free || (app.targeting && mode === 'tall')) return now;
  const alert = alertInfo();
  if (battle) now.order = true;
  else if (alert && mode === 'tall') now.alert = { text: alert.button, alone: responding() };
  else now.toggle = true;
  return now;
}

/** 작은 턴 전투: 행동 시기 버튼 대신 시간표. 휴대폰 가로에서는 진행 버튼이 오른쪽 기둥에 있음 */
function beatSlots(mode, battle) {
  const alert = alertInfo();
  if (mode === 'short') return battle ? { beat: true, speed: true } : { beat: true, go: true };
  if (mode === 'tall' && app.targeting) return {};
  return alert && mode === 'tall' ? { alert: { text: alert.button, alone: true } } : { beat: true };
}

function goSlot(mode, m, spec) {
  const { W, H, safe } = ui;
  const box = { x: W - safe.r - SIDE_W + 4, y: H - safe.b - 74, w: SIDE_W - 8, h: 64 };
  mounted(m, spec, 'right', box, () => goKey(box.x, box.y, box.w, box.h));
}
const beatSlot = (mode, m, spec) => drawBeatBar(mode, m, spec, speedButton);

const SLOTS = { beat: beatSlot, go: goSlot, guide: guideSlot, speed: speedSlot, toggle: toggleSlot, order: orderSlot, alert: alertSlot };
const slotData = {}; // 들어가는 동안 보여줄 값

/** 아래쪽 버튼 자리: 행동 시기 버튼, 범위 고르는 중에는 안내와 취소. 바뀌면 있던 것이 들어가고 새것이 솟아오름 */
export function drawBottomSlot(mode, open) {
  const now = open ? slotNow(mode) : {};
  for (const [name, draw] of Object.entries(SLOTS)) {
    if (now[name]) slotData[name] = now[name];
    const spec = name === 'guide' ? MECH.tongue : MECH.key;
    const m = machine(`slot-${name}`, !!now[name], spec);
    // 자리가 이미 정해져 있어 나오는 동안에도 바로 누를 수 있음
    if (m.shown && slotData[name]) draw(mode, { ...m, live: !!now[name] }, spec, slotData[name]);
  }
}

const slotY = () => ui.H - ui.safe.b - SLOT_H + 6;
const slotW = (max) => Math.min(ui.W - ui.safe.l - ui.safe.r - 24, max);

function guideSlot(mode, m, spec, [name, what, stop]) {
  const { W, H, safe, ctx } = ui;
  if (mode === 'short') {
    const y = safe.t + 128;
    const w = SIDE_W - 2;
    const h = measure(() => para(what, 0, 0, w - 14, { size: 13, bold: 800 })) + 34;
    mounted(m, spec, 'left', { x: safe.l + 3, y, w, h: H - safe.b - 10 - y }, () => {
      well(safe.l + 3, y, w, h, { edge: PAL.gold });
      label(name, safe.l + 3 + w / 2, y + 15, { size: 11.5, align: 'center', color: PAL.soft, max: w - 10 });
      para(what, safe.l + 10, y + 26, w - 14, { size: 13, bold: 800, color: PAL.gold, align: 'center' });
      if (stop) button('steps-done', safe.l + 5, H - safe.b - 108, w - 4, 46, { primary: true, text: '여기까지', size: 14, onTap: finishSteps });
      button('cancel', safe.l + 5, H - safe.b - 56, w - 4, 46, { iconName: 'close', iconSize: 13, text: '취소', onTap: cancelCommand });
    });
    return;
  }
  const text = stop && mode === 'tall' ? what : `${name}: ${what}`; // 버튼이 둘이면 좁아서 이름을 뺌
  const wide = mode === 'wide';
  const w = slotW(textWidth(text, { size: 16, bold: 800 }) + 142 + (stop ? 98 : 0));
  const h = wide ? 42 : 50;
  const x = W / 2 - w / 2;
  const y = wide ? safe.t + HUD_H + 6 : slotY();
  ctx.save();
  if (wide) {
    // 위쪽 띠 밑에서 밀려 나옴
    ctx.beginPath();
    ctx.rect(0, safe.t + HUD_H - 1, W, H);
    ctx.clip();
    ctx.translate(0, (1 - m.go) * (y - 4));
  }
  mounted(m, spec, wide ? 'up' : 'down', { x, y, w, h }, () => {
    plate(x, y, w, h, { cut: 9, rivets: false });
    label(text, x + 18, y + h / 2, { size: 16, bold: 800, color: PAL.gold, max: w - 124 - (stop ? 98 : 0) });
    if (stop) button('steps-done', x + w - 190, y + 5, 94, h - 9, { primary: true, text: '여기까지', size: 14, onTap: finishSteps });
    button('cancel', x + w - 92, y + 5, 86, h - 9, { iconName: 'close', iconSize: 12, text: '취소', size: 14, onTap: cancelCommand });
  });
  ctx.restore();
}

function speedSlot(mode, m, spec) {
  const { W, H, safe } = ui;
  const box = { x: W - safe.r - SIDE_W + 8, y: H - safe.b - 124, w: SIDE_W - 16, h: 44 };
  mounted(m, spec, 'right', box, () => speedButton(box.x, box.y, box.w, box.h));
}

function toggleSlot(mode, m, spec) {
  const { W, H, safe } = ui;
  const onTap = () => setTimeline(true);
  if (mode === 'short') {
    const box = { x: W - safe.r - SIDE_W + 4, y: H - safe.b - 74, w: SIDE_W - 8, h: 64 };
    mounted(m, spec, 'right', box, () => button('tl-toggle', box.x, box.y, box.w, box.h, { primary: true, onTap, draw: (x, y, w, h) => {
      icon('clock', x + w / 2, y + h * 0.36, 24, '#fff8e6');
      label('행동 시기', x + w / 2, y + h * 0.76, { size: 13, title: true, align: 'center', color: '#fff8e6', stroke: '#6b3c0b', strokeWidth: 3 });
    } }));
    return;
  }
  const w = mode === 'tall' ? 190 : 210;
  const box = { x: W / 2 - w / 2, y: slotY(), w, h: 52 };
  mounted(m, spec, 'down', box, () => button('tl-toggle', box.x, box.y, w, 52, { primary: true, iconName: 'clock', iconSize: 22, text: '행동 시기', size: 19, onTap }));
}

function orderSlot(mode, m, spec) {
  const w = slotW(520);
  const x = ui.W / 2 - w / 2;
  const y = slotY();
  mounted(m, spec, 'down', { x, y, w, h: 52 }, () => {
    button('tl-toggle', x, y, w - 74, 52, { onTap: () => setTimeline(true), draw: orderBar });
    speedButton(x + w - 66, y, 66, 52);
  });
}

/** 세로 화면에서 감지·대응 안내판이 나와 있을 때 */
function alertSlot(mode, m, spec, { text, alone }) {
  const w = slotW(440);
  const x = ui.W / 2 - w / 2;
  const y = slotY();
  const left = alone ? 0 : w * 0.42;
  mounted(m, spec, 'down', { x, y, w, h: 52 }, () => {
    if (left) button('tl-toggle', x, y, left - 8, 52, { iconName: 'clock', text: '행동 시기', onTap: () => setTimeline(true) });
    button('alert-go', x + left, y, w - left, 52, { primary: true, text, size: 17, onTap: confirmTurn });
  });
}

const speedButton = (x, y, w, h) => button('fx-speed', x, y, w, h, { onTap: nextSpeed, draw: (bx, by, bw, bh) => {
  flip('speed', fx.speed, by + bh * 0.38, (v) => label(`×${v}`, bx + bw / 2, by + bh * 0.38, { size: 17, title: true, align: 'center', color: PAL.gold }));
  label('배속', bx + bw / 2, by + bh * 0.76, { size: 11, bold: 800, align: 'center', color: PAL.soft });
} });

/** 전투 중의 행동 순서: 왼쪽(높은 시기)부터 실행. 지금 시기를 밝게, 지난 시기를 어둡게 */
function orderBar(x, y, w, h) {
  const order = battleOrder();
  const now = app.showing?.tick ?? app.state.currentTick;
  const n = Math.max(maxSpeed(app.state), ...order.map((o) => o.timing));
  const cw = (w - 14) / n;
  // 지금 시기를 가리키는 틀이 래칫처럼 한 칸씩 넘어감. 새 전투에서는 처음 자리로 돌아감
  if (now != null) well(x + 8 + cw * ease('order-now', n - now, 230, notch), y + 4, cw - 2, h - 8, { cut: 5, fill: '#5a4120', edge: PAL.gold });
  for (let i = 0; i < n; i++) {
    const timing = n - i;
    const cx = x + 7 + cw * (i + 0.5);
    const on = timing === now;
    const past = now != null && timing > now;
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
