// 그리기의 바탕: 색, 계산, 글자, 도형. 게임 내용은 모릅니다.

export const COLOR = {
  ink: '#1b0f17', text: '#fbeedd', soft: '#d8b9a6', gold: '#ffd166', red: '#ff5a4d', blue: '#8fd3ff', brass: '#c98f45', iron: '#5b4a52',
};
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const span = (t, from, ms) => clamp((t - from) / ms);
export const easeOut = (t) => 1 - (1 - t) ** 3;
export const smooth = (t) => t * t * (3 - 2 * t);

/** 화면에 그리는 중인 캔버스와 크기 (main.js 가 채움) */
export const view = { ctx: null, W: 0, H: 0, safe: { t: 0, r: 0, b: 0, l: 0 } };

export function write(str, x, y, { size = 16, title = false, align = 'left', color = COLOR.text, stroke = null, width = 5, max = Infinity } = {}) {
  const { ctx } = view;
  const font = (s) => (title ? `${s}px "Black Han Sans", "Noto Sans KR", sans-serif` : `800 ${s}px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif`);
  ctx.font = font(size);
  const w = ctx.measureText(str).width;
  if (w > max) ctx.font = font((size * max) / w);
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (stroke) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = width;
    ctx.strokeStyle = stroke;
    ctx.strokeText(str, x, y);
  }
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

/** 너비에 맞춰 낱말 단위로 줄을 바꿔 가운데로 쓴다 */
export function writeLines(str, x, y, width, opts) {
  const { ctx } = view;
  const { size = 16 } = opts;
  ctx.font = `800 ${size}px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif`;
  const lines = [''];
  for (const word of str.split(' ')) {
    const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (lines.at(-1) && ctx.measureText(next).width > width) lines.push(word);
    else lines[lines.length - 1] = next;
  }
  lines.forEach((l, i) => write(l, x, y + i * size * 1.45, { align: 'center', ...opts }));
}

export function box(x, y, w, h, r, fill, stroke = null, line = 2) {
  const { ctx } = view;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = line; ctx.stroke(); }
}
export function poly(points, fill) {
  const { ctx } = view;
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}
export function disc(x, y, r, fill) {
  const { ctx } = view;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}
export function stick(x1, y1, x2, y2, width, color) {
  const { ctx } = view;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineCap = 'round';
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}
export function gear(x, y, r, teeth, turn, fill) {
  const { ctx } = view;
  ctx.beginPath();
  for (let i = 0; i < teeth * 4; i++) {
    const a = turn + (i / (teeth * 4)) * Math.PI * 2;
    const q = i % 4 < 2 ? r : r * 0.84;
    ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  ctx.closePath();
  ctx.moveTo(x + r * 0.3, y);
  ctx.arc(x, y, r * 0.3, 0, Math.PI * 2, true);
  ctx.fillStyle = fill;
  ctx.fill('evenodd');
}
