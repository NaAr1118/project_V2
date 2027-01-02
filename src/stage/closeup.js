// 클로즈업: 큰 기술을 쓰는 캐릭터를 전장 위의 무대에서 크게 보여줍니다.
// 언제 나오고 얼마나 걸리는지는 scene.js(close), 캐릭터 모습은 figures.js, 시계는 clock.js.
//
// 흐름: 행동하는 캐릭터에게 다가감(이름) → 준비 자세 → 카메라가 물러나며 상대가 보임 → 맞음 + 피해량

import { fx } from '../app/fx.js';
import { app, human, sideColor } from '../app/store.js';
import { stats, unitById } from '../rules/index.js';
import {
  bigGear, blockAll, clamp, easeOut, fillRect, hpColor, label, mixNum, PAL, speck, textWidth, tint, ui,
} from '../ui/index.js';
import { actPose, chestOf, drawFigure, hitSpotOf, hurtPose, strikePose } from './figures.js';
import { closeShot, sinceShot, skipShot } from './player.js';
import { isMelee, PLAIN_TINT, STYLE_TINT } from './styles.js';

const span = (t, from, ms) => clamp((t - from) / ms, 0, 1);
const GATE_MS = 170; // 무쇠 문이 닫히거나 열리는 시간
const smooth = (t) => t * t * (3 - 2 * t);

/**
 * 이 순간의 무대: 크기·카메라·상대의 자리. 아래 그리기 함수들이 함께 씀 (v)
 *   t: 시작부터의 시간, since: 맞은 뒤 지난 시간(맞기 전이면 음수), dir: 보는 방향, bh·cy: 띠의 높이와 가운데
 */
function viewOf(shot, u) {
  const { W, H, safe } = ui;
  const { at: t, actAt, hitAt, ms, cast } = shot;
  const dir = u.side === human() ? 1 : -1;
  const flashy = fx.strong;
  const since = t - hitAt;
  // 전장을 떠나 다른 화면으로 넘어감: 화면 전체
  const bh = H - safe.t;
  const cy = safe.t + bh / 2;
  const size = Math.min(bh * 0.6, W * 0.6); // 키 100 의 길이
  const foes = cast.filter((c) => c.id !== u.id);
  // 보스의 부위가 여럿 맞아도 보스는 하나만 그림
  const figs = foes.map((c) => unitById(app.state, c.id)).filter((w, i, all) => !w.body || all.findIndex((o) => o.body === w.body) === i);
  const gap = Math.min(W * (figs.length > 1 ? 0.28 : 0.25), size * 0.8);
  const ground = cy + Math.min(bh * 0.36, size * 0.85);
  const home = W / 2 - gap * dir;
  // 카메라
  const back = foes.length ? smooth(span(t, actAt - 60, 210)) : 0; // 상대가 보이게 물러남
  const punch = flashy && since >= 0 ? 0.09 * (1 - span(since, 0, 260)) ** 2 : 0;
  const near = home + dir * (gap * 2 + (1 - back) * W * 0.6); // 상대는 물러날 때 화면 밖에서 들어옴
  const rows = foes.map((c, i) => {
    const who = unitById(app.state, c.id);
    const n = figs.length;
    const at = figs.findIndex((f) => f === who || (who.body && f.body === who.body));
    const scale = n > 3 ? 0.6 : n > 1 ? 0.76 : 1;
    const ally = who.side === u.side;
    const shift = n > 1 ? (at / (n - 1) - 0.5) * Math.min(W * 0.42, size * 0.42 * n) : 0;
    return { ...c, unit: who, x: near + shift, lead: figs[at] === who, y: ground + (who.body ? 0 : i % 2 ? -size * 0.07 : size * 0.05), size: size * scale, dead: c.damage >= c.hp && c.damage > 0, dir: ally ? dir : -dir };
  });
  return {
    u, shot, t, since, dir, flashy, bh, cy, size, ground, home, back, rows,
    open: t < GATE_MS ? 0 : 1, // 문이 닫힌 뒤에 무대로 바뀜
    gate: t < GATE_MS ? easeOut(t / GATE_MS) : t < ms - GATE_MS ? 1 - span(t, GATE_MS + 60, GATE_MS) : easeOut(span(t, ms - GATE_MS, GATE_MS)), // 문이 닫힌 정도
    melee: isMelee(shot.style) || shot.style === 'push',
    color: STYLE_TINT[shot.style] ?? PLAIN_TINT,
    blow: span(t, actAt, hitAt - actAt), // 때리는 동작의 진행
    zoom: mixNum(Math.min(2, (bh * 0.9) / size) + 0.08 * span(t, 0, actAt), 1, back) + punch + 0.03 * span(since, 0, 900),
    lookX: mixNum(home + size * 0.07 * dir, W / 2, back),
    lookY: mixNum(ground - chestOf(u.character, size) * 1.12, cy, back),
    jolt: flashy && since >= 0 ? 9 * (1 - span(since, 0, 300)) ** 2 : 0,
    fs: clamp(Math.min(W * 0.062, bh * 0.085), 17, 34), // 글자 크기의 기준
  };
}

