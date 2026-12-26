// 게임 UI 부품: 글, 놋쇠 판, 버튼, 톱니, 아이콘, 스크롤, 누를 수 있는 영역.
// 모두 캔버스에 직접 그립니다. 매 프레임 화면 전체를 다시 그리고, 그리면서 누를 수 있는 영역(hits)을 등록합니다.
// 좌표 단위는 CSS 픽셀이 아니라 화면 크기에 맞춰 늘고 주는 'UI 단위'(1단위 = ui.s CSS 픽셀)입니다.

export const PAL = {
  ink: '#0d0b0a', iron: '#1b1714', iron2: '#2a231d', iron3: '#3a3028', edge: '#57483a',
  brass: '#c9964a', brassHi: '#f3d596', brassLo: '#7a5526', gold: '#ffcf6b',
  text: '#f6ead2', soft: '#d3c3a6', muted: '#a18f76',
  move: '#6ea8ff', attack: '#ff8f5a', device: '#4fe0c8', watch: '#c99cff', charge: '#ffa95c', synergy: '#c9ee6e', none: '#b9a98e',
  warn: '#ff9a86', good: '#62d98b',
};
const FONT_TITLE = "'Black Han Sans', 'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
const FONT_BODY = "'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";

export const ui = {
  ctx: null, W: 0, H: 0, s: 1, dpr: 1, now: 0,
  safe: { t: 0, r: 0, b: 0, l: 0 },
  hits: [], scrolls: new Map(), clip: null, locked: false,
  measuring: false, // 그리지 않고 높이만 재는 중
  animating: false, // 다음 프레임도 그려야 하는지
  reduced: false,
  pointer: null, // 마우스 위치 (터치는 null)
  pressId: null, hoverId: null,
};

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const mixNum = (a, b, t) => a + (b - a) * t;
export const easeOut = (t) => 1 - (1 - t) ** 3;

// ---------- 부드러운 값 변화 ----------

const eased = new Map();
/** id 의 값을 target 까지 ms 동안 부드럽게 움직인 현재 값 */
export function ease(id, target, ms = 220) {
  let e = eased.get(id);
  if (!e || ui.reduced) {
    e = { from: target, to: target, t0: ui.now };
    eased.set(id, e);
    return target;
  }
  const at = () => mixNum(e.from, e.to, easeOut(clamp((ui.now - e.t0) / ms, 0, 1)));
  if (e.to !== target) Object.assign(e, { from: at(), to: target, t0: ui.now });
  if (ui.now - e.t0 < ms) ui.animating = true;
  return at();
}
/** 0~1 을 오가는 반짝임. 움직임 줄이기에서는 멈춤 */
export function glow(period = 1200) {
  if (ui.reduced) return 1;
  ui.animating = true;
  return 0.5 + 0.5 * Math.sin((ui.now / period) * Math.PI * 2);
}

// ---------- 글 ----------

// 그림 문자로 바뀌어 보이지 않게 글자 모양으로 고정
const plain = (str) => String(str).replace(/[⚡⚔]\uFE0E?/gu, (c) => `${c[0]}\uFE0E`);
// 제목 글꼴은 획이 굵어 작으면 뭉개지므로, 작은 글은 본문 글꼴의 굵은 글씨로 바꿈 (title: 'always' 는 예외)
const fontOf = ({ size = 14, title = false, bold = 400 }) => (title && size < 16.5 && title !== 'always' ? `800 ${size}px ${FONT_BODY}` : title ? `400 ${size}px ${FONT_TITLE}` : `${bold} ${size}px ${FONT_BODY}`);
const widths = new Map();
const wraps = new Map();
const askedGlyphs = new Set();

export function forgetTextSizes() {
  widths.clear();
  wraps.clear();
}
/** 한글 웹폰트는 글자 묶음별로 나뉘어 있어, 처음 쓰는 글자가 나올 때마다 그 묶음을 불러온다 */
function askFont(font, str) {
  let fresh = '';
  for (const ch of str) {
    const k = font[0] + (font.includes('Black Han') ? 't' : 'b') + ch;
    if (!askedGlyphs.has(k)) { askedGlyphs.add(k); fresh += ch; }
  }
  if (fresh) document.fonts?.load(font, fresh).catch(() => {});
}
export function textWidth(str, opts = {}) {
  const font = fontOf(opts);
  const t = plain(str);
  const k = `${font}|${t}`;
  let w = widths.get(k);
  if (w == null) {
    askFont(font, t);
    ui.ctx.font = font;
    w = ui.ctx.measureText(t).width;
    if (widths.size > 4000) widths.clear();
    widths.set(k, w);
  }
  return w;
}

