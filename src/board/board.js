// 전장 그리기: 타일 → 계획 표시 → 말 → 이름표 → 연출 효과.

import { GAME_DATA } from '../../data/index.js';
import { app } from '../app/store.js';
import { tilesWhere } from '../rules/index.js';
import { PAL, tint, ui } from '../ui/index.js';
import { drawTags, hexMark } from './marks.js';
import { drawPlans } from './overlay.js';
import { drawToken } from './token-view.js';

/**
 * hover: 마우스가 올라간 칸
 * show : 연출이 전장에 더하는 것 (stage/index.js 의 boardLook). { spot: 지금 행동하는 캐릭터 id 들 (연출 중이 아니면 null), shake: 흔들린 거리, drawEffects,
 *        drawUnit·depth: 말 대신 그릴 것과 그 순서, veil: 전장을 어둡게 하는 정도 }
 */
export function drawBoard(hover, show) {
  const { state } = app;
  const { ctx } = ui;
  ctx.save();
  if (show.shake) ctx.translate(show.shake.x, show.shake.y);
  // 전장 받침
  const tiles = tilesWhere(state, () => true);
  for (const { x, y } of tiles) hexMark(x, y, -5, { fill: PAL.brassLo });
  for (const { x, y } of tiles) hexMark(x, y, -3, { fill: '#130f0c' });
  for (const { x, y } of tiles) {
    const { color } = GAME_DATA.terrain[state.grid[y][x]];
    const lit = hover && hover.x === x && hover.y === y ? 1.2 : 1;
    hexMark(x, y, 1, { fill: tint(color, 0.62 * lit) });
    hexMark(x, y, 4, { fill: tint(color, 1.02 * lit), stroke: tint(color, 1.3 * lit), width: 0.8 });
  }
  drawPlans(!!show.spot);
  if (show.veil) {
    ctx.fillStyle = `rgba(6,4,3,${show.veil})`;
    ctx.fillRect(-20, -20, ui.W + 40, ui.H + 40);
  }
  // 지금 행동하는 캐릭터를 맨 위에
  const front = show.depth ?? ((u) => (show.spot?.includes(u.id) ? 1 : 0));
  for (const u of [...state.units].sort((a, b) => front(a) - front(b))) (show.drawUnit ?? drawToken)(u, show.spot);
  drawTags();
  show.drawEffects(ctx);
  ctx.restore();
}
