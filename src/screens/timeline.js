// 행동 시기 패널: 행 = 캐릭터, 열 = 속도, 노브를 좌우로 끌어 정함.

import { focusUnit } from '../app/commands.js';
import { confirmTurn } from '../app/flow.js';
import { confirmLabel } from '../app/hud-text.js';
import { roleText } from '../app/names.js';
import { canSetTiming, isReady, planning, planVisible } from '../app/phase.js';
import { aiSide, app, human, sideColor } from '../app/store.js';
import { synergyCards } from '../app/synergy-text.js';
import { knobText } from '../app/unit-text.js';
import { setTimeline, timelineBusy, TL_CLOSE_MS, TL_OPEN_MS } from '../app/windows.js';
import { actualTiming, aliveUnits, maxSpeed, planMoveOf, planOf, setTiming, sideName, speedOf, stats, topTiming, walkSteps } from '../rules/index.js';
import {
  blockAll, button, charMark, chip, clamp, cutPath, detent, ease, easeOut, fillRect, hit, icon, label, measure, mixNum, PAL, para,
  plate, ui, well,
} from '../ui/index.js';

export function drawTimeline(mode) {
  const busy = timelineBusy();
  if (!app.tl.open && !busy) return;
  // 패널 밖을 누르면 닫기만 함 (끌기는 그대로 화면을 움직임)
  if (!busy) blockAll('tl-outside', { onTap: () => setTimeline(false), pan: true });
  else ui.animating = true;

  const { ctx } = ui;
  const box = timelineBox(mode);
  const was = ui.locked;
  ctx.save();
  if (busy) {
    slideIn(box.h);
    ui.locked = true;
  }
  plate(box.x, box.y, box.w, box.h, { cut: 14, rivets: mode === 'wide', alpha: 0.98 });
  hit('tl', box.x, box.y, box.w, box.h);
  drawHead(box);
  drawSpeeds(box);
  let y = box.rowsY;
  for (const u of box.mine) {
    allyRow(box, u, y);
    y += box.rowH;
  }
  foeRow(box, y);
  if (box.cards.length) synergyLines(box.cards, box.x + box.pad + 4, y + box.rowH + 6, box.w - box.pad * 2 - 8);
  ctx.restore();
  ui.locked = was;
}

/**
 * 패널의 크기와 자리. 아래 그리기 함수들이 함께 씀 (box)
 *   speeds: 열의 속도 (왼쪽이 높은 숫자 = 먼저 실행), gx·cw: 열의 시작과 너비, rowsY·rowH: 행의 시작과 높이
 */
function timelineBox(mode) {
  const { W, H, safe } = ui;
  const { state } = app;
  const mine = state.units.filter((u) => u.side === human());
  // 시너지로 최대 속도가 늘어난 아군이 있으면 그 칸까지 보여줌
  const top = Math.max(maxSpeed(state), ...mine.filter((u) => u.hp > 0).map((u) => topTiming(state, u)));
  const wide = mode === 'wide';
  const tall = mode === 'tall';
  const many = !wide && !tall && mine.length >= 6; // 낮은 화면에 행이 많으면 머리와 여백을 줄여 행을 키움
  const pad = wide ? 18 : many ? 6 : 12;
  const labelW = wide ? 176 : tall ? 58 : 118;
  const w = Math.min(W - safe.l - safe.r - 12, wide ? labelW + top * 60 + pad * 2 : tall ? 620 : 660);
  const headH = wide ? 62 : tall ? 58 : many ? 44 : 54;
  const speedH = many ? 20 : 28; // 시기 숫자 줄
  const footH = tall ? 62 : 0;
  const cards = many ? [] : synergyCards(); // 자리가 없으면 시너지는 캐릭터 패널에서만 보여줌
  const synH = cards.length ? measure(() => synergyLines(cards, 0, 0, w - pad * 2 - 8)) + 6 : 0;
  const room = H - safe.t - safe.b - (many ? 6 : 16);
  const rowH = Math.min(wide ? 42 : tall ? 50 : 44, (room - headH - footH - synH - (speedH - 4) - pad) / (mine.length + 1));
  const h = headH + speedH - 6 + rowH * (mine.length + 1) + synH + footH + pad;
  const x = W / 2 - w / 2;
  const y = H - safe.b - h - (many ? 3 : 8);
  return {
    mode, mine, cards, x, y, w, h, pad, labelW, headH, rowH,
    speeds: Array.from({ length: top }, (_, i) => top - i),
    gx: x + pad + labelW, cw: (w - pad * 2 - labelW) / top, speedY: y + headH + (many ? 10 : 16), rowsY: y + headH + speedH,
  };
}

