// 클로즈업: 혼자 행동하는 캐릭터(또는 2단계 기술)를 전장 위의 무대에서 크게 보여줍니다.
// 언제 나오고 얼마나 걸리는지는 scene.js(close), 캐릭터 모습은 figures.js, 시계는 board.js 의 것을 따릅니다.
//
// 흐름: 행동하는 캐릭터에게 다가감(이름) → 준비 자세 → 카메라가 물러나며 상대가 보임 → 맞음 + 피해량

import { unitById, stats } from './rules/index.js';
import { ui, PAL, label, textWidth, bigGear, blockAll, fillRect, clamp, mixNum, easeOut } from './ui.js';
import { app, human, sideColor, fx } from './app.js';
import { closeShot, skipShot } from './board.js';
import { isMelee } from './scene.js';
import { drawFigure, strikePose, actPose, hurtPose, chestOf } from './figures.js';

const SHOT_TINT = { shell: '#ffb347', spark: '#ff7ad1', bolt: '#7fd8ff', shot: '#ffe9a8', blast: '#ff8a3c', delay: '#b59cff', heal: '#7dffb0' };
const span = (t, from, ms) => clamp((t - from) / ms, 0, 1);
const smooth = (t) => t * t * (3 - 2 * t);
const speck = (seed, i) => { const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453; return v - Math.floor(v); };
const mixInk = (hex, k) => `rgb(${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k)).join(',')})`;

