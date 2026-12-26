// 화면 구성: 상단 HUD, 캐릭터·행동 패널, 행동 시기 패널, 안내판, 메뉴, 설정, 결과.
// 배치는 세 가지입니다.
//   wide  : 데스크톱·태블릿 가로 — 위 HUD, 양옆 패널
//   tall  : 세로 화면 — 위 HUD, 아래에서 올라오는 패널, 맵을 돌려 아군이 아래
//   short : 휴대폰 가로 — HUD를 양옆 기둥으로 보내고 전장이 높이를 모두 씀

import { GAME_DATA } from '../data/index.js';
import { unitById, stats, sideName, planOf, speedOf, maxSpeed, setTiming, zoneOf, aliveUnits, actualTiming, topTiming } from './game.js';
import {
  ui, PAL, ease, glow, clamp, mixNum, easeOut, label, para, textWidth, measure, plate, well, chip, icon, button,
  hit, blockAll, scrollArea, resetScroll, bigGear, gearPath, fillRect, cutPath,
} from './ui.js';
import {
  app, human, aiSide, sideColor, planning, planVisible, isReady, canCommand, canSetTiming,
  focusUnit, closeFocus, chooseAction, cancelCommand, confirmTurn, setTimeline, timelineBusy, TL_OPEN_MS, TL_CLOSE_MS,
  planLines, statusNotes, statCells, skillBlocks, actionList, actionTitle, phaseText, modeText, guideText, confirmLabel,
  alertInfo, knobText, resultText, openMenu, startGame, setMenuMode, TURN_MODES, AIM_MODES, WATCH_MODE_NAME, AIM_NAME,
  openSettings, applySettings, resetSettings, exportSettings, stepDraft, SETTING_FIELDS, watcherDevice, deviceDesc, responding,
  synergyCards, synergyDesc, relationOptions, fx, setFx, nextSpeed, FX_SPEEDS, nextCloseup, FX_CLOSEUPS, battling, battleOrder,
} from './app.js';
import { drawMiniMap } from './board.js';

const AIM_COLOR = { area: '#ffb35c', unit: '#ff9ec4', line: '#8fd0ff', self: '#c9ee6e' };
const HUD_H = 58;
const SLOT_H = 66; // 아래 버튼 자리
const SIDE_W = 88; // short 배치의 양옆 기둥

/** 화면 크기에 맞는 배치와 UI 배율 */
export function pickLayout(cssW, cssH) {
  const mode = cssH > cssW * 1.05 ? 'tall' : cssH < 520 ? 'short' : 'wide';
  const [bw, bh] = { tall: [390, 700], short: [740, 350], wide: [1180, 700] }[mode];
  const base = Math.min(cssW / bw, cssH / bh);
  const [lo, hi] = { tall: [0.8, 1.7], short: [0.8, 1.35], wide: [0.8, 2] }[mode];
  return { mode, s: clamp(base < 1 ? base : 1 + (base - 1) * 0.6, lo, hi) };
}

/** 전장이 놓일 자리와 확대했을 때의 가운데 */
export function boardFrame(mode) {
  const { W, H, safe } = ui;
  const alert = alertInfo();
  if (mode === 'short') {
    const left = safe.l + (alert ? 236 : SIDE_W);
    const x0 = safe.l + 226;
    const x1 = W - safe.r - (canShowActions() ? 252 : 0);
    return {
      rect: { x: left + 6, y: safe.t + 8, w: W - safe.r - SIDE_W - left - 12, h: H - safe.t - safe.b - 16 },
      focus: { x: (x0 + x1) / 2, y: H / 2 },
    };
  }
  const top = safe.t + HUD_H + (alert ? alertHeight(alert, mode) + 14 : mode === 'wide' ? 52 : 8);
  const bottom = H - safe.b - SLOT_H - 6;
  const rect = { x: safe.l + 10, y: top, w: W - safe.l - safe.r - 20, h: bottom - top };
  if (mode === 'wide') return { rect, focus: { x: W / 2, y: (top + bottom) / 2 } };
  const u = app.focusId == null ? null : unitById(app.state, app.focusId);
  const sheetTop = u ? H - sheetSize(u).h : bottom;
  return { rect, focus: { x: W / 2, y: (safe.t + HUD_H + sheetTop) / 2 } };
}
const canShowActions = () => app.focusId != null && canCommand(unitById(app.state, app.focusId));

// ---------- 배경 ----------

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

// ---------- HUD ----------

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
  label(app.scene?.turn ?? app.state.turn, cx, cy - r * 0.12, { size: r * 0.82, title: 'always', align: 'center', color: PAL.gold });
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
/** 아이콘 아래 작은 글이 있는 버튼 */
const iconOver = (ic, name) => (x, y, w, h) => {
  icon(ic, x + w / 2, y + h * 0.36, 17, PAL.text);
  label(name, x + w / 2, y + h * 0.77, { size: 11, bold: 800, align: 'center', color: PAL.soft });
};

