// 전장 그리기: 타일, 캐릭터 말, 계획 표시, 타격 효과. 세로 화면에서는 맵을 왼쪽으로 90도 돌려
// 아군이 아래, 적이 위에 오게 합니다 (글자는 똑바로).

import { GAME_DATA } from '../data/index.js';
import {
  aliveUnits, unitById, stats, planOf, deviceOf, isSurveil, zoneOf, isMarked, chargeOf,
  planDeviceOf, pushDest, skillOf, planAim, planLine, aimCell, stageOf, inBounds, attackOf, moveOf, keepsZone,
} from './game.js';
import { hexCenter, hexNeighbors, hexDistance } from './hex.js';
import { ui, PAL, label, gearPath, icon, glow, cutPath, textWidth, easeOut, clamp } from './ui.js';
import {
  app, human, sideColor, planning, responding, bonusOf, windupVisible, planVisible, isReady,
  targetTiles, rangeTiles, isWatchDev, WATCH_ACT_NAME, whenText, synergyCards, relationsOf,
} from './app.js';

const HEX = 34; // 맵 좌표에서 헥스 반지름
const FOCUS_ZOOM = 1.5;
const ROLL = Math.PI / 2;

const view = { k: 1, x: 0, y: 0, turned: false, ready: false };
const tokens = new Map(); // 캐릭터별 화면에 보이는 위치와 투명도 (실제 위치로 부드럽게 따라감)
let effects = [];

export function resetBoard() {
  view.ready = false;
  tokens.clear();
  effects = [];
}

const mapSize = () => {
  const { state } = app;
  return { w: Math.sqrt(3) * HEX * (state.width + 0.5), h: HEX * 1.5 * (state.height - 1) + HEX * 2 };
};
/** 맵 좌표 → (돌린) 맵 좌표 */
const turn = (cx, cy) => (view.turned ? { x: cy, y: mapSize().w - cx } : { x: cx, y: cy });
const toScreen = (cx, cy) => {
  const p = turn(cx, cy);
  return { x: p.x * view.k + view.x, y: p.y * view.k + view.y };
};
const cellAt = (x, y) => {
  const { cx, cy } = hexCenter(x, y, HEX);
  return toScreen(cx, cy);
};
const px = (v) => v * view.k;

/**
 * 전장이 놓일 자리(rect)와 확대했을 때의 가운데(focus)에 맞춰 시점을 정한다.
 * 손으로 끄는 중(held)이거나 화면 크기가 바뀐 직후에는 바로, 나머지는 부드럽게 움직임
 */
export function updateView(rect, focus, turned, held, dt) {
  const { state } = app;
  if (view.turned !== turned) { view.turned = turned; view.ready = false; }
  const m = mapSize();
  const [mw, mh] = turned ? [m.h, m.w] : [m.w, m.h];
  const fit = Math.min(rect.w / mw, rect.h / mh, 2);
  const goal = { k: fit };
  const u = app.focusId == null ? null : unitById(state, app.focusId);
  if (u) {
    goal.k = Math.max(fit, 0.75) * FOCUS_ZOOM;
    const { cx, cy } = hexCenter(u.x, u.y, HEX);
    const c = turn(cx, cy);
    goal.x = focus.x - c.x * goal.k + app.zoomPan.x;
    goal.y = focus.y - c.y * goal.k + app.zoomPan.y;
  } else {
    goal.x = rect.x + (rect.w - mw * fit) / 2 + app.pan.x;
    goal.y = rect.y + (rect.h - mh * fit) / 2 + app.pan.y;
  }
  const near = Math.abs(goal.x - view.x) + Math.abs(goal.y - view.y) + Math.abs(goal.k - view.k) * 400 < 0.6;
  if (!view.ready || held || ui.reduced || near) Object.assign(view, goal, { ready: true });
  else {
    const t = 1 - Math.exp(-dt / 85);
    for (const f of ['k', 'x', 'y']) view[f] += (goal[f] - view[f]) * t;
    ui.animating = true;
  }
  for (const v of state.units) {
    const at = hexCenter(v.x, v.y, HEX);
    const shown = v.hp > 0 ? 1 : 0;
    let tk = tokens.get(v.id);
    if (!tk) tokens.set(v.id, tk = { cx: at.cx, cy: at.cy, a: shown });
    const t = ui.reduced ? 1 : 1 - Math.exp(-dt / 110);
    tk.cx += (at.cx - tk.cx) * t;
    tk.cy += (at.cy - tk.cy) * t;
    tk.a += (shown - tk.a) * t;
    if (Math.hypot(at.cx - tk.cx, at.cy - tk.cy) + Math.abs(shown - tk.a) < 0.02) Object.assign(tk, { cx: at.cx, cy: at.cy, a: shown });
    else ui.animating = true;
  }
}

