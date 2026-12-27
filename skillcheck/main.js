// 스킬체크 전투의 시작점: 진행, 입력, 화면 배치.
//
// 진행 (st.name)
//   command 적을 고름 → checks 조종 화면(스킬체크가 지나가고 누를 때마다 때림) → finish 물러남 → enemy 적의 차례 → command … → over 결과
// 판정은 누른 순간의 시각(event.timeStamp)으로 하고 규칙(rules.js)의 judge 에 맡깁니다. 그린 횟수에는 영향받지 않습니다.

import { CHECKS, FIGHTERS, PARTS } from './data.js';
import { enemyStrikes, heroStrikes, judge, makeChecks, newBattle } from './rules.js';
import { box, clamp, COLOR, disc, easeOut, mix, smooth, span, stick, view, write, writeLines } from './draw.js';
import { drawBurst, drawEnemy, drawHero, drawStreet, muzzleAt, PART_AT, star } from './art.js';
import { blend, framing, GAP, HERO_AT, lens } from './camera.js';
import { playSound, unlockSound } from './sound.js';

const canvas = document.getElementById('game');
view.ctx = canvas.getContext('2d', { alpha: false });
const ctx = view.ctx;
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

// ---------- 진행 ----------

const KICK_MS = 190; // 한 번 쏘는 반동
const FINISH = { back: 420, ms: 1000 }; // 물러나기 시작할 때, 전체
const DOUBLE = 90; // 이보다 빨리 이어 누른 것은 손가락이 튄 것으로 봄
const FOE = { raise: 380, hit: 470, ms: 1050 };
const LATE = 160; // 마지막 고리가 지난 뒤 기다려 주는 시간

let battle = newBattle();
let st = { name: 'command', t0: performance.now() };
let checks = [];
let played = 0; // 끝낸 공격 수 (안내를 언제까지 보여줄지)
const shown = { hero: battle.hero, enemy: battle.enemy }; // 화면에 보이는 체력
const trail = { hero: battle.hero, enemy: battle.enemy }; // 뒤따라 줄어드는 체력
let cam = null; // 지금 카메라 (camera.js 의 lens)

const go = (name, now, more = {}) => { st = { name, t0: now, ...more }; };

function restart(now) {
  battle = newBattle();
  Object.assign(shown, { hero: battle.hero, enemy: battle.enemy });
  Object.assign(trail, shown);
  go('command', now);
}

function startAttack(now) {
  checks = makeChecks();
  go('checks', now, { rung: new Set(), used: new Set(), cuts: [] });
  playSound('rush');
}

/** 한 번 때린다. 고리는 멈추지 않고 계속 지나감. 다 누르거나 적이 쓰러지면 끝 */
function cutOnce(now, result) {
  const damage = heroStrikes(battle, checks, result);
  if (result.hit) st.used.add(result.index);
  st.cuts.push({ ...result, damage, t0: now });
  shown.enemy = battle.enemy;
  playSound('shot');
  playSound(damage ? 'hit' : 'miss', damage);
  if (battle.winner) { playSound('fall'); playSound('win'); }
  if (battle.winner || st.cuts.length === CHECKS.strikes) finish(now);
}
function finish(now) {
  played += 1;
  go('finish', now, { cuts: st.cuts });
}

/** 시간이 되어 저절로 일어나는 일 */
function advance(now) {
  const t = now - st.t0;
  if (st.name === 'checks') {
    checks.forEach((c, i) => { if (t >= c.from && !st.rung.has(i)) { st.rung.add(i); playSound('ring', c.part); } });
    if (t > checks.at(-1).until + lag() + LATE) finish(now);
  } else if (st.name === 'finish') {
    if (t >= FINISH.ms + (battle.winner ? 700 : 0)) {
      if (battle.winner) go('over', now);
      else { enemyStrikes(battle); go('enemy', now, { landed: false }); }
    }
  } else if (st.name === 'enemy') {
    if (!st.landed && t >= FOE.hit) {
      st.landed = true;
      shown.hero = battle.hero;
      playSound('hurt');
      if (battle.winner) playSound('lose');
    }
    if (t >= FOE.ms + (battle.winner ? 700 : 0)) go(battle.winner ? 'over' : 'command', now);
  }
}

