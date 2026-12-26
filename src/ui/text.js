// 글: 크기 재기, 한 줄, 줄바꿈.

import { PAL, ui } from './core.js';

const FONT_TITLE = "'Black Han Sans', 'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
const FONT_BODY = "'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";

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