/** 화면 위치에 있는 칸 (맵 밖이면 null) */
export function tileAt(p) {
  let best = null;
  for (let y = 0; y < app.state.height; y++) {
    for (let x = 0; x < app.state.width; x++) {
      const c = cellAt(x, y);
      const d = Math.hypot(p.x - c.x, p.y - c.y);
      if (d <= px(HEX) && (!best || d < best.d)) best = { x, y, d };
    }
  }
  return best;
}
/** 칸의 화면 위치 (자동 시험용) */
export const tilePoint = (x, y) => cellAt(x, y);

// ---------- 그리기 ----------

function hexPath(c, size) {
  const { ctx } = ui;
  const r = px(size);
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - (view.turned ? 0 : 30));
    ctx.lineTo(c.x + r * Math.cos(a), c.y + r * Math.sin(a));
  }
  ctx.closePath();
}
function hexMark(x, y, inset, { fill, stroke, width = 2, dash = [], alpha = 1 }) {
  const { ctx } = ui;
  hexPath(cellAt(x, y), HEX - inset);
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(1, px(width));
    ctx.setLineDash(dash.map(px));
    ctx.stroke();
  }
  ctx.restore();
}
function wire(a, b, color, width, dash = []) {
  const { ctx } = ui;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = px(width);
  ctx.lineCap = 'round';
  ctx.setLineDash(dash.map(px));
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.restore();
}
function ring(c, r, color, dash = [5, 4]) {
  const { ctx } = ui;
  ctx.save();
  ctx.beginPath();
  ctx.arc(c.x, c.y, px(r), 0, 7);
  ctx.fillStyle = `${color}33`;
  ctx.fill();
  ctx.setLineDash(dash.map(px));
  ctx.strokeStyle = color;
  ctx.lineWidth = px(2.5);
  ctx.stroke();
  ctx.restore();
}
// 이름표는 말에 가리지 않게 모아 두었다가 맨 위에 그린다. 겹치면 위로 밀어 올림
let tags = [];
const tag = (str, c, dy, color) => tags.push({ str, x: c.x, y: c.y + px(HEX * dy), color });
function drawTags() {
  const size = clamp(px(11.5), 11, 18);
  const placed = [];
  for (const t of tags) {
    const w = textWidth(t.str, { size, bold: 800 });
    const x = clamp(t.x, w / 2 + 6, ui.W - w / 2 - 6);
    let { y } = t;
    for (let i = 0; i < 4; i++) {
      const over = placed.find((o) => Math.abs(o.x - x) < (o.w + w) / 2 + 2 && Math.abs(o.y - y) < size);
      if (!over) break;
      y = over.y - size * 1.05;
    }
    placed.push({ x, y, w });
    label(t.str, x, y, { size, bold: 800, align: 'center', color: t.color, stroke: PAL.ink, strokeWidth: 4 });
  }
  tags = [];
}

const tint = (hex, k) => `rgb(${[1, 3, 5].map((i) => Math.round(clamp(parseInt(hex.slice(i, i + 2), 16) * k, 0, 255))).join(',')})`;

export function drawBoard(hover) {
  const { state } = app;
  const { ctx } = ui;
  // 전장 받침
  for (let y = 0; y < state.height; y++) for (let x = 0; x < state.width; x++) hexMark(x, y, -5, { fill: PAL.brassLo });
  for (let y = 0; y < state.height; y++) for (let x = 0; x < state.width; x++) hexMark(x, y, -3, { fill: '#130f0c' });
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const { color } = GAME_DATA.terrain[state.grid[y][x]];
      const lit = hover && hover.x === x && hover.y === y ? 1.2 : 1;
      hexMark(x, y, 1, { fill: tint(color, 0.62 * lit) });
      hexMark(x, y, 4, { fill: tint(color, 1.02 * lit), stroke: tint(color, 1.3 * lit), width: 0.8 });
    }
  }
  drawPlans();
  for (const u of state.units) drawToken(u);
  drawTags();
  drawEffects(ctx);
}