// ---------- 타이밍 보정 ----------
// 화면에 보이는 순간과 누른 것이 기록되는 순간의 차이. 기기마다 달라서 결과 화면에서 자기 손에 맞출 수 있음

const LAG_KEY = 'skillcheck-lag';
let lagMs = 20;
try { const v = Number(localStorage.getItem(LAG_KEY) ?? 20); if (Number.isFinite(v)) lagMs = clamp(v, -60, 160); } catch { /* 저장 불가 환경 */ }
const lag = () => lagMs;
let tuned = false; // 이번 결과로 이미 맞췄는지

/** 이번 전투에서 누른 것들이 평균 얼마나 빠르거나 늦었는지. 크게 벗어난 것은 빼고, 셋보다 적으면 null */
function drift() {
  const offs = battle.attacks.map((a) => a.off).filter((o) => o != null && Math.abs(o) < 200);
  return offs.length < 3 ? null : Math.round(offs.reduce((a, b) => a + b, 0) / offs.length);
}
function tune() {
  lagMs = clamp(lagMs + drift(), -60, 160);
  tuned = true;
  try { localStorage.setItem(LAG_KEY, String(lagMs)); } catch { /* 저장 불가 환경 */ }
}

// ---------- 카메라 ----------

// 평소에는 아군의 등 뒤, 공격하는 동안에는 견착하듯 어깨로 당겨짐. 첫 고리가 나타나기 전에 다 옮겨 감

const CAM_MS = 85; // 옮겨 가는 빠르기 (작을수록 빠름)
const aiming = (now) => st.name === 'checks' || (st.name === 'finish' && (now - st.t0 < FINISH.back || battle.winner === 'hero'));

/** 계기에 가리지 않는 세로 범위 */
const clear = () => ({ top: view.safe.t + 66, bottom: view.H - view.safe.b - 16 - (view.H < 480 ? 56 : 146) });

function moveCam(dt, now) {
  const to = framing(aiming(now), { W: view.W, H: view.H, ...clear() });
  const from = cam ?? to;
  const k = calm.matches ? 1 : 1 - Math.exp(-dt / CAM_MS);
  cam = lens(blend(from, to, k));
}
/** 적의 발밑 기준 좌표 → 화면 좌표 */
const toScreen = (x, y) => cam.at(x, GAP, y);
/** 바닥의 (x, z) 에 서 있는 것을 그린다 */
function stand(x, z, draw) {
  const p = cam.at(x, z);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(p.s, p.s);
  draw();
  ctx.restore();
}

// ---------- 전장 ----------

/** 떠 있는 고리 중 누를 순간이 가장 먼저 오는 것 */
const nextCheck = (t) => checks.find((c, i) => t <= c.until && t >= c.from && !st.used?.has(i));
const partSpot = (part) => PART_AT[part];

/** 아군의 어깨에서 그 부위를 보는 화면 방향 */
function angleTo(part) {
  const a = cam.at(HERO_AT + 15, 0, -80);
  const b = toScreen(partSpot(part).x, partSpot(part).y);
  return Math.atan2(b.y - a.y, b.x - a.x);
}

let gunAngle = -0.2; // 총이 향한 방향. 다음 고리를 따라 움직임
let gunAim = 0; // 견착한 정도