/** 열고 닫는 움직임: 75% 크기로 올라온 뒤 100% 로 커짐, 닫을 때는 75% 로 줄며 내려감 */
function slideIn(h) {
  const { W, H, ctx } = ui;
  const { tl } = app;
  const t = clamp((ui.now - tl.t0) / (tl.anim === 'opening' ? TL_OPEN_MS : TL_CLOSE_MS), 0, 1);
  const rise = tl.anim === 'opening' ? easeOut(clamp(t / 0.55, 0, 1)) : 1 - t * t;
  const k = tl.anim === 'opening' ? mixNum(0.75, 1, easeOut(clamp((t - 0.55) / 0.45, 0, 1))) : mixNum(1, 0.75, t);
  ctx.translate(W / 2, H + (1 - rise) * h * 1.15);
  ctx.scale(k, k);
  ctx.translate(-W / 2, -H);
}

/** 머리: 제목, 확정 버튼, 닫기 */
function drawHead({ mode, x, y, w, h, pad }) {
  const wide = mode === 'wide';
  const tall = mode === 'tall';
  const ty = y + pad;
  label('행동 시기', x + pad + (wide ? 12 : 4), ty + 13, { size: wide ? 21 : 18, title: true, color: PAL.gold });
  const startW = wide ? 186 : 168;
  const helpW = w - pad * 2 - 56 - (tall ? 0 : startW + 14);
  label(wide ? '좌우로 끌어 정하기 · 왼쪽(높은 숫자)부터 실행 · 같은 숫자는 동시' : '좌우로 끌기 · 왼쪽부터 실행 · 같은 칸은 동시', x + pad + (wide ? 12 : 4), ty + 34, { size: 12, color: PAL.muted, max: helpW });
  button('tl-close', x + w - pad - 46, ty - 2, 46, 42, { iconName: 'down', onTap: () => setTimeline(false) });
  const start = { primary: true, text: confirmLabel(), size: 19, disabled: !planning(), onTap: confirmTurn };
  if (tall) button('tl-start', x + pad, y + h - pad - 52, w - pad * 2, 54, start);
  else button('tl-start', x + w - pad - 54 - startW, ty - 3, startW, 46, { ...start, size: 17 });
}

/** 시기 숫자 */
function drawSpeeds({ speeds, gx, cw, speedY }) {
  speeds.forEach((sp, i) => {
    const now = app.state.currentTick === sp;
    label(sp, gx + (i + 0.5) * cw, speedY, { size: now ? 18 : 14, title: true, align: 'center', color: now ? PAL.gold : PAL.muted });
  });
}

/** 아군 한 명의 행. y: 행의 위쪽 */
function allyRow(box, u, y) {
  const { mode, x, pad, labelW, rowH, gx, cw, speeds } = box;
  const { ctx } = ui;
  const { state } = app;
  const alive = u.hp > 0;
  const p = planOf(state, u);
  const cy = y + rowH / 2;
  ctx.save();
  if (!alive) ctx.globalAlpha *= 0.35;
  rowLabel(u, x + pad, cy, labelW, rowH, mode);
  if (alive) hit(`tl-name-${u.id}`, x + pad, y, labelW, rowH, { cursor: 'pointer', onTap: () => { if (mode !== 'wide') setTimeline(false); focusUnit(u); } });
  if (alive && p?.action === 'skill' && p.skill === 'windup') {
    // 충전 준비 중에는 고를 시기가 없음
    const w = cw * speeds.length;
    well(gx + 2, y + 2, w - 4, rowH - 4, { fill: '#2a1a0e', edge: '#b8703a' });
    label('⚡ 충전 준비 중 · 이번 턴은 시기를 정하지 않아요', gx + w / 2, cy, { size: 12.5, align: 'center', color: '#ffb67a', max: w - 16 });
  } else {
    speedCells(box, u, y);
    if (alive) timingKnob(box, u, y);
  }
  ctx.restore();
}

/** 고를 수 있는 칸, 시너지로 새로 고를 수 있게 된 칸과 막힌 칸 */
function speedCells({ rowH, gx, cw, speeds }, u, y) {
  const { state } = app;
  const alive = u.hp > 0;
  const limit = alive ? topTiming(state, u) : 0;
  const base = speedOf(state, u);
  speeds.forEach((sp, i) => {
    const ok = sp <= limit;
    const past = state.currentTick != null && sp > state.currentTick;
    const cx = gx + (i + 0.5) * cw;
    well(gx + i * cw + 2, y + 2, cw - 4, rowH - 4, { cut: 5, fill: ok ? (past ? '#2a231d' : '#453829') : 'rgba(0,0,0,.35)', edge: state.currentTick === sp ? PAL.gold : ok ? '#6b5640' : '#2c241d' });
    if (ok && sp > base) {
      well(gx + i * cw + 3, y + 3, cw - 6, rowH - 6, { cut: 5, fill: '#2b3614', edge: PAL.synergy });
      label(`+${sp - base}`, cx, y + rowH / 2, { size: 13, bold: 800, align: 'center', color: PAL.synergy });
    } else if (alive && !ok && sp <= base) icon('close', cx, y + rowH / 2, 14, PAL.warn);
  });
}