function drawToken(u) {
  const { state } = app;
  const { ctx } = ui;
  const tk = tokens.get(u.id);
  if (!tk || tk.a <= 0.02) return;
  const c = toScreen(tk.cx, tk.cy);
  const r = px(HEX * 0.7);
  const alive = u.hp > 0;
  const p = planOf(state, u);
  const mine = u.side === human();
  const color = sideColor(u.side);
  ctx.save();
  ctx.globalAlpha *= tk.a;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y + r * 0.82, r * 0.95, r * 0.34, 0, 0, 7);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  // 지금 행동하는 중 / 추가 행동·대응을 고를 수 있음 / 감지됨
  const acting = alive && state.currentTick != null && p?.timing === state.currentTick && planVisible(u);
  const canPick = alive && planning() && !!(state.bonus ?? state.response)?.plans[u.id];
  const seen = alive && ((state.phase === 'plan' && state.revealed.includes(u.id)) || !!state.response?.threats.some((t) => t.enemyId === u.id));
  if (acting || canPick || seen) {
    ctx.beginPath();
    ctx.arc(c.x, c.y, r * 1.16, 0, 7);
    ctx.strokeStyle = seen && !canPick ? PAL.watch : PAL.gold;
    ctx.lineWidth = px(3 + 2 * glow(1000));
    ctx.stroke();
  }
  // 놋쇠 톱니 테두리 + 진영 색 원판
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
  ctx.beginPath();
  ctx.arc(c.x, c.y, r * 0.78, 0, 7);
  ctx.fillStyle = face;
  ctx.fill();
  ctx.stroke();
  label(stats(state, u).symbol, c.x, c.y - r * 0.04, { size: r * 0.86, title: 'always', align: 'center', stroke: 'rgba(0,0,0,.55)', strokeWidth: px(3) });
  // 체력
  const ratio = u.hp / stats(state, u).hp;
  const bw = r * 1.8;
  const bh = Math.max(4, px(6));
  const by = c.y + r * 0.92;
  ctx.fillStyle = PAL.ink;
  ctx.fillRect(c.x - bw / 2 - 1, by - 1, bw + 2, bh + 2);
  ctx.fillStyle = ratio > 0.5 ? PAL.good : ratio > 0.25 ? '#f2c14e' : '#ff5a4d';
  ctx.fillRect(c.x - bw / 2, by, bw * clamp(ratio, 0, 1), bh);

  if (alive && u.shield?.amount > 0) {
    ctx.beginPath();
    ctx.arc(c.x, c.y, r * 1.22, 0, 7);
    ctx.strokeStyle = '#9fe3ff';
    ctx.lineWidth = px(3);
    ctx.stroke();
    label(`+${u.shield.amount}`, c.x + bw / 2 + px(3), by + bh / 2, { size: Math.max(10, px(11)), bold: 800, color: '#9fe3ff', stroke: PAL.ink, strokeWidth: 3 });
  }
  if (alive) {
    const badge = (dx, dy, fill, draw, size = 0.36) => {
      const b = { x: c.x + r * dx, y: c.y + r * dy };
      ctx.beginPath();
      ctx.arc(b.x, b.y, r * size, 0, 7);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = PAL.ink;
      ctx.lineWidth = Math.max(1, px(1.5));
      ctx.stroke();
      draw(b);
    };
    const stage = stageOf(state, u);
    if (planning() && mine && isReady(u)) badge(0.8, -0.78, PAL.gold, (b) => icon('check', b.x, b.y, r * 0.5, PAL.ink, 0.2));
    if (isMarked(state, u) || state.revealed.includes(u.id)) badge(-0.8, -0.78, PAL.watch, (b) => icon('watch', b.x, b.y, r * 0.52, '#1c0f2e', 0.13));
    if (stage || u.windup || (p?.skill === 'windup' && p.action === 'device' && planVisible(u))) {
      badge(0.86, 0.5, '#ff9d4d', (b) => {
        icon('charge', b.x - (stage ? r * 0.13 : 0), b.y, r * 0.44, '#2b1200', 0.04);
        if (stage) label(stage, b.x + r * 0.17, b.y, { size: r * 0.42, bold: 800, align: 'center', color: '#2b1200' });
      }, stage ? 0.42 : 0.36);
    }
    if (u.stunned) {
      const fs = Math.max(10, px(11));
      const w = textWidth('기절', { size: fs, bold: 800 }) + fs;
      cutPath(c.x - w / 2, c.y - r * 1.5, w, fs * 1.5, 3);
      ctx.fillStyle = '#f2e14e';
      ctx.fill();
      ctx.stroke();
      label('기절', c.x, c.y - r * 1.5 + fs * 0.75, { size: fs, bold: 800, align: 'center', color: '#000' });
    }
  }
  ctx.restore();
}