export function drawCloseup() {
  const after = sinceShot();
  if (after != null && after < GATE_MS) return drawGate(1 - after / GATE_MS);
  const shot = closeShot();
  const u = shot && unitById(app.state, shot.unitId);
  if (!u) return;
  const { W, H, ctx } = ui;
  const v = viewOf(shot, u);
  blockAll('close-skip', { onTap: skipShot });
  if (!v.open) return drawGate(v.gate);
  fillRect(0, 0, W, H, '#0d0a08');
  ctx.save();
  // 띠 안: 카메라에 맞춰 움직임
  ctx.save();
  bandPath(v);
  ctx.clip();
  drawWall(v);
  ctx.translate(W / 2 + v.jolt * Math.sin(v.t / 9), v.cy + v.jolt * Math.cos(v.t / 12));
  ctx.scale(v.zoom, v.zoom);
  ctx.translate(-v.lookX, -v.lookY);
  drawFloor(v);
  drawFoes(v);
  drawImpact(v, drawActor(v));
  ctx.restore();
  // 테두리와 글
  ctx.save();
  ctx.globalAlpha *= v.open;
  drawTitle(v);
  ctx.globalAlpha *= v.rows.length ? smooth(span(v.back, 0.4, 0.6)) : span(v.t, shot.actAt, 150);
  drawPlates(v);
  drawTotal(v);
  ctx.restore();
  ctx.restore();
  drawGate(v.gate);
}

/** 위아래에서 닫히는 무쇠 문: 전장과 무대 사이를 넘어감 */
function drawGate(k) {
  if (k <= 0.01) return;
  const { W, H, ctx } = ui;
  const h = (H / 2) * k;
  for (const top of [true, false]) {
    const y = top ? h - H / 2 : H - h;
    const g = ctx.createLinearGradient(0, y, 0, y + H / 2);
    g.addColorStop(top ? 0 : 1, '#1b1714');
    g.addColorStop(top ? 1 : 0, '#4a3d32');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, W, H / 2);
    fillRect(0, top ? y + H / 2 - 7 : y, W, 7, PAL.brass);
    for (let x = 24; x < W; x += 48) fillRect(x - 3, top ? y + H / 2 - 22 : y + 15, 6, 6, PAL.brassLo);
  }
}

const SLANT = 0;
/** 비스듬한 띠 모양의 무대 */
function bandPath({ cy, bh, open }) {
  const { W, ctx } = ui;
  const half = (bh / 2) * open;
  ctx.beginPath();
  ctx.moveTo(-4, cy - half + SLANT);
  ctx.lineTo(W + 4, cy - half - SLANT);
  ctx.lineTo(W + 4, cy + half - SLANT);
  ctx.lineTo(-4, cy + half + SLANT);
  ctx.closePath();
}

/** 배경: 진영 색의 기계실과 돌아가는 톱니 */
function drawWall({ u, t, dir, bh, cy }) {
  const { W, ctx } = ui;
  const base = sideColor(u.side);
  const wall = ctx.createLinearGradient(0, cy - bh / 2, 0, cy + bh / 2);
  wall.addColorStop(0, tint(base, 0.16));
  wall.addColorStop(0.72, tint(base, 0.46));
  wall.addColorStop(1, '#0d0a08');
  ctx.fillStyle = wall;
  ctx.fillRect(0, cy - bh, W, bh * 2);
  const drift = (t / 40) * -dir;
  bigGear(W / 2 - dir * W * 0.3 + drift * 0.5, cy - bh * 0.14, bh * 0.4, 18, t / 1600, tint(base, 0.72), 0.5);
  bigGear(W / 2 + dir * W * 0.34 + drift * 0.8, cy + bh * 0.02, bh * 0.28, 14, -t / 1100, tint(base, 0.6), 0.5);
}