function drawScene(now, dt) {
  const t = now - st.t0;
  const hero = { t: now };
  const foe = { t: now, rage: 1 - battle.enemy / FIGHTERS.enemy.hp, x: 0, z: GAP };
  let jolt = 0;
  let burst = null;
  gunAim = mix(gunAim, aiming(now) ? 1 : 0, calm.matches ? 1 : 1 - Math.exp(-dt / 70));
  const next = st.name === 'checks' ? nextCheck(t) : null;
  if (next) {
    foe.mark = next.part;
    gunAngle = mix(gunAngle, angleTo(next.part), 1 - Math.exp(-dt / 60));
  }
  const last = st.cuts?.at(-1);
  if (last && now - last.t0 < 700) {
    const since = now - last.t0;
    if (since < 110) gunAngle = angleTo(last.part);
    hero.kick = (1 - span(since, 0, KICK_MS)) ** 2;
    jolt = 3 * (1 - span(since, 0, 160)) ** 2;
    if (last.damage) {
      burst = { ...partSpot(last.part), k: span(since, 0, 560), power: last.damage };
      foe.white = since < 80 ? last.part : null;
      foe.hurt = (last.damage / 16) * easeOut(span(since, 0, 60)) * (1 - smooth(span(since, 90, 240)));
      jolt += last.damage * 0.35 * (1 - span(since, 0, 220)) ** 2;
    }
  }
  let struck = null; // 아군이 맞은 뒤 지난 정도
  if (st.name === 'enemy') {
    // 성큼 다가와 내려치고 돌아감
    const near = smooth(span(t, 60, 330)) * (1 - smooth(span(t, 690, 340)));
    foe.z = mix(GAP, 34, near);
    foe.x = -8 * near;
    const back = 1 - smooth(span(t, 690, 300));
    foe.raise = smooth(span(t, 60, 300)) * back;
    foe.blow = easeOut(span(t, FOE.raise, 90)) * back;
    if (st.landed) {
      const since = t - FOE.hit;
      hero.white = since < 80;
      hero.kick = 3 * (1 - span(since, 0, 300)) ** 2;
      jolt = 11 * (1 - span(since, 0, 300)) ** 2;
      struck = span(since, 0, 480);
    }
  }
  if (battle.winner === 'hero' && (st.name === 'over' || st.name === 'finish')) foe.down = st.name === 'over' ? 1 : smooth(span(t, 330, 700));
  if (battle.winner === 'enemy' && (st.name === 'over' || st.landed)) hero.down = st.name === 'over' ? 1 : smooth(span(t, 620, 600));
  Object.assign(hero, { aim: gunAim, angle: gunAngle });

  if (calm.matches) jolt = 0;
  ctx.save();
  ctx.translate(Math.sin(now / 11) * jolt, Math.cos(now / 14) * jolt);
  drawStreet(cam, now);
  stand(foe.x, foe.z, () => {
    drawEnemy(foe);
    if (st.name === 'command') drawTarget(t);
    if (burst) drawBurst(burst.x, burst.y, burst.k, burst.power, battle.attacks.length);
  });
  for (const c of st.cuts ?? []) drawShot(now - c.t0, c);
  stand(HERO_AT, 0, () => {
    drawHero(hero);
    if (last && now - last.t0 < 70) { const p = muzzleAt(gunAim, gunAngle); star(p.x, p.y, 13, last.t0); }
    if (struck != null) drawBurst(8, -66, struck, 6, battle.turn);
  });
  ctx.restore();
}

/** 고를 수 있는 적을 가리키는 표시 */
function drawTarget(t) {
  const y = -124 + (calm.matches ? 0 : Math.sin(t / 260) * 3);
  ctx.beginPath();
  ctx.moveTo(-9, y - 11);
  ctx.lineTo(9, y - 11);
  ctx.lineTo(0, y);
  ctx.closePath();
  ctx.fillStyle = COLOR.gold;
  ctx.strokeStyle = COLOR.ink;
  ctx.lineWidth = 3.4;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.fill();
}