/** 이동·범위·구역·계획 표시 */
function drawPlans() {
  const { state, targeting } = app;
  for (const b of state.barriers ?? []) {
    hexMark(b.x, b.y, 3, { fill: 'rgba(230,236,240,.5)', stroke: '#f4f7fa', dash: [4, 3] });
    tag('장막', cellAt(b.x, b.y), 0.62, '#f4f7fa');
  }
  // 감시 구역 (턴이 지나도 유지)
  for (const z of state.zones) {
    const p = planOf(state, unitById(state, z.watcherId));
    const ending = p && !['none', 'charge'].includes(p.action) && !keepsZone(state, unitById(state, z.watcherId), p) && (state.currentTick == null || p.timing < state.currentTick);
    drawZone(z, z.radius, true, ending && z.side === human() ? `◉ 감시 ~${whenText(unitById(state, z.watcherId), p) + 1}까지` : `◉ 감시 중${z.aura === 'noCharge' && state.turnMode === 'stage' ? ' · 충전 불가' : ''}${z.exposes ? ' · 노출' : ''}`);
  }
  // 충전의 목표 칸 (준비 중이거나 충전을 끝낸 캐릭터. 발사 계획은 아래에서 따로 그림)
  for (const u of aliveUnits(state)) {
    if (!windupVisible(u)) continue;
    const p = planOf(state, u);
    if (p?.action === 'device' && p.skill === 'windup') drawWindup(p.target, '⚡ 준비 · 턴 끝');
    else if (u.windup && !(p?.action === 'device' && p.skill === 'fire' && planVisible(u))) drawWindup(u.windup, '⚡ 목표 칸');
  }
  if (targeting) {
    for (const c of rangeTiles()) hexMark(c.x, c.y, 4, { fill: 'rgba(255,255,255,.07)', stroke: 'rgba(255,255,255,.4)', width: 1, dash: [3, 4] });
    const col = PAL[targeting.action];
    const a = 0.6 + 0.4 * glow(2400);
    for (const k of targetTiles()) {
      const [x, y] = k.split(',').map(Number);
      hexMark(x, y, 4, { fill: `${col}66`, stroke: col, width: 2.4, alpha: a });
    }
  }
  const hi = targeting ? targeting.unitId : app.focusId;
  if (hi != null) hexMark(unitById(state, hi).x, unitById(state, hi).y, 2, { stroke: PAL.gold, width: 3.5 });

  // 계획 (내 캐릭터는 항상, 적은 보여도 될 때만). 이미 실행된 행동은 숨김
  const shown = aliveUnits(state).flatMap((u) => {
    const res = state.response?.plans[u.id];
    if (res && res.action !== 'none') return [[u, res]]; // 대응을 고르면 원래 행동은 하지 않음
    const bonus = bonusOf(u);
    return bonus ? [...(bonus.breaks ? [] : [[u, planOf(state, u)]]), [u, bonus]] : [[u, planOf(state, u)]];
  });
  for (const [u, p] of shown) {
    if (!p || !planVisible(u)) continue;
    // 대응을 고르는 동안에는 지금 시기의 행동이 아직 실행 전
    if (!p.response && state.currentTick != null && (p.timing > state.currentTick || (p.timing === state.currentTick && !responding()))) continue;
    drawPlan(u, p);
  }
  drawSynergies();
  // 전투 중 켜져 있는 예측 (주시자의 시기가 지난 뒤에도 턴 끝까지 유지)
  for (const w of state.watches ?? []) {
    const u = unitById(state, w.watcherId);
    if (u) drawWatch(u, { target: { x: w.x, y: w.y }, timing: w.timing, watchAct: w.act, allyId: w.allyId }, true);
  }
}

