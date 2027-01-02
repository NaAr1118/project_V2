// 메뉴의 맵 미리보기: 칸, 적의 배치, 아군을 놓을 수 있는 칸.

import { RULES } from '../../data/rules.js';
import { aiSide, human, sideColor } from '../app/store.js';
import { hexCenter } from '../hex.js';
import { tint, ui } from '../ui/index.js';

export function drawMiniMap(map, x, y, w, h) {
  const { ctx } = ui;
  const cols = map.tiles[0].length;
  const rows = map.tiles.length;
  const r = Math.min(w / (Math.sqrt(3) * (cols + 0.5)), h / (1.5 * (rows - 1) + 2));
  const ox = x + (w - Math.sqrt(3) * (cols + 0.5) * r) / 2;
  const oy = y + (h - (1.5 * (rows - 1) + 2) * r) / 2;
  for (let ty = 0; ty < rows; ty++) {
    for (let tx = 0; tx < cols; tx++) {
      const { cx, cy } = hexCenter(tx, ty, r);
      const foe = map.foes.some((v) => (v.cells ?? [[v.x, v.y]]).some(([a, b]) => a === tx && b === ty));
      ctx.beginPath();
      for (let i = 0; i < 6; i++) ctx.lineTo(ox + cx + r * 0.92 * Math.cos((i * 60 * Math.PI) / 180 - Math.PI / 2), oy + cy + r * 0.92 * Math.sin((i * 60 * Math.PI) / 180 - Math.PI / 2));
      ctx.closePath();
      ctx.fillStyle = foe ? tint(sideColor(aiSide()), 1.25) : map.tiles[ty][tx] === RULES.deployChar ? tint(sideColor(human()), 0.95) : '#3b5a52';
      ctx.fill();
    }
  }
}
