// 행동 시기 패널: 행 = 캐릭터, 열 = 속도, 노브를 좌우로 끌어 정함.

import { focusUnit } from '../app/commands.js';
import { confirmTurn } from '../app/flow.js';
import { confirmLabel } from '../app/hud-text.js';
import { canSetTiming, isReady, planning, planVisible } from '../app/phase.js';
import { aiSide, app, human, sideColor } from '../app/store.js';
import { synergyCards } from '../app/synergy-text.js';
import { knobText } from '../app/unit-text.js';
import { setTimeline, timelineBusy, TL_CLOSE_MS, TL_OPEN_MS } from '../app/windows.js';
import { actualTiming, aliveUnits, maxSpeed, planOf, setTiming, sideName, speedOf, stats, topTiming } from '../rules/index.js';
import {
  blockAll, button, chip, clamp, cutPath, ease, easeOut, fillRect, hit, icon, label, measure, mixNum, PAL, para,
  plate, ui, well,
} from '../ui/index.js';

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
