// 시너지 장면 (워 게임형): 관계가 있는 두 캐릭터가 화면을 나누어 등장하고, 받은 효과가 함께 나옴

import { GAME_DATA } from '../../data/index.js';
import { app, sideColor } from '../app/store.js';
import { stats, unitById } from '../rules/index.js';
import { blockAll, clamp, easeOut, fillRect, label, PAL, tint, ui } from '../ui/index.js';
import { actPose, drawFigure, headOf } from './figures.js';
import { duetShot, skipShot } from './player.js';

export function drawDuet() {
  const d = duetShot();
  if (!d) return;
  const { W, H, ctx, safe } = ui;
  const { at: t, ms, ids, lines } = d;
  const pair = ids.map((id) => unitById(app.state, id));
  blockAll('close-skip', { onTap: skipShot });
  const go = (from, len) => clamp((t - from) / len, 0, 1);
  const open = easeOut(go(0, 220)) * (1 - go(ms - 160, 160));
  const { rivalry, example } = GAME_DATA.synergies;
  const isExample = lines[ids[0]][0].startsWith(example.name);
  fillRect(0, 0, W, H, `rgba(8,5,3,${(0.9 * open).toFixed(3)})`);
  // 세로 화면은 위아래, 가로 화면은 좌우로 나눔
  const tall = H > W;
  pair.forEach((u, i) => {
    const side = i ? 1 : -1;
    ctx.save();
    const slip = (1 - open) * side * W;
    ctx.translate(slip, 0);
    ctx.beginPath();
    const k = 26;
    const pts = tall
      ? (i ? [[0, H / 2 + k + 3], [W, H / 2 - k + 3], [W, H], [0, H]] : [[0, 0], [W, 0], [W, H / 2 - k - 3], [0, H / 2 + k - 3]])
      : (i ? [[W / 2 + k + 3, 0], [W, 0], [W, H], [W / 2 - k + 3, H]] : [[0, 0], [W / 2 + k - 3, 0], [W / 2 - k - 3, H], [0, H]]);
    for (const [x, y] of pts) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.clip();
    const base = sideColor(u.side);
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, tint(i ? '#8a4a2c' : base, 0.75));
    g.addColorStop(1, tint(i ? '#8a4a2c' : base, 0.25));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const area = tall ? { x: 0, y: i ? H / 2 : safe.t, w: W, h: H / 2 - (i ? 0 : safe.t) } : { x: i ? W / 2 : 0, y: 0, w: W / 2, h: H };
    const size = Math.min(area.h * (tall ? 1.35 : 1.2), area.w * (tall ? 1.35 : 1.9));
    const dir = i ? -1 : 1;
    const cx = area.x + area.w * (i ? (tall ? 0.66 : 0.55) : tall ? 0.3 : 0.45) + t * 0.012 * dir;
    const head = headOf(u.character, size);
    const pose = actPose(isExample && !i ? 'raise' : isExample ? 'raise' : stats(app.state, u).strike, easeOut(go(200, 420)), isExample && !i ? easeOut(go(520, 240)) : 0, 0);
    drawFigure(ctx, u.character, { x: cx, y: area.y + area.h * (i && tall ? 0.3 : 0.36) + head.y, size, dir, pose, t });
    const align = i ? 'left' : 'right';
    const tx = i ? area.x + (tall ? 20 : area.w * 0.16) : area.x + area.w - (tall ? 20 : area.w * 0.16);
    const fs = clamp(Math.min(W * 0.055, H * 0.06), 16, 34);
    const ty = area.y + area.h * (tall ? 0.64 : 0.74);
    label(stats(app.state, u).name, tx, ty, { size: fs, title: 'always', align, color: PAL.text, stroke: PAL.ink, strokeWidth: 5 });
    lines[u.id].forEach((s, j) => {
      const text = s.replace(/^.* · /, '');
      if (t > 420 + j * 120) label(text, tx, ty + fs * (1.15 + j * 1.05), { size: fs * 0.85, title: 'always', align, color: PAL.synergy, stroke: PAL.ink, strokeWidth: 5 });
    });
    ctx.restore();
  });
  const pop = easeOut(go(260, 240));
  const size = clamp(W * 0.12, 36, 76) * (1.5 - 0.5 * pop);
  label(isExample ? example.name : rivalry.name, W / 2, H / 2, { size, title: 'always', align: 'center', color: PAL.gold, stroke: PAL.ink, strokeWidth: 10, alpha: pop * open });
}