/** 총알이 지나간 자국. 빗나가면 부위를 스쳐 지나감 */
function drawShot(since, c) {
  const k = span(since, 0, 150);
  if (k >= 1) return;
  const m = muzzleAt(1, angleTo(c.part));
  const a = cam.at(HERO_AT + m.x, 0, m.y);
  const p = partSpot(c.part);
  const b = c.damage ? toScreen(p.x, p.y) : cam.at(p.x * 1.5 + 34, GAP * 2.6, p.y - 40);
  ctx.save();
  ctx.globalAlpha = 1 - k;
  stick(a.x, a.y, b.x, b.y, 7 * (1 - k) + 1, 'rgba(255,214,130,.55)');
  stick(mix(a.x, b.x, k), mix(a.y, b.y, k), b.x, b.y, 3, '#fffbe8');
  ctx.restore();
}

// ---------- 스킬체크 ----------

// 남은 시간 → 반지름 (전장 단위). 모든 고리가 같은 빠르기로 일정하게 줄어드므로 고리가 클수록 나중에 옴
const RING = { goal: 8.5, start: 28 };
const ringAt = (ms) => RING.goal + (RING.start - RING.goal) * (ms / CHECKS.approach);

/** 떠 있는 고리들. 나중에 올 것부터 그려서 다음 차례가 맨 위에 옴 */
function drawRings(now) {
  const t = now - st.t0; // 판정과 같은 시계. lag 는 누를 때만 뺌
  const next = nextCheck(t);
  const up = checks.filter((c, i) => t >= c.from && t <= c.until && !st.used.has(i));
  for (const c of up.toReversed()) drawRing(c, t, c === next);
  for (const [i, c] of [...up.entries()].reverse()) drawRingName(c, t, i);
}

/** 줄어드는 하얀 고리와 부위 색의 띠. 띠의 두께가 곧 판정 범위 */
function drawRing(c, t, next) {
  const spot = partSpot(c.part);
  const p = toScreen(spot.x, spot.y);
  const outer = ringAt(c.window) * cam.foe;
  const inner = ringAt(-c.window) * cam.foe;
  const live = Math.abs(c.at - t) <= c.window;
  const { color } = PARTS[c.part];
  ctx.save();
  ctx.globalAlpha = span(t, c.from, 120) * (next ? 1 : 0.72);
  const ring = (r, width, col) => { ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.lineWidth = width; ctx.strokeStyle = col; ctx.stroke(); };
  ring((outer + inner) / 2, outer - inner + 5, COLOR.ink);
  ring((outer + inner) / 2, outer - inner, live ? '#fff' : color);
  const r = ringAt(c.at - t) * cam.foe;
  ring(r, next ? 9 : 6, COLOR.ink);
  ring(r, next ? 5 : 3, live ? COLOR.red : next ? '#fff' : color);
  ctx.restore();
}

/** 부위 이름과 피해, 가운데에 몇 번째로 오는지(turn, 0 이 다음 차례). 다음 차례가 크게 보임 */
const NAME_AT = { leg: [0, 19], arm: [6, -19], body: [-8, -19], head: [0, -19] };
function drawRingName(c, t, turn) {
  const next = turn === 0;
  const spot = partSpot(c.part);
  const [dx, dy] = NAME_AT[c.part];
  const p = toScreen(spot.x + dx, spot.y + dy);
  const kill = c.damage >= battle.enemy;
  ctx.save();
  ctx.globalAlpha = span(t, c.from, 120);
  const x = clamp(p.x, 52, view.W - 52);
  write(`${PARTS[c.part].name} ${c.damage}`, x, Math.max(p.y, view.safe.t + 62), { size: next ? 26 : 18, title: true, align: 'center', color: next ? '#fff' : PARTS[c.part].color, stroke: COLOR.ink, width: next ? 7 : 5 });
  const mid = toScreen(spot.x, spot.y);
  if (!next) write(String(turn + 1), mid.x, mid.y, { size: 20, title: true, align: 'center', stroke: COLOR.ink, width: 6 });
  if (kill && next) write('마무리', x, Math.max(p.y, view.safe.t + 62) + (dy > 0 ? 24 : -24), { size: 17, title: true, align: 'center', color: COLOR.gold, stroke: COLOR.ink, width: 5 });
  ctx.restore();
}

