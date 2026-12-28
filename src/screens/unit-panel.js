// 캐릭터 정보와 행동 패널.

import { actionList, actionTitle } from '../app/action-list.js';
import { chooseAction, closeFocus } from '../app/commands.js';
import { AIM_NAME, roleText } from '../app/names.js';
import { canCommand, waitsOrder } from '../app/phase.js';
import { app, sideColor } from '../app/store.js';
import { planLines, skillBlocks, statCells, statusNotes } from '../app/unit-text.js';
import { sideName, stats, unitById } from '../rules/index.js';
import {
  button, chip, clamp, CURVES, cutPath, drum, ease, hit, icon, label, machine, measure, MECH, medallion, mounted, odometer, PAL, para, plate, rising, scrollArea,
  textWidth, ui, well,
} from '../ui/index.js';
import { HUD_H, SLOT_H } from './layout.js';
import { AIM_COLOR } from './parts.js';

let gaugeOn = true; // 패널이 자리를 잡아 체력 게이지와 능력치 바퀴가 움직이기 시작했는지

function hpGauge(u, x, y, w, h) {
  if (ui.measuring) return;
  const max = stats(app.state, u).hp;
  // 패널이 자리를 잡으면 피스톤이 빈 곳에서 지금 체력까지 올라옴
  const ratio = clamp(ease('hp-gauge', gaugeOn ? u.hp / max : 0, gaugeOn ? 340 : 1, CURVES.rail), 0, 1);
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
  cells.forEach(([name, v, changed], i) => {
    const cx = x + i * (cw + 4);
    well(cx, y, cw, h);
    label(name, cx + cw / 2, y + (h < 40 ? 10 : 12), { size: 11, align: 'center', color: PAL.muted });
    odometer(`stat-${u.id}-${i}`, v, cx + cw / 2, y + h - (h < 40 ? 12 : 14), h < 40 ? 16.5 : 19, { ready: gaugeOn, order: i, size: 17, title: true, color: changed ? PAL.charge : PAL.text, max: cw - 4 });
  });
  return h;
}

function unitHeader(u, x, y, w, r) {
  const s = stats(app.state, u);
  medallion(u.character, s.symbol, sideColor(u.side), x + r, y + r, r);
  const tx = x + r * 2 + 12;
  const tw = w - r * 2 - 12;
  label(s.name, tx, y + r * 0.42, { size: 20, title: true, max: tw });
  const rw = label(roleText(s), tx, y + r * 1.08, { size: 12.5, bold: 800, color: PAL.gold });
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

/** 행동 버튼들. brief: 한 줄 설명만, tight: 휴대폰 가로에서 한 화면에 다 들어오게 낮은 버튼, since: 패널이 자리를 잡은 뒤 지난 시간 (버튼이 차례로 솟아오름) */
function actionButtons(u, x, y, w, { cols, brief, tight, live, since = 1e9 }) {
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
      rising(ui.measuring ? 1e9 : since, i + j, x + j * (cw + gap), y, span, h, () => button(`act-${i + j}`, x + j * (cw + gap), y, span, h, {
        tone, cur: a.cur, disabled: a.disabled,
        onTap: live ? () => chooseAction(a.act, a.watch, a.skill) : undefined,
        draw: (bx, by, bw) => {
          const ix = bx + (brief ? 22 : 26);
          icon(a.icon, ix, by + (brief ? 24 - up * 1.5 : 25), brief ? 24 : 28, tone);
          const tx = bx + (brief ? 41 : 49);
          const tw = bw - (brief ? 48 : 58);
          const aw = a.aim && AIM_NAME[a.aim] ? textWidth(AIM_NAME[a.aim], { size: 10.5, bold: 800 }) + 14 : 0;
          const lw = label(brief ? a.title.replace(/^(이동|공격): /, '') : a.title, tx, by + (brief ? 16 - up : 20), { size: brief ? 15.5 : 18, title: true, color: a.tone === 'none' ? PAL.text : tone, max: tw - aw });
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
      }));
    });
    y += h + gap;
  }
  return y - y0 - gap;
}

/** 세로 화면의 아래 패널 크기와 내용 */
function sheetBody(u, { act, live, detail, since }) {
  return (x, y, w) => {
    const y0 = y;
    y += statRow(u, x, y, w) + 8;
    y += unitNotes(u, x, y, w) + 2;
    if (act && !detail) {
      para(actionTitle(), x, y, w, { size: 14, title: true, color: PAL.muted });
      y += 22;
      y += actionButtons(u, x, y, w, { cols: 2, brief: true, live, since }) + 4;
    } else y += unitDetail(u, x, y + 4, w) + 8;
    return y - y0;
  };
}

export function sheetSize(u) {
  const { W, H, safe } = ui;
  const w = Math.min(W - safe.l - safe.r, 620);
  const act = canCommand(u);
  const chrome = 14 + 60 + 10 + 60 + safe.b;
  const body = measure(() => sheetBody(u, { act, detail: app.detailOpen })(0, 0, w - 32));
  return { w, act, h: Math.min(chrome + body, H * 0.56), chrome };
}

let lastActor = null; // 행동 패널이 들어가는 동안 보여줄 캐릭터의 id

/** 정보 패널은 왼쪽 레일, 행동 패널은 오른쪽 레일(조금 늦게), 세로 화면에서는 아래에서 올라오는 받침 하나 */
export function drawUnitPanels(mode) {
  const open = app.focusId != null;
  const u = unitById(app.state, app.focusId ?? app.lastFocusId);
  if (!u) return;
  if (mode === 'tall') return drawSheet(u, open);
  const act = open && canCommand(u);
  if (act) lastActor = u.id;
  const short = mode === 'short';
  const top = short ? ui.safe.t + 6 : ui.safe.t + HUD_H + 10;
  const frame = { short, top, pad: short ? 13 : 17, room: ui.H - ui.safe.b - top - (short ? 8 : SLOT_H + 4) };
  drawInfoPanel(u, open, act, frame);
  const actor = unitById(app.state, lastActor);
  if (actor) drawActionPanel(actor, act, frame);
}

