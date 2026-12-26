// 누를 수 있는 것: 영역, 버튼, 스크롤.

import { clamp, ease, PAL, ui } from './core.js';
import { flip, keyDepth, keyRattle } from './motion.js';
import { cutPath, fillRect, gearPath, icon, vertical } from './shapes.js';
import { label, measure, textWidth } from './text.js';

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
 * 버튼. 누르면 안으로 들어갔다가(멀어짐) 스프링으로 튀어나옴. primary: 놋쇠로 채운 주 버튼(묵직하게 움직임). tone: 테두리·아이콘 색. cur: 지금 고른 것 (반쯤 들어간 채 걸려 있음)
 * draw(x, y, w, h) 를 주면 안쪽을 직접 그림
 */
export function button(id, x, y, w, h, { text = '', iconName, tone = PAL.brass, primary, disabled, cur, size = 15, iconSize = 18, draw, onTap, repeat } = {}) {
  if (ui.measuring) return;
  const { ctx } = ui;
  const hover = !disabled && ui.pressId !== id && ui.hoverId === id;
  const lift = Math.min(4, h * 0.09);
  const depth = disabled ? 0 : keyDepth(id, ease(`latch-${id}`, cur ? 0.5 : 0, 120), primary);
  const top = y + lift * 0.9 * Math.max(depth, -0.5);
  const bh = h - lift;
  const cut = Math.min(9, h * 0.2);
  ctx.save();
  if (disabled) ctx.translate(keyRattle(id), 0);
  // 누른 만큼 멀어짐
  const k = 1 - 0.035 * depth;
  ctx.translate(x + w / 2, y + h / 2);
  ctx.scale(k, k);
  ctx.translate(-x - w / 2, -y - h / 2);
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
  else flip(`text-${id}`, text, top + bh / 2, (shown) => {
    const color = primary ? '#fff8e6' : PAL.text;
    const opts = { size, title: true, color, stroke: primary ? '#6b3c0b' : null, strokeWidth: 3 };
    const iw = iconName ? iconSize + (shown ? 7 : 0) : 0;
    const tw = shown ? Math.min(textWidth(shown, opts), w - 14 - iw) : 0;
    const left = x + (w - iw - tw) / 2;
    if (iconName) icon(iconName, left + iconSize / 2, top + bh / 2, iconSize, color);
    if (shown) label(shown, left + iw, top + bh / 2, { ...opts, max: w - 14 - iw });
  });
  ctx.restore();
  hit(id, x, y, w, h, disabled ? {} : { onTap, repeat, cursor: 'pointer' });
}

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

/** 캐릭터 표시를 그리는 방법. 연출이 문양으로 바꿔 넣음 (stage/index.js). 비어 있으면 글자 */
export const markArt = { draw: null };
export function charMark(character, symbol, x, y, size, opts) {
  if (ui.measuring) return;
  if (markArt.draw) markArt.draw(character, x, y, size);
  else label(symbol, x, y, { size, title: 'always', align: 'center', ...opts });
}
/** 톱니 테두리의 둥근 얼굴 자리: 가운데에 캐릭터 표시 */
export function medallion(character, symbol, color, cx, cy, r) {
  if (ui.measuring) return;
  const { ctx } = ui;
  gearPath(ctx, cx, cy, r, 14, 0, 0.1);
  ctx.fillStyle = PAL.brass;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.8, 0, 7);
  const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, 1, cx, cy, r);
  g.addColorStop(0, '#fff6');
  g.addColorStop(1, '#0005');
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = PAL.ink;
  ctx.lineWidth = 2;
  ctx.stroke();
  charMark(character, symbol, cx, cy, r * 0.88, { stroke: 'rgba(0,0,0,.5)', strokeWidth: 3 });
}