/** 아래쪽 버튼 자리: 행동 시기 버튼, 범위 고르는 중에는 안내와 취소 */
export function drawBottomSlot(mode) {
  const { W, H, safe } = ui;
  if (app.state.winner) return;
  const { tl } = app;
  const battle = battling() && (app.scene || !responding());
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
  const now = app.scene?.tick ?? app.state.currentTick;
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

// ---------- 감지·대응 안내판 ----------

const alertWidth = (mode) => (mode === 'short' ? 230 : Math.min(mode === 'wide' ? 760 : 560, ui.W - ui.safe.l - ui.safe.r - 16));
function alertBody(a, x, y, w) {
  const y0 = y;
  y += para(a.title, x, y, w, { size: 17, title: true, color: PAL.watch, lead: 1.3 }) + 3;
  for (const t of a.items) y += para(t, x, y, w, { size: 13, bold: 800, lead: 1.35 }) + 1;
  return y + 3 + para(a.help, x, y + 3, w, { size: 12.5, color: PAL.soft, lead: 1.38 }) - y0;
}
function alertHeight(a, mode) {
  const w = alertWidth(mode) - 30 - (mode === 'wide' ? 190 : 0);
  return measure(() => alertBody(a, 0, 0, w)) + 24;
}
export function drawAlert(mode) {
  const a = alertInfo();
  if (!a) return;
  const { W, H, safe } = ui;
  const w = alertWidth(mode);
  if (mode === 'short') {
    const x = safe.l + 2;
    const h = H - safe.t - safe.b - 12;
    plate(x, safe.t + 6, w, h, { edge: PAL.watch, cut: 10, rivets: false });
    hit('alert', x, safe.t + 6, w, h);
    scrollArea('alert', x + 14, safe.t + 16, w - 30, h - 76, (ax, ay, aw) => alertBody(a, ax, ay, aw));
    button('alert-go', x + 10, safe.t + h - 50, w - 20, 48, { primary: true, text: a.button, size: 16, onTap: confirmTurn });
    return;
  }
  const h = alertHeight(a, mode);
  const x = W / 2 - w / 2;
  const y = safe.t + HUD_H + 6;
  plate(x, y, w, h, { edge: PAL.watch, cut: 10, rivets: false });
  hit('alert', x, y, w, h);
  alertBody(a, x + 15, y + 12, w - 30 - (mode === 'wide' ? 190 : 0));
  if (mode === 'wide') button('alert-go', x + w - 192, y + h / 2 - 25, 178, 50, { primary: true, text: a.button, size: 16, onTap: confirmTurn });
}

// ---------- 캐릭터 정보와 행동 ----------

function portrait(u, cx, cy, r) {
  if (ui.measuring) return;
  const { ctx } = ui;
  gearPath(ctx, cx, cy, r, 14, 0, 0.1);
  ctx.fillStyle = PAL.brass;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.8, 0, 7);
  const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, 1, cx, cy, r);
  g.addColorStop(0, '#fff6');
  g.addColorStop(1, '#0005');
  ctx.fillStyle = sideColor(u.side);
  ctx.fill();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = PAL.ink;
  ctx.lineWidth = 2;
  ctx.stroke();
  label(stats(app.state, u).symbol, cx, cy, { size: r * 0.88, title: true, align: 'center', stroke: 'rgba(0,0,0,.5)', strokeWidth: 3 });
}

function hpGauge(u, x, y, w, h) {
  if (ui.measuring) return;
  const max = stats(app.state, u).hp;
  const ratio = clamp(u.hp / max, 0, 1);
  well(x, y, w, h, { cut: 4, edge: PAL.brassLo });
  if (ratio > 0) {
    cutPath(x + 2, y + 2, Math.max(4, (w - 4) * ratio), h - 4, 3);
    ui.ctx.fillStyle = ratio > 0.5 ? '#3fa765' : ratio > 0.25 ? '#c18f25' : '#c9382d';
    ui.ctx.fill();
  }
  label(`HP ${u.hp} / ${max}`, x + w / 2, y + h / 2, { size: h * 0.68, bold: 800, align: 'center', stroke: PAL.ink, strokeWidth: 3 });
}

const NOTE_COLORS = { charge: ['#2a1a0e', '#b8703a', '#ffd9b8'], watch: ['#1f152c', '#7a52b8', '#e6d3ff'], synergy: ['#1d2410', '#7f9a3a', '#e6f7b8'], plan: ['rgba(10,8,7,.75)', PAL.brassLo, PAL.text] };
/** 색 바탕의 글 상자. lines: [{ text, warn }] */
function noteBox(tone, lines, x, y, w) {
  const [fill, edge, color] = NOTE_COLORS[tone];
  const body = (yy) => lines.reduce((h, l) => h + para(l.text, x + 10, yy + h, w - 20, { size: 12.5, bold: l.warn ? 800 : 600, color: l.warn ? PAL.warn : color, lead: 1.38 }), 0);
  const h = measure(() => body(0)) + 14;
  well(x, y, w, h, { fill, edge });
  body(y + 7);
  return h;
}

function statRow(u, x, y, w, h = 42) {
  const cells = statCells(u);
  const cw = (w - (cells.length - 1) * 4) / cells.length;
  cells.forEach(([name, v, plus], i) => {
    const cx = x + i * (cw + 4);
    well(cx, y, cw, h);
    label(name, cx + cw / 2, y + 12, { size: 11, align: 'center', color: PAL.muted });
    label(plus ? `${v}${plus > 0 ? '+' : ''}${plus}` : v, cx + cw / 2, y + h - 14, { size: 17, title: true, align: 'center', color: plus ? PAL.charge : PAL.text, max: cw - 4 });
  });
  return h;
}

function unitHeader(u, x, y, w, r) {
  const s = stats(app.state, u);
  portrait(u, x + r, y + r, r);
  const tx = x + r * 2 + 12;
  const tw = w - r * 2 - 12;
  label(s.name, tx, y + r * 0.42, { size: 20, title: true, max: tw });
  const rw = label(s.role ?? '', tx, y + r * 1.08, { size: 12.5, bold: 800, color: PAL.gold });
  label(`· ${sideName(app.state, u.side)}`, tx + rw + 5, y + r * 1.08, { size: 12.5, color: PAL.muted, max: tw - rw - 5 });
  hpGauge(u, tx, y + r * 1.42, tw, 17);
  return r * 2;
}

/** 기술과 소개 글 */
function unitDetail(u, x, y, w) {
  const y0 = y;
  for (const b of skillBlocks(u)) {
    const tagW = b.aim && AIM_NAME[b.aim] ? textWidth(AIM_NAME[b.aim], { size: 11, bold: 800 }) + 18 : 0;
    const title = (yy) => para(b.title, x, yy, w - tagW, { size: 13, bold: 800, color: PAL.brassHi, lead: 1.4 });
    if (tagW) chip(AIM_NAME[b.aim], x + w - tagW + 6, y + 10, AIM_COLOR[b.aim]);
    y += title(y);
    if (b.text) y += para(b.text, x, y, w, { size: 12.5, color: PAL.soft });
    if (b.foot) y += para(b.foot, x, y, w, { size: 12, bold: 800, color: PAL.muted });
    y += 9;
  }
  const { description } = stats(app.state, u);
  if (description) y += para(description, x, y, w, { size: 12.5, color: PAL.muted });
  return y - y0;
}
function unitNotes(u, x, y, w) {
  const y0 = y;
  y += noteBox('plan', planLines(u), x, y, w) + 6;
  for (const n of statusNotes(u)) y += noteBox(n.tone, [n], x, y, w) + 6;
  return y - y0;
}