/** 한 줄 글. max 를 주면 넘칠 때 글자를 줄이고(최소 75%), 그래도 넘치면 말줄임 */
export function label(str, x, y, opts = {}) {
  let { size = 14 } = opts;
  const { color = PAL.text, align = 'left', max, stroke, strokeWidth = 4, alpha } = opts;
  let t = plain(str);
  if (max && textWidth(t, opts) > max) {
    size = Math.max(size * 0.75, (size * max) / textWidth(t, opts));
    const o = { ...opts, size };
    while (t.length > 1 && textWidth(t, o) > max + 0.5) t = `${t.replace(/…$/, '').slice(0, -1)}…`;
  }
  const o = { ...opts, size };
  const w = textWidth(t, o);
  if (ui.measuring) return w;
  const { ctx } = ui;
  if (alpha != null) { ctx.save(); ctx.globalAlpha *= alpha; }
  ctx.font = fontOf(o);
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = strokeWidth;
    ctx.lineJoin = 'round';
    ctx.strokeText(t, x, y);
  }
  ctx.fillStyle = color;
  ctx.fillText(t, x, y + size * 0.04);
  if (alpha != null) ctx.restore();
  return w;
}

/** 띄어쓰기에서 줄을 바꾸고, 한 낱말이 너무 길 때만 글자에서 자른다 */
export function wrapText(str, width, opts = {}) {
  const k = `${fontOf(opts)}|${width.toFixed(1)}|${str}`;
  if (wraps.has(k)) return wraps.get(k);
  const lines = [];
  let line = '';
  for (const word of String(str).split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (textWidth(next, opts) <= width) { line = next; continue; }
    if (line) lines.push(line);
    line = '';
    for (const ch of word) {
      if (line && textWidth(line + ch, opts) > width) { lines.push(line); line = ''; }
      line += ch;
    }
  }
  if (line) lines.push(line);
  if (wraps.size > 1500) wraps.clear();
  wraps.set(k, lines);
  return lines;
}
/** 여러 줄 글. y 는 윗변. 차지한 높이를 돌려줌 */
export function para(str, x, y, width, opts = {}) {
  const lh = (opts.size ?? 14) * (opts.lead ?? 1.42);
  const lines = wrapText(str, width, opts);
  const px = opts.align === 'center' ? x + width / 2 : x;
  if (!ui.measuring) lines.forEach((l, i) => label(l, px, y + lh * (i + 0.5), opts));
  return lines.length * lh;
}

/** 그리지 않고 높이만 잰다 */
export function measure(fn) {
  const was = ui.measuring;
  ui.measuring = true;
  try { return fn(); } finally { ui.measuring = was; }
}

// ---------- 도형 ----------

