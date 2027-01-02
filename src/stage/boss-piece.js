// 전장의 보스: 그레이박스(사용자 지정, 그림 없음). 부위마다 차지한 칸을 회색으로 칠하고 이름·체력·충전만 표시

import { app } from '../app/store.js';
import { HEX, px, toScreen, view } from '../board/camera.js';
import { drawBadges, drawHp } from '../board/token-view.js';
import { hexCenter, hexNeighbors } from '../hex.js';
import { stats } from '../rules/index.js';
import { glow, label, PAL, ui } from '../ui/index.js';

/** 부위의 회색. 이웃한 부위끼리 구분되게 (클로즈업에서도 씀) */
export const BOSS_GREY = { bossRight: '#8d8d8d', bossLeft: '#8d8d8d', bossLegs: '#6f6f6f', bossTorso: '#a9a9a9' };

/** spot: 지금 행동하는 캐릭터 id 들 (연출 중이 아니면 null) */
export function drawBossPart(u, tk, spot) {
  const { ctx } = ui;
  const home = hexCenter(u.x, u.y, HEX);
  const shift = [tk.cx + (tk.ox ?? 0) - home.cx, tk.cy + (tk.oy ?? 0) - home.cy];
  const r = px(HEX);
  const corner = (c, i, size) => {
    const a = (Math.PI / 180) * (60 * i - (view.turned ? 0 : 30));
    return [c.x + size * Math.cos(a), c.y + size * Math.sin(a)];
  };
  const spots = u.cells.map((c) => {
    const p = hexCenter(c.x, c.y, HEX);
    return { ...toScreen(p.cx + shift[0], p.cy + shift[1]), cell: c };
  });
  const fill = (color) => {
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    for (const c of spots) {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) ctx.lineTo(...corner(c, i, r));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  };
  fill(BOSS_GREY[u.character] ?? '#8d8d8d');
  // 바깥 테두리: 같은 부위의 칸과 맞닿은 변은 빼고
  const lit = spot?.includes(u.id) || app.focusId === u.id;
  const own = (x, y) => u.cells.some((c) => c.x === x && c.y === y);
  ctx.strokeStyle = lit ? PAL.gold : '#1c1c1c';
  ctx.lineWidth = Math.max(2, px(lit ? 4 + 2 * glow(1000) : 3));
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const s of spots) {
    for (const n of hexNeighbors(s.cell.x, s.cell.y)) {
      if (own(n.x, n.y)) continue;
      const q = hexCenter(n.x, n.y, HEX);
      const to = toScreen(q.cx + shift[0], q.cy + shift[1]);
      const a = Math.atan2(to.y - s.y, to.x - s.x);
      for (const [f, d] of [['moveTo', -1], ['lineTo', 1]]) ctx[f](s.x + r * Math.cos(a + (d * Math.PI) / 6), s.y + r * Math.sin(a + (d * Math.PI) / 6));
    }
  }
  ctx.stroke();
  if (tk.flash > 0) fill(`rgba(255,255,255,${(0.8 * tk.flash).toFixed(3)})`);
  // 이름, 체력, 충전: 부위의 가운데 칸에 (네 칸인 몸통은 네 칸의 한가운데). 충전은 이름을 가리지 않게 그 위에
  const mid = spots.length % 2 ? spots[0] : { x: spots.reduce((n, c) => n + c.x, 0) / spots.length, y: spots.reduce((n, c) => n + c.y, 0) / spots.length };
  label(stats(app.state, u).part, mid.x, mid.y, { size: Math.max(12, r * 0.5), bold: 800, align: 'center', color: '#fff', stroke: '#1c1c1c', strokeWidth: 4 });
  drawHp(u, tk, mid, r * 0.76);
  if (tk.hp > 0) drawBadges(u, tk, tk.charge ? { x: mid.x - r * 0.65, y: mid.y - r * 0.98 } : mid, r * 0.76);
}
