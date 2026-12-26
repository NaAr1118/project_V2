// 명령할 때 나오는 캐릭터의 모습 (워 게임형). Live2D 원화 대신 관절 그림을 움직임: 숨쉬기, 눈 깜빡임, 고개, 누르면 반응

import { look } from '../app/look.js';
import { app, human, sideColor } from '../app/store.js';
import { unitById } from '../rules/index.js';
import { bigGear, clamp, ease, hit, tint, ui } from '../ui/index.js';
import { actPose, drawFigure, headOf, hurtPose } from './figures.js';

let touchedAt = -1e9;
const REACT_MS = 1100;

/** area: 패널에 가리지 않는 자리 { x, y, w, h, bust: 상반신만 보일지 } */
export function drawPortrait(area) {
  if (look.style !== 'war') return;
  const open = app.focusId != null;
  const t = ease('portrait', open ? 1 : 0, 300);
  const u = unitById(app.state, app.focusId ?? app.lastFocusId);
  if (t <= 0.01 || !u) return;
  const { ctx, now } = ui;
  const dir = u.side === human() ? 1 : -1;
  const color = sideColor(u.side);
  const still = ui.reduced;
  if (!still) ui.animating = true;
  ctx.save();
  ctx.globalAlpha *= t;
  const bottom = area.y + area.h;
  const shade = ctx.createLinearGradient(0, area.y, 0, bottom);
  shade.addColorStop(0, tint(color, 0.18));
  shade.addColorStop(1, tint(color, 0.42));
  ctx.globalAlpha *= 0.86;
  ctx.fillStyle = shade;
  ctx.fillRect(area.x, area.y, area.w, area.h + 30);
  ctx.globalAlpha = t;
  const cx = area.x + area.w / 2;
  bigGear(cx, area.y + area.h * 0.5, Math.min(area.h * 0.62, area.w * 0.42), 20, still ? 0 : now / 6000, tint(color, 0.6), 0.55);
  // 상반신은 머리가 위에 닿게, 전신은 발이 아래에 닿게
  const low = u.character === 'hound';
  const size = low ? Math.min(area.h * 1.25, area.w * 0.78) : area.bust ? area.h * (u.character === 'golem' ? 1.25 : 1.62) : Math.min(area.h * 0.84, area.w * 1.5);
  const head = headOf(u.character, size);
  const feet = area.bust && !low ? area.y + 16 + size * 0.2 + head.y : bottom - 14;
  const x = cx - head.x * dir * (area.bust ? 0.6 : 0.2) - (1 - t) * dir * 90;
  const react = still ? 0 : clamp((now - touchedAt) / REACT_MS, 0, 1);
  const wave = react > 0 && react < 1 ? Math.sin(Math.PI * react) : 0;
  const pose = wave ? actPose('raise', Math.min(1, wave * 1.5), Math.max(0, wave * 1.5 - 0.5), 0) : hurtPose(0, false);
  if (!still) {
    const p = ui.pointer;
    pose.lean += 0.022 * Math.sin(now / 1300);
    pose.head += 0.03 * Math.sin(now / 1700 + 1) + (p ? clamp(((p.y - area.y) / area.h - 0.4) * 0.16, -0.1, 0.14) : 0);
    pose.hand = [pose.hand[0], pose.hand[1] + 0.8 * Math.sin(now / 900)];
  }
  const beat = (now + u.id * 700) % 3400;
  ctx.save();
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.w, area.h + 30);
  ctx.clip();
  drawFigure(ctx, u.character, { x, y: feet, size, dir, pose, t: still ? 0 : now, blink: !still && beat < 130 });
  ctx.restore();
  ctx.restore();
  if (open) hit('portrait', cx - size * 0.3, area.y, size * 0.6, area.h, { onTap: () => { touchedAt = ui.now; app.onChange(); } });
}