/** 시기를 정하는 노브. 누른 자리에서 가장 가까운 칸으로 따라옴 */
function timingKnob({ mode, rowH, gx, cw, speeds }, u, y) {
  const at = speeds.indexOf(actualTiming(app.state, u));
  if (at < 0) return;
  const id = `tl-row-${u.id}`;
  const can = canSetTiming(u);
  const pull = (pt) => {
    if (!canSetTiming(u)) return;
    if (setTiming(app.state, u, speeds[clamp(Math.floor((pt.x - gx) / cw), 0, speeds.length - 1)])) app.onChange();
  };
  const x = ease(`knob-${u.id}-${mode}`, gx + at * cw, 170, detent);
  // 여러 칸을 걷는 이동은 이어지는 시기에도 1칸씩 움직임
  const p = planOf(app.state, u);
  if (p.action === 'move' && planMoveOf(app.state, u).type === 'walk') {
    for (let i = 1; i < walkSteps(p, speeds[at]); i++) {
      well(x + i * cw + 4, y + 7, cw - 8, rowH - 14, { cut: 5, fill: '#2c3b57', edge: sideColor(u.side) });
      label(`${i + 1}칸`, x + (i + 0.5) * cw, y + rowH / 2, { size: 12, bold: 800, align: 'center', color: '#cfe0ff', max: cw - 10 });
    }
  }
  knob(x + 2, y + 3, cw - 4, rowH - 6, knobText(u), sideColor(u.side), ui.pressId === id, can);
  hit(id, gx, y, cw * speeds.length, rowH, can ? { cursor: 'ew-resize', onDown: pull, onDrag: pull } : {});
}

/** 적은 한 행에 모아서 표시. 전투 전에는 최대 시기 자리에 흐리게 */
function foeRow({ mode, x, w, pad, labelW, rowH, gx, cw, speeds }, y) {
  const { state } = app;
  const foes = aliveUnits(state).filter((u) => u.side !== human());
  fillRect(x + pad, y + 1, w - pad * 2, 1, PAL.brassLo);
  label(mode === 'tall' ? '경비대' : sideName(state, aiSide()), x + pad + 4, y + rowH / 2, { size: 13, bold: 800, color: '#ffab9c', max: labelW - 8 });
  speeds.forEach((sp, i) => {
    well(gx + i * cw + 2, y + 4, cw - 4, rowH - 6, { cut: 5, fill: '#33201c', edge: state.currentTick === sp ? PAL.gold : '#56342b' });
    // 엘리트는 전투 전에 두 번째 행동의 자리에도 표시
    const here = foes.filter((u) => (planVisible(u) ? planOf(state, u)?.timing === sp : speedOf(state, u) === sp || (state.phase === 'plan' && stats(state, u).again === sp)));
    const r = Math.min(11, rowH * 0.3, cw * 0.3);
    const gap = here.length > 1 ? Math.min(r * 2 + 2, (cw - 8 - r * 2) / (here.length - 1)) : 0;
    // 칸이 좁아 겹치면 위아래로 엇갈리게
    const stagger = here.length > 1 && gap < r * 2 ? Math.max(0, Math.min(r * 0.85, rowH / 2 - r - 4)) : 0;
    here.forEach((u, j) => foeMark(u, gx + (i + 0.5) * cw + (j - (here.length - 1) / 2) * gap, y + rowH / 2 + 1 + (j % 2 ? stagger : -stagger), r));
  });
}

function foeMark(u, x, y, size) {
  const { ctx } = ui;
  const r = size * (stats(app.state, u).elite ? 1.25 : 1);
  const hidden = !planVisible(u);
  ctx.save();
  if (hidden) ctx.globalAlpha *= 0.62;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  ctx.fillStyle = sideColor(u.side);
  ctx.fill();
  ctx.setLineDash(hidden ? [3, 2.5] : []);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  charMark(u.character, stats(app.state, u).symbol, x, y, r * 1.15);
  ctx.restore();
}

/** 시너지 설명 줄들. 높이를 돌려줌 */
const synergyLines = (cards, x, y, w) => cards.reduce((sum, c) => {
  const off = c.tone === 'off';
  const nameW = chip(c.name, x, y + sum + 9, off ? PAL.muted : PAL.synergy);
  return sum + Math.max(19, para(c.text, x + nameW + 8, y + sum + 1, w - nameW - 8, { size: 12, bold: off ? 400 : 800, color: off ? PAL.muted : PAL.text, lead: 1.35 }) + 3);
}, 0);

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
  charMark(u.character, s.symbol, cx, ty, r * 1.05);
  if (mode === 'tall') label(app.state.grades ? s.name.split(' ')[0] : s.role ?? '', cx, cy + rowH / 2 - 9, { size: 11, bold: 800, align: 'center', color: PAL.soft, max: w - 6 });
  else {
    const tx = x + r * 2 + 12;
    if (mode === 'short') label(app.state.grades ? s.name.split(' ')[0] : s.role ?? s.name, tx, cy, { size: 13, bold: 800, max: w - r * 2 - 16 });
    else {
      label(s.name, tx, cy - 7, { size: 13.5, bold: 800, max: w - r * 2 - 16 });
      label(roleText(s), tx, cy + 9, { size: 11, color: PAL.muted });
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
