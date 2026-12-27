// 스킬체크 전투의 시작점: 진행, 입력, 화면 배치.
//
// 진행 (st.name)
//   command 적을 고름 → checks 조종 화면(스킬체크가 지나감) → strike 때림 → enemy 적의 차례 → command … → over 결과
// 판정은 누른 순간의 시각(event.timeStamp)으로 하고 규칙(rules.js)의 judge 에 맡깁니다. 그린 횟수에는 영향받지 않습니다.

import { CHECKS, FIGHTERS, PARTS } from './data.js';
import { enemyStrikes, heroStrikes, judge, makeChecks, newBattle } from './rules.js';
import { box, clamp, COLOR, easeOut, mix, smooth, span, stick, view, write, writeLines } from './draw.js';
import { drawBack, drawBurst, drawEnemy, drawHero, PART_AT } from './art.js';
import { playSound, unlockSound } from './sound.js';

const canvas = document.getElementById('game');
view.ctx = canvas.getContext('2d', { alpha: false });
const ctx = view.ctx;
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

// ---------- 진행 ----------

const HERO_X = -46; // 서 있는 곳
const ENEMY_X = 46;
const POISE_X = ENEMY_X - 66; // 조종 화면에서 칼을 겨누는 곳
const STRIKE = { hit: 130, stop: 100, ms: 1050 }; // 닿을 때까지, 순간 정지, 전체
const FOE = { raise: 380, hit: 470, ms: 1050 };
const LATE = 160; // 마지막 고리가 지난 뒤 기다려 주는 시간

let battle = newBattle();
let st = { name: 'command', t0: performance.now() };
let checks = [];
let played = 0; // 끝낸 공격 수 (안내를 언제까지 보여줄지)
const shown = { hero: battle.hero, enemy: battle.enemy }; // 화면에 보이는 체력
const trail = { hero: battle.hero, enemy: battle.enemy }; // 뒤따라 줄어드는 체력
let cam = null; // 지금 카메라 { x, y, s }

const go = (name, now, more = {}) => { st = { name, t0: now, ...more }; };

function restart(now) {
  battle = newBattle();
  Object.assign(shown, { hero: battle.hero, enemy: battle.enemy });
  Object.assign(trail, shown);
  go('command', now);
}

function startAttack(now) {
  checks = makeChecks();
  go('checks', now, { rung: new Set() });
  playSound('rush');
}

/** 공격을 끝낸다. result 가 null 이면 끝까지 누르지 않음 */
function finishAttack(now, result) {
  const damage = heroStrikes(battle, checks, result);
  played += 1;
  go('strike', now, { result, damage, landed: false });
  playSound(result ? 'swing' : 'miss');
}