/** 바닥과 때리는 순간의 속도선 */
function drawFloor({ t, since, dir, flashy, bh, cy, size, ground, blow }) {
  const { W, ctx } = ui;
  const floor = ctx.createLinearGradient(0, ground - size * 0.1, 0, ground + size * 0.4);
  floor.addColorStop(0, '#4a3826');
  floor.addColorStop(1, '#15100c');
  ctx.fillStyle = floor;
  ctx.fillRect(-W, ground - size * 0.06, W * 3, ui.H);
  ctx.fillStyle = PAL.brassLo;
  ctx.fillRect(-W, ground - size * 0.06, W * 3, 3);
  const rush = blow * (1 - span(since, 60, 260));
  if (rush > 0 && flashy) {
    ctx.fillStyle = `rgba(255,240,210,${(0.32 * rush).toFixed(3)})`;
    for (let i = 0; i < 16; i++) {
      const y = cy - bh * 0.5 + bh * speck(5, i);
      const x = ((speck(9, i) * W * 2 + dir * t * 2.4) % (W * 2) + W * 2) % (W * 2) - W / 2;
      ctx.fillRect(x, y, W * (0.2 + 0.4 * speck(3, i)), 1.5 + 2.5 * speck(7, i));
    }
  }
}

function drawFoes({ t, since, dir, flashy, size, rows }) {
  const struck = (r) => r.damage > 0 || !!r.text;
  for (const r of [...rows].filter((x) => x.lead).sort((a, b) => a.y - b.y)) {
    const parts = r.unit.body ? rows.filter((o) => o.unit.body === r.unit.body) : [r];
    const dead = r.unit.body ? parts.some((o) => o.dead && stats(app.state, o.unit).core) : r.dead; // 보스는 몸통이 부서졌을 때만 쓰러짐
    const k = since < 0 || !parts.some(struck) ? 0 : dead ? easeOut(span(since, 0, 380)) : easeOut(span(since, 0, 70)) * (1 - 0.55 * smooth(span(since, 260, 420)));
    drawFigure(ui.ctx, r.unit.character, {
      x: r.x + dir * size * 0.12 * k, y: r.y, size: r.size, dir: r.dir, pose: hurtPose(k, dead), t: t + r.id * 300,
      hurt: k > 0.1, white: flashy && since >= 0 && since < 70 && parts.some((o) => o.damage > 0), lit: parts.map((o) => o.unit.character),
    });
  }
}

/** 행동하는 캐릭터. { tip: 무기 끝의 위치, x: 서 있는 곳 } */
function drawActor({ u, shot, t, since, dir, size, ground, home, melee, blow, rows }) {
  const style = strikePose(u.character, shot.style);
  const wind = smooth(span(t, shot.actAt - 300, 260));
  const swing = melee ? blow ** 3 : blow > 0 ? easeOut(span(blow, 0, 0.35)) : 0;
  const settle = smooth(span(since, 330, 380));
  // 다가가서 때리는 캐릭터는 상대 앞까지 달려듦
  const dash = melee && rows.length ? smooth(blow) * (1 - settle * 0.25) * Math.max(0, Math.min(...rows.map((r) => Math.abs(r.x - home))) - size * (u.body ? 1 : 0.55)) : 0;
  const x = home + dir * dash;
  const tip = drawFigure(ui.ctx, u.character, {
    x, y: ground, size, dir, pose: actPose(style, wind, swing, settle), t, tossed: style === 'spark' && blow > 0.25 && settle < 0.6,
  });
  return { tip, x };
}

/** 날아가는 것과 맞는 순간 */
function drawImpact({ u, shot, t, since, dir, size, ground, home, melee, blow, color, rows }, actor) {
  const { ctx } = ui;
  const { actAt, hitAt, cast } = shot;
  ctx.lineCap = ctx.lineJoin = 'round';
  const goal = (r) => { const s = hitSpotOf(r.unit.character, r.size); return { x: r.x + s.x * r.dir, y: r.y - s.y }; };
  if (blow > 0 && since < 0 && !melee) for (const r of rows) missile(ctx, shot.style, color, actor.tip, goal(r), blow, size);
  if (melee && blow > 0.4 && since < 160 && rows.length) slash(ctx, actor.x, ground - size * 0.5, size, dir, span(t, actAt + (hitAt - actAt) * 0.4, 200));
  if (since >= 0) {
    for (const r of rows) {
      if (r.damage > 0 || r.text) sparks(ctx, goal(r), color, span(since, 0, 480), size, r.id);
      if (r.heal > 0) glint(ctx, goal(r), span(since, 0, 800), size, r.id);
    }
    if (cast.some((c) => c.id === u.id && c.heal > 0)) glint(ctx, { x: home, y: ground - size * 0.5 }, span(since, 0, 800), size, 3);
  }
}