/** 행동 버튼들. brief: 한 줄 설명만, tight: 휴대폰 가로에서 한 화면에 다 들어오게 낮은 버튼 */
function actionButtons(u, x, y, w, { cols, brief, tight, live }) {
  const list = actionList(u);
  const gap = tight ? 4 : 7;
  const up = tight ? 3 : 0;
  const cw = (w - gap * (cols - 1)) / cols;
  const inner = cw - (brief ? 50 : 58);
  const heights = list.map((a) => (brief ? (a.note?.on ? 66 : 52) - up * 3.5
    : 43 + measure(() => para(a.desc, 0, 0, inner, { size: 12.5 })) + (a.note ? 18 : 0)));
  const y0 = y;
  for (let i = 0; i < list.length; i += cols) {
    const h = Math.max(...heights.slice(i, i + cols));
    list.slice(i, i + cols).forEach((a, j) => {
      const tone = PAL[a.tone];
      const span = cols > 1 && i + j === list.length - 1 && j === 0 ? w : cw; // 홀로 남은 마지막 버튼은 끝까지
      button(`act-${i + j}`, x + j * (cw + gap), y, span, h, {
        tone, cur: a.cur, disabled: a.disabled,
        onTap: live ? () => chooseAction(a.act, a.watch, a.skill, a.boost) : undefined,
        draw: (bx, by, bw) => {
          const ix = bx + (brief ? 22 : 26);
          icon(a.icon, ix, by + (brief ? 24 - up * 1.5 : 25), brief ? 24 : 28, tone);
          const tx = bx + (brief ? 41 : 49);
          const tw = bw - (brief ? 48 : 58);
          const aw = a.aim && AIM_NAME[a.aim] ? textWidth(AIM_NAME[a.aim], { size: 10.5, bold: 800 }) + 14 : 0;
          const lw = label(brief ? a.title.replace(/^(장치|밀치기): /, '') : a.title, tx, by + (brief ? 16 - up : 20), { size: brief ? 15.5 : 18, title: true, color: a.tone === 'none' ? PAL.text : tone, max: tw - aw });
          if (aw) chip(AIM_NAME[a.aim], Math.min(tx + lw + 6, tx + tw - aw + 4), by + (brief ? 16 - up : 20), AIM_COLOR[a.aim], { size: 10.5, h: 15 });
          const dim = a.disabled ? PAL.warn : PAL.soft;
          if (brief) {
            label(a.brief, tx, by + 35 - up * 2, { size: 12, color: dim, max: tw });
            if (a.note?.on) label(a.note.text, tx, by + 51 - up * 2.4, { size: 11.5, bold: 800, color: PAL.charge, max: tw });
          } else {
            const dh = para(a.desc, tx, by + 33, inner, { size: 12.5, color: dim });
            if (a.note) label(a.note.text, tx, by + 33 + dh + 9, { size: 12, bold: a.note.on ? 800 : 600, color: a.note.on ? PAL.charge : '#c98f5c', max: tw });
          }
        },
      });
    });
    y += h + gap;
  }
  return y - y0 - gap;
}

/** 세로 화면의 아래 패널 크기와 내용 */
function sheetBody(u, act, live) {
  return (x, y, w) => {
    const y0 = y;
    y += statRow(u, x, y, w) + 8;
    y += unitNotes(u, x, y, w) + 2;
    if (act && !app.detailOpen) {
      para(actionTitle(), x, y, w, { size: 14, title: true, color: PAL.muted });
      y += 22;
      y += actionButtons(u, x, y, w, { cols: 2, brief: true, live }) + 4;
    } else y += unitDetail(u, x, y + 4, w) + 8;
    return y - y0;
  };
}
function sheetSize(u) {
  const { W, H, safe } = ui;
  const w = Math.min(W - safe.l - safe.r, 620);
  const act = canCommand(u);
  const chrome = 14 + 60 + 10 + 60 + safe.b;
  const body = measure(() => sheetBody(u, act, false)(0, 0, w - 32));
  return { w, act, h: Math.min(chrome + body, H * 0.66), chrome };
}

export function drawUnitPanels(mode) {
  const { W, H, safe } = ui;
  const open = app.focusId != null;
  const t = ease(`focus-${mode}`, open ? 1 : 0, 280);
  const u = unitById(app.state, app.focusId ?? app.lastFocusId);
  if (t <= 0.001 || !u) return;
  const was = ui.locked;
  if (!open) ui.locked = true; // 닫히는 중에는 누를 수 없음

  if (mode === 'tall') {
    const { w, h, act, chrome } = sheetSize(u);
    const x = W / 2 - w / 2;
    const y = H - h * t;
    plate(x, y, w, h + 20, { cut: 14, rivets: false });
    hit('sheet', x, y, w, h);
    unitHeader(u, x + 16, y + 14, w - 32, 30);
    scrollArea(`sheet-${u.id}-${app.detailOpen}`, x + 16, y + 84, w - 32, h - chrome, sheetBody(u, act, true));
    const by = y + h - safe.b - 54;
    const half = (w - 40) / 2;
    if (act) button('detail', x + 16, by, half, 46, { text: app.detailOpen ? '행동 고르기' : '자세히 보기', onTap: () => { app.detailOpen = !app.detailOpen; app.onChange(); } });
    button('close-focus', act ? x + 24 + half : x + 16, by, act ? half : w - 32, 46, { iconName: 'close', iconSize: 12, text: '닫기', onTap: closeFocus });
    ui.locked = was;
    return;
  }

  const short = mode === 'short';
  const top = short ? safe.t + 6 : safe.t + HUD_H + 10;
  const room = H - safe.b - top - (short ? 8 : SLOT_H + 4);
  const lw = short ? 220 : 292;
  const lx = mixNum(-lw - 20, safe.l + (short ? 4 : 14), t);
  const pad = short ? 13 : 17;
  const info = (x, y, w) => {
    const y0 = y;
    y += unitHeader(u, x, y, w, short ? 27 : 34) + 10;
    y += statRow(u, x, y, w, short ? 38 : 42) + 8;
    y += unitNotes(u, x, y, w) + 4;
    return y + unitDetail(u, x, y, w) - y0;
  };
  const h = Math.min(room, measure(() => info(0, 0, lw - pad * 2)) + pad * 2);
  plate(lx, top, lw, h, { cut: 12, rivets: !short });
  hit('panel-left', lx, top, lw, h);
  scrollArea(`info-${u.id}`, lx + pad, top + pad, lw - pad * 2, h - pad * 2, info);
  // 행동을 고를 수 없는 캐릭터(적, 전투 중)는 정보만. 닫히는 동안에는 계속 보임
  const act = open ? canCommand(u) : drawUnitPanels.hadActions;
  drawUnitPanels.hadActions = act;
  if (act) {
    const rw = short ? 246 : 316;
    const rx = mixNum(W + 20, W - safe.r - rw - (short ? 4 : 14), t);
    const x = rx + pad;
    const w = rw - pad * 2;
    const list = (ax, ay, aw) => actionButtons(u, ax, ay, aw, { cols: 1, brief: short, tight: short, live: open });
    const rh = Math.min(room, measure(() => list(0, 0, w)) + pad * 2 + 34);
    plate(rx, top, rw, rh, { cut: 12, rivets: !short });
    hit('panel-right', rx, top, rw, rh);
    label(actionTitle(), x + 2, top + pad + 10, { size: 16, title: true, color: PAL.muted, max: w - 50 });
    button('close-focus', rx + rw - pad - 40, top + pad - 7, 42, 36, { iconName: 'close', iconSize: 13, onTap: closeFocus });
    scrollArea(`act-${u.id}`, x, top + pad + 34, w, rh - pad * 2 - 34, list);
  } else {
    button('close-focus', lx + lw + 6, top + 4, 46, 44, { iconName: 'close', iconSize: 14, onTap: closeFocus });
  }
  ui.locked = was;
}