/** 시너지가 걸린 캐릭터, 고른 캐릭터의 관계 */
function drawSynergies() {
  const { state } = app;
  if (state.winner) return;
  for (const c of synergyCards()) {
    for (const u of c.lit) {
      if (u.hp <= 0) continue;
      hexMark(u.x, u.y, 1, { stroke: PAL.synergy, width: 3, dash: c.tone === 'on' ? [] : [6, 4] });
      tag(`✦ ${c.name}${c.tone === 'on' ? '' : '?'}`, cellAt(u.x, u.y), 1.12, PAL.synergy);
    }
  }
  const u = app.focusId == null ? null : unitById(state, app.focusId);
  if (!u) return;
  for (const r of relationsOf(u)) {
    const to = cellAt(r.other.x, r.other.y);
    wire(cellAt(u.x, u.y), to, PAL.synergy, 3, [2, 6]);
    tag(r.text, to, 1.12, PAL.synergy);
  }
}

function drawPlan(u, p) {
  const { state } = app;
  const when = p.bonus ? '추가' : p.response ? '대응' : whenText(u, p);
  const from = cellAt(u.x, u.y);
  if (p.action === 'move' && p.path.length) {
    const color = u.side === human() ? '#6ea8ff' : '#ff7a6b';
    let prev = from;
    for (const s of p.path) {
      const next = cellAt(s.x, s.y);
      wire(prev, next, color, 5);
      prev = next;
    }
    if (p.boost) {
      const def = moveOf(state, u, true);
      const end = p.path.at(-1);
      if (def.impact || def.landDelay || def.landHeal) drawAround(end, 1, def.landHeal ? PAL.good : PAL.charge);
      tag(`⚡ ${def.name}`, prev, -0.95, PAL.charge);
    }
    ring(prev, HEX * 0.45, color);
    label(when, prev.x, prev.y, { size: Math.max(12, px(15)), bold: 800, align: 'center', stroke: PAL.ink });
    return;
  }
  if (p.action === 'charge') return tag(`⚡ 충전 · ${when}`, from, -0.95, PAL.charge);
  if (!['attack', 'device'].includes(p.action)) return;
  if (p.skill === 'windup') return; // 목표 칸 표시에서 그림
  if (p.action === 'device' && isWatchDev(deviceOf(state, u)) && !p.skill) return drawWatch(u, p);

  const aim = planAim(state, u, p);
  // 지금 위치 기준의 목표 칸. 사거리를 벗어나 있으면 계획한 곳에 '사거리 밖'으로 표시
  const now = aimCell(state, u, p);
  const followed = !now && aim === 'unit' ? unitById(state, p.targetId) : null;
  const cell = now ?? followed ?? p.target;
  const lost = now ? '' : ' · 사거리 밖';
  const t = cellAt(cell.x, cell.y);
  const self = cell.x === u.x && cell.y === u.y;
  const attack = p.action === 'attack';
  const dev = attack ? attackOf(state, u) : planDeviceOf(state, u, p);
  const col = attack ? '#ffae2b' : p.skill === 'fire' ? PAL.charge : PAL.device;
  if (aim === 'line') for (const n of planLine(state, u, p)) hexMark(n.x, n.y, 8, { stroke: col, width: 1.5, dash: [3, 3] });
  if (!self) wire(from, t, col, 3, attack ? [7, 6] : [3, 6]);
  if (aim !== 'self') hexMark(cell.x, cell.y, 6, { fill: `${col}2e`, stroke: col, width: 3 });
  if (attack && dev.pierce) for (const n of planLine(state, u, p)) hexMark(n.x, n.y, 6, { fill: `${col}2e`, stroke: col, width: 2 });
  const spread = aim === 'self' ? 1 : dev.splashRadius ?? (dev.splash || dev.kind === 'blast' ? 1 : 0);
  if (spread) drawAround(cell, spread, col);
  if (attack) {
    const ch = p.bonus ? 0 : chargeOf(state, u);
    return tag(`${dev.form ? `⚡ ${dev.name}` : '공격'} · ${when}${ch ? ` ⚡${ch}` : ''}${lost}`, t, -0.95, '#ffd48a');
  }
  const to = dev.kind === 'push' && !self && pushDest(state, u, cell);
  if (to) {
    const d = cellAt(to.x, to.y);
    wire(t, d, col, 5);
    ring(d, HEX * 0.35, col, [4, 3]);
  }
  tag(`${dev.form ? `⚡ ${dev.name}` : { fire: '⚡ 발사', push: '밀치기' }[p.skill] ?? dev.name} · ${when}${lost}`, t, self ? 1.05 : -0.95, col);
}