/** 캐릭터의 이름 */
function drawTitle({ u, t, dir, bh, cy, fs }) {
  const { W, safe } = ui;
  const me = stats(app.state, u);
  const left = dir > 0;
  const x0 = left ? safe.l + 18 : W - safe.r - 18;
  const slide = (1 - easeOut(span(t, 60, 260))) * -dir * W * 0.4;
  const top = cy - bh / 2 + (left ? SLANT : -SLANT) + fs * 1.05;
  const align = left ? 'left' : 'right';
  label(`${me.role} · ${me.name}`, x0 + slide, top, { size: fs * 0.72, bold: 800, align, color: PAL.text, stroke: PAL.ink, strokeWidth: 4 });
}

/** 머리 위의 체력과 피해량 */
function drawPlates(v) {
  const { u, shot, home, ground, size, rows } = v;
  // 화면(카메라) 위치로 옮김
  const seen = (x, y) => ({ x: ui.W / 2 + (x - v.lookX) * v.zoom, y: v.cy + (y - v.lookY) * v.zoom });
  const partAt = (r) => { const s = hitSpotOf(r.unit.character, r.size); return seen(r.x + s.x * r.dir, r.y - s.y); };
  for (const r of rows) drawPlate(v, r, r.unit.body ? partAt(r) : seen(r.x, r.y - chestOf(r.unit.character, r.size) * 1.95));
  const self = shot.cast.find((c) => c.id === u.id);
  if (self) drawPlate(v, { ...self, unit: u }, seen(home, ground - size * 1.12));
}

function drawPlate({ since, bh, cy, fs, rows }, r, spot) {
  const { W, safe } = ui;
  const bw = Math.min(W * (rows.length > 2 ? 0.15 : 0.26), 150);
  const max = stats(app.state, r.unit).hp;
  const now = clamp(r.hp - (since >= 0 ? r.damage : 0) + (since >= 0 ? r.heal : 0), 0, max);
  const lag = r.damage ? mixNum(r.hp, now, smooth(span(since, 180, 380))) : now;
  const x = clamp(spot.x, bw / 2 + 10 + safe.l, W - bw / 2 - 10 - safe.r);
  const y = Math.max(spot.y, cy - bh / 2 + fs * 1.6);
  fillRect(x - bw / 2 - 2, y - 2, bw + 4, 11, PAL.ink);
  fillRect(x - bw / 2, y, bw * clamp(lag / max, 0, 1), 7, '#fff1d6');
  fillRect(x - bw / 2, y, bw * (now / max), 7, hpColor(now / max));
  if (rows.length < 3 || r.unit.body) label(r.unit.body ? stats(app.state, r.unit).part : stats(app.state, r.unit).name, x, y - fs * 0.5, { size: fs * 0.52, bold: 800, align: 'center', color: PAL.soft, stroke: PAL.ink, strokeWidth: 3 });
  if (since < 0) return;
  const jump = 1 + 0.7 * (1 - easeOut(span(since, 0, 150)));
  const rise = easeOut(span(since, 0, 500)) * fs * 0.5;
  const text = r.damage ? `-${r.damage}` : r.heal ? `+${r.heal}` : r.text;
  if (!text) return;
  const big = (r.damage || r.heal ? (rows.length > 2 ? 1.7 : 2.5) : 1) * fs * jump;
  label(text, clamp(x, textWidth(text, { size: big, title: 'always' }) / 2 + 8, W - textWidth(text, { size: big, title: 'always' }) / 2 - 8), y + fs * 2.1 - rise, { size: big, title: 'always', align: 'center', color: r.damage ? '#fff' : r.heal ? '#8dffb8' : '#d9ccff', stroke: r.damage ? '#b3141a' : r.heal ? '#0b4d2a' : '#2c1f52', strokeWidth: 7 });
  if (r.dead) label(r.unit.body ? '파괴' : '격파', x, y + fs * 3.9 - rise, { size: fs * 0.95, title: 'always', align: 'center', color: PAL.gold, stroke: PAL.ink, strokeWidth: 5 });
}

