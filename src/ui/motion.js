// 계기판의 움직임: 판·버튼·글자가 기계 장치처럼 움직이는 방법. 겉모습(색·재질)은 다루지 않습니다.
//
// 판이 나오는 순서 (사용자 지정: 준비 → 이동 → 가까워지기)
//   준비(ready)  : 걸쇠가 풀리며 가장자리가 조금 나왔다 물러남
//   이동(travel) : 먼 거리(far 배 크기)에서 레일을 따라 제자리까지. 장치마다 curve 가 다름
//   가까워지기(near) : 자리를 잡은 뒤 플레이어 쪽으로 올라와 100% 크기가 됨
// 들어갈 때는 거꾸로: 멀어진 뒤 빠져나감. 도중에 뒤집으면 그 자리에서 이어 움직입니다.
//
// 모두 '언제 시작했는지'로 계산하므로 한 프레임에 여러 번 불러도 됩니다.

import { clamp, ease, easeOut, mixNum, ui } from './core.js';
import { label, textWidth } from './text.js';

const sigmoid = (x) => x * x * (3 - 2 * x);

/** 0 → 1. 이동하는 동안 어떻게 가는지 */
export const CURVES = {
  /** 레일: 미끄러져 와서 멈춤쇠에 부딪히고 조금 되밀림 */
  rail: (x) => (x < 0.74 ? sigmoid(x / 0.74) : 1 - 0.03 * Math.sin((Math.PI * (x - 0.74)) / 0.26)),
  /** 사슬: 한 마디씩 덜컥거리며 내려오고 끝에서 무게로 흔들림 */
  chain: (x) => {
    if (x >= 0.8) return 1 - 0.022 * Math.sin((Math.PI * (x - 0.8)) / 0.1) * (1 - (x - 0.8) / 0.2);
    const k = (x / 0.8) * 4;
    return (Math.floor(k) + sigmoid(clamp((k % 1) * 1.45, 0, 1))) / 4;
  },
  /** 감개: 톱니 한 칸씩 풀려 나옴 */
  reel: (x) => { const k = Math.min(x, 0.9999) * 6; return (Math.floor(k) + sigmoid(clamp((k % 1) * 1.8, 0, 1))) / 6; },
  /** 경첩에 매달린 판: 제 무게로 떨어져 흔들리다 멈춤 (보이는 높이) */
  swing: (x) => (x >= 1 ? 1 : Math.cos((Math.PI / 2) * Math.exp(-4.6 * x) * Math.abs(Math.cos(2.5 * Math.PI * x)))),
  /** 들어 올리는 잭: 천천히 힘을 받아 올라와 걸림 */
  jack: (x) => (x < 0.86 ? (x / 0.86) ** 2 * (3 - 2 * (x / 0.86)) : 1 - 0.018 * Math.sin((Math.PI * (x - 0.86)) / 0.14)),
};

/**
 * 장치별 움직임 (ms). poke: 준비할 때 나오는 정도, far: 멀리 있을 때의 크기, close: 들어가는 시간, delay: 앞 장치를 기다리는 시간
 * 자주 여닫는 것(rail·sheet·tongue·key)은 짧게, 가끔 나오는 것은 묵직하게
 */
export const MECH = {
  rail: { ready: 70, travel: 150, near: 130, close: 170, poke: 0.06, far: 0.86, curve: CURVES.rail },
  railLate: { delay: 45, ready: 70, travel: 150, near: 130, close: 170, poke: 0.06, far: 0.86, curve: CURVES.rail },
  sheet: { ready: 70, travel: 160, near: 130, close: 170, poke: 0.07, far: 0.88, curve: CURVES.jack },
  tongue: { ready: 40, travel: 140, near: 0, close: 110, poke: 0.15, far: 1, curve: CURVES.rail },
  key: { ready: 0, travel: 110, near: 90, close: 130, poke: 0, far: 0.9, curve: CURVES.rail },
  reel: { ready: 60, travel: 260, near: 110, close: 170, poke: 0.07, far: 0.95, curve: CURVES.reel },
  flap: { ready: 0, travel: 380, near: 0, close: 130, poke: 0, far: 1, curve: CURVES.swing },
  chain: { ready: 90, travel: 340, near: 150, close: 230, poke: 0.04, far: 0.86, curve: CURVES.chain },
  jack: { ready: 160, travel: 300, near: 180, close: 220, poke: 0.05, far: 0.78, curve: CURVES.jack },
  bezel: { delay: 60, ready: 40, travel: 230, near: 0, close: 170, poke: 0.12, far: 1, curve: CURVES.rail },
  deck: { ready: 90, travel: 270, near: 200, close: 200, poke: 0.05, far: 0.8, curve: CURVES.jack },
  gate: { ready: 90, travel: 260, near: 160, close: 240, poke: 0.05, far: 0.86, curve: CURVES.rail },
};

