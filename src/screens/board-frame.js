// 전장이 놓일 자리: 안내판과 패널을 피해 정함.

import { alertInfo } from '../app/hud-text.js';
import { canCommand } from '../app/phase.js';
import { app } from '../app/store.js';
import { unitById } from '../rules/index.js';
import { ui } from '../ui/index.js';
import { alertHeight } from './alert.js';
import { beatRoom } from './beat-bar.js';
import { HUD_H, SIDE_W, SLOT_H } from './layout.js';
import { rosterRoom } from './roster.js';
import { sheetSize } from './unit-panel.js';

/** 전장이 놓일 자리(rect)와 확대했을 때의 가운데(focus), 캐릭터를 고른 동안 패널에 가리지 않는 자리(area) */
export function boardFrame(mode) {
  const { W, H, safe } = ui;
  const alert = alertInfo();
  const crew = rosterRoom(mode);
  const beat = beatRoom(mode); // 작은 턴 전투의 시간표가 차지하는 높이
  if (mode === 'short') {
    const left = safe.l + (alert ? 236 : SIDE_W + crew);
    const x0 = safe.l + 226;
    const x1 = W - safe.r - (canShowActions() ? 252 : 0);
    return {
      rect: { x: left + 6, y: safe.t + 8, w: W - safe.r - SIDE_W - left - 12, h: H - safe.t - safe.b - 16 - beat },
      focus: { x: (x0 + x1) / 2, y: H / 2 },
      area: { x: x0, y: 0, w: x1 - x0, h: H, bust: false },
    };
  }
  const top = safe.t + HUD_H + (alert ? alertHeight(alert, mode) + 14 : mode === 'wide' ? 52 : 8);
  const side = mode === 'wide' ? crew : 0;
  const bottom = H - safe.b - Math.max(SLOT_H, beat) - 6 - (side ? 0 : crew);
  const rect = { x: safe.l + 10 + side, y: top, w: W - safe.l - safe.r - 20 - side, h: bottom - top };
  if (mode === 'wide') {
    const [x0, x1] = [safe.l + 316, W - safe.r - (canShowActions() ? 340 : 0)];
    return { rect, focus: { x: W / 2, y: (top + bottom) / 2 }, area: { x: x0, y: safe.t + HUD_H, w: x1 - x0, h: H - safe.b - safe.t - HUD_H, bust: false } };
  }
  const u = app.focusId == null ? null : unitById(app.state, app.focusId);
  const sheetTop = u ? H - sheetSize(u).h : bottom;
  return { rect, focus: { x: W / 2, y: (safe.t + HUD_H + sheetTop) / 2 }, area: { x: 0, y: safe.t + HUD_H, w: W, h: sheetTop - safe.t - HUD_H, bust: true } };
}

const canShowActions = () => app.focusId != null && canCommand(unitById(app.state, app.focusId));