/** 시간이 되어 저절로 일어나는 일 */
function advance(now) {
  const t = now - st.t0;
  if (st.name === 'checks') {
    checks.forEach((c, i) => { if (t >= c.from && !st.rung.has(i)) { st.rung.add(i); playSound('ring', c.part); } });
    if (t > checks.at(-1).until + lag() + LATE) finishAttack(now, null);
  } else if (st.name === 'strike') {
    if (!st.landed && t >= STRIKE.hit) {
      st.landed = true;
      shown.enemy = battle.enemy;
      if (st.damage) playSound('hit', st.damage);
      else if (st.result) playSound('miss');
      if (battle.winner) { playSound('fall'); playSound('win'); }
    }
    if (t >= STRIKE.ms + (battle.winner ? 700 : 0)) {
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

function wantedCam() {
  const { W, H } = view;
  const wide = W > H;
  if (st.name === 'checks' || st.name === 'strike') return { x: ENEMY_X - 15, y: wide ? -48 : -50, s: Math.min(W / 112, (H * (wide ? 0.6 : 0.56)) / 112) };
  return { x: 0, y: wide ? -44 : -52, s: Math.min(W / 172, (H * 0.56) / 112) };
}
function moveCam(dt) {
  const to = wantedCam();
  const k = cam ? 1 - Math.exp(-dt / (calm.matches ? 1 : 95)) : 1;
  cam = { x: mix(cam?.x ?? 0, to.x, k), y: mix(cam?.y ?? 0, to.y, k), s: mix(cam?.s ?? 0, to.s, k) };
}
const eye = () => ({ x: view.W / 2, y: view.H * 0.5 });
function applyCam() {
  const e = eye();
  ctx.translate(e.x, e.y);
  ctx.scale(cam.s, cam.s);
  ctx.translate(-cam.x, -cam.y);
}
/** 전장 좌표 → 화면 좌표 */
const toScreen = (x, y) => ({ x: eye().x + (x - cam.x) * cam.s, y: eye().y + (y - cam.y) * cam.s });

// ---------- 전장 ----------

/** 떠 있는 고리 중 누를 순간이 가장 먼저 오는 것 */
const nextCheck = (t) => checks.find((c) => t <= c.until && t >= c.from);

const partSpot = (part) => ({ x: ENEMY_X + PART_AT[part].x, y: PART_AT[part].y });

function drawScene(now) {
  const t = now - st.t0;
  const hero = { t: now, aim: -0.55, lean: 0 };
  const foe = { t: now, rage: 1 - battle.enemy / FIGHTERS.enemy.hp };
  let hx = HERO_X;
  let jolt = 0;
  let burst = null;
  if (st.name === 'checks') {
    const c = nextCheck(t) ?? checks.at(-1);
    const p = partSpot(c.part);
    hx = mix(HERO_X, POISE_X, smooth(span(t, 0, 420)));
    st.aim = mix(st.aim ?? -0.55, Math.atan2(p.y + 65, p.x - POISE_X - 4), 0.2);
    Object.assign(hero, { aim: st.aim, lean: smooth(span(t, 100, 320)) });
    if (t >= c.from && t <= c.until) foe.mark = c.part;
  } else if (st.name === 'strike') {
    // 맞는 순간 잠깐 멈췄다가 이어짐
    const u = t < STRIKE.hit ? t : Math.max(STRIKE.hit, t - (calm.matches || !st.damage ? 0 : STRIKE.stop));
    const back = smooth(span(u, 520, 330));
    if (st.result) {
      const p = partSpot(st.result.part);
      const aim = Math.atan2(p.y + 65, p.x - POISE_X - 4);
      const cut = easeOut(span(u, 0, STRIKE.hit));
      hx = mix(mix(POISE_X, p.x - 30, cut), HERO_X, back);
      Object.assign(hero, { aim: mix(aim - 1.5 + 2.3 * cut, -0.55, back), lean: 1 - back });
      if (st.damage && st.landed) {
        const since = t - STRIKE.hit;
        burst = { ...p, k: span(since, 0, 620) };
        foe.white = since < 90 ? st.result.part : null;
        foe.hurt = (st.damage / 14) * easeOut(span(u, STRIKE.hit, 70)) * (1 - smooth(span(u, STRIKE.hit + 160, 380)));
        jolt = st.damage * 0.75 * (1 - span(since, 0, 300)) ** 2;
      }
    } else {
      hx = mix(POISE_X, HERO_X, back);
      hero.lean = 1 - back;
    }
  } else if (st.name === 'enemy') {
    const near = smooth(span(t, 120, 300)) * (1 - smooth(span(t, 700, 320)));
    foe.x = -34 * near;
    foe.raise = smooth(span(t, 60, 300));
    foe.blow = easeOut(span(t, FOE.raise, 90)) * (1 - smooth(span(t, 720, 300)));
    if (foe.blow === 0 && t > 720) foe.raise = 0;
    else foe.raise *= 1 - smooth(span(t, 720, 300));
    if (st.landed) {
      const since = t - FOE.hit;
      hero.white = since < 80;
      hx -= 12 * easeOut(span(since, 0, 110)) * (1 - smooth(span(since, 200, 330)));
      jolt = 8 * (1 - span(since, 0, 280)) ** 2;
      burst = { x: HERO_X + 4, y: -56, k: span(since, 0, 480) };
    }
  }
  if (battle.winner === 'hero' && (st.name === 'over' || st.landed)) foe.down = st.name === 'over' ? 1 : smooth(span(t, 330, 700));
  if (battle.winner === 'enemy' && (st.name === 'over' || st.landed)) hero.down = st.name === 'over' ? 1 : smooth(span(t, 620, 600));

  if (calm.matches) jolt = 0;
  ctx.save();
  ctx.translate(Math.sin(now / 11) * jolt, Math.cos(now / 14) * jolt);
  drawBack(applyCam, now);
  applyCam();
  const figure = (x, draw, look) => { ctx.save(); ctx.translate(x, 0); draw(look); ctx.restore(); };
  figure(ENEMY_X + (foe.x ?? 0), drawEnemy, foe);
  if (st.name === 'command') drawTarget(t);
  figure(hx, drawHero, hero);
  if (st.name === 'strike' && st.result) drawSlash(t, partSpot(st.result.part));
  if (burst) drawBurst(burst.x, burst.y, burst.k, st.damage ?? 5, battle.attacks.length);
  ctx.restore();
}

/** 고를 수 있는 적을 가리키는 표시 */
function drawTarget(t) {
  const y = -122 + (calm.matches ? 0 : Math.sin(t / 260) * 3);
  ctx.beginPath();
  ctx.moveTo(ENEMY_X - 9, y - 10);
  ctx.lineTo(ENEMY_X + 5, y - 10);
  ctx.lineTo(ENEMY_X - 2, y);
  ctx.closePath();
  ctx.fillStyle = COLOR.gold;
  ctx.strokeStyle = COLOR.ink;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.fill();
}

function drawSlash(t, p) {
  const k = span(t, 60, 260);
  if (k <= 0 || k >= 1) return;
  ctx.save();
  ctx.globalAlpha = 1 - k;
  const d = 34 * easeOut(k);
  ctx.beginPath();
  ctx.moveTo(p.x - d, p.y - d * 0.75);
  ctx.quadraticCurveTo(p.x + 5, p.y - 5, p.x + d, p.y + d * 0.75);
  ctx.quadraticCurveTo(p.x - 5, p.y + 5, p.x - d, p.y - d * 0.75);
  ctx.fillStyle = st.damage ? '#fff' : 'rgba(255,255,255,.5)';
  ctx.fill();
  ctx.restore();
}

// ---------- 스킬체크 ----------

// 남은 시간 → 반지름 (전장 단위). 모든 고리가 같은 식을 쓰므로 고리가 클수록 나중에 옴.
// 멀리 있을 때는 천천히, 누를 순간에 가까울수록 빠르게 줄어서 여러 개가 떠 있어도 서로 덜 겹침
const RING = { goal: 8.5, spread: 14.5, pace: 480 };
const ringAt = (ms) => Math.max(0.6, RING.goal + RING.spread * (1 - Math.exp(-ms / RING.pace)));

/** 떠 있는 고리들. 나중에 올 것부터 그려서 다음 차례가 맨 위에 옴 */
function drawRings(now) {
  const t = now - st.t0; // 판정과 같은 시계. lag 는 누를 때만 뺌
  const next = nextCheck(t);
  const up = checks.filter((c) => t >= c.from && t <= c.until);
  for (const c of up.toReversed()) drawRing(c, t, c === next);
  for (const [i, c] of [...up.entries()].reverse()) drawRingName(c, t, i);
}

/** 줄어드는 하얀 고리와 부위 색의 띠. 띠의 두께가 곧 판정 범위 */
function drawRing(c, t, next) {
  const spot = partSpot(c.part);
  const p = toScreen(spot.x, spot.y);
  const outer = ringAt(c.window) * cam.s;
  const inner = ringAt(-c.window) * cam.s;
  const live = Math.abs(c.at - t) <= c.window;
  const { color } = PARTS[c.part];
  ctx.save();
  ctx.globalAlpha = span(t, c.from, 120) * (next ? 1 : 0.72);
  const ring = (r, width, col) => { ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.lineWidth = width; ctx.strokeStyle = col; ctx.stroke(); };
  ring((outer + inner) / 2, outer - inner + 5, COLOR.ink);
  ring((outer + inner) / 2, outer - inner, live ? '#fff' : color);
  const r = ringAt(c.at - t) * cam.s;
  ring(r, next ? 9 : 6, COLOR.ink);
  ring(r, next ? 5 : 3, live ? COLOR.red : next ? '#fff' : color);
  ctx.restore();
}

/** 부위 이름과 피해, 가운데에 몇 번째로 오는지(turn, 0 이 다음 차례). 다음 차례가 크게 보임 */
const NAME_AT = { leg: [0, 19], arm: [-7, -19], body: [6, -19], head: [0, -19] };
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

/** 부위별 피해와 아직 나오지 않은 체크. 지나간 것은 어두워짐. '?' 는 아무 부위나 한 번 더 */
function drawChips(now, y) {
  const { W } = view;
  const ids = [...Object.keys(PARTS), 'extra'];
  const w = Math.min(74, (W - 32 - 6 * 4) / 5);
  const x0 = W / 2 - (w * 5 + 24) / 2;
  const t = now - st.t0;
  const live = st.name === 'checks' ? checks : [];
  const next = nextCheck(t);
  ids.forEach((id, i) => {
    // 같은 부위가 두 번째로 나오면 '?' 자리
    const c = id === 'extra' ? live.find((d, k) => t >= d.from && live.findIndex((e) => e.part === d.part) < k) : live.find((d) => d.part === id);
    const on = !!c && c === next;
    const past = !!c && t > c.until;
    const color = PARTS[c?.part ?? id]?.color;
    const kill = id !== 'extra' && PARTS[id].damage >= battle.enemy;
    const x = x0 + i * (w + 6);
    ctx.save();
    if (past) ctx.globalAlpha = 0.32;
    box(x, y, w, 52, 9, on ? color : 'rgba(27,15,23,.86)', kill ? COLOR.gold : c && t >= c.from ? color : 'rgba(251,238,221,.3)', kill ? 3 : 2);
    const ink = on ? COLOR.ink : COLOR.text;
    write(id === 'extra' && !c ? '한 번 더' : PARTS[c?.part ?? id].name, x + w / 2, y + 16, { size: 14, align: 'center', color: ink, max: w - 8 });
    write(id === 'extra' && !c ? '?' : String(PARTS[c?.part ?? id].damage), x + w / 2, y + 36, { size: 21, title: true, align: 'center', color: on ? COLOR.ink : color ?? COLOR.gold });
    ctx.restore();
  });
}

function drawStrikeText(t) {
  if (!st.landed) return;
  const since = t - STRIKE.hit;
  const { result, damage } = st;
  const p = result ? partSpot(result.part) : { x: ENEMY_X - 8, y: -70 };
  const s = toScreen(p.x, p.y);
  const pop = calm.matches ? 1 : 1 + 0.8 * (1 - easeOut(span(since, 0, 170)));
  const x = clamp(s.x, 100, view.W - 100);
  const y = Math.max(view.safe.t + 130, s.y - 34 - 22 * easeOut(span(since, 0, 500)));
  const { off } = result ?? {};
  ctx.save();
  ctx.globalAlpha = 1 - span(since, 720, 180);
  if (damage) {
    write(String(damage), x, y, { size: (44 + damage * 1.9) * pop, title: true, align: 'center', color: '#fff', stroke: '#a3151c', width: 11 });
    write(battle.winner ? '격파!' : `${PARTS[result.part].name} 적중`, x, y + 48 + damage, { size: 24, title: true, align: 'center', color: COLOR.gold, stroke: COLOR.ink, width: 7 });
  } else {
    write(!result ? '때를 놓쳤어요' : off < 0 ? '빨랐어요' : '늦었어요', x, y, { size: 36 * Math.min(pop, 1.3), title: true, align: 'center', color: '#e6dbe0', stroke: COLOR.ink, width: 9 });
    if (result) write(`${PARTS[result.part].name} · ${(Math.abs(off) / 1000).toFixed(2)}초 차이`, x, y + 36, { size: 17, align: 'center', stroke: COLOR.ink, width: 5 });
  }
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
      if (!played) writeLines('공격하면 부위마다 고리가 떠요. 숫자는 오는 순서예요. 때리고 싶은 부위에서 한 번만 누르세요.', W / 2, bottom - 190, Math.min(inner, 420), { size: 16, stroke: COLOR.ink });
    }
    ctx.restore();
    // 적을 직접 눌러도 공격
    const a = toScreen(ENEMY_X - 44, -128);
    const b = toScreen(ENEMY_X + 36, 4);
    buttons.push({ x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y, tap: () => startAttack(performance.now()) });
  } else if (st.name === 'checks') {
    drawRings(now);
    drawChips(now, bottom - (short ? 50 : 72));
    if (played < 2 && !short) write('하얀 고리가 띠에 겹칠 때 화면을 누르세요', W / 2, bottom - 96, { size: 16, align: 'center', stroke: COLOR.ink, max: inner });
  } else if (st.name === 'strike') drawStrikeText(t);
  else if (st.name === 'enemy' && st.landed) {
    const p = toScreen(HERO_X, -104);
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
  write(`공격 ${battle.attacks.length}번 중 ${hits}번 적중`, W / 2, y + (short ? 38 : 58), { size: 17, align: 'center' });
  // 공격마다 무엇을 때렸는지
  const rows = battle.attacks;
  const rh = short ? 24 : 34;
  const y1 = y + (short ? 66 : 98);
  rows.forEach((a, i) => {
    const ry = y1 + i * rh;
    write(`${i + 1}`, W / 2 - 120, ry, { size: 16, color: COLOR.soft });
    write(a.part ? PARTS[a.part].name : '누르지 않음', W / 2 - 88, ry, { size: 17 });
    write(a.hit ? String(a.damage) : a.part ? (a.off < 0 ? '빨랐음' : '늦었음') : '-', W / 2 + 120, ry, { size: a.hit ? 21 : 16, title: a.hit, align: 'right', color: a.hit ? COLOR.gold : COLOR.soft });
    stick(W / 2 - 120, ry + rh / 2, W / 2 + 120, ry + rh / 2, 1, 'rgba(251,238,221,.18)');
  });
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
  moveCam(Math.min(gap, 50));
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  drawScene(now);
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
  const result = judge(checks, time - st.t0 - lag());
  if (result) finishAttack(performance.now(), result);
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
// 조종 중에 화면을 벗어나면 그 공격은 없던 일로
document.addEventListener('visibilitychange', () => { if (document.hidden && st.name === 'checks') go('command', performance.now()); });

new ResizeObserver(resize).observe(canvas);
window.addEventListener('resize', resize);
resize();
// 자동 시험에서 상태를 볼 때 사용
window.skillcheck = { get state() { return { name: st.name, t0: st.t0, checks, battle, lag: lagMs, ready: CHECKS.ready }; } };
requestAnimationFrame(frame);