const machines = new Map();
const HOME = { go: 1, near: 1 };
const AWAY = { go: 0, near: 0 };

function poseAt(m, spec) {
  const { delay = 0, ready, travel, near, close, poke, curve } = spec;
  const t = ui.now - m.t0 - (m.open ? delay : 0);
  if (!m.open) {
    // 먼저 멀어지고, 이어서 점점 빠르게 빠져나감
    const x = clamp(t / close, 0, 1);
    return { go: m.from.go * (1 - clamp((x - 0.18) / 0.82, 0, 1) ** 2), near: m.from.near * (1 - easeOut(clamp(x / 0.6, 0, 1))) };
  }
  let g = 0;
  if (t > 0 && t < ready) {
    const x = t / ready;
    g = x < 0.6 ? poke * easeOut(x / 0.6) : poke * (1 - 0.5 * ((x - 0.6) / 0.4));
  } else if (t >= ready) g = mixNum(ready ? poke * 0.5 : 0, 1, curve(clamp((t - ready) / travel, 0, 1)));
  const n = near ? easeOut(clamp((t - ready - travel * 0.88) / near, 0, 1)) : t >= ready + travel ? 1 : 0;
  return { go: mixNum(m.from.go, 1, g), near: mixNum(m.from.near, 1, n) };
}

/**
 * 장치의 지금 자세. go: 제자리까지 간 정도, near: 플레이어 쪽으로 온 정도
 * shown: 그려야 하는지, live: 누를 수 있는지 (거의 자리를 잡으면 가까워지는 동안에도 누를 수 있음), since: 자리를 잡은 뒤 지난 시간
 */
export function machine(id, open, spec) {
  let m = machines.get(id);
  if (!m) machines.set(id, m = { open: false, t0: -1e9, from: AWAY });
  if (m.open !== open) {
    const from = poseAt(m, spec);
    // 이미 나와 있던 만큼은 준비를 건너뜀
    Object.assign(m, { open, from, t0: ui.now - (open && from.go > 0.15 ? (spec.delay ?? 0) + spec.ready : 0) });
  }
  if (ui.reduced) {
    m.t0 = -1e9;
    return { ...(open ? HOME : AWAY), shown: open, moving: false, live: open, since: 1e9 };
  }
  const t = ui.now - m.t0;
  const arrive = (spec.delay ?? 0) + spec.ready + spec.travel;
  const moving = t < (open ? arrive + spec.near : spec.close);
  if (moving) ui.animating = true;
  return { ...(moving ? poseAt(m, spec) : open ? HOME : AWAY), shown: open || moving, moving, live: open && t >= arrive * 0.8, since: open ? t - arrive * 0.8 : 1e9 };
}

/** 다음에 그릴 때 처음부터 나오게 함 (새 게임) */
export function rewind(...ids) { for (const id of ids) machines.delete(id); }

/** 화면 밖에서 시작하는 거리. side: 나오는 쪽, pivot: 가까워질 때 기준점 */
export function outside(side, { x, y, w, h }, far, px = x + w / 2, py = y + h / 2) {
  if (side === 'left') return [-(px + (x + w - px) * far) - 6, 0];
  if (side === 'right') return [ui.W - (px + (x - px) * far) + 6, 0];
  if (side === 'up') return [0, -(py + (y + h - py) * far) - 8];
  return [0, ui.H - (py + (y - py) * far) + 6];
}

/** 판 하나를 장치에 실어 그린다. 누르는 자리는 처음부터 마지막 위치. 자리를 잡기 전에는 판만 누름을 막음 */
export function mounted(m, spec, side, box, draw, { px, py, shield } = {}) {
  if (!m.shown) return;
  const cx = px ?? box.x + box.w / 2;
  const cy = py ?? box.y + box.h / 2;
  const [dx, dy] = outside(side, box, spec.far, cx, cy);
  const k = mixNum(spec.far, 1, m.near);
  const { ctx } = ui;
  ctx.save();
  ctx.translate(cx + dx * (1 - m.go), cy + dy * (1 - m.go));
  ctx.scale(k, k);
  ctx.translate(-cx, -cy);
  if (shield && !ui.locked && m.since < 0) ui.hits.push({ id: shield, x0: box.x, y0: box.y, x1: box.x + box.w, y1: box.y + box.h });
  whileLocked(!m.live, draw);
  ctx.restore();
}

/** on 이면 누를 수 없게 그림 */
export function whileLocked(on, draw) {
  const was = ui.locked;
  ui.locked = was || on;
  try { return draw(); } finally { ui.locked = was; }
}

// ---------- 값이 바뀌는 장치 (ease 의 curve 로 씀) ----------