// ---------- 계기와 글 ----------

function drawGauge(x, y, w, side, right) {
  const { name, hp: full } = FIGHTERS[side];
  const hp = shown[side];
  const align = right ? 'right' : 'left';
  write(name, right ? x + w : x, y + 10, { size: 16, align, stroke: COLOR.ink, width: 4, max: w - 58 });
  write(String(hp), right ? x : x + w, y + 9, { size: 24, title: true, align: right ? 'left' : 'right', stroke: COLOR.ink, width: 5, color: hp <= full * 0.25 ? COLOR.red : '#fff' });
  box(x - 3, y + 24, w + 6, 16, 5, COLOR.ink);
  const bar = (v, color) => { const bw = w * clamp(v / full); if (bw > 0) box(right ? x + w - bw : x, y + 27, bw, 10, 2, color); };
  bar(trail[side], '#fff0d8');
  bar(hp, side === 'hero' ? COLOR.blue : COLOR.red);
}

/**
 * 남은 공격과 부위. 왼쪽부터(세로 화면에서는 위에) 때린 결과가 차는 세 칸, 부위마다 피해와 앞으로 올 횟수(점)
 * 세로 화면에서는 두 줄, 낮은 가로 화면에서는 한 줄
 */
function drawChips(now, y) {
  const { W, H } = view;
  const short = H < 480;
  const ids = Object.keys(PARTS);
  const t = now - st.t0;
  const live = st.name === 'checks';
  const next = live ? nextCheck(t) : null;
  const w = Math.min(84, (W - 32 - 7 * 6) / (short ? 7 : 4));
  const x0 = W / 2 - (short ? w * 7 + 42 : w * 4 + 18) / 2;
  ids.forEach((id, i) => {
    const { name, damage, color } = PARTS[id];
    const left = live ? checks.filter((c, k) => c.part === id && t <= c.until && !st.used.has(k)).length : CHECKS.each;
    const on = next?.part === id;
    const kill = damage >= battle.enemy;
    const x = x0 + (short ? 3 * (w + 6) + 6 : 0) + i * (w + 6);
    ctx.save();
    if (!left) ctx.globalAlpha = 0.32;
    box(x, y, w, 52, 9, on ? color : 'rgba(27,15,23,.86)', kill ? COLOR.gold : color, kill ? 4 : 2);
    write(name, x + w / 2, y + 15, { size: 14, align: 'center', color: on ? COLOR.ink : COLOR.text, max: w - 8 });
    write(String(damage), x + w / 2 - 9, y + 36, { size: 21, title: true, align: 'center', color: on ? COLOR.ink : color });
    for (let k = 0; k < CHECKS.each; k++) disc(x + w / 2 + 11 + k * 9, y + 36, 3, k < left ? (on ? COLOR.ink : COLOR.text) : on ? 'rgba(27,15,23,.3)' : 'rgba(251,238,221,.25)');
    ctx.restore();
  });
  if (live) drawSlots(short ? x0 : W / 2 - (w * 4 + 18) / 2, short ? y : y - 60, short ? w : (w * 4 + 18 - 12) / 3, short ? 52 : 50);
}

/** 이번 공격에서 때린 것. 빈 칸이 남은 횟수 */
function drawSlots(x0, y, w, h) {
  for (let i = 0; i < CHECKS.strikes; i++) {
    const c = st.cuts[i];
    const x = x0 + i * (w + 6);
    const now = i === st.cuts.length;
    box(x, y, w, h, 9, c?.damage ? PARTS[c.part].color : c ? 'rgba(27,15,23,.6)' : 'rgba(27,15,23,.86)', c ? null : now ? '#fff' : 'rgba(251,238,221,.35)', now ? 3 : 2);
    const text = c?.damage ? `${PARTS[c.part].name} ${c.damage}` : c ? '빗나감' : `${i + 1}번째`;
    write(text, x + w / 2, y + h / 2, { size: c?.damage ? 19 : 15, title: !!c?.damage, align: 'center', color: c?.damage ? COLOR.ink : c ? COLOR.soft : now ? '#fff' : COLOR.soft, max: w - 8 });
  }
}

