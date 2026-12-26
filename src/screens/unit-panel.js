// 캐릭터 정보와 행동 패널.

import { actionList, actionTitle } from '../app/action-list.js';
import { chooseAction, closeFocus } from '../app/commands.js';
import { look } from '../app/look.js';
import { AIM_NAME } from '../app/names.js';
import { canCommand } from '../app/phase.js';
import { app, sideColor } from '../app/store.js';
import { planLines, skillBlocks, statCells, statusNotes } from '../app/unit-text.js';
import { sideName, stats, unitById } from '../rules/index.js';
import {
  button, chip, clamp, cutPath, ease, hit, icon, label, measure, medallion, mixNum, PAL, para, plate, scrollArea,
  textWidth, ui, well,
} from '../ui/index.js';
import { HUD_H, SLOT_H } from './layout.js';
import { AIM_COLOR } from './parts.js';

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
  medallion(u.character, s.symbol, sideColor(u.side), x + r, y + r, r);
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

export function sheetSize(u) {
  const { W, H, safe } = ui;
  const w = Math.min(W - safe.l - safe.r, 620);
  const act = canCommand(u);
  const chrome = 14 + 60 + 10 + 60 + safe.b;
  const body = measure(() => sheetBody(u, act, false)(0, 0, w - 32));
  return { w, act, h: Math.min(chrome + body, H * (look.style === 'war' ? 0.56 : 0.66)), chrome };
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