// ---------- 행동 시기 패널 ----------

export function drawTimeline(mode) {
  const { W, H, safe, ctx } = ui;
  const busy = timelineBusy();
  const { tl } = app;
  if (!tl.open && !busy) return;
  // 패널 밖을 누르면 닫기만 함 (끌기는 그대로 화면을 움직임)
  if (!busy) blockAll('tl-outside', { onTap: () => setTimeline(false), pan: true });
  else ui.animating = true;

  const { state } = app;
  const mine = state.units.filter((u) => u.side === human());
  const foes = state.units.filter((u) => u.side !== human());
  // 시너지로 최대 속도가 늘어난 아군이 있으면 그 칸까지 보여줌
  const top = Math.max(maxSpeed(state), ...aliveUnits(state).filter((u) => u.side === human()).map((u) => topTiming(state, u)));
  const speeds = Array.from({ length: top }, (_, i) => top - i); // 왼쪽이 높은 숫자 (먼저 실행)
  const wide = mode === 'wide';
  const tall = mode === 'tall';
  const pad = wide ? 18 : 12;
  const labelW = wide ? 176 : tall ? 58 : 118;
  const w = Math.min(W - safe.l - safe.r - 12, wide ? labelW + top * 60 + pad * 2 : tall ? 620 : 660);
  const cw = (w - pad * 2 - labelW) / top;
  const room = H - safe.t - safe.b - 16;
  const headH = wide ? 62 : tall ? 58 : 54;
  const footH = tall ? 62 : 0;
  const cards = synergyCards();
  const synergies = (sx, sy, sw) => cards.reduce((sum, c) => {
    const tone = c.tone === 'off' ? PAL.muted : PAL.synergy;
    const cwid = chip(c.name, sx, sy + sum + 9, tone);
    return sum + Math.max(19, para(c.text, sx + cwid + 8, sy + sum + 1, sw - cwid - 8, { size: 12, bold: c.tone === 'off' ? 400 : 800, color: c.tone === 'off' ? PAL.muted : PAL.text, lead: 1.35 }) + 3);
  }, 0);
  const synH = cards.length ? measure(() => synergies(0, 0, w - pad * 2 - 8)) + 6 : 0;
  const rowH = Math.min(wide ? 42 : tall ? 50 : 44, (room - headH - footH - synH - 24 - pad) / (mine.length + 1));
  const h = headH + 22 + rowH * (mine.length + 1) + synH + footH + pad;
  const x = W / 2 - w / 2;
  const y = H - safe.b - h - 8;

  ctx.save();
  if (busy) {
    // 75% 크기로 올라온 뒤 100% 로 커짐, 닫을 때는 75% 로 줄며 내려감
    const t = clamp((ui.now - tl.t0) / (tl.anim === 'opening' ? TL_OPEN_MS : TL_CLOSE_MS), 0, 1);
    const rise = tl.anim === 'opening' ? easeOut(clamp(t / 0.55, 0, 1)) : 1 - t * t;
    const k = tl.anim === 'opening' ? mixNum(0.75, 1, easeOut(clamp((t - 0.55) / 0.45, 0, 1))) : mixNum(1, 0.75, t);
    ctx.translate(W / 2, H + (1 - rise) * h * 1.15);
    ctx.scale(k, k);
    ctx.translate(-W / 2, -H);
    ui.locked = true;
  }
  plate(x, y, w, h, { cut: 14, rivets: wide, alpha: 0.98 });
  hit('tl', x, y, w, h);

  // 머리: 제목, 확정 버튼, 닫기
  const ty = y + pad;
  label('행동 시기', x + pad + (wide ? 12 : 4), ty + 13, { size: wide ? 21 : 18, title: true, color: PAL.gold });
  const startW = wide ? 186 : 168;
  const helpW = w - pad * 2 - 56 - (tall ? 0 : startW + 14);
  label(wide ? '좌우로 끌어 정하기 · 왼쪽(높은 숫자)부터 실행 · 같은 숫자는 동시' : '좌우로 끌기 · 왼쪽부터 실행 · 같은 칸은 동시', x + pad + (wide ? 12 : 4), ty + 34, { size: 12, color: PAL.muted, max: helpW });
  button('tl-close', x + w - pad - 46, ty - 2, 46, 42, { iconName: 'down', onTap: () => setTimeline(false) });
  const start = { primary: true, text: confirmLabel(), size: 19, disabled: !planning(), onTap: confirmTurn };
  if (tall) button('tl-start', x + pad, y + h - pad - 52, w - pad * 2, 54, start);
  else button('tl-start', x + w - pad - 54 - startW, ty - 3, startW, 46, { ...start, size: 17 });

  // 시기 숫자
  const gx = x + pad + labelW;
  let gy = y + headH + 8;
  speeds.forEach((sp, i) => {
    const now = state.currentTick === sp;
    label(sp, gx + (i + 0.5) * cw, gy + 8, { size: now ? 18 : 14, title: true, align: 'center', color: now ? PAL.gold : PAL.muted });
  });
  gy += 20;
  const past = (sp) => state.currentTick != null && sp > state.currentTick;

  for (const u of mine) {
    const p = planOf(state, u);
    const alive = u.hp > 0;
    ctx.save();
    if (!alive) ctx.globalAlpha *= 0.35;
    const cy = gy + rowH / 2;
    rowLabel(u, x + pad, cy, labelW, rowH, mode);
    if (alive) hit(`tl-name-${u.id}`, x + pad, gy, labelW, rowH, { cursor: 'pointer', onTap: () => { if (!wide) setTimeline(false); focusUnit(u); } });
    if (alive && p?.action === 'device' && p.skill === 'windup') {
      // 충전 준비 중에는 고를 시기가 없음
      well(gx + 2, gy + 2, cw * top - 4, rowH - 4, { fill: '#2a1a0e', edge: '#b8703a' });
      label('⚡ 충전 준비 중 · 이번 턴은 시기를 정하지 않아요', gx + (cw * top) / 2, cy, { size: 12.5, align: 'center', color: '#ffb67a', max: cw * top - 16 });
    } else {
      const limit = alive ? topTiming(state, u) : 0;
      speeds.forEach((sp, i) => {
        const ok = sp <= limit;
        well(gx + i * cw + 2, gy + 2, cw - 4, rowH - 4, { cut: 5, fill: ok ? (past(sp) ? '#2a231d' : '#453829') : 'rgba(0,0,0,.35)', edge: state.currentTick === sp ? PAL.gold : ok ? '#6b5640' : '#2c241d' });
        // 시너지로 새로 고를 수 있게 된 칸과 막힌 칸
        const base = speedOf(state, u);
        if (ok && sp > base) {
          well(gx + i * cw + 3, gy + 3, cw - 6, rowH - 6, { cut: 5, fill: '#2b3614', edge: PAL.synergy });
          label(`+${sp - base}`, gx + (i + 0.5) * cw, cy, { size: 13, bold: 800, align: 'center', color: PAL.synergy });
        } else if (alive && !ok && sp <= base) icon('close', gx + (i + 0.5) * cw, cy, 14, PAL.warn);
      });
      const at = alive ? speeds.indexOf(actualTiming(state, u)) : -1;
      if (alive && at >= 0) {
        // 누른 자리에서 가장 가까운 칸으로 노브가 따라옴
        const pull = (pt) => {
          if (!canSetTiming(u)) return;
          if (setTiming(app.state, u, speeds[clamp(Math.floor((pt.x - gx) / cw), 0, top - 1)])) app.onChange();
        };
        const can = canSetTiming(u);
        const kx = ease(`knob-${u.id}-${mode}`, gx + at * cw, 110);
        knob(kx + 2, gy + 3, cw - 4, rowH - 6, knobText(u), sideColor(u.side), ui.pressId === `tl-row-${u.id}`, can);
        hit(`tl-row-${u.id}`, gx, gy, cw * top, rowH, can ? { cursor: 'ew-resize', onDown: pull, onDrag: pull } : {});
      }
    }
    ctx.restore();
    gy += rowH;
  }

  // 적은 한 행에 모아서 표시. 전투 전에는 최대 시기 자리에 흐리게
  fillRect(x + pad, gy + 1, w - pad * 2, 1, PAL.brassLo);
  label(tall ? '경비대' : sideName(state, aiSide()), x + pad + 4, gy + rowH / 2, { size: 13, bold: 800, color: '#ffab9c', max: labelW - 8 });
  speeds.forEach((sp, i) => {
    well(gx + i * cw + 2, gy + 4, cw - 4, rowH - 6, { cut: 5, fill: '#33201c', edge: state.currentTick === sp ? PAL.gold : '#56342b' });
    const here = foes.filter((u) => u.hp > 0 && (planVisible(u) ? planOf(state, u)?.timing : speedOf(state, u)) === sp);
    const r = Math.min(11, rowH * 0.3, cw * 0.3);
    const gap = here.length > 1 ? Math.min(r * 2 + 2, (cw - 8 - r * 2) / (here.length - 1)) : 0;
    here.forEach((u, j) => {
      const cx = gx + (i + 0.5) * cw + (j - (here.length - 1) / 2) * gap;
      const cy = gy + rowH / 2 + 1;
      const hidden = !planVisible(u);
      ctx.save();
      if (hidden) ctx.globalAlpha *= 0.62;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, 7);
      ctx.fillStyle = sideColor(u.side);
      ctx.fill();
      ctx.setLineDash(hidden ? [3, 2.5] : []);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      label(stats(state, u).symbol, cx, cy, { size: r * 1.15, title: 'always', align: 'center' });
      ctx.restore();
    });
  });
  if (cards.length) synergies(x + pad + 4, gy + rowH + 6, w - pad * 2 - 8);
  ctx.restore();
  if (busy) ui.locked = false;
}