/** 내용의 높이가 바뀌면 판이 늘고 줄어듦. 나오는 동안에는 바로 맞춤 */
const plateHeight = (id, h, m) => ease(id, h, m.moving ? 1 : 200);

function drawInfoPanel(u, open, act, { short, top, pad, room }) {
  const m = machine('panel-left', open, MECH.rail);
  if (!m.shown) return;
  gaugeOn = !open || m.near > 0;
  const { safe } = ui;
  const w = short ? 220 : 292;
  const x = safe.l + (short ? 4 : 14);
  const info = (v) => (ix, iy, iw) => {
    let y = iy;
    y += unitHeader(v, ix, y, iw, short ? 27 : 34) + 10;
    y += statRow(v, ix, y, iw, short ? 38 : 42) + 8;
    y += unitNotes(v, ix, y, iw) + 4;
    return y + unitDetail(v, ix, y, iw) - iy;
  };
  const h = plateHeight('h-left', Math.min(room, measure(() => info(u)(0, 0, w - pad * 2)) + pad * 2), m);
  mounted(m, MECH.rail, 'left', { x, y: top, w, h }, () => {
    plate(x, top, w, h, { cut: 12, rivets: !short });
    hit('panel-left', x, top, w, h);
    const inner = { x: x + 7, y: top + 7, w: w - 14, h: h - 14 };
    drum('panel-left', u.id, inner, (id) => {
      const v = unitById(app.state, id);
      if (v) scrollArea(`info-${id}`, x + pad, top + pad, w - pad * 2, h - pad * 2, info(v));
    });
    // 행동을 고를 수 없는 캐릭터(적, 전투 중)는 정보만 있으므로 여기에 닫기
    if (open && !act) button('close-focus', x + w + 6, top + 4, 46, 44, { iconName: 'close', iconSize: 14, onTap: closeFocus });
  }, { shield: 'panel-left' });
}

function drawActionPanel(u, open, { short, top, pad, room }) {
  const m = machine('panel-right', open, MECH.railLate);
  if (!m.shown) return;
  const { W, safe } = ui;
  const w = short ? 246 : 316;
  const x = W - safe.r - w - (short ? 4 : 14);
  const iw = w - pad * 2;
  const list = (v) => (ax, ay, aw) => actionButtons(v, ax, ay, aw, { cols: 1, brief: short, tight: short, live: open, since: m.since });
  const h = plateHeight('h-right', Math.min(room, measure(() => list(u)(0, 0, iw)) + pad * 2 + 34), m);
  mounted(m, MECH.railLate, 'right', { x, y: top, w, h }, () => {
    plate(x, top, w, h, { cut: 12, rivets: !short });
    hit('panel-right', x, top, w, h);
    label(actionTitle(), x + pad + 2, top + pad + 10, { size: 16, title: true, color: PAL.muted, max: iw - 50 });
    button('close-focus', x + w - pad - 40, top + pad - 7, 42, 36, { iconName: 'close', iconSize: 13, onTap: closeFocus });
    drum('panel-right', u.id, { x: x + 7, y: top + pad + 30, w: w - 14, h: h - pad - 37 }, (id) => {
      const v = unitById(app.state, id);
      if (v) scrollArea(`act-${id}`, x + pad, top + pad + 34, iw, h - pad * 2 - 34, list(v));
    });
  }, { shield: 'panel-right' });
}

function drawSheet(u, open) {
  const m = machine('sheet', open, MECH.sheet);
  if (!m.shown) return;
  gaugeOn = !open || m.near > 0;
  const { W, H, safe } = ui;
  const size = sheetSize(u);
  const { w, act, chrome } = size;
  const h = plateHeight('h-sheet', size.h, m);
  const x = W / 2 - w / 2;
  const y = H - h;
  mounted(m, MECH.sheet, 'down', { x, y, w, h }, () => {
    plate(x, y, w, h + 20, { cut: 14, rivets: false });
    hit('sheet', x, y, w, h);
    drum('sheet-head', u.id, { x: x + 8, y: y + 8, w: w - 16, h: 70 }, (id) => {
      const v = unitById(app.state, id);
      if (v) unitHeader(v, x + 16, y + 14, w - 32, 30);
    });
    drum('sheet-body', `${u.id}|${app.detailOpen}`, { x: x + 8, y: y + 82, w: w - 16, h: h - chrome + 4 }, (k) => {
      const [id, detail] = k.split('|');
      const v = unitById(app.state, Number(id));
      if (v) scrollArea(`sheet-${k}`, x + 16, y + 84, w - 32, h - chrome, sheetBody(v, { act: v === u ? act : canCommand(v), live: open, detail: detail === 'true', since: m.since }));
    });
    const by = y + h - safe.b - 54;
    const half = (w - 40) / 2;
    if (act) button('detail', x + 16, by, half, 46, { text: app.detailOpen ? '행동 고르기' : '자세히 보기', onTap: () => { app.detailOpen = !app.detailOpen; app.onChange(); } });
    button('close-focus', act ? x + 24 + half : x + 16, by, act ? half : w - 32, 46, { iconName: 'close', iconSize: 12, text: waitsOrder(u.id) ? '전장 보기' : '닫기', onTap: closeFocus });
  }, { px: W / 2, py: H, shield: 'sheet' });
}