/** 모서리를 비스듬히 깎은 판 모양 */
export function cutPath(x, y, w, h, cut) {
  const { ctx } = ui;
  const c = Math.min(cut, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.lineTo(x, y + c);
  ctx.closePath();
}
function vertical(y, h, ...stops) {
  const g = ui.ctx.createLinearGradient(0, y, 0, y + h);
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
  return g;
}
export function fillRect(x, y, w, h, color) {
  if (ui.measuring) return;
  ui.ctx.fillStyle = color;
  ui.ctx.fillRect(x, y, w, h);
}

/** 놋쇠 테두리를 두른 무쇠 판. rivets: 모서리 못 */
export function plate(x, y, w, h, { cut = 12, rivets = true, edge = PAL.brass, alpha = 0.96 } = {}) {
  if (ui.measuring) return;
  const { ctx } = ui;
  ctx.save();
  cutPath(x + 1, y + 5, w - 2, h, cut);
  ctx.fillStyle = 'rgba(0,0,0,.45)';
  ctx.fill();
  ctx.globalAlpha *= alpha;
  cutPath(x, y, w, h, cut);
  ctx.fillStyle = vertical(y, h, PAL.iron3, PAL.iron, '#15110f');
  ctx.fill();
  ctx.restore();
  cutPath(x + 1.5, y + 1.5, w - 3, h - 3, cut - 0.6);
  ctx.strokeStyle = vertical(y, h, PAL.brassHi, edge, PAL.brassLo);
  ctx.lineWidth = 3;
  ctx.stroke();
  cutPath(x + 5.5, y + 5.5, w - 11, h - 11, cut - 2.5);
  ctx.strokeStyle = 'rgba(0,0,0,.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (rivets) {
    const d = cut * 0.55 + 6;
    for (const [px, py] of [[x + d, y + d], [x + w - d, y + d], [x + d, y + h - d], [x + w - d, y + h - d]]) rivet(px, py);
  }
}
function rivet(x, y, r = 2.6) {
  const { ctx } = ui;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  ctx.fillStyle = PAL.brassLo;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x - r * 0.25, y - r * 0.3, r * 0.55, 0, 7);
  ctx.fillStyle = PAL.brassHi;
  ctx.fill();
}
/** 안쪽으로 파인 칸 */
export function well(x, y, w, h, { cut = 6, edge = PAL.edge, fill = 'rgba(10,8,7,.72)' } = {}) {
  if (ui.measuring) return;
  const { ctx } = ui;
  cutPath(x, y, w, h, cut);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1;
  ctx.stroke();
}
export function chip(str, x, y, color, { size = 11, h = 17 } = {}) {
  const w = textWidth(str, { size, bold: 800 }) + 12;
  if (!ui.measuring) {
    cutPath(x, y - h / 2, w, h, 4);
    ui.ctx.fillStyle = color;
    ui.ctx.fill();
    label(str, x + w / 2, y, { size, bold: 800, align: 'center', color: '#17110c' });
  }
  return w;
}

/** 톱니바퀴 모양 경로 */
export function gearPath(ctx, cx, cy, r, teeth, rot = 0, depth = 0.16) {
  const step = (Math.PI * 2) / teeth;
  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a = rot + i * step;
    for (const [da, k] of [[0, 1 - depth], [0.16, 1], [0.46, 1], [0.62, 1 - depth]]) {
      ctx.lineTo(cx + Math.cos(a + da * step) * r * k, cy + Math.sin(a + da * step) * r * k);
    }
  }
  ctx.closePath();
}
/** 배경용 큰 톱니 (바퀴살 포함) */
export function bigGear(cx, cy, r, teeth, rot, color, alpha = 1) {
  const { ctx } = ui;
  ctx.save();
  ctx.globalAlpha *= alpha;
  gearPath(ctx, cx, cy, r, teeth, rot, 0.11);
  ctx.moveTo(cx + r * 0.68, cy);
  ctx.arc(cx, cy, r * 0.68, 0, Math.PI * 2, true);
  ctx.fillStyle = color;
  ctx.fill('evenodd');
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  for (let i = 0; i < 5; i++) {
    ctx.rotate((Math.PI * 2) / 5);
    ctx.fillRect(r * 0.16, -r * 0.055, r * 0.56, r * 0.11);
  }
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.22, 0, 7);
  ctx.moveTo(r * 0.09, 0);
  ctx.arc(0, 0, r * 0.09, 0, Math.PI * 2, true);
  ctx.fill('evenodd');
  ctx.restore();
}

// ---------- 아이콘 (크기 1 의 상자 안에 그린 선) ----------

