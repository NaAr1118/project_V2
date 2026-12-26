// 전장 그리기: 타일, 캐릭터 말, 계획 표시, 전투 연출 재생. 세로 화면에서는 맵을 왼쪽으로 90도 돌려
// 아군이 아래, 적이 위에 오게 합니다 (글자는 똑바로).

import { GAME_DATA } from '../data/index.js';
import {
  aliveUnits, unitById, stats, planOf, deviceOf, isSurveil, zoneOf, isMarked, chargeOf,
  planDeviceOf, pushDest, skillOf, planAim, planLine, aimCell, stageOf, inBounds, attackOf, moveOf, keepsZone,
} from './game.js';
import { hexCenter, hexNeighbors, hexDistance } from './hex.js';
import { buildScene, isMelee } from './scene.js';
import { playSound } from './sound.js';
import { ui, PAL, label, gearPath, icon, glow, cutPath, textWidth, easeOut, mixNum, clamp } from './ui.js';
import {
  app, human, sideColor, planning, responding, bonusOf, windupVisible, planVisible, isReady,
  targetTiles, rangeTiles, isWatchDev, WATCH_ACT_NAME, whenText, synergyCards, relationsOf, fx, showCutin,
} from './app.js';

const HEX = 34; // 맵 좌표에서 헥스 반지름
const FOCUS_ZOOM = 1.5;
const ROLL = Math.PI / 2;

const view = { k: 1, x: 0, y: 0, turned: false, ready: false };
const tokens = new Map(); // 캐릭터별 화면에 보이는 위치와 투명도 (실제 위치로 부드럽게 따라감)
let effects = [];
// 연출 시계: 배속과 순간 정지·감속이 반영된 시간. 움직임과 효과는 모두 이 시계를 따름
let clock = 0;
let hold = 0; // 남은 순간 정지(ms)
let scene = null; // 재생 중인 연출 { cues, i, t0, length, done, spot, finale }
let shake = null; // { t0, amp }