/** 때릴 때마다 부위 위로 떠오르는 피해 */
function drawCutText(now) {
  for (const c of st.cuts) {
    const since = now - c.t0;
    if (since > 720) continue;
    const p = partSpot(c.part);
    const s = toScreen(p.x, p.y);
    const pop = calm.matches ? 1 : 1 + 0.6 * (1 - easeOut(span(since, 0, 140)));
    const x = clamp(s.x + ({ arm: 34, head: 56, leg: 60 }[c.part] ?? (view.H < 480 ? -92 : -56)), 60, view.W - 80);
    const y = Math.max(view.safe.t + 84, s.y - Math.min(26, cam.foe * 9) - Math.min(34, cam.foe * 11) * easeOut(span(since, 0, 520)));
    ctx.save();
    ctx.globalAlpha = 1 - span(since, 500, 220);
    if (c.damage) write(String(c.damage), x, y, { size: (32 + c.damage * 1.5) * pop, title: true, align: 'center', color: '#fff', stroke: '#a3151c', width: 10 });
    else write(c.off < 0 ? '빨랐어요' : '늦었어요', x, y, { size: 25, title: true, align: 'center', color: '#e6dbe0', stroke: COLOR.ink, width: 7 });
    ctx.restore();
  }
}

/** 공격을 마친 뒤의 합계 */
function drawTotal(t) {
  const sum = st.cuts.reduce((n, c) => n + c.damage, 0);
  ctx.save();
  ctx.globalAlpha = span(t, 160, 140) * (1 - span(t, FINISH.ms - 160, 160));
  const text = battle.winner ? '격파!' : sum ? `합계 ${sum}` : st.cuts.length ? '모두 빗나감' : '때를 놓쳤어요';
  write(text, view.W / 2, view.safe.t + (view.H < 480 ? 84 : 118), { size: 44, title: true, align: 'center', color: sum ? COLOR.gold : '#e6dbe0', stroke: COLOR.ink, width: 10 });
  ctx.restore();
}

let buttons = []; // 이번에 그린 누를 수 있는 곳 { x, y, w, h, tap }
let held = null;
const inside = (b, p) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

function button(text, x, y, w, h, tap, main = true) {
  const b = { x, y, w, h, tap };
  buttons.push(b);
  const sink = held && inside(b, held) ? 3 : 0;
  box(x, y + 5, w, h, 12, main ? '#8a4a16' : COLOR.ink);
  box(x, y + sink, w, h, 12, main ? COLOR.gold : '#573440');
  write(text, x + w / 2, y + h / 2 + sink, { size: main ? 25 : 16, title: main, align: 'center', color: main ? COLOR.ink : COLOR.text, max: w - 20 });
}