const ICONS = {
  move: (c) => { c.moveTo(-0.38, 0); c.lineTo(0.36, 0); c.moveTo(0.08, -0.28); c.lineTo(0.38, 0); c.lineTo(0.08, 0.28); },
  attack: (c) => { c.arc(0, 0, 0.27, 0, 7); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(x * 0.14, y * 0.14); c.lineTo(x * 0.46, y * 0.46); } },
  device: (c) => { gearPath(c, 0, 0, 0.45, 8, 0, 0.24); c.moveTo(0.15, 0); c.arc(0, 0, 0.15, 0, 7); },
  push: (c) => { c.moveTo(-0.42, -0.34); c.lineTo(-0.42, 0.34); c.moveTo(-0.26, 0); c.lineTo(0.4, 0); c.moveTo(0.14, -0.26); c.lineTo(0.42, 0); c.lineTo(0.14, 0.26); },
  watch: (c) => { c.moveTo(-0.46, 0); c.quadraticCurveTo(0, -0.5, 0.46, 0); c.quadraticCurveTo(0, 0.5, -0.46, 0); c.moveTo(0.14, 0); c.arc(0, 0, 0.14, 0, 7); },
  charge: (c) => { c.moveTo(0.1, -0.46); c.lineTo(-0.24, 0.08); c.lineTo(0.02, 0.08); c.lineTo(-0.1, 0.46); c.lineTo(0.26, -0.1); c.lineTo(0, -0.1); c.closePath(); },
  wait: (c) => { c.moveTo(-0.28, -0.42); c.lineTo(0.28, -0.42); c.lineTo(-0.28, 0.42); c.lineTo(0.28, 0.42); c.closePath(); },
  clock: (c) => { c.arc(0, 0, 0.42, 0, 7); c.moveTo(0, -0.26); c.lineTo(0, 0); c.lineTo(0.2, 0.12); },
  log: (c) => { c.rect(-0.34, -0.42, 0.68, 0.84); for (const y of [-0.2, 0, 0.2]) { c.moveTo(-0.17, y); c.lineTo(0.17, y); } },
  menu: (c) => { for (const y of [-0.28, 0, 0.28]) { c.moveTo(-0.38, y); c.lineTo(0.38, y); } },
  close: (c) => { c.moveTo(-0.28, -0.28); c.lineTo(0.28, 0.28); c.moveTo(0.28, -0.28); c.lineTo(-0.28, 0.28); },
  check: (c) => { c.moveTo(-0.3, 0.02); c.lineTo(-0.06, 0.26); c.lineTo(0.32, -0.24); },
  left: (c) => { c.moveTo(0.14, -0.28); c.lineTo(-0.16, 0); c.lineTo(0.14, 0.28); },
  right: (c) => { c.moveTo(-0.14, -0.28); c.lineTo(0.16, 0); c.lineTo(-0.14, 0.28); },
  down: (c) => { c.moveTo(-0.28, -0.14); c.lineTo(0, 0.16); c.lineTo(0.28, -0.14); },
  minus: (c) => { c.moveTo(-0.28, 0); c.lineTo(0.28, 0); },
  plus: (c) => { c.moveTo(-0.28, 0); c.lineTo(0.28, 0); c.moveTo(0, -0.28); c.lineTo(0, 0.28); },
};
export function icon(name, x, y, size, color = PAL.text, width = 0.1) {
  if (ui.measuring) return;
  const { ctx } = ui;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.beginPath();
  // 이어 그리지 않게 원은 시작점으로 옮긴 뒤 그림
  if (name === 'attack') ctx.moveTo(0.27, 0);
  if (name === 'clock') ctx.moveTo(0.42, 0);
  ICONS[name](ctx);
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.stroke();
  if (name === 'charge') ctx.fill();
  ctx.restore();
}

// ---------- 누를 수 있는 영역 ----------

/**
 * 나중에 등록한 영역이 위에 있음. 처리기가 없는 영역은 누름을 막기만 함.
 * handlers: onTap(p) · onDown(p)+onDrag(p) (누르는 순간부터 끌기) · repeat (누르고 있으면 반복) · pan (전장 끌기)
 */
export function hit(id, x, y, w, h, handlers = {}) {
  if (ui.measuring || ui.locked) return;
  let r = { x0: x, y0: y, x1: x + w, y1: y + h };
  if (ui.clip) {
    const c = ui.clip;
    r = { x0: Math.max(r.x0, c.x0), y0: Math.max(r.y0, c.y0), x1: Math.min(r.x1, c.x1), y1: Math.min(r.y1, c.y1) };
    if (r.x1 <= r.x0 || r.y1 <= r.y0) return;
  }
  ui.hits.push({ id, ...r, ...handlers });
}
export const hitAt = (p) => ui.hits.findLast((h) => p.x >= h.x0 && p.x < h.x1 && p.y >= h.y0 && p.y < h.y1) ?? null;

/** 화면 전체를 덮어 아래쪽 조작을 막음 */
export const blockAll = (id, handlers) => hit(id, 0, 0, ui.W, ui.H, handlers);

/**
 * 버튼. primary: 놋쇠로 채운 주 버튼. tone: 테두리·아이콘 색. cur: 지금 고른 것
 * draw(x, y, w, h) 를 주면 안쪽을 직접 그림
 */
