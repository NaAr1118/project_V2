// 감지·대응 안내판.

import { confirmTurn } from '../app/flow.js';
import { alertInfo } from '../app/hud-text.js';
import { button, hit, machine, measure, MECH, PAL, para, plate, scrollArea, ui, whileLocked } from '../ui/index.js';
import { HUD_H } from './layout.js';

const alertWidth = (mode) => (mode === 'short' ? 230 : Math.min(mode === 'wide' ? 760 : 560, ui.W - ui.safe.l - ui.safe.r - 16));

function alertBody(a, x, y, w) {
  const y0 = y;
  y += para(a.title, x, y, w, { size: 17, title: true, color: PAL.watch, lead: 1.3 }) + 3;
  for (const t of a.items) y += para(t, x, y, w, { size: 13, bold: 800, lead: 1.35 }) + 1;
  return y + 3 + para(a.help, x, y + 3, w, { size: 12.5, color: PAL.soft, lead: 1.38 }) - y0;
}

export function alertHeight(a, mode) {
  const w = alertWidth(mode) - 30 - (mode === 'wide' ? 190 : 0);
  return measure(() => alertBody(a, 0, 0, w)) + 24;
}

let alertShown = null; // 접히는 동안 보여줄 내용

/** 위쪽 경첩에 매달린 판: 제 무게로 떨어져 흔들리다 멈춤 */
export function drawAlert(mode) {
  const now = alertInfo();
  alertShown = now ?? alertShown;
  if (!alertShown) return;
  const m = machine('alert', !!now, MECH.flap);
  if (!m.shown) return;
  const { ctx, safe } = ui;
  const hinge = safe.t + (mode === 'short' ? 6 : HUD_H + 6);
  ctx.save();
  ctx.translate(0, hinge);
  ctx.scale(1, Math.max(0.02, m.go));
  ctx.translate(0, -hinge);
  whileLocked(!now, () => alertPlate(alertShown, mode));
  ctx.restore();
}

function alertPlate(a, mode) {
  const { W, H, safe } = ui;
  const w = alertWidth(mode);
  if (mode === 'short') {
    const x = safe.l + 2;
    const h = H - safe.t - safe.b - 12;
    plate(x, safe.t + 6, w, h, { edge: PAL.watch, cut: 10, rivets: false });
    hit('alert', x, safe.t + 6, w, h);
    scrollArea('alert', x + 14, safe.t + 16, w - 30, h - 76, (ax, ay, aw) => alertBody(a, ax, ay, aw));
    button('alert-go', x + 10, safe.t + h - 50, w - 20, 48, { primary: true, text: a.button, size: 16, onTap: confirmTurn });
    return;
  }
  const h = alertHeight(a, mode);
  const x = W / 2 - w / 2;
  const y = safe.t + HUD_H + 6;
  plate(x, y, w, h, { edge: PAL.watch, cut: 10, rivets: false });
  hit('alert', x, y, w, h);
  alertBody(a, x + 15, y + 12, w - 30 - (mode === 'wide' ? 190 : 0));
  if (mode === 'wide') button('alert-go', x + w - 192, y + h / 2 - 25, 178, 50, { primary: true, text: a.button, size: 16, onTap: confirmTurn });
}