function drawHud(now) {
  const { W, H, safe } = view;
  const t = now - st.t0;
  buttons = [];
  const pad = 16;
  const x0 = safe.l + pad;
  const inner = W - safe.l - safe.r - pad * 2;
  const gw = Math.min(300, (inner - 22) / 2);
  const top = safe.t + 12;
  drawGauge(x0, top, gw, 'hero', false);
  drawGauge(x0 + inner - gw, top, gw, 'enemy', true);
  const bottom = H - safe.b - 16;
  const bw = Math.min(inner, 360);
  const short = H < 480;

  if (st.name === 'command') {
    ctx.save();
    ctx.globalAlpha = calm.matches ? 1 : span(t, 0, 180);
    if (short) {
      const w = 200;
      button('공격', W - safe.r - pad - w, bottom - 56, w, 52, () => startAttack(performance.now()));
    } else {
      button('공격', W / 2 - bw / 2, bottom - 64, bw, 58, () => startAttack(performance.now()));
      drawChips(now, bottom - 132);
      if (!played) writeLines('때리고 싶은 부위의 고리에 맞춰 세 번까지 누르세요. 빗나가도 한 번을 써요.', W / 2, bottom - 190, Math.min(inner, 420), { size: 16, stroke: COLOR.ink });
    }
    ctx.restore();
    // 적을 직접 눌러도 공격
    const a = toScreen(-44, -136);
    const b = toScreen(44, 4);
    buttons.push({ x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y, tap: () => startAttack(performance.now()) });
  } else if (st.name === 'checks') {
    drawCutText(now); // 피해 숫자가 다음 고리를 가리지 않게 먼저
    drawRings(now);
    drawChips(now, bottom - (short ? 50 : 72));
    if (played < 2 && !short) write('하얀 고리가 띠에 겹칠 때 화면을 누르세요', W / 2, bottom - 154, { size: 16, align: 'center', stroke: COLOR.ink, max: inner });
  } else if (st.name === 'finish') {
    drawCutText(now);
    drawTotal(t);
  }
  else if (st.name === 'enemy' && st.landed) {
    const p = cam.at(HERO_AT, 0, -112);
    const k = easeOut(span(t - FOE.hit, 0, 400));
    write(`-${FIGHTERS.enemy.damage}`, p.x, p.y - 16 * k, { size: 40, title: true, align: 'center', stroke: '#a3151c', width: 9 });
  } else if (st.name === 'over') drawOver(t, bottom, bw, short);
}

function drawOver(t, bottom, bw, short) {
  const { W, H, safe } = view;
  ctx.save();
  ctx.globalAlpha = calm.matches ? 1 : span(t, 0, 260);
  ctx.fillStyle = 'rgba(27,15,23,.66)';
  ctx.fillRect(0, 0, W, H);
  const win = battle.winner === 'hero';
  const y = short ? safe.t + 44 : Math.max(safe.t + 130, H * 0.24);
  write(win ? '승리' : '패배', W / 2, y, { size: short ? 40 : 66, title: true, align: 'center', color: win ? COLOR.gold : '#e6dbe0', stroke: COLOR.ink, width: 9 });
  const hits = battle.attacks.filter((a) => a.hit).length;
  write(`${battle.attacks.length}번 눌러 ${hits}번 적중`, W / 2, y + (short ? 38 : 58), { size: 17, align: 'center' });
  // 턴마다 무엇을 때렸는지
  const rh = short ? 24 : 34;
  const y1 = y + (short ? 66 : 98);
  const half = Math.min(165, W / 2 - 24);
  for (let turn = 1; turn <= battle.turn; turn++) {
    const cuts = battle.attacks.filter((a) => a.turn === turn);
    const ry = y1 + (turn - 1) * rh;
    write(`${turn}턴`, W / 2 - half, ry, { size: 15, color: COLOR.soft });
    const third = (half * 2 - 44 - 44) / CHECKS.strikes;
    if (!cuts.length) write('누르지 않음', W / 2 - half + 44, ry, { size: 15, color: COLOR.soft });
    cuts.forEach((a, i) => write(a.hit ? PARTS[a.part].name : a.off < 0 ? '빨랐음' : '늦었음', W / 2 - half + 44 + third * i, ry, { size: 15, color: a.hit ? PARTS[a.part].color : COLOR.soft }));
    write(String(cuts.reduce((n, a) => n + a.damage, 0)), W / 2 + half, ry, { size: 21, title: true, align: 'right', color: COLOR.gold });
    stick(W / 2 - half, ry + rh / 2, W / 2 + half, ry + rh / 2, 1, 'rgba(251,238,221,.18)');
  }
  const off = drift();
  if (short) {
    button('다시 하기', W - safe.r - 216, bottom - 56, 200, 52, () => restart(performance.now()));
    if (off != null && Math.abs(off) >= 8 && !tuned) button('타이밍 맞추기', safe.l + 16, bottom - 50, 160, 46, tune, false);
  } else {
    if (off != null && (Math.abs(off) >= 8 || tuned)) {
      write(tuned ? '내 손에 맞췄어요. 다음 판부터 적용돼요.' : `평균 ${(Math.abs(off) / 1000).toFixed(2)}초 ${off < 0 ? '빨리' : '늦게'} 눌렀어요`, W / 2, bottom - 146, { size: 16, align: 'center', max: W - 32 });
      if (!tuned) button('판정을 내 손에 맞추기', W / 2 - bw / 2, bottom - 126, bw, 46, tune, false);
    }
    button('다시 하기', W / 2 - bw / 2, bottom - 64, bw, 58, () => restart(performance.now()));
  }
  ctx.restore();
  if (t < 350) buttons = []; // 전투 중에 누르던 손이 바로 넘기지 않게
}

