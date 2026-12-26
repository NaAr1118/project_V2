// 전장 위의 효과: 숫자, 날아가는 것, 불꽃, 충격파. 연출 시계(time.clock)를 따라 나타났다 사라집니다.

import { onField } from '../app/look.js';
import { HEX, px, tilePoint, toScreen } from '../board/camera.js';
import { wire } from '../board/marks.js';
import { tokenOf } from '../board/tokens.js';
import { clamp, easeOut, gearPath, label, mixNum, PAL, speck, textWidth, ui } from '../ui/index.js';
import { time } from './clock.js';
import { PLAIN_TINT, STYLE_TINT } from './styles.js';

let effects = [];
export const clearEffects = () => { effects = []; };

/** 효과를 더한다. kind 는 아래 DRAW 의 이름, 나머지는 그 그리기가 쓰는 값 */
export const effect = (ms, kind, rest) => effects.push({ t0: time.clock, ms, kind, ...rest });
export function popText(x, y, kind, text) {
  const lane = effects.filter((e) => e.text && e.x === x && e.y === y && time.clock - e.t0 < 500).length; // 같은 칸이면 위로 쌓음
  effect(1150, 'pop', { tone: kind, text, x, y, lane });
}

export function drawEffects(ctx) {
  effects = effects.filter((e) => time.clock - e.t0 < e.ms);
  if (effects.length) ui.animating = true;
  for (const e of effects) {
    const t = clamp((time.clock - e.t0) / e.ms, 0, 1);
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    DRAW[e.kind](e, t, ctx);
    ctx.restore();
  }
}

const FIELD_TINT = { ...STYLE_TINT, push: PAL.device, landing: '#ffc27a' };
export const tintOf = (style) => FIELD_TINT[style] ?? PLAIN_TINT;

const POP = {
  dmg: ['#fff', '#b3141a', 27], miss: ['#e6dccb', PAL.ink, 17], heal: ['#8dffb8', '#0b4d2a', 25], status: ['#7ff0dd', '#032a24', 16], synergy: ['#dcff85', '#26330a', 17], skill: ['#ffe2b0', '#5a2a06', 18],
};
const dot = (ctx, x, y, r, color) => { ctx.beginPath(); ctx.arc(x, y, Math.max(0.1, r), 0, 7); ctx.fillStyle = color; ctx.fill(); };
/** 캐릭터의 몸 가운데. 서 있는 캐릭터는 칸보다 위 */
const rise = () => (onField() ? px(HEX * 0.95) : 0);
const bodyPoint = (x, y) => { const p = tilePoint(x, y); return { x: p.x, y: p.y - rise() }; };
const tokenAt = (id) => { const tk = tokenOf(id); const p = toScreen(tk.cx, tk.cy); return { x: p.x, y: p.y - rise() }; };

/** 종류별 그리기: (효과, 진행 0~1, ctx) */
const DRAW = {
  pop(e, t, ctx) {
    const at = bodyPoint(e.x, e.y);
    const [color, stroke, size] = POP[e.tone];
    const big = e.tone === 'dmg' && !ui.reduced ? 1 + 0.55 * (1 - easeOut(clamp(t / 0.14, 0, 1))) : 1; // 숫자가 튀어나옴
    const fs = Math.max(size * 0.8, px(size)) * big;
    ctx.globalAlpha = t > 0.6 ? (1 - t) / 0.4 : 1;
    const w = textWidth(e.text, { size: fs, title: 'always' });
    label(e.text, clamp(at.x, w / 2 + 6, ui.W - w / 2 - 6), at.y - px(HEX * (onField() ? 1 : 0.6)) - e.lane * Math.max(size * 0.8, px(size)) * 1.1 - (ui.reduced ? 0 : px(24) * easeOut(t)), { size: fs, title: 'always', align: 'center', color, stroke, strokeWidth: 5 });
  },
  flight(e, t, ctx) {
    const a = bodyPoint(e.from.x, e.from.y);
    const b = bodyPoint(e.x, e.y);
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
          const p = at((i / 7) * reach, i === 7 ? 0 : (speck(e.t0 + Math.floor(t * 6), i) - 0.5) * 0.15);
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
    let at = bodyPoint(e.x, e.y);
    if (e.mid) { const [p, q] = e.mid.map((m) => bodyPoint(m.x, m.y)); at = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; }
    const k = easeOut(t);
    ctx.globalAlpha = 1 - t * t;
    if (t < 0.4 && !e.small) {
      // 맞는 순간의 별 모양 불꽃
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + e.seed;
        const r = px(HEX) * (i % 2 ? 0.28 : 0.75 + 0.45 * speck(e.seed, i)) * (1 - t);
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
      const a = speck(e.seed, i) * Math.PI * 2;
      const d = px(HEX) * (0.5 + 0.9 * speck(e.seed, i + 40)) * k;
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
    const { x, y } = tilePoint(e.x, e.y);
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
      const k = (t * 1.4 + speck(e.seed, i)) % 1;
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
      const x = c.x + px(HEX) * (speck(e.seed, i) - 0.5) * 1.5;
      const y = c.y + px(HEX) * (0.5 - (0.6 + speck(e.seed, i + 9)) * easeOut(t));
      gearPath(ctx, x, y, px(5), 7, t * 4 + i, 0.3);
      ctx.fillStyle = i % 2 ? '#8dffb8' : '#d9ffe6';
      ctx.fill();
    }
  },
  /** 쓰러짐: 흩어지는 톱니와 증기 */
  wreck(e, t, ctx) {
    const c = bodyPoint(e.x, e.y);
    ctx.globalAlpha = 1 - t * t;
    for (let i = 0; i < 6; i++) dot(ctx, c.x + px(HEX * 0.7) * (speck(e.seed, i) - 0.5) * (1 + t), c.y - px(HEX) * t * (0.4 + speck(e.seed, i + 5)), px(7 + 13 * t), `rgba(225,215,200,${(0.4 * (1 - t)).toFixed(3)})`);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + speck(e.seed, i);
      const d = px(HEX) * (0.7 + 0.8 * speck(e.seed, i + 20)) * easeOut(t);
      gearPath(ctx, c.x + Math.cos(a) * d, c.y + Math.sin(a) * d * 0.8 - px(26) * t + px(52) * t * t, px(4 + 4 * speck(e.seed, i + 30)), 8, t * 8 + i, 0.28);
      ctx.fillStyle = i % 3 ? PAL.brass : e.color;
      ctx.fill();
    }
  },
};