/** 가운데 칸에서 radius 칸 안까지 퍼지는 효과의 범위 */
function drawAround(center, radius, col) {
  for (let y = 0; y < app.state.height; y++) {
    for (let x = 0; x < app.state.width; x++) {
      const d = hexDistance(center, { x, y });
      if (d >= 1 && d <= radius) hexMark(x, y, 8, { fill: `${col}1c`, stroke: `${col}99`, width: 1.5, dash: [3, 3] });
    }
  }
}

/** 충전의 목표 칸과 주변 6칸 */
function drawWindup(target, text) {
  for (const n of hexNeighbors(target.x, target.y)) if (inBounds(app.state, n.x, n.y)) hexMark(n.x, n.y, 8, { fill: '#ff9d4d1f', stroke: '#ff9d4dbb', width: 1.5, dash: [4, 3] });
  hexMark(target.x, target.y, 5, { fill: '#ff9d4d44', stroke: '#ff9d4d', width: 3 });
  tag(text, cellAt(target.x, target.y), -0.95, PAL.charge);
}

function drawZone(center, radius, armed, text) {
  const { state } = app;
  const a = armed ? 0.7 + 0.3 * (state.phase === 'execute' ? glow(1400) : 1) : 1;
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      if (hexDistance(center, { x, y }) <= radius) hexMark(x, y, 5, { fill: armed ? '#c99cff48' : '#c99cff28', stroke: PAL.watch, width: 1.5, dash: armed ? [] : [5, 3], alpha: a });
    }
  }
  tag(text, cellAt(center.x, center.y), -0.95, PAL.watch);
}

/** 주시자의 예측 계획 표시: 구역형은 구역, 표적형은 지킬 아군, 시기형은 시기 */
function drawWatch(u, p, armed = false) {
  const { state } = app;
  const dev = armed ? deviceOf(state, u) : skillOf(state, u);
  if (isSurveil(dev)) return drawZone(p.target, dev.radius ?? 1, false, p.bonus ? '◉ 감시 · 추가' : p.response ? '◉ 감시 · 대응' : `◉ 감시 ${whenText(u, p)}부터`);
  if (dev.mode === 'zone') return drawZone(p.target, dev.radius ?? 1, armed, `◉ ${WATCH_ACT_NAME[p.watchAct]} · ${whenText(u, p)}~`);
  if (dev.mode === 'target') {
    const ally = unitById(state, p.allyId);
    if (!ally || ally.hp <= 0) return;
    hexMark(ally.x, ally.y, 3, { fill: '#c99cff33', stroke: PAL.watch, width: 2, dash: armed ? [] : [5, 3] });
    return tag(`◉ 엄호 · ${whenText(u, p)}~`, cellAt(ally.x, ally.y), -0.95, PAL.watch);
  }
  tag(`◉ 시기 ${whenText(u, p)} 주시`, cellAt(u.x, u.y), 1.2, PAL.watch);
}

// ---------- 타격 효과 ----------