/** 래칫: 뒤로 조금 당겼다가 한 칸 넘어가 걸림 */
export const notch = (x) => (x < 0.25 ? -0.14 * Math.sin((Math.PI * x) / 0.25) : 1 - Math.exp(-7 * ((x - 0.25) / 0.75)) * Math.cos(9 * ((x - 0.25) / 0.75)));
/** 걸림쇠: 준비 없이 바로 따라가 칸에 걸림 (손으로 끄는 노브) */
export const detent = (x) => (x >= 1 ? 1 : 1 - Math.exp(-6 * x) * Math.cos(6.5 * x));
/** 나이프 스위치: 반대로 버티다가 넘어가 끝에 부딪힘 */
export const snapOver = (x) => (x < 0.32 ? -0.1 * Math.sin((Math.PI * x) / 0.64) : x < 0.62 ? mixNum(-0.1, 1, ((x - 0.32) / 0.3) ** 2) : 1 - 0.12 * Math.abs(Math.sin((2 * Math.PI * (x - 0.62)) / 0.38)) * (1 - (x - 0.62) / 0.38));

// ---------- 버튼 ----------

const presses = new Map(); // id → { down, up }
const PLUNGE = 55;
const SHORTEST = 75; // 톡 눌러도 이만큼은 들어간 것이 보임

export function pressDown(id) { presses.set(id, { down: performance.now(), up: null }); }
export function pressUp(id) {
  const p = presses.get(id);
  if (p && p.up == null) p.up = performance.now();
}

/** 버튼이 들어간 깊이. 0 = 나와 있음, 1 = 끝까지, 음수 = 튀어 오름. rest: 걸려 있는 깊이, heavy: 큰 레버 */
export function keyDepth(id, rest = 0, heavy = false) {
  const p = presses.get(id);
  if (ui.reduced) return ui.pressId === id ? 1 : rest;
  if (!p) return rest;
  const plunge = heavy ? PLUNGE * 1.6 : PLUNGE;
  const start = p.up == null ? null : Math.max(p.up, p.down + (heavy ? SHORTEST * 1.4 : SHORTEST));
  if (start == null || ui.now < start) {
    const x = clamp((ui.now - p.down) / plunge, 0, 1);
    if (x < 1 || start != null) ui.animating = true;
    return mixNum(rest, 1, easeOut(x));
  }
  const t = ui.now - start;
  const back = heavy ? 95 : 60;
  if (t > back * 5) { presses.delete(id); return rest; }
  ui.animating = true;
  return rest + (1 - rest) * Math.exp(-t / back) * Math.cos(t / (back * 0.62));
}

/** 잠긴 버튼을 눌렀을 때 덜컥거리는 거리 */
export function keyRattle(id) {
  const p = presses.get(id);
  const t = p ? ui.now - p.down : 1e9;
  if (ui.reduced || t > 200) return 0;
  ui.animating = true;
  return Math.sin(t / 13) * 2 * (1 - t / 200);
}

/** 판이 자리를 잡은 뒤 버튼이 차례로 솟아오름. since: machine 의 since, i: 몇 번째 */
export function rising(since, i, x, y, w, h, draw) {
  const t = ui.reduced ? 1e9 : since - Math.min(i, 9) * 24;
  if (t >= 170) return draw();
  ui.animating = true;
  const k = mixNum(0.84, 1, t <= 0 ? 0 : detent(t / 170));
  const { ctx } = ui;
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.scale(k, k);
  ctx.translate(-x - w / 2, -y - h / 2);
  draw();
  ctx.restore();
}

// ---------- 표시창 ----------

const shows = new Map(); // id → { key, prev, t0, dir, frame }

/** 표시창의 내용이 바뀌었는지 지켜본다. 직전 화면에 없었으면 움직이지 않고 바로 보여줌. x: 넘어간 정도 (바뀌는 중이 아니면 null) */
function watchKey(id, key, ms, dir) {
  let s = shows.get(id);
  if (!s) shows.set(id, s = { key, prev: key, t0: -1e9, dir: 1, frame: ui.frame });
  if (s.key !== key) Object.assign(s, { prev: s.key, key, dir, t0: ui.reduced || ui.frame - s.frame > 1 ? -1e9 : ui.now });
  s.frame = ui.frame;
  const x = (ui.now - s.t0) / ms;
  if (x >= 1 || ui.reduced) return { ...s, x: null };
  ui.animating = true;
  return { ...s, x: clamp(x, 0, 1) };
}

/** 넘김판(역의 안내판처럼): 가운데 축을 돌아 다음 글이 나옴. draw(key) 의 값을 돌려줌 */
export function flip(id, key, cy, draw, ms = 210) {
  if (ui.measuring) return draw(key);
  const s = watchKey(id, key, ms, 1);
  if (s.x == null) return draw(key);
  const first = s.x < 0.45;
  const k = first ? 1 - (s.x / 0.45) ** 2 : detent((s.x - 0.45) / 0.55);
  const { ctx } = ui;
  ctx.save();
  ctx.translate(0, cy);
  ctx.scale(1, Math.max(0.02, k));
  ctx.translate(0, -cy);
  const out = draw(first ? s.prev : key);
  ctx.restore();
  return out;
}