export function button(id, x, y, w, h, { text = '', iconName, tone = PAL.brass, primary, disabled, cur, size = 15, iconSize = 18, draw, onTap, repeat } = {}) {
  if (ui.measuring) return;
  const { ctx } = ui;
  const pressed = !disabled && ui.pressId === id;
  const hover = !disabled && !pressed && ui.hoverId === id;
  const lift = Math.min(4, h * 0.09);
  const top = y + (pressed ? lift * 0.8 : 0);
  const bh = h - lift;
  const cut = Math.min(9, h * 0.2);
  ctx.save();
  if (disabled) ctx.globalAlpha *= 0.48;
  cutPath(x, y + lift, w, bh, cut);
  ctx.fillStyle = primary ? '#5e3a12' : '#0a0807';
  ctx.fill();
  cutPath(x, top, w, bh, cut);
  ctx.fillStyle = primary
    ? vertical(top, bh, hover ? '#ffd98a' : '#f2bd5c', '#c98329', '#a4611a')
    : vertical(top, bh, hover ? '#554638' : '#44382d', '#2b231c');
  ctx.fill();
  cutPath(x + 1, top + 1, w - 2, bh - 2, cut - 0.4);
  ctx.strokeStyle = cur ? PAL.gold : primary ? '#ffe3a3' : tone;
  ctx.lineWidth = cur ? 3 : 1.6;
  ctx.stroke();
  if (draw) draw(x, top, w, bh);
  else {
    const color = primary ? '#fff8e6' : PAL.text;
    const opts = { size, title: true, color, stroke: primary ? '#6b3c0b' : null, strokeWidth: 3 };
    const iw = iconName ? iconSize + (text ? 7 : 0) : 0;
    const tw = text ? Math.min(textWidth(text, opts), w - 14 - iw) : 0;
    const left = x + (w - iw - tw) / 2;
    if (iconName) icon(iconName, left + iconSize / 2, top + bh / 2, iconSize, color);
    if (text) label(text, left + iw, top + bh / 2, { ...opts, max: w - 14 - iw });
  }
  ctx.restore();
  hit(id, x, y, w, h, disabled ? {} : { onTap, repeat, cursor: 'pointer' });
}

// ---------- 스크롤 영역 ----------

/** draw(x, y, w) 는 내용을 그리고 전체 높이를 돌려줌. 넘치면 끌거나 휠로 움직임 */
export function scrollArea(id, x, y, w, h, draw, { stickEnd = false, fade = true } = {}) {
  if (ui.measuring) return;
  const { ctx } = ui;
  const total = measure(() => draw(x, y, w));
  const max = total - h < 1 ? 0 : total - h;
  let sc = ui.scrolls.get(id);
  if (!sc) ui.scrolls.set(id, sc = { y: stickEnd ? max : 0, max });
  if (stickEnd && max > sc.max) sc.y = max; // 새 내용이 생기면 끝으로
  sc.max = max;
  sc.y = clamp(sc.y, 0, max);
  sc.seen = ui.now;
  Object.assign(sc, { x0: x, y0: y, x1: x + w, y1: y + h, layer: ui.hits.length });
  const outer = ui.clip;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x - 2, y, w + 4, h);
  ctx.clip();
  ui.clip = { x0: x - 2, y0: y, x1: x + w + 2, y1: y + h };
  hit(`${id}:area`, x, y, w, h);
  draw(x, y - sc.y, w);
  sc.layerEnd = ui.hits.length;
  ui.clip = outer;
  ctx.restore();
  if (max > 0) {
    const len = Math.max(24, (h * h) / total);
    fillRect(x + w + 3, y + ((h - len) * sc.y) / max, 3, len, PAL.brass);
    // 아래에 내용이 더 있으면 끝을 어둡게
    if (fade && sc.y < max - 2) {
      const g = ctx.createLinearGradient(0, y + h - 26, 0, y + h);
      g.addColorStop(0, 'rgba(20,16,14,0)');
      g.addColorStop(1, 'rgba(20,16,14,.92)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 2, y + h - 26, w + 4, 26);
    }
  }
}
export function resetScroll(id) { ui.scrolls.delete(id); }
/** 그 자리에서 움직일 수 있는 스크롤 영역 (이번 화면에 그려졌고 위에 다른 판이 덮이지 않은 것) */
export function scrollAt(p) {
  const top = ui.hits.findLastIndex((h) => p.x >= h.x0 && p.x < h.x1 && p.y >= h.y0 && p.y < h.y1);
  return [...ui.scrolls.values()].filter((s) => s.seen === ui.now && s.max > 0 && s.layer <= top && top < s.layerEnd
    && p.x >= s.x0 && p.x < s.x1 && p.y >= s.y0 && p.y < s.y1).at(-1) ?? null;
}