function rowLabel(u, x, cy, w, rowH, mode) {
  const { ctx } = ui;
  const s = stats(app.state, u);
  const todo = planning() && u.hp > 0 && !isReady(u);
  if (u.id === app.focusId) well(x, cy - rowH / 2 + 2, w - 4, rowH - 4, { fill: '#4a3a29', edge: PAL.brass });
  const r = Math.min(14, rowH * 0.33);
  const cx = mode === 'tall' ? x + w / 2 - 3 : x + r + 5;
  const ty = mode === 'tall' ? cy - 7 : cy;
  ctx.beginPath();
  ctx.arc(cx, ty, r, 0, 7);
  ctx.fillStyle = sideColor(u.side);
  ctx.fill();
  ctx.strokeStyle = todo ? PAL.gold : '#d8c7a6';
  ctx.lineWidth = todo ? 3 : 1.2;
  ctx.stroke();
  label(s.symbol, cx, ty, { size: r * 1.05, title: 'always', align: 'center' });
  if (mode === 'tall') label(s.role ?? '', cx, cy + rowH / 2 - 9, { size: 11, bold: 800, align: 'center', color: PAL.soft, max: w - 6 });
  else {
    const tx = x + r * 2 + 12;
    if (mode === 'short') label(s.role ?? s.name, tx, cy, { size: 13, bold: 800, max: w - r * 2 - 16 });
    else {
      label(s.name, tx, cy - 7, { size: 13.5, bold: 800, max: w - r * 2 - 16 });
      label(s.role ?? '', tx, cy + 9, { size: 11, color: PAL.muted });
    }
  }
}
function knob(x, y, w, h, text, color, held, can) {
  const { ctx } = ui;
  const grow = held ? 2 : 0;
  cutPath(x - grow, y - grow, w + grow * 2, h + grow * 2, 7);
  ctx.fillStyle = color;
  ctx.fill();
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, 'rgba(255,255,255,.35)');
  g.addColorStop(0.5, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(0,0,0,.4)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = held ? PAL.gold : can ? PAL.brassHi : PAL.muted;
  ctx.lineWidth = 2;
  ctx.stroke();
  label(text, x + w / 2, y + h / 2, { size: 13, bold: 800, align: 'center', stroke: 'rgba(0,0,0,.55)', strokeWidth: 3, max: w - 5 });
}

