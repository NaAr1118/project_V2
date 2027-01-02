// 클로즈업에 나오는 보스: 그레이박스(사용자 지정, 그림 없음). 부위마다 상자 하나
// 부서진 부위는 그리지 않고, 보여줄 부위(lit)가 아닌 곳은 어둡게

import { app } from '../app/store.js';
import { tokenOf } from '../board/tokens.js';
import { stats } from '../rules/index.js';
import { label, PAL, tint } from '../ui/index.js';
import { BOSS_GREY } from './boss-piece.js';

/** 부위의 상자: 발에서 앞으로 x, 위로 y (가운데), 너비, 높이 (키 100 기준) */
const BOXES = { bossLeft: [-52, 88, 28, 64], bossLegs: [0, 28, 54, 56], bossTorso: [0, 97, 68, 78], bossRight: [52, 88, 28, 64] };

export const isColossus = (character) => character in BOXES;
/** 그 부위의 자리 { x: 앞으로, y: 위로 } (화면 길이) */
export const partSpot = (character, size) => ({ x: (BOXES[character][0] * size) / 100, y: (BOXES[character][1] * size) / 100 });

/** 화면에 보이는 체력으로 남은 부위를 정함 (연출 중에는 규칙이 이미 다음 상태이므로) */
const standing = (character) => {
  const u = app.state?.units.find((v) => v.character === character);
  return !u || (tokenOf(u.id)?.hp ?? u.hp) > 0;
};

/** figures.js 의 drawFigure 와 같은 값을 받음. 행동하는 부위는 자세의 앞뒤 움직임만큼 밀려 나감. lit: 밝게 보여줄 부위들 */
export function drawColossus(ctx, character, { x, y, size, dir = 1, pose, white = false, lit = [character] }) {
  const k = size / 100;
  for (const [part, [bx, by, w, h]] of Object.entries(BOXES)) {
    const on = lit.includes(part);
    if (!on && !standing(part)) continue;
    const cx = x + (bx + (part === character ? pose.x * 1.6 : 0)) * k * dir;
    const cy = y - by * k;
    ctx.fillStyle = on && white ? '#fff' : tint(BOSS_GREY[part], on ? 1.1 : 0.45);
    ctx.fillRect(cx - (w * k) / 2, cy - (h * k) / 2, w * k, h * k);
    ctx.strokeStyle = PAL.ink;
    ctx.lineWidth = 2 * k;
    ctx.strokeRect(cx - (w * k) / 2, cy - (h * k) / 2, w * k, h * k);
    const unit = app.state?.units.find((v) => v.character === part);
    if (unit && lit.length === 1) label(stats(app.state, unit).part, cx, cy, { size: 11 * k, bold: 800, align: 'center', color: '#fff', stroke: PAL.ink, strokeWidth: 3 });
  }
  const [bx, by, w] = BOXES[character];
  return { x: x + (bx + w / 2 + pose.x) * k * dir, y: y - by * k };
}
