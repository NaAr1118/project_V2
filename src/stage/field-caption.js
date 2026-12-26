// 림버스 컴퍼니형의 장면 자막: 전장은 그대로 보이고, 위쪽에 누가 무엇을 하는지와 총 피해만 겹쳐 보여줌

import { app, human } from '../app/store.js';
import { stats, unitById } from '../rules/index.js';
import { clamp, easeOut, fillRect, label, PAL, ui } from '../ui/index.js';
import { fieldCall } from './player.js';

export function drawCaption() {
  const c = fieldCall();
  if (!c) return;
  const { W, H, safe } = ui;
  const u = unitById(app.state, c.unitId);
  const me = stats(app.state, u);
  const mine = u.side === human();
  const t = easeOut(clamp(c.at / 220, 0, 1));
  const fs = clamp(Math.min(W * 0.058, H * 0.062), 16, 32);
  const bar = fs * 0.9 * t;
  const top = H > W || H > 520 ? safe.t + 58 : safe.t;
  fillRect(0, top, W, bar, 'rgba(5,3,2,.82)');
  const side = top === safe.t ? 92 : 14; // 휴대폰 가로에서는 양옆 기둥을 피함
  const align = mine ? 'left' : 'right';
  const x = (mine ? safe.l + side : W - safe.r - side) + (1 - t) * (mine ? -1 : 1) * W * 0.4;
  const y = top + bar + fs * 0.75;
  label(me.name, x, y, { size: fs * 0.78, bold: 800, align, color: PAL.text, stroke: PAL.ink, strokeWidth: 5 });
  if (c.name) label(c.name, x, y + fs * 1.25, { size: fs * (c.big ? 1.5 : 1.2), title: 'always', align, color: PAL.gold, stroke: PAL.ink, strokeWidth: 7, max: W - 40 });
  if (c.hits > 1) label(`총 피해 ${c.sum}`, mine ? W - safe.r - side : safe.l + side, y + fs * (c.name ? 2.9 : 1.2), { size: fs * 1.25, title: 'always', align: mine ? 'right' : 'left', color: '#fff', stroke: '#b3141a', strokeWidth: 7 });
}