// ---------- 전투 기록 ----------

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

// ---------- 배너와 알림 ----------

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

/** 2단계 기술을 쓰기 직전: 캐릭터와 기술 이름이 지나가는 띠 */
export function drawCutin() {
  const c = app.cutin;
  const u = c && unitById(app.state, c.unitId);
  if (!u) return;
  const t = (ui.now - c.t0) / c.ms;
  if (t >= 1) { app.cutin = null; return; }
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
  portrait(u, x0 + r, cy, r);
  label(s.name, x0 + r * 2 + 18, cy - size * 0.62, { size: size * 0.42, bold: 800, color: PAL.soft });
  label(c.name, x0 + r * 2 + 16, cy + size * 0.2, { ...opts, color: PAL.gold, stroke: PAL.ink, strokeWidth: 6, max: W * 0.62 });
  ctx.restore();
}

// ---------- 메뉴 ----------

function dim(alpha) {
  fillRect(0, 0, ui.W, ui.H, `rgba(8,5,3,${alpha})`);
}

/** ◀ 값 ▶ 고르기. 설명 글까지 그리고 높이를 돌려줌 */
function chooser(id, title, options, value, hint, x, y, w, onPick) {
  const y0 = y;
  const keys = Object.keys(options);
  const at = keys.indexOf(value);
  const go = (d) => () => onPick(keys[(at + d + keys.length) % keys.length]);
  const name = Array.isArray(options[value]) ? options[value][0] : options[value];
  label(title, x + 2, y + 9, { size: 13, bold: 800, color: PAL.brassHi });
  label(`${at + 1}/${keys.length}`, x + w - 2, y + 9, { size: 12, color: PAL.muted, align: 'right' });
  y += 22;
  button(`${id}-prev`, x, y, 46, 46, { iconName: 'left', onTap: go(-1) });
  button(`${id}-next`, x + w - 46, y, 46, 46, { iconName: 'right', onTap: go(1) });
  well(x + 50, y + 1, w - 100, 42, { edge: PAL.brassLo });
  label(name, x + w / 2, y + 22, { size: 16, title: true, align: 'center', max: w - 116 });
  hit(`${id}-mid`, x + 50, y, w - 100, 46, { cursor: 'pointer', onTap: go(1) });
  y += 52;
  return y + para(hint, x + 2, y, w - 4, { size: 12.5, color: PAL.soft }) - y0;
}

export function drawMenu(mode) {
  if (!app.menu) return;
  const { W, H, safe } = ui;
  drawBackdrop();
  const spin = ui.reduced ? 0 : ui.now / 9000;
  if (!ui.reduced) ui.animating = true;
  const R = Math.min(Math.max(W, H) * 0.3, 330);
  bigGear(W * (mode === 'tall' ? 0.95 : 0.07), H * (mode === 'tall' ? 0.09 : 0.86), R, 20, spin, '#8a5d2c', 0.3);
  bigGear(W * (mode === 'tall' ? 0.04 : 0.95), H * (mode === 'tall' ? 0.95 : 0.12), R * 0.8, 16, -spin * 1.25, '#6b4a28', 0.34);
  blockAll('menu');

  const two = mode !== 'tall';
  const w = Math.min(W - safe.l - safe.r - 32, two ? 900 : 460);
  const x = W / 2 - w / 2;
  const colW = two ? (w - 28) / 2 : w;
  const title = (tx, y, tw) => {
    const y0 = y;
    const size = Math.min(tw / 6, mode === 'short' ? 40 : 62);
    label('헥사 택틱스', tx + tw / 2, y + size * 0.6, { size, title: true, align: 'center', color: PAL.gold, stroke: '#3b210a', strokeWidth: 9 });
    y += size * 1.2 + 4;
    return y + para('증기와 톱니의 도시. 놋쇠 까마귀단의 네 사람이 시계탑에 맞선다', tx, y, tw, { size: 14, align: 'center', color: PAL.soft }) - y0;
  };
  const maps = (tx, y, tw) => {
    const y0 = y;
    const mh = mode === 'short' ? 66 : 88;
    if (app.state && !app.state.winner) {
      button('resume', tx, y, tw, 50, { primary: true, text: '계속하기', size: 18, onTap: () => { app.menu = false; app.onChange(); } });
      y += 60;
    }
    for (const m of GAME_DATA.maps) {
      button(`map-${m.id}`, tx, y, tw, mh, { onTap: () => startGame(m.id), draw: (bx, by, bw, bh) => {
        const pw = bh * 1.35;
        drawMiniMap(m, bx + 12, by + 8, pw, bh - 16);
        const lx = bx + pw + 26;
        label(m.name, lx, by + bh * 0.36, { size: 20, title: true, color: PAL.brassHi, max: bw - pw - 36 });
        label(m.description ?? '', lx, by + bh * 0.68, { size: 12.5, color: PAL.soft, max: bw - pw - 36 });
      } });
      y += mh + 10;
    }
    return y - y0;
  };
  const options = (tx, y, tw) => {
    const y0 = y;
    const { turnMode, aimMode } = GAME_DATA.rules;
    const inner = (yy) => {
      let h = chooser('m-turn', '전투 구조', TURN_MODES, turnMode, TURN_MODES[turnMode][1], tx + 16, yy, tw - 32, (v) => setMenuMode('turnMode', v)) + 12;
      h += chooser('m-aim', '지정 방식', AIM_MODES, aimMode, AIM_MODES[aimMode][1], tx + 16, yy + h, tw - 32, (v) => setMenuMode('aimMode', v));
      return h;
    };
    const h = measure(() => inner(0)) + 30;
    plate(tx, y, tw, h, { rivets: false });
    inner(y + 15);
    y += h + 14;
    button('menu-settings', tx, y, tw, 50, { iconName: 'device', text: '캐릭터 설정', size: 16, onTap: openSettings });
    return y + 54 - y0;
  };
  const left = (tx, y, tw) => {
    const h = title(tx, y, tw) + (mode === 'short' ? 12 : 22);
    return h + maps(tx, y + h, tw);
  };
  const all = (tx, y) => {
    if (two) return Math.max(left(tx, y, colW), options(tx + colW + 28, y, colW));
    const h = left(tx, y, colW) + 6;
    return h + options(tx, y + h, colW);
  };
  const room = H - safe.t - safe.b - 20;
  const total = measure(() => all(x, 0));
  const off = Math.max(0, (room - total) / 2);
  scrollArea(`menu-${mode}`, x, safe.t + 10 + off, w, room - off, (tx, ty) => all(tx, ty), { fade: false });
}