/** 이번 시기의 공격·장치 결과를 효과로 바꾼다. */
export function addEffects() {
  const { state } = app;
  const t0 = performance.now();
  const pop = (x, y, kind, text) => {
    const lane = effects.filter((e) => e.t0 === t0 && e.text && e.x === x && e.y === y).length; // 같은 칸이면 위로 쌓음
    effects.push({ t0, ms: 1150, kind, text, x, y, lane });
  };
  const strike = (a, x, y, color) => effects.push({ t0, ms: 600, kind: 'strike', color, from: { x: a.x, y: a.y }, x, y });
  for (const e of state.events ?? []) {
    const by = e.attackerId != null && unitById(state, e.attackerId);
    if (e.type === 'hit') {
      const v = unitById(state, e.victimId);
      strike(by, v.x, v.y, '#ffd24d');
      pop(v.x, v.y, 'dmg', `-${e.damage}`);
    } else if (e.type === 'miss') {
      strike(by, e.x, e.y, '#a79a88');
      pop(e.x, e.y, 'miss', '빗나감');
    } else if (e.type === 'device') {
      strike(by, e.x, e.y, PAL.device);
      effects.push({ t0, ms: 800, kind: 'pulse', x: e.x, y: e.y });
    } else if (e.type === 'heal' || e.type === 'status' || e.type === 'synergy') {
      const u = unitById(state, e.unitId);
      if (e.type === 'heal') pop(u.x, u.y, 'heal', `+${e.amount}`);
      else pop(u.x, u.y, e.type, e.text);
    }
  }
}

const POP = {
  dmg: ['#fff', '#b3141a', 25], miss: ['#e6dccb', PAL.ink, 16], heal: ['#8dffb8', '#0b4d2a', 24], status: ['#7ff0dd', '#032a24', 16], synergy: ['#dcff85', '#26330a', 17],
};
function drawEffects(ctx) {
  effects = effects.filter((e) => ui.now - e.t0 < e.ms);
  if (effects.length) ui.animating = true;
  for (const e of effects) {
    const t = clamp((ui.now - e.t0) / e.ms, 0, 1);
    const at = cellAt(e.x, e.y);
    ctx.save();
    if (e.kind === 'strike') {
      ctx.globalAlpha = 1 - t;
      wire(cellAt(e.from.x, e.from.y), at, e.color, 9 - 6 * t);
    } else if (e.kind === 'pulse') {
      ctx.globalAlpha = 1 - t;
      hexPath(at, HEX * (ui.reduced ? 1 : 0.6 + 0.7 * easeOut(t)));
      ctx.strokeStyle = PAL.device;
      ctx.lineWidth = px(5);
      ctx.stroke();
    } else {
      const [color, stroke, size] = POP[e.kind];
      const fs = Math.max(size * 0.8, px(size));
      ctx.globalAlpha = t > 0.6 ? (1 - t) / 0.4 : 1;
      label(e.text, at.x, at.y - px(HEX * 0.6) - e.lane * fs * 1.1 - (ui.reduced ? 0 : px(24) * easeOut(t)), { size: fs, title: 'always', align: 'center', color, stroke, strokeWidth: 5 });
    }
    ctx.restore();
  }
}

/** 메뉴의 맵 미리보기: 칸과 시작 배치 */
export function drawMiniMap(map, x, y, w, h) {
  const { ctx } = ui;
  const cols = map.tiles[0].length;
  const rows = map.tiles.length;
  const r = Math.min(w / (Math.sqrt(3) * (cols + 0.5)), h / (1.5 * (rows - 1) + 2));
  const ox = x + (w - Math.sqrt(3) * (cols + 0.5) * r) / 2;
  const oy = y + (h - (1.5 * (rows - 1) + 2) * r) / 2;
  for (let ty = 0; ty < rows; ty++) {
    for (let tx = 0; tx < cols; tx++) {
      const { cx, cy } = hexCenter(tx, ty, r);
      const u = map.units.find((v) => v.x === tx && v.y === ty);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) ctx.lineTo(ox + cx + r * 0.92 * Math.cos((i * 60 * Math.PI) / 180 - ROLL), oy + cy + r * 0.92 * Math.sin((i * 60 * Math.PI) / 180 - ROLL));
      ctx.closePath();
      ctx.fillStyle = u ? tint(sideColor(u.side), 1.25) : '#3b5a52';
      ctx.fill();
    }
  }
}
