// 전장이 놓일 자리: 패널을 피해 정함.

import { canCommand } from '../app/phase.js';
import { app } from '../app/store.js';
import { unitById } from '../rules/index.js';
import { ui } from '../ui/index.js';
import { HUD_H, SIDE_W } from './layout.js';
import { DETAIL_W, setupRoom } from './setup-screen.js';
import { timelineRoom } from './timeline.js';
import { sheetSize } from './unit-panel.js';

/** 전장이 놓일 자리(rect)와 확대했을 때의 가운데(focus), 캐릭터를 고른 동안 패널에 가리지 않는 자리(area) */
export function boardFrame(mode) {
  const { W, H, safe } = ui;
  const room = app.state.phase === 'setup' ? setupRoom(mode) : timelineRoom(mode);
  if (mode === 'short') {
    const left = safe.l + SIDE_W;
    const x0 = safe.l + 226;
    const x1 = W - safe.r - (canShowActions() ? 252 : 0);
    return {
      rect: { x: left + 6, y: safe.t + 8, w: W - safe.r - SIDE_W - left - 12, h: H - safe.t - safe.b - 16 - room },
      focus: { x: (x0 + x1) / 2, y: H / 2 },
      area: { x: x0, y: 0, w: x1 - x0, h: H, bust: false },
    };
  }
  const top = safe.t + HUD_H + (mode === 'wide' ? 52 : 8);
  const bottom = H - safe.b - room - 6;
  const left = safe.l + 10 + (mode === 'wide' && app.state.phase === 'setup' ? DETAIL_W + 8 : 0); // 준비할 때는 왼쪽 정보를 피함
  const rect = { x: left, y: top, w: W - left - safe.r - 10, h: bottom - top };
  if (mode === 'wide') {
    const [x0, x1] = [safe.l + 316, W - safe.r - (canShowActions() ? 340 : 0)];
    return { rect, focus: { x: W / 2, y: (top + bottom) / 2 }, area: { x: x0, y: safe.t + HUD_H, w: x1 - x0, h: H - safe.b - safe.t - HUD_H, bust: false } };
  }
  const u = app.focusId == null ? null : unitById(app.state, app.focusId);
  const sheetTop = u ? H - sheetSize(u).h : bottom;
  return { rect, focus: { x: W / 2, y: (safe.t + HUD_H + sheetTop) / 2 }, area: { x: 0, y: safe.t + HUD_H, w: W, h: sheetTop - safe.t - HUD_H, bust: true } };
}

const canShowActions = () => app.focusId != null && canCommand(unitById(app.state, app.focusId));