// ---------- 결과 ----------

export function drawResult(mode) {
  if (!app.result) return;
  const { W, H } = ui;
  const t = ease('result', 1, 1);
  dim(0.72 * t);
  blockAll('result');
  const [title, sub] = resultText();
  const win = app.state.winner === human();
  const w = Math.min(W - 40, 420);
  const h = mode === 'short' ? 250 : 320;
  const x = W / 2 - w / 2;
  const y = H / 2 - h / 2 + (mode === 'short' ? 14 : 24);
  bigGear(W / 2, y + 6, mode === 'short' ? 66 : 96, 18, ui.reduced ? 0 : ui.now / 5000, win ? PAL.brass : '#6d5a4c');
  if (!ui.reduced) ui.animating = true;
  plate(x, y, w, h);
  label(title, W / 2, y + h * 0.22, { size: 54, title: true, align: 'center', color: win ? PAL.gold : app.state.winner === 'draw' ? PAL.text : PAL.warn, stroke: PAL.ink, strokeWidth: 8 });
  para(sub, x + 24, y + h * 0.4, w - 48, { size: 14.5, align: 'center', color: PAL.soft });
  button('again', x + 24, y + h - 130, w - 48, 54, { primary: true, text: '다시 하기', size: 20, onTap: () => startGame(app.state.mapId) });
  button('to-menu', x + 24, y + h - 68, w - 48, 48, { text: '맵 선택', onTap: openMenu });
}

// ---------- 설정 ----------

export function drawSettings(mode) {
  if (!app.settings) return;
  const { W, H, safe } = ui;
  dim(0.78);
  blockAll('settings');
  const small = mode !== 'wide';
  const w = Math.min(W - safe.l - safe.r - (small ? 8 : 60), 960);
  const top = safe.t + (small ? 4 : 24);
  const h = H - top - safe.b - (small ? 4 : 24);
  const x = safe.l + (W - safe.l - safe.r - w) / 2;
  const pad = small ? 16 : 26;
  const close = () => { app.settings = false; app.onChange(); };
  plate(x, top, w, h, { rivets: !small, alpha: 1 });
  label('캐릭터 설정', x + pad, top + 32, { size: 23, title: true, color: PAL.gold });
  button('set-close', x + w - pad - 44, top + 11, 48, 42, { iconName: 'close', iconSize: 15, onTap: close });
  // 아래 버튼: 좁으면 적용을 한 줄 전체로
  const iw = w - pad * 2;
  const split = mode === 'tall';
  const footH = split ? 112 : 62;
  const fy = top + h - footH - (small ? 6 : 14);
  const third = split ? (iw - 8) / 2 : (iw - 16) / 3;
  button('set-apply', x + pad, fy, split ? iw : third, 52, { primary: true, text: '적용하고 새 게임', size: 17, onTap: applySettings });
  const rest = split ? [x + pad, fy + 58] : [x + pad + third + 8, fy];
  button('set-reset', rest[0], rest[1], third, split ? 46 : 52, { text: '원래 값으로', onTap: () => { resetScroll('settings'); resetSettings(); } });
  button('set-export', rest[0] + third + 8, rest[1], third, split ? 46 : 52, { text: '설정 내보내기', onTap: exportSettings });
  scrollArea('settings', x + pad, top + 62, iw, fy - top - 72, settingsBody);
}

