// 아군 목록: 인원이 많은 전투에서 넓은 전장을 뒤지지 않고 캐릭터를 바로 고르는 줄.
// 세로 화면은 아래 버튼 위에 가로로, 나머지는 전장 왼쪽에 세로로 놓임

import { focusUnit } from '../app/commands.js';
import { canCommand, isReady, planning } from '../app/phase.js';
import { app, human, sideColor } from '../app/store.js';
import { tokenOf } from '../board/tokens.js';
import { stats } from '../rules/index.js';
import { button, charMark, clamp, fillRect, hpColor, icon, machine, MECH, mounted, PAL, ui } from '../ui/index.js';
import { HUD_H, SIDE_W, SLOT_H } from './layout.js';

const CREW_MIN = 6; // 이보다 적으면 전장에서 바로 고름
const GAP = 4;
const crew = () => app.state.units.filter((u) => u.side === human());

/** 목록이 차지하는 두께. 목록이 없으면 0 */
export const rosterRoom = (mode) => (crew().length < CREW_MIN ? 0 : mode === 'tall' ? 52 : 56);

function rosterBox(mode, n) {
  const { W, H, safe } = ui;
  if (mode === 'tall') {
    const w = Math.min(W - safe.l - safe.r - 12, n * 64);
    return { x: W / 2 - w / 2, y: H - safe.b - SLOT_H - 46, w, h: 48 };
  }
  const [x, top, bottom] = mode === 'short' ? [safe.l + SIDE_W + 2, safe.t + 6, H - safe.b - 6] : [safe.l + 10, safe.t + HUD_H + 10, H - safe.b - 10];
  const h = Math.min(bottom - top, n * 58);
  return { x, y: top + (bottom - top - h) / 2, w: 50, h };
}

export function drawRoster(mode, open) {
  const units = crew();
  if (units.length < CREW_MIN) return;
  const m = machine('roster', open && !app.state.winner, MECH.bezel);
  if (!m.shown) return;
  const box = rosterBox(mode, units.length);
  const across = mode === 'tall';
  const step = ((across ? box.w : box.h) + GAP) / units.length;
  mounted(m, MECH.bezel, across ? 'down' : 'left', box, () => units.forEach((u, i) => {
    const at = i * step;
    if (across) rosterKey(u, box.x + at, box.y, step - GAP, box.h);
    else rosterKey(u, box.x, box.y + at, box.w, step - GAP);
  }));
}

function rosterKey(u, x, y, w, h) {
  const hp = tokenOf(u.id)?.hp ?? u.hp; // 연출 중에는 화면에 보이는 체력
  const alive = hp > 0;
  const todo = planning() && canCommand(u) && !isReady(u);
  const cur = u.id === (app.targeting?.unitId ?? app.focusId);
  button(`crew-${u.id}`, x, y, w, h, {
    cur, disabled: !alive, tone: todo ? PAL.gold : PAL.edge, onTap: () => focusUnit(u),
    draw: (bx, by, bw, bh) => {
      const { ctx } = ui;
      const r = Math.min(bw * 0.36, (bh - 8) * 0.42);
      const cx = bx + bw / 2;
      const cy = by + (bh - 7) / 2 + 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, 7);
      ctx.fillStyle = sideColor(u.side);
      ctx.fill();
      charMark(u.character, stats(app.state, u).symbol, cx, cy, r * 1.12);
      const full = stats(app.state, u).hp;
      fillRect(bx + 5, by + bh - 8, bw - 10, 4, PAL.ink);
      fillRect(bx + 5, by + bh - 8, (bw - 10) * clamp(hp / full, 0, 1), 4, hpColor(hp / full));
      if (!planning() || todo || !alive) return;
      ctx.beginPath();
      ctx.arc(bx + bw - 9, by + 9, 7, 0, 7);
      ctx.fillStyle = PAL.gold;
      ctx.fill();
      icon('check', bx + bw - 9, by + 9, 10, PAL.ink, 0.2);
    },
  });
}