export function resetBoard() {
  view.ready = false;
  tokens.clear();
  effects = [];
  scene = shake = null;
  hold = 0;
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
  if (scene?.finale) {
    // 승부를 낸 순간: 쓰러진 곳으로 다가감
    goal.k = fit * 1.3;
    const { cx, cy } = hexCenter(scene.finale.x, scene.finale.y, HEX);
    const c = turn(cx, cy);
    goal.x = rect.x + rect.w / 2 - c.x * goal.k;
    goal.y = rect.y + rect.h / 2 - c.y * goal.k;
  } else if (u) {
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
    let tk = tokens.get(v.id);
    if (!tk) tokens.set(v.id, tk = newToken(v));
    if (scene) poseToken(tk);
    else {
      syncToken(tk, v);
      const at = hexCenter(v.x, v.y, HEX);
      const shown = v.hp > 0 ? 1 : 0;
      const t = ui.reduced ? 1 : 1 - Math.exp(-dt / 110);
      tk.cx += (at.cx - tk.cx) * t;
      tk.cy += (at.cy - tk.cy) * t;
      tk.a += (shown - tk.a) * t;
      if (Math.hypot(at.cx - tk.cx, at.cy - tk.cy) + Math.abs(shown - tk.a) < 0.02) Object.assign(tk, { cx: at.cx, cy: at.cy, a: shown });
      else ui.animating = true;
    }
    const lag = ui.reduced ? tk.hp : tk.lag + (tk.hp - tk.lag) * (1 - Math.exp(-dt / 160));
    tk.lag = Math.abs(lag - tk.hp) < 0.05 ? tk.hp : lag;
    if (tk.lag !== tk.hp) ui.animating = true;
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
  ctx.save();
  if (shake) {
    const t = (ui.now - shake.t0) / 280;
    if (t >= 1) shake = null;
    else {
      const a = shake.amp * (1 - t) ** 2;
      ctx.translate(a * Math.sin(ui.now / 11), a * Math.cos(ui.now / 14));
    }
    ui.animating = true;
  }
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
  // 지금 행동하는 캐릭터를 맨 위에
  const front = (u) => (scene?.spot.includes(u.id) ? 1 : 0);
  for (const u of [...state.units].sort((a, b) => front(a) - front(b))) drawToken(u);
  drawTags();
  drawEffects(ctx);
  ctx.restore();
}

function drawToken(u) {
  const { state } = app;
  const { ctx } = ui;
  const tk = tokens.get(u.id);
  if (!tk || tk.a <= 0.02) return;
  const c = toScreen(tk.cx + (tk.ox ?? 0), tk.cy + (tk.oy ?? 0));
  const ground = c.y;
  c.y -= px(tk.lift ?? 0);
  const r = px(HEX * 0.7 * (tk.scale ?? 1));
  const alive = tk.hp > 0;
  const p = planOf(state, u);
  const mine = u.side === human();
  const color = sideColor(u.side);
  ctx.save();
  ctx.globalAlpha *= tk.a;
  ctx.beginPath();
  ctx.ellipse(c.x, ground + r * 0.82, r * 0.95, r * 0.34, 0, 0, 7);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  // 지금 행동하는 중 / 추가 행동·대응을 고를 수 있음 / 감지됨
  const acting = scene ? scene.spot.includes(u.id) : alive && state.currentTick != null && p?.timing === state.currentTick && planVisible(u);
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
  if (tk.flash > 0) {
    ctx.beginPath();
    ctx.arc(c.x, c.y, r * 1.02, 0, 7);
    ctx.fillStyle = `rgba(255,244,224,${(0.85 * tk.flash).toFixed(3)})`;
    ctx.fill();
  }
  // 체력
  const full = stats(state, u).hp;
  const ratio = tk.hp / full;
  const bw = r * 1.8;
  const bh = Math.max(4, px(6));
  const by = c.y + r * 0.92;
  ctx.fillStyle = PAL.ink;
  ctx.fillRect(c.x - bw / 2 - 1, by - 1, bw + 2, bh + 2);
  // 방금 잃은 체력은 밝게 남았다가 줄어듦
  ctx.fillStyle = '#fff1d6';
  ctx.fillRect(c.x - bw / 2, by, bw * clamp(tk.lag / full, 0, 1), bh);
  ctx.fillStyle = ratio > 0.5 ? PAL.good : ratio > 0.25 ? '#f2c14e' : '#ff5a4d';
  ctx.fillRect(c.x - bw / 2, by, bw * clamp(ratio, 0, 1), bh);

  if (alive && tk.shield > 0) {
    ctx.beginPath();
    ctx.arc(c.x, c.y, r * 1.22, 0, 7);
    ctx.strokeStyle = '#9fe3ff';
    ctx.lineWidth = px(3);
    ctx.stroke();
    label(`+${tk.shield}`, c.x + bw / 2 + px(3), by + bh / 2, { size: Math.max(10, px(11)), bold: 800, color: '#9fe3ff', stroke: PAL.ink, strokeWidth: 3 });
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
    const { stage } = tk;
    if (planning() && mine && isReady(u)) badge(0.8, -0.78, PAL.gold, (b) => icon('check', b.x, b.y, r * 0.5, PAL.ink, 0.2));
    if (isMarked(state, u) || state.revealed.includes(u.id)) badge(-0.8, -0.78, PAL.watch, (b) => icon('watch', b.x, b.y, r * 0.52, '#1c0f2e', 0.13));
    if (stage || u.windup || (p?.skill === 'windup' && p.action === 'device' && planVisible(u))) {
      badge(0.86, 0.5, '#ff9d4d', (b) => {
        icon('charge', b.x - (stage ? r * 0.13 : 0), b.y, r * 0.44, '#2b1200', 0.04);
        if (stage) label(stage, b.x + r * 0.17, b.y, { size: r * 0.42, bold: 800, align: 'center', color: '#2b1200' });
      }, stage ? 0.42 : 0.36);
    }
    if (tk.stunned) {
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
    // 전투 중에는 남은 계획을 흐리게만 (지금 벌어지는 일이 먼저 보이게)
    const dimmed = state.currentTick != null && !responding();
    const kept = tags.length;
    ui.ctx.save();
    if (dimmed) ui.ctx.globalAlpha *= 0.32;
    drawPlan(u, p);
    ui.ctx.restore();
    if (dimmed) tags.length = kept;
  }
  if (!scene && (state.phase !== 'execute' || responding())) drawSynergies();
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
  if (attack && dev.pierce && p.dir != null) for (const n of planLine(state, u, p)) hexMark(n.x, n.y, 6, { fill: `${col}2e`, stroke: col, width: 2 });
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

// ---------- 연출 재생 (순서표는 scene.js) ----------

const newToken = (u) => ({ ...hexCenter(u.x, u.y, HEX), a: u.hp > 0 ? 1 : 0, lag: u.hp, ...shownOf(u), moves: [] });
/** 화면에 보이는 값. 연출 중에는 순서표가 바꾸고, 끝나면 실제 값에 맞춤 */
const shownOf = (u) => ({ x: u.x, y: u.y, hp: u.hp, stage: stageOf(app.state, u), shield: u.shield?.amount ?? 0, stunned: !!u.stunned });
const syncToken = (tk, u) => Object.assign(tk, shownOf(u), { ox: 0, oy: 0, lift: 0, scale: 1, flash: 0, moves: [] });

/** 방금 일어난 일(state.events)을 차례로 보여준다. 다 보여주면 done 을 부름 */
export function playEvents(done) {
  const { state } = app;
  const units = {};
  for (const u of state.units) {
    let tk = tokens.get(u.id);
    if (!tk) tokens.set(u.id, tk = newToken(u));
    units[u.id] = { x: tk.x, y: tk.y, hp: tk.hp };
  }
  const plan = buildScene(state.events ?? [], units, { styleOf: (id) => stats(state, unitById(state, id)).strike, finale: !!state.winner, closeup: ui.reduced ? 'off' : fx.closeup });
  scene = { ...plan, i: 0, t0: clock, done, spot: [], finale: null, shot: null, rush: 0 };
  if (plan.length && state.phase !== 'plan') playSound('tick');
}
export const scenePlaying = () => !!scene;
/** 지금 보여줄 클로즈업 { ...순서표의 close, at: 시작부터의 시간 } (없으면 null) */
export const closeShot = () => (scene?.shot && clock < scene.shot.t0 + scene.shot.ms ? { ...scene.shot, at: clock - scene.shot.t0 } : null);
/** 보고 있는 클로즈업을 빨리 넘김 */
export function skipShot() {
  if (closeShot()) Object.assign(scene, { rush: scene.shot.t0 + scene.shot.ms });
}

/** 화면을 그리기 전에 시계를 dt(실제 ms)만큼 돌리고, 그 사이의 일을 차례로 일으킨다 */
export function stepScene(dt) {
  if (scene) ui.animating = true;
  let left = dt * fx.speed;
  while (left > 0) {
    const rushing = !!scene && clock < scene.rush;
    if (rushing) hold = 0;
    if (hold > 0) {
      const used = Math.min(hold, left);
      hold -= used;
      left -= used;
      continue;
    }
    const rate = rushing ? 12 : scene?.finale && !calm() ? 0.5 : 1;
    // 다음 일이 일어나는 때까지만 돌리고 멈춰서 순간 정지를 지킴
    const next = !scene ? Infinity : scene.t0 + (scene.i < scene.cues.length ? scene.cues[scene.i].at : scene.length);
    const run = Math.min(left * rate, Math.max(0, next - clock));
    clock += run;
    left -= run / rate;
    if (!scene || clock < next - 1e-6) break;
    if (scene.i < scene.cues.length) fire(scene.cues[scene.i++]);
    else {
      const { done } = scene;
      for (const u of app.state.units) {
        const tk = tokens.get(u.id);
        if (tk) syncToken(tk, u);
      }
      scene = null;
      done?.();
      if (!scene) hold = 0;
    }
  }
}
/** 흔들림·번쩍임·순간 정지·확대를 쓰지 않음 */
const calm = () => ui.reduced || !fx.strong;

const effect = (ms, kind, rest) => effects.push({ t0: clock, ms, kind, ...rest });
function popText(x, y, kind, text) {
  const lane = effects.filter((e) => e.text && e.x === x && e.y === y && clock - e.t0 < 500).length; // 같은 칸이면 위로 쌓음
  effect(1150, 'pop', { tone: kind, text, x, y, lane });
}

const LAUNCH = { shell: 'shell', spark: 'spark', bolt: 'bolt', shot: 'shot', blast: 'lob', delay: 'lob', heal: 'lob', push: 'swing', swing: 'swing', thrust: 'swing', punch: 'swing', bite: 'swing' };
const TINT = { shell: '#ffb347', spark: '#ff7ad1', bolt: '#7fd8ff', shot: '#ffe9a8', blast: '#ff8a3c', delay: '#b59cff', heal: '#7dffb0', push: PAL.device, landing: '#ffc27a' };
const tintOf = (style) => TINT[style] ?? '#ffe0b0';

function fire(c) {
  const tk = tokens.get(c.unitId);
  if (c.unitId != null && !tk) return;
  const still = ui.reduced;
  const move = (m) => { if (!still) tk.moves.push({ t0: clock, ...m }); };
  switch (c.type) {
    case 'spot': scene.spot = c.ids; break;
    case 'pop':
      popText(tk.x, tk.y, c.kind, c.text);
      if (c.kind === 'synergy') playSound('note');
      break;
    case 'stage': tk.stage = c.stage; break;
    case 'pulse': effect(700, 'ring', { x: c.x, y: c.y, radius: c.radius, color: c.kind === 'watch' ? PAL.watch : PAL.device }); playSound('note'); break;
    case 'glow':
      if (!still) effect(c.ms, 'gather', { unitId: c.unitId, seed: clock });
      playSound('charge');
      break;
    case 'cutin':
      if (calm()) popText(tk.x, tk.y, 'skill', c.name);
      else showCutin(c.unitId, c.name, c.ms / fx.speed);
      playSound('whistle');
      break;
    case 'close': scene.shot = { ...c, t0: clock }; playSound(c.big ? 'whistle' : 'leap'); break;
    case 'path': {
      const end = c.cells.at(-1);
      Object.assign(tk, { x: end.x, y: end.y });
      move({ kind: 'path', ms: c.ms, cells: c.cells, leap: c.leap });
      if (c.leap) playSound('leap');
      else if (!c.slide) playSound('step');
      break;
    }
    case 'act': {
      const melee = isMelee(c.style) || c.style === 'push';
      const [to] = c.to;
      const same = to.x === c.from.x && to.y === c.from.y;
      if (c.self || same) move({ kind: 'spin', ms: c.ms + 180 });
      else move({ kind: melee ? 'lunge' : 'recoil', ms: c.ms, back: 220, ...toward(c.from, to) });
      if (!melee && !c.self && !same) for (const p of c.to) effect(c.ms, 'flight', { style: c.style, from: c.from, x: p.x, y: p.y });
      playSound(LAUNCH[c.style] ?? 'swing');
      break;
    }
    case 'impact': {
      const color = tintOf(c.style);
      if (!still) effect(420, 'burst', { x: c.x, y: c.y, color, n: c.missed ? 5 : 11, seed: clock + c.x * 7 + c.y, small: c.missed });
      if (c.radius > 0) effect(520, 'ring', { x: c.x, y: c.y, radius: c.radius, color, fill: c.style === 'blast' });
      if (c.style === 'blast' || c.style === 'landing') playSound('boom');
      if (calm()) break;
      if (c.stop) hold = c.stop;
      if (c.shake) shake = { t0: ui.now, amp: c.shake };
      break;
    }
    case 'hit':
      tk.hp = Math.max(0, tk.hp - c.damage);
      if (!calm()) tk.flashAt = clock;
      if (c.from.x !== tk.x || c.from.y !== tk.y) move({ kind: 'jolt', ms: 260, ...toward(c.from, tk) });
      popText(tk.x, tk.y, 'dmg', `-${c.damage}`);
      playSound('hit', c.damage);
      break;
    case 'miss': popText(c.x, c.y, 'miss', '빗나감'); playSound('miss'); break;
    case 'heal':
      tk.hp += c.amount;
      popText(tk.x, tk.y, 'heal', `+${c.amount}`);
      if (!still) effect(700, 'mend', { unitId: c.unitId, seed: clock });
      playSound('heal');
      break;
    case 'crash':
      move({ kind: 'bump', ms: 240, ...toward(tk, c) });
      if (!still) effect(420, 'burst', { x: (tk.x + c.x) / 2, y: (tk.y + c.y) / 2, mid: [{ x: tk.x, y: tk.y }, { x: c.x, y: c.y }], color: '#fff3b0', n: 9, seed: clock });
      playSound('clang');
      if (calm()) break;
      hold = Math.max(hold, c.stop);
      shake = { t0: ui.now, amp: c.shake };
      break;
    case 'finale': scene.finale = { x: c.x, y: c.y }; break;
    case 'fall':
      tk.fallAt = clock;
      tk.fallMs = c.ms;
      if (!still) effect(800, 'wreck', { x: tk.x, y: tk.y, color: sideColor(unitById(app.state, c.unitId).side), seed: clock + c.unitId });
      playSound('fall');
      break;
    default:
  }
}
/** 맵 좌표에서 a → b 방향 */
function toward(a, b) {
  const p = hexCenter(a.x, a.y, 1);
  const q = hexCenter(b.x, b.y, 1);
  const d = Math.hypot(q.cx - p.cx, q.cy - p.cy) || 1;
  return { dx: (q.cx - p.cx) / d, dy: (q.cy - p.cy) / d };
}

/** 지금 시각의 위치·기울기를 정한다 */
function poseToken(tk) {
  const at = hexCenter(tk.x, tk.y, HEX);
  Object.assign(tk, { cx: at.cx, cy: at.cy, ox: 0, oy: 0, lift: 0, scale: 1 });
  tk.moves = tk.moves.filter((m) => clock < m.t0 + m.ms + (m.back ?? 0));
  for (const m of tk.moves) {
    const el = clock - m.t0;
    const t = clamp(el / m.ms, 0, 1);
    const push = (d) => { tk.ox += m.dx * d * HEX; tk.oy += m.dy * d * HEX; };
    if (m.kind === 'path') {
      const s = (m.leap ? t : easeInOut(t)) * (m.cells.length - 1);
      const i = Math.min(m.cells.length - 2, Math.floor(s));
      const a = hexCenter(m.cells[i].x, m.cells[i].y, HEX);
      const b = hexCenter(m.cells[i + 1].x, m.cells[i + 1].y, HEX);
      tk.cx = mixNum(a.cx, b.cx, s - i);
      tk.cy = mixNum(a.cy, b.cy, s - i);
      if (m.leap) tk.lift = Math.sin(Math.PI * t) * HEX * 0.9;
      else tk.lift = Math.abs(Math.sin(Math.PI * s)) * HEX * 0.12;
    } else if (m.kind === 'lunge') {
      // 뒤로 물러났다가 달려들고, 때린 뒤 돌아옴
      push(el > m.ms ? 0.62 * (1 - easeOut((el - m.ms) / m.back)) : t < 0.45 ? -0.24 * easeOut(t / 0.45) : mixNum(-0.24, 0.62, ((t - 0.45) / 0.55) ** 2));
    } else if (m.kind === 'recoil') push(-0.26 * (el > m.ms ? 1 - easeOut((el - m.ms) / m.back) : easeOut(t)));
    else if (m.kind === 'spin') tk.scale = 1 + 0.2 * Math.sin(Math.PI * t);
    else if (m.kind === 'jolt') push(0.3 * (1 - t) ** 2 * Math.cos(t * 9));
    else if (m.kind === 'bump') push(0.42 * Math.sin(Math.PI * Math.min(1, t * 1.6)) * (1 - t));
  }
  tk.flash = tk.flashAt == null ? 0 : clamp(1 - (clock - tk.flashAt) / 130, 0, 1);
  if (tk.fallAt != null) {
    const t = clamp((clock - tk.fallAt) / tk.fallMs, 0, 1);
    tk.a = 1 - t;
    tk.scale = 1 - 0.35 * t;
  }
}
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);

// ---------- 효과 그리기 ----------

const POP = {
  dmg: ['#fff', '#b3141a', 27], miss: ['#e6dccb', PAL.ink, 17], heal: ['#8dffb8', '#0b4d2a', 25], status: ['#7ff0dd', '#032a24', 16], synergy: ['#dcff85', '#26330a', 17], skill: ['#ffe2b0', '#5a2a06', 18],
};
/** 씨앗이 같으면 늘 같은 0~1 값 (조각의 방향·크기) */
const rnd = (seed, i) => { const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453; return v - Math.floor(v); };

function drawEffects(ctx) {
  effects = effects.filter((e) => clock - e.t0 < e.ms);
  if (effects.length) ui.animating = true;
  for (const e of effects) {
    const t = clamp((clock - e.t0) / e.ms, 0, 1);
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    DRAW[e.kind](e, t, ctx);
    ctx.restore();
  }
}
const dot = (ctx, x, y, r, color) => { ctx.beginPath(); ctx.arc(x, y, Math.max(0.1, r), 0, 7); ctx.fillStyle = color; ctx.fill(); };
const tokenAt = (id) => { const tk = tokens.get(id); return toScreen(tk.cx, tk.cy); };

const DRAW = {
  pop(e, t, ctx) {
    const at = cellAt(e.x, e.y);
    const [color, stroke, size] = POP[e.tone];
    const big = e.tone === 'dmg' && !ui.reduced ? 1 + 0.55 * (1 - easeOut(clamp(t / 0.14, 0, 1))) : 1; // 숫자가 튀어나옴
    const fs = Math.max(size * 0.8, px(size)) * big;
    ctx.globalAlpha = t > 0.6 ? (1 - t) / 0.4 : 1;
    const w = textWidth(e.text, { size: fs, title: 'always' });
    label(e.text, clamp(at.x, w / 2 + 6, ui.W - w / 2 - 6), at.y - px(HEX * 0.6) - e.lane * Math.max(size * 0.8, px(size)) * 1.1 - (ui.reduced ? 0 : px(24) * easeOut(t)), { size: fs, title: 'always', align: 'center', color, stroke, strokeWidth: 5 });
  },
  flight(e, t, ctx) {
    const a = cellAt(e.from.x, e.from.y);
    const b = cellAt(e.x, e.y);
    const color = tintOf(e.style);
    if (ui.reduced) { ctx.globalAlpha = 1 - t; wire(a, b, color, 6); return; }
    const at = (k, side = 0) => { const n = { x: -(b.y - a.y), y: b.x - a.x }; return { x: mixNum(a.x, b.x, k) + n.x * side, y: mixNum(a.y, b.y, k) + n.y * side }; };
    if (e.style === 'shell') {
      if (t < 0.5) dot(ctx, at(0.2).x, at(0.2).y, px(15 * (1 - t)), 'rgba(255,214,130,.85)'); // 총구의 불빛
      for (let i = -3; i <= 3; i++) {
        const side = i * 0.045;
        wire(at(Math.max(0, t - 0.22), side * t), at(t, side * t), i % 2 ? color : '#fff0c9', 3.4);
      }
    } else if (e.style === 'shot') {
      wire(at(Math.max(0, t * 1.5 - 0.6)), at(Math.min(1, t * 1.5)), color, 4);
      wire(at(Math.max(0, t * 1.5 - 0.25)), at(Math.min(1, t * 1.5)), '#fff', 2);
    } else if (e.style === 'bolt') {
      const reach = Math.min(1, t * 1.7);
      for (const [w, col] of [[7, `${color}66`], [2.6, '#f2fdff']]) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        for (let i = 1; i <= 7; i++) {
          const p = at((i / 7) * reach, i === 7 ? 0 : (rnd(e.t0 + Math.floor(t * 6), i) - 0.5) * 0.15);
          ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = col;
        ctx.lineWidth = px(w);
        ctx.stroke();
      }
    } else {
      // 포물선으로 던지는 것: 폭죽, 장치
      const arc = (k) => { const p = at(k); return { x: p.x, y: p.y - px(HEX * 0.9) * Math.sin(Math.PI * k) }; };
      for (let i = 5; i >= 0; i--) {
        const k = t - i * 0.05;
        if (k < 0) continue;
        const p = arc(k);
        dot(ctx, p.x, p.y, px(i ? 5 - i * 0.6 : 7), i ? `${color}66` : '#fff4dc');
      }
    }
  },
  burst(e, t, ctx) {
    let at = cellAt(e.x, e.y);
    if (e.mid) { const [p, q] = e.mid.map((m) => cellAt(m.x, m.y)); at = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; }
    const k = easeOut(t);
    ctx.globalAlpha = 1 - t * t;
    if (t < 0.4 && !e.small) {
      // 맞는 순간의 별 모양 불꽃
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + e.seed;
        const r = px(HEX) * (i % 2 ? 0.28 : 0.75 + 0.45 * rnd(e.seed, i)) * (1 - t);
        ctx.lineTo(at.x + Math.cos(a) * r, at.y + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = '#fff2cf';
      ctx.fill();
      ctx.strokeStyle = e.color;
      ctx.lineWidth = px(3);
      ctx.stroke();
    }
    for (let i = 0; i < e.n; i++) {
      const a = rnd(e.seed, i) * Math.PI * 2;
      const d = px(HEX) * (0.5 + 0.9 * rnd(e.seed, i + 40)) * k;
      const x = at.x + Math.cos(a) * d;
      const y = at.y + Math.sin(a) * d + px(16) * t * t;
      const len = px(9) * (1 - t);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - Math.cos(a) * len, y - Math.sin(a) * len);
      ctx.strokeStyle = i % 3 ? e.color : '#fff6df';
      ctx.lineWidth = px(3.2);
      ctx.stroke();
    }
  },
  /** 퍼지는 충격의 범위 */
  ring(e, t, ctx) {
    ctx.globalAlpha = 1 - t;
    const size = HEX * (0.6 + e.radius * 1.75);
    const { x, y } = cellAt(e.x, e.y);
    const r = px(size) * (ui.reduced ? 1 : easeOut(t));
    if (e.fill) dot(ctx, x, y, r, `${e.color}55`);
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.1, r), 0, 7);
    ctx.strokeStyle = e.color;
    ctx.lineWidth = px(7 - 4 * t);
    ctx.stroke();
    if (!e.fill || ui.reduced) return;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + e.t0;
      dot(ctx, x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8 - px(14) * t, px(9 + 9 * t), 'rgba(235,226,212,.35)'); // 증기
    }
  },
  /** 기를 모음: 바깥에서 모여드는 불씨 */
  gather(e, t, ctx) {
    const c = tokenAt(e.unitId);
    ctx.globalAlpha = Math.sin(Math.PI * Math.min(1, t + 0.1));
    for (let i = 0; i < 12; i++) {
      const k = (t * 1.4 + rnd(e.seed, i)) % 1;
      const a = (i / 12) * Math.PI * 2 + k;
      const d = px(HEX) * 1.5 * (1 - k);
      dot(ctx, c.x + Math.cos(a) * d, c.y + Math.sin(a) * d, px(1.5 + 2.5 * k), i % 2 ? PAL.charge : '#ffe7b8');
    }
    ctx.beginPath();
    ctx.arc(c.x, c.y, px(HEX * (1.25 - 0.4 * t)), 0, 7);
    ctx.strokeStyle = PAL.charge;
    ctx.lineWidth = px(1.5 + 3 * t);
    ctx.stroke();
  },
  /** 수리: 떠오르는 톱니 */
  mend(e, t, ctx) {
    const c = tokenAt(e.unitId);
    ctx.globalAlpha = 1 - t;
    for (let i = 0; i < 6; i++) {
      const x = c.x + px(HEX) * (rnd(e.seed, i) - 0.5) * 1.5;
      const y = c.y + px(HEX) * (0.5 - (0.6 + rnd(e.seed, i + 9)) * easeOut(t));
      gearPath(ctx, x, y, px(5), 7, t * 4 + i, 0.3);
      ctx.fillStyle = i % 2 ? '#8dffb8' : '#d9ffe6';
      ctx.fill();
    }
  },
  /** 쓰러짐: 흩어지는 톱니와 증기 */
  wreck(e, t, ctx) {
    const c = cellAt(e.x, e.y);
    ctx.globalAlpha = 1 - t * t;
    for (let i = 0; i < 6; i++) dot(ctx, c.x + px(HEX * 0.7) * (rnd(e.seed, i) - 0.5) * (1 + t), c.y - px(HEX) * t * (0.4 + rnd(e.seed, i + 5)), px(7 + 13 * t), `rgba(225,215,200,${(0.4 * (1 - t)).toFixed(3)})`);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + rnd(e.seed, i);
      const d = px(HEX) * (0.7 + 0.8 * rnd(e.seed, i + 20)) * easeOut(t);
      gearPath(ctx, c.x + Math.cos(a) * d, c.y + Math.sin(a) * d * 0.8 - px(26) * t + px(52) * t * t, px(4 + 4 * rnd(e.seed, i + 30)), 8, t * 8 + i, 0.28);
      ctx.fillStyle = i % 3 ? PAL.brass : e.color;
      ctx.fill();
    }
  },
};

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