function settingsBody(x, y, w) {
  const { draft } = app;
  const y0 = y;
  const pick = (f) => (v) => { draft[f] = v; app.onChange(); };
  y += para('적용하면 새 게임이 시작되고, 이 브라우저에만 저장돼요. 마음에 드는 값은 "설정 내보내기"로 복사해 Claude에게 붙여 넣으면 게임 파일에 반영해 드려요.', x, y, w, { size: 13, color: PAL.soft }) + 14;

  // 전투 연출: 누르면 바로 적용
  y += battleFx(x, y, w) + 16;
  fillRect(x, y, w, 1, PAL.brassLo);
  y += 14;

  // 규칙: 넓으면 두 칸
  const cols = w > 640 ? 2 : 1;
  const cw = (w - (cols - 1) * 24) / cols;
  const rules = [
    (rx, ry) => chooser('s-turn', '전투 구조', TURN_MODES, draft.turnMode, TURN_MODES[draft.turnMode][1], rx, ry, cw, pick('turnMode')),
    (rx, ry) => chooser('s-aim', '지정 방식', AIM_MODES, draft.aimMode, AIM_MODES[draft.aimMode][1], rx, ry, cw, pick('aimMode')),
    (rx, ry) => chooser('s-watch', '주시자 효과', WATCH_MODE_NAME, draft.watchMode, deviceDesc({ ...watcherDevice(), mode: draft.watchMode }), rx, ry, cw, pick('watchMode')),
    (rx, ry) => chooser('s-rival', '라이벌 관계 (과열 경쟁)', relationOptions('rival'), draft.rival, synergyDesc('rivalry'), rx, ry, cw, pick('rival')),
    (rx, ry) => chooser('s-admire', '동경 관계 (본보기)', relationOptions('admire'), draft.admire, synergyDesc('example'), rx, ry, cw, pick('admire')),
    (rx, ry) => {
      label('적이 장치·충전 사용', rx + 2, ry + 9, { size: 13, bold: 800, color: PAL.brassHi });
      toggle('s-ai', rx, ry + 22, cw, draft.aiSpecials, () => pick('aiSpecials')(!draft.aiSpecials));
      return 74;
    },
  ];
  for (let i = 0; i < rules.length; i += cols) {
    y += Math.max(...rules.slice(i, i + cols).map((r, j) => r(x + j * (cw + 24), y))) + 16;
  }

  // 캐릭터 고르기
  fillRect(x, y, w, 1, PAL.brassLo);
  y += 14;
  const ids = Object.keys(draft.chars);
  const per = Math.max(4, Math.min(ids.length, Math.floor((w + 6) / 84)));
  const tw = (w - (per - 1) * 6) / per;
  ids.forEach((id, i) => {
    const c = GAME_DATA.characters[id];
    const foe = !GAME_DATA.maps.some((m) => m.units.some((u) => u.character === id && u.side === human()));
    button(`pick-${id}`, x + (i % per) * (tw + 6), y + Math.floor(i / per) * 62, tw, 56, {
      cur: app.draftId === id, tone: PAL.edge, onTap: () => { app.draftId = id; app.onChange(); },
      draw: (bx, by, bw, bh) => {
        const { ctx } = ui;
        ctx.beginPath();
        ctx.arc(bx + bw / 2, by + bh * 0.36, 13, 0, 7);
        ctx.fillStyle = sideColor(foe ? aiSide() : human());
        ctx.fill();
        label(c.symbol, bx + bw / 2, by + bh * 0.36, { size: 14, title: 'always', align: 'center' });
        label(c.role ?? c.name, bx + bw / 2, by + bh * 0.8, { size: 11.5, bold: 800, align: 'center', color: PAL.soft, max: bw - 6 });
      },
    });
  });
  y += Math.ceil(ids.length / per) * 62 + 12;
  label(GAME_DATA.characters[app.draftId].name, x + 2, y + 10, { size: 19, title: true, color: PAL.brassHi });
  y += 30;

  // 능력치
  const vals = draft.chars[app.draftId];
  const fields = SETTING_FIELDS.filter(([f]) => vals[f] != null);
  const fc = Math.max(2, Math.floor((w + 14) / 200));
  const fw = (w - (fc - 1) * 14) / fc;
  fields.forEach(([f, name, lo, hi], i) => {
    const fx = x + (i % fc) * (fw + 14);
    const fy = y + Math.floor(i / fc) * 72;
    label(name, fx + 2, fy + 9, { size: 12.5, color: PAL.soft, max: fw });
    button(`${f}-minus`, fx, fy + 20, 46, 44, { iconName: 'minus', iconSize: 16, disabled: vals[f] <= lo, repeat: true, onTap: () => stepDraft(f, -1) });
    button(`${f}-plus`, fx + fw - 46, fy + 20, 46, 44, { iconName: 'plus', iconSize: 16, disabled: vals[f] >= hi, repeat: true, onTap: () => stepDraft(f, 1) });
    well(fx + 50, fy + 21, fw - 100, 40, { edge: PAL.brassLo });
    label(vals[f], fx + fw / 2, fy + 41, { size: 20, title: true, align: 'center', max: fw - 104 });
  });
  return y + Math.ceil(fields.length / fc) * 72 + 4 - y0;
}

function battleFx(x, y, w) {
  const y0 = y;
  label('전투 연출 (바로 적용)', x + 2, y + 10, { size: 19, title: true, color: PAL.brassHi });
  y += 30;
  const cw = (w - 14) / 2;
  const cell = (i, name, draw) => {
    const [cx, cy] = [x + (i % 2) * (cw + 14), y + Math.floor(i / 2) * 78];
    label(name, cx + 2, cy + 9, { size: 13, bold: 800, color: PAL.brassHi, max: cw });
    draw(cx, cy + 22, cw);
  };
  cell(0, '속도', (cx, cy, full) => button('fx-pace', cx, cy, full, 46, { text: `×${fx.speed} ${FX_SPEEDS[fx.speed]}`, size: 16, onTap: nextSpeed }));
  cell(1, '캐릭터 클로즈업', (cx, cy, full) => button('fx-close', cx, cy, full, 46, { text: FX_CLOSEUPS[fx.closeup], size: full < 190 ? 13 : 16, onTap: nextCloseup }));
  cell(2, '흔들림·번쩍임·확대', (cx, cy, full) => toggle('fx-strong', cx, cy, full, fx.strong, () => setFx('strong', !fx.strong)));
  cell(3, '효과음', (cx, cy, full) => toggle('fx-sound', cx, cy, full, fx.sound, () => setFx('sound', !fx.sound)));
  return 150 + y - y0;
}

function toggle(id, x, y, w, on, onTap) {
  button(id, x, y, w, 46, { cur: on, onTap, draw: (bx, by, bw, bh) => {
    label(on ? '켜짐' : '꺼짐', bx + 18, by + bh / 2, { size: 16, title: true, color: on ? PAL.gold : PAL.muted });
    const sx = bx + bw - 68;
    well(sx, by + bh / 2 - 11, 52, 22, { cut: 8, fill: on ? '#7a5526' : '#120e0b', edge: PAL.brassLo });
    const k = ease(id, on ? 1 : 0, 140);
    gearPath(ui.ctx, sx + 12 + 28 * k, by + bh / 2, 13, 10, k * 2, 0.16);
    ui.ctx.fillStyle = on ? PAL.gold : PAL.muted;
    ui.ctx.fill();
  } });
}