export function drawCloseup() {
  const shot = closeShot();
  const u = shot && unitById(app.state, shot.unitId);
  if (!u) return;
  const { W, H, ctx, safe } = ui;
  const { at: t, actAt, hitAt, ms, cast } = shot;
  const dir = u.side === human() ? 1 : -1;
  const me = stats(app.state, u);
  const color = SHOT_TINT[shot.style] ?? '#ffe0b0';
  const flashy = fx.strong;
  const since = t - hitAt; // 맞은 뒤 지난 시간
  blockAll('close-skip', { onTap: skipShot });

  // ---------- 무대가 열리고 닫힘 ----------
  const open = easeOut(span(t, 0, 200)) * (1 - span(t, ms - 130, 130));
  fillRect(0, 0, W, H, `rgba(8,5,3,${(0.66 * open).toFixed(3)})`);
  const bh = Math.min(H * (H < 460 ? 0.84 : 0.62), W * 1.18);
  const cy = clamp(H * 0.46, safe.t + bh / 2 + 14, H - bh / 2 - 14);
  const half = (bh / 2) * open;
  const slant = 12;
  const edge = () => {
    ctx.beginPath();
    ctx.moveTo(-4, cy - half + slant);
    ctx.lineTo(W + 4, cy - half - slant);
    ctx.lineTo(W + 4, cy + half - slant);
    ctx.lineTo(-4, cy + half + slant);
    ctx.closePath();
  };
  ctx.save();
  ctx.save();
  edge();
  ctx.clip();

  // ---------- 카메라 ----------
  const size = Math.min(bh * 0.6, W * 0.56); // 키 100 의 길이
  const melee = isMelee(shot.style) || shot.style === 'push';
  const foes = cast.filter((c) => c.id !== u.id);
  const gap = Math.min(W * (foes.length > 1 ? 0.28 : 0.25), size * 0.8);
  const ground = cy + bh * 0.36;
  const home = W / 2 - gap * dir;
  const back = foes.length ? smooth(span(t, actAt - 60, 210)) : 0; // 상대가 보이게 물러남
  const punch = flashy && since >= 0 ? 0.09 * (1 - span(since, 0, 260)) ** 2 : 0;
  const zoom = mixNum(Math.min(2, (bh * 0.86) / size) + 0.08 * span(t, 0, actAt), 1, back) + punch + 0.03 * span(since, 0, 900);
  const lookX = mixNum(home + size * 0.07 * dir, W / 2, back);
  const lookY = mixNum(ground - chestOf(u.character, size) * 1.12, cy, back);
  const jolt = flashy && since >= 0 ? 9 * (1 - span(since, 0, 300)) ** 2 : 0;

  // 배경: 진영 색의 기계실과 돌아가는 톱니
  const base = sideColor(u.side);
  const wall = ctx.createLinearGradient(0, cy - bh / 2, 0, cy + bh / 2);
  wall.addColorStop(0, mixInk(base, 0.16));
  wall.addColorStop(0.72, mixInk(base, 0.46));
  wall.addColorStop(1, '#0d0a08');
  ctx.fillStyle = wall;
  ctx.fillRect(0, cy - bh, W, bh * 2);
  const drift = (t / 40) * -dir;
  bigGear(W / 2 - dir * W * 0.3 + drift * 0.5, cy - bh * 0.14, bh * 0.4, 18, t / 1600, mixInk(base, 0.72), 0.5);
  bigGear(W / 2 + dir * W * 0.34 + drift * 0.8, cy + bh * 0.02, bh * 0.28, 14, -t / 1100, mixInk(base, 0.6), 0.5);

  ctx.translate(W / 2 + jolt * Math.sin(t / 9), cy + jolt * Math.cos(t / 12));
  ctx.scale(zoom, zoom);
  ctx.translate(-lookX, -lookY);
  // 바닥
  const floor = ctx.createLinearGradient(0, ground - size * 0.1, 0, ground + size * 0.4);
  floor.addColorStop(0, '#4a3826');
  floor.addColorStop(1, '#15100c');
  ctx.fillStyle = floor;
  ctx.fillRect(-W, ground - size * 0.06, W * 3, size);
  ctx.fillStyle = PAL.brassLo;
  ctx.fillRect(-W, ground - size * 0.06, W * 3, 3);
  // 때리는 순간의 속도선
  const rush = span(t, actAt, hitAt - actAt) * (1 - span(since, 60, 260));
  if (rush > 0 && flashy) {
    ctx.fillStyle = `rgba(255,240,210,${(0.32 * rush).toFixed(3)})`;
    for (let i = 0; i < 16; i++) {
      const y = cy - bh * 0.5 + bh * speck(5, i);
      const x = ((speck(9, i) * W * 2 + dir * t * 2.4) % (W * 2) + W * 2) % (W * 2) - W / 2;
      ctx.fillRect(x, y, W * (0.2 + 0.4 * speck(3, i)), 1.5 + 2.5 * speck(7, i));
    }
  }

  // ---------- 상대 ----------
  const near = home + dir * (gap * 2 + (1 - back) * W * 0.6); // 상대는 물러날 때 화면 밖에서 들어옴
  const rows = foes.map((c, i) => {
    const v = unitById(app.state, c.id);
    const n = foes.length;
    const scale = n > 3 ? 0.6 : n > 1 ? 0.76 : 1;
    const ally = v.side === u.side;
    const shift = n > 1 ? (i / (n - 1) - 0.5) * Math.min(W * 0.42, size * 0.42 * n) : 0;
    return { ...c, v, x: near + shift, y: ground + (i % 2 ? -size * 0.07 : size * 0.05), size: size * scale, dead: c.damage >= c.hp && c.damage > 0, dir: ally ? dir : -dir };
  });
  const struck = (r) => r.damage > 0 || !!r.text;
  for (const r of [...rows].sort((a, b) => a.y - b.y)) {
    const k = since < 0 || !struck(r) ? 0 : r.dead ? easeOut(span(since, 0, 380)) : easeOut(span(since, 0, 70)) * (1 - 0.55 * smooth(span(since, 260, 420)));
    drawFigure(ctx, r.v.character, {
      x: r.x + dir * size * 0.12 * k, y: r.y, size: r.size, dir: r.dir, pose: hurtPose(k, r.dead), t: t + r.id * 300,
      hurt: k > 0.1, white: flashy && since >= 0 && since < 70 && r.damage > 0,
    });
  }

  // ---------- 행동하는 캐릭터 ----------
  const style = strikePose(u.character, shot.style);
  const wind = smooth(span(t, actAt - 300, 260));
  const blow = span(t, actAt, hitAt - actAt);
  const swing = melee ? blow ** 3 : blow > 0 ? easeOut(span(blow, 0, 0.35)) : 0;
  const settle = smooth(span(since, 330, 380));
  // 다가가서 때리는 캐릭터는 상대 앞까지 달려듦
  const dash = melee && foes.length ? smooth(blow) * (1 - settle * 0.25) * Math.max(0, Math.min(...rows.map((r) => Math.abs(r.x - home))) - size * 0.55) : 0;
  const tip = drawFigure(ctx, u.character, {
    x: home + dir * dash, y: ground, size, dir, pose: actPose(style, wind, swing, settle), t, tossed: style === 'spark' && blow > 0.25 && settle < 0.6,
  });

  // ---------- 날아가는 것과 맞는 순간 ----------
  ctx.lineCap = ctx.lineJoin = 'round';
  const goal = (r) => ({ x: r.x, y: r.y - chestOf(r.v.character, r.size) });
  if (blow > 0 && since < 0 && !melee) for (const r of rows) missile(ctx, shot.style, color, tip, goal(r), blow, size);
  if (melee && blow > 0.4 && since < 160 && rows.length) slash(ctx, home + dir * dash, ground - size * 0.5, size, dir, span(t, actAt + (hitAt - actAt) * 0.4, 200));
  if (since >= 0) {
    for (const r of rows) {
      if (r.damage > 0 || r.text) sparks(ctx, goal(r), color, span(since, 0, 480), size, r.id);
      if (r.heal > 0) glint(ctx, goal(r), span(since, 0, 800), size, r.id);
    }
    if (cast.some((c) => c.id === u.id && c.heal > 0)) glint(ctx, { x: home, y: ground - size * 0.5 }, span(since, 0, 800), size, 3);
  }
  ctx.restore();

  // ---------- 테두리와 글 ----------
  edge();
  ctx.strokeStyle = PAL.brassHi;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.save();
  ctx.globalAlpha *= open;
  const fs = clamp(Math.min(W * 0.062, bh * 0.085), 17, 34);
  const left = dir > 0;
  const x0 = left ? safe.l + 18 : W - safe.r - 18;
  const slide = (1 - easeOut(span(t, 60, 260))) * -dir * W * 0.4;
  const top = cy - bh / 2 + (left ? slant : -slant) + fs * 1.05;
  const align = left ? 'left' : 'right';
  label(`${me.role} · ${me.name}`, x0 + slide, top, { size: fs * 0.72, bold: 800, align, color: PAL.text, stroke: PAL.ink, strokeWidth: 4 });
  if (shot.name) {
    const grow = shot.big ? 1.45 : 1.1;
    label(shot.name, x0 + slide * 1.4, top + fs * (0.65 + grow * 0.55), { size: fs * grow, title: 'always', align, color: PAL.gold, stroke: PAL.ink, strokeWidth: 6, max: W - 40 });
  }
  // 화면(카메라) 위치로 옮긴 상대의 머리 위: 체력과 피해량
  const seen = (p) => ({ x: W / 2 + (p.x - lookX) * zoom, y: cy + (p.y - lookY) * zoom });
  const plates = rows.map((r) => ({ ...r, spot: seen({ x: r.x, y: r.y - chestOf(r.v.character, r.size) * 1.95 }) }));
  if (cast.some((c) => c.id === u.id)) plates.push({ ...cast.find((c) => c.id === u.id), v: u, self: true, spot: seen({ x: home, y: ground - size * 1.12 }) });
  const fadeIn = foes.length ? smooth(span(back, 0.4, 0.6)) : span(t, actAt, 150);
  ctx.globalAlpha *= fadeIn;
  const bw = Math.min(W * (rows.length > 2 ? 0.15 : 0.26), 150);
  for (const r of plates) {
    const max = stats(app.state, r.v).hp;
    const now = clamp(r.hp - (since >= 0 ? r.damage : 0) + (since >= 0 ? r.heal : 0), 0, max);
    const lag = r.damage ? mixNum(r.hp, now, smooth(span(since, 180, 380))) : now;
    const x = clamp(r.spot.x, bw / 2 + 10 + safe.l, W - bw / 2 - 10 - safe.r);
    const y = Math.max(r.spot.y, cy - bh / 2 + fs * 1.6);
    fillRect(x - bw / 2 - 2, y - 2, bw + 4, 11, PAL.ink);
    fillRect(x - bw / 2, y, bw * clamp(lag / max, 0, 1), 7, '#fff1d6');
    fillRect(x - bw / 2, y, bw * (now / max), 7, now / max > 0.5 ? PAL.good : now / max > 0.25 ? '#f2c14e' : '#ff5a4d');
    if (rows.length < 3) label(stats(app.state, r.v).name, x, y - fs * 0.5, { size: fs * 0.52, bold: 800, align: 'center', color: PAL.soft, stroke: PAL.ink, strokeWidth: 3 });
    if (since < 0) continue;
    const jump = 1 + 0.7 * (1 - easeOut(span(since, 0, 150)));
    const rise = easeOut(span(since, 0, 500)) * fs * 0.5;
    const text = r.damage ? `-${r.damage}` : r.heal ? `+${r.heal}` : r.text;
    if (!text) continue;
    const big = (r.damage || r.heal ? (rows.length > 2 ? 1.7 : 2.5) : 1) * fs * jump;
    label(text, clamp(x, textWidth(text, { size: big, title: 'always' }) / 2 + 8, W - textWidth(text, { size: big, title: 'always' }) / 2 - 8), y + fs * 2.1 - rise, { size: big, title: 'always', align: 'center', color: r.damage ? '#fff' : r.heal ? '#8dffb8' : '#d9ccff', stroke: r.damage ? '#b3141a' : r.heal ? '#0b4d2a' : '#2c1f52', strokeWidth: 7 });
    if (r.dead) label('격파', x, y + fs * 3.9 - rise, { size: fs * 0.95, title: 'always', align: 'center', color: PAL.gold, stroke: PAL.ink, strokeWidth: 5 });
  }
  // 합계: 여럿을 맞혔을 때
  const sum = (f) => cast.reduce((n, c) => n + c[f], 0);
  const many = cast.filter((c) => c.damage || c.heal).length > 1;
  if (many && since >= 0) {
    const total = Math.round((sum('damage') || sum('heal')) * easeOut(span(since, 60, 360)));
    if (total > 0) label(`${sum('damage') ? '총 피해' : '총 수리'} ${total}`, left ? W - safe.r - 18 : safe.l + 18, cy + bh / 2 - (left ? slant : -slant) - fs * 1.1, { size: fs * 1.35, title: 'always', align: left ? 'right' : 'left', color: PAL.gold, stroke: PAL.ink, strokeWidth: 6 });
  }
  ctx.restore();
  ctx.restore();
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
