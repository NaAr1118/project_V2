// 여러 화면이 함께 쓰는 부품.

import { button, drum, ease, fillRect, gearPath, hit, icon, label, PAL, para, snapOver, ui, well } from '../ui/index.js';

export const AIM_COLOR = { area: '#ffb35c', unit: '#ff9ec4', line: '#8fd0ff', shot: '#8fd0ff', sweep: '#b7b3ff', self: '#c9ee6e', walk: '#d8c7a6', leap: '#8df0dc', dash: '#ff9a7a' };

/** 아이콘 아래 작은 글이 있는 버튼 */
export const iconOver = (ic, name) => (x, y, w, h) => {
  icon(ic, x + w / 2, y + h * 0.36, 17, PAL.text);
  label(name, x + w / 2, y + h * 0.77, { size: 11, bold: 800, align: 'center', color: PAL.soft });
};

export function dim(alpha) {
  fillRect(0, 0, ui.W, ui.H, `rgba(8,5,3,${alpha})`);
}

const lastTurn = new Map(); // 고르기 창 → 마지막으로 돌린 방향

/** ◀ 값 ▶ 고르기. 값은 돌린 방향으로 도는 드럼. 설명 글까지 그리고 높이를 돌려줌 */
export function chooser(id, title, options, value, hint, x, y, w, onPick) {
  const y0 = y;
  const keys = Object.keys(options);
  const at = keys.indexOf(value);
  const go = (d) => () => { lastTurn.set(id, d); onPick(keys[(at + d + keys.length) % keys.length]); };
  const nameOf = (k) => (Array.isArray(options[k]) ? options[k][0] : options[k]) ?? '';
  label(title, x + 2, y + 9, { size: 13, bold: 800, color: PAL.brassHi });
  label(`${at + 1}/${keys.length}`, x + w - 2, y + 9, { size: 12, color: PAL.muted, align: 'right' });
  y += 22;
  button(`${id}-prev`, x, y, 46, 46, { iconName: 'left', onTap: go(-1) });
  button(`${id}-next`, x + w - 46, y, 46, 46, { iconName: 'right', onTap: go(1) });
  well(x + 50, y + 1, w - 100, 42, { edge: PAL.brassLo });
  drum(id, value, { x: x + 52, y: y + 2, w: w - 104, h: 40 }, (k) => label(nameOf(k), x + w / 2, y + 22, { size: 16, title: true, align: 'center', max: w - 116 }), { axis: 'x', dir: lastTurn.get(id) ?? 1 });
  hit(`${id}-mid`, x + 50, y, w - 100, 46, { cursor: 'pointer', onTap: go(1) });
  y += 52;
  return y + para(hint, x + 2, y, w - 4, { size: 12.5, color: PAL.soft }) - y0;
}

export function toggle(id, x, y, w, on, onTap) {
  button(id, x, y, w, 46, { cur: on, onTap, draw: (bx, by, bw, bh) => {
    label(on ? '켜짐' : '꺼짐', bx + 18, by + bh / 2, { size: 16, title: true, color: on ? PAL.gold : PAL.muted });
    const sx = bx + bw - 68;
    well(sx, by + bh / 2 - 11, 52, 22, { cut: 8, fill: on ? '#7a5526' : '#120e0b', edge: PAL.brassLo });
    const k = ease(id, on ? 1 : 0, 260, snapOver);
    gearPath(ui.ctx, sx + 12 + 28 * k, by + bh / 2, 13, 10, (k * 28) / 13, 0.16);
    ui.ctx.fillStyle = on ? PAL.gold : PAL.muted;
    ui.ctx.fill();
  } });
}