/** 합계: 여럿을 맞혔을 때 */
function drawTotal({ shot, since, dir, bh, cy, fs }) {
  const { W, safe } = ui;
  const left = dir > 0;
  const { cast } = shot;
  const sum = (f) => cast.reduce((n, c) => n + c[f], 0);
  const many = cast.filter((c) => c.damage || c.heal).length > 1;
  if (many && since >= 0) {
    const total = Math.round((sum('damage') || sum('heal')) * easeOut(span(since, 60, 360)));
    if (total > 0) label(`${sum('damage') ? '총 피해' : '총 수리'} ${total}`, left ? W - safe.r - 18 : safe.l + 18, cy + bh / 2 - (left ? SLANT : -SLANT) - fs * 1.1, { size: fs * 1.35, title: 'always', align: left ? 'right' : 'left', color: PAL.gold, stroke: PAL.ink, strokeWidth: 6 });
  }
}

function missile(ctx, style, color, a, b, t, size) {
  const lob = ['spark', 'blast', 'delay', 'heal'].includes(style);
  const point = (k, side = 0) => ({ x: mixNum(a.x, b.x, k) - (b.y - a.y) * side, y: mixNum(a.y, b.y, k) + (b.x - a.x) * side - (lob ? Math.sin(Math.PI * k) * size * 0.3 : 0) });
  const line = (from, to, col, w) => { ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke(); };
  const ball = (p, r, col) => { ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.1, r), 0, 7); ctx.fillStyle = col; ctx.fill(); };
  if (lob) {
    for (let i = 7; i >= 0; i--) if (t - i * 0.045 > 0) ball(point(t - i * 0.045), size * (i ? 0.045 - i * 0.004 : 0.055), i ? `${color}77` : '#fff4dc');
  } else if (style === 'bolt') {
    const reach = Math.min(1, t * 1.8);
    for (const [w, col] of [[size * 0.055, `${color}66`], [size * 0.018, '#f2fdff']]) {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      for (let i = 1; i <= 9; i++) { const p = point((i / 9) * reach, i === 9 ? 0 : (speck(Math.floor(t * 7), i) - 0.5) * 0.16); ctx.lineTo(p.x, p.y); }
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.stroke();
    }
  } else {
    if (t < 0.6) ball(a, size * 0.17 * (1 - t), 'rgba(255,220,140,.9)'); // 총구의 불빛
    const n = style === 'shell' ? 4 : 0;
    for (let i = -n; i <= n; i++) line(point(Math.max(0, t - 0.3), i * 0.035 * t), point(t, i * 0.035 * t), i % 2 ? color : '#fff3d6', size * 0.02);
  }
}
function slash(ctx, x, y, size, dir, t) {
  if (t >= 1) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.62, -1.5 + t * 0.5, 0.7);
  ctx.arc(-size * 0.1, 0, size * 0.56, 0.6, -1.4 + t * 0.7, true);
  ctx.closePath();
  ctx.fillStyle = `rgba(255,246,224,${(0.75 * (1 - t)).toFixed(3)})`;
  ctx.fill();
  ctx.restore();
}
function sparks(ctx, p, color, t, size, seed) {
  if (t >= 1) return;
  ctx.save();
  ctx.globalAlpha *= 1 - t * t;
  if (t < 0.4) {
    ctx.beginPath();
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + seed;
      const r = size * (i % 2 ? 0.13 : 0.3 + 0.2 * speck(seed, i)) * (1 - t * 1.6);
      ctx.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fillStyle = '#fff2cf';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = size * 0.02;
    ctx.stroke();
  }
  for (let i = 0; i < 16; i++) {
    const a = speck(seed, i) * Math.PI * 2;
    const d = size * (0.2 + 0.5 * speck(seed, i + 40)) * easeOut(t);
    const [x, y] = [p.x + Math.cos(a) * d, p.y + Math.sin(a) * d + size * 0.18 * t * t];
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - Math.cos(a) * size * 0.07 * (1 - t), y - Math.sin(a) * size * 0.07 * (1 - t));
    ctx.strokeStyle = i % 3 ? color : '#fff6df';
    ctx.lineWidth = size * 0.018;
    ctx.stroke();
  }
  ctx.restore();
}
/** 수리: 떠오르는 빛 */
function glint(ctx, p, t, size, seed) {
  if (t >= 1) return;
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    ctx.arc(p.x + size * (speck(seed, i) - 0.5) * 0.6, p.y + size * (0.35 - (0.3 + 0.5 * speck(seed, i + 9)) * easeOut(t)), size * 0.02 * (1 - t) + 0.5, 0, 7);
    ctx.fillStyle = i % 2 ? '#8dffb8' : '#e4ffee';
    ctx.fill();
  }
}