/** 회전 드럼: 창 안에서 이전 내용이 밀려 나가고 다음 내용이 돌아 들어와 걸림. axis 'x' = 가로, dir: 도는 방향 */
export function drum(id, key, { x, y, w, h }, draw, { axis = 'y', dir = 1, ms = 230 } = {}) {
  if (ui.measuring) return;
  const s = watchKey(id, key, ms, dir);
  if (s.x == null) return void draw(key);
  const k = notch(s.x);
  const { ctx } = ui;
  const at = (d) => (axis === 'x' ? ctx.translate(d * w * s.dir, 0) : ctx.translate(0, d * h * s.dir));
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.save();
  at(-k);
  whileLocked(true, () => draw(s.prev));
  ctx.restore();
  at(1 - k);
  draw(key);
  ctx.restore();
}

/** 숫자 바퀴: 주행 거리계처럼 숫자가 굴러 넘어감. (cx, cy) 가운데, w·h 는 창의 크기. draw(값) */
export function counter(id, value, cx, cy, w, h, draw) {
  if (ui.measuring) return;
  const v = ease(`count-${id}`, value, 190, detent);
  const lo = Math.floor(v);
  const part = v - lo;
  if (part < 0.004 || part > 0.996) return void draw(Math.round(v));
  const { ctx } = ui;
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - w / 2, cy - h / 2, w, h);
  ctx.clip();
  ctx.translate(0, part * h);
  draw(lo);
  ctx.translate(0, -h);
  draw(lo + 1);
  ctx.restore();
}

const reels = new Map(); // id → { text, t0, frame }
export const REEL = { wait: 30, turn: 440, stagger: 45 };

/** 바퀴가 넘어간 칸 수. 뒤로 조금 당겼다가 빠르게 돌고, 느려지며 숫자를 조금 지나쳤다가 걸림 */
function reelPos(total, x) {
  if (x <= 0) return 0;
  if (x < 0.12) return -0.3 * Math.sin((Math.PI * x) / 0.12);
  if (x < 0.8) return (total + 0.28) * (1 - (1 - (x - 0.12) / 0.68) ** 2.4);
  return x >= 1 ? total : total + 0.28 * Math.cos(((x - 0.8) / 0.2) * Math.PI * 1.5) * (1 - (x - 0.8) / 0.2);
}

/**
 * 주행 거리계: 글자마다 바퀴가 따로 있어 0 부터 한 바퀴 넘게 돌고, 왼쪽부터 차례로 걸림. 숫자가 아닌 글자는 그대로 ('/' 뒤의 최대값도)
 * 새로 나타나거나 값이 바뀌면 돈다. ready 가 false 면 0 에서 기다림. order: 옆 칸보다 늦게 도는 순서, h: 창의 높이
 */
export function odometer(id, text, cx, cy, h, { ready = true, order = 0, max = Infinity, ...opts } = {}) {
  if (ui.measuring) return;
  let r = reels.get(id);
  if (!r) reels.set(id, r = { text, t0: ui.now, frame: ui.frame });
  if (!ready || r.text !== text || ui.frame - r.frame > 1) Object.assign(r, { text, t0: ui.now });
  r.frame = ui.frame;
  const chars = [...text];
  const { wait, turn, stagger } = REEL;
  const t = ui.now - r.t0 - wait;
  const start = (i) => (order + i) * stagger;
  if (ui.reduced || t >= start(chars.length - 1) + turn) return void label(text, cx, cy, { ...opts, max, align: 'center' });
  ui.animating = true;
  const { ctx } = ui;
  const full = textWidth(text, opts);
  const k = Math.min(1, max / full);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - max / 2, cy - h / 2, max, h);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.scale(k, k);
  const fixed = text.includes('/') ? text.indexOf('/') : chars.length;
  let x = -full / 2;
  chars.forEach((ch, i) => {
    const w = textWidth(ch, opts);
    const mid = x + w / 2;
    x += w;
    const put = (c, y) => label(c, mid, y, { ...opts, align: 'center' });
    if (i > fixed || !/\d/.test(ch)) return void put(ch, 0);
    const pos = reelPos(Number(ch) + 10, clamp((t - start(i)) / turn, 0, 1));
    const lo = Math.floor(pos);
    const digit = (n) => ((n % 10) + 10) % 10;
    put(digit(lo), (pos - lo) * h);
    put(digit(lo + 1), (pos - lo - 1) * h);
  });
  ctx.restore();
}