// ---------- 화면 갱신 ----------

let last = performance.now();
function frame() {
  const now = performance.now();
  const gap = now - last;
  last = now;
  // 화면이 멈췄던 동안은 고리도 멈춘 것으로 봄
  if (st.name === 'checks' && gap > 120) st.t0 += gap - 16;
  advance(now);
  if (st.name !== 'over') tuned = false;
  for (const side of ['hero', 'enemy']) trail[side] = Math.max(shown[side], trail[side] - (gap / 1000) * 22);
  moveCam(Math.min(gap, 50), now);
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  drawScene(now, Math.min(gap, 50));
  drawHud(now);
  requestAnimationFrame(frame);
}

function resize() {
  const [W, H] = [canvas.clientWidth, canvas.clientHeight];
  if (!W || !H) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const css = getComputedStyle(document.documentElement);
  const inset = (side) => parseFloat(css[`padding${side}`]) || 0;
  Object.assign(view, { W, H, dpr, safe: { t: inset('Top'), r: inset('Right'), b: inset('Bottom'), l: inset('Left') } });
  cam = null;
}

// ---------- 입력 ----------

/** 누른 시각. 브라우저가 이상한 값을 주면 지금으로 */
function pressedAt(e) {
  const now = performance.now();
  return e.timeStamp > now - 250 && e.timeStamp <= now ? e.timeStamp : now;
}
function strikeAt(time) {
  const result = judge(checks, time - st.t0 - lag(), st.used);
  if (result && !(time - st.pressed < DOUBLE)) { st.pressed = time; cutOnce(performance.now(), result); }
}
const pointOf = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  unlockSound();
  canvas.focus({ preventScroll: true });
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (st.name === 'checks') return strikeAt(pressedAt(e)); // 손을 뗄 때가 아니라 닿는 순간
  held = pointOf(e);
});
canvas.addEventListener('pointerup', (e) => {
  unlockSound(); // 터치는 손을 뗄 때부터 소리가 허용됨
  const from = held;
  held = null;
  const p = pointOf(e);
  if (from) buttons.find((b) => inside(b, from) && inside(b, p))?.tap();
});
canvas.addEventListener('pointercancel', () => { held = null; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('keydown', (e) => {
  if (e.repeat || !['Space', 'Enter'].includes(e.code)) return;
  e.preventDefault();
  unlockSound();
  if (st.name === 'checks') strikeAt(pressedAt(e));
  else if (st.name === 'command') startAttack(performance.now());
  else if (st.name === 'over' && performance.now() - st.t0 > 350) restart(performance.now());
});
// 조종 중에 화면을 벗어나면: 아직 때리지 않았으면 없던 일로, 때렸으면 거기까지
document.addEventListener('visibilitychange', () => { if (document.hidden && st.name === 'checks') st.cuts.length ? finish(performance.now()) : go('command', performance.now()); });

new ResizeObserver(resize).observe(canvas);
window.addEventListener('resize', resize);
resize();
// 자동 시험에서 상태를 볼 때 사용
window.skillcheck = { get state() { return { name: st.name, t0: st.t0, checks, battle, lag: lagMs, ready: CHECKS.ready }; } };
requestAnimationFrame(frame);
