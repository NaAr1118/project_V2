// 전투 기록, 배너와 알림.

import { app } from '../app/store.js';
import {
  button, clamp, CURVES, detent, easeOut, hit, label, machine, MECH, mixNum, PAL, para, plate, scrollArea, textWidth, ui, whileLocked,
} from '../ui/index.js';
import { HUD_H, SIDE_W, SLOT_H } from './layout.js';

/** 전투 기록: 위쪽 감개에서 톱니 한 칸씩 풀려 내려오고, 닫으면 감겨 올라감 */
export function drawLog(mode) {
  const m = machine('log', app.logOpen, MECH.reel);
  if (!m.shown) return;
  const { W, H, safe, ctx } = ui;
  const w = Math.min(mode === 'wide' ? 360 : 340, W - safe.l - safe.r - 16);
  const top = mode === 'short' ? safe.t + 6 : safe.t + HUD_H + 8;
  const h = mode === 'short' ? H - safe.b - top - 8 : Math.min(460, (H - top - safe.b - SLOT_H) * 0.72);
  const x = W - safe.r - w - (mode === 'short' ? SIDE_W + 4 : 8);
  const k = mixNum(MECH.reel.far, 1, m.near);
  const out = Math.max(26, h * m.go); // 풀려 나온 길이
  ctx.save();
  ctx.translate(x + w / 2, top);
  ctx.scale(k, k);
  ctx.translate(-x - w / 2, -top);
  plate(x, top, w, out, { cut: 10, rivets: false });
  if (app.logOpen) hit('log-panel', x, top, w, h);
  ctx.beginPath();
  ctx.rect(x, top, w, out - 5);
  ctx.clip();
  whileLocked(!m.live, () => logBody(x, top, w, h));
  ctx.restore();
}

function logBody(x, top, w, h) {
  label('전투 기록', x + 16, top + 24, { size: 17, title: true, color: PAL.gold });
  button('log-close', x + w - 54, top + 8, 44, 36, { iconName: 'close', iconSize: 13, onTap: () => { app.logOpen = false; app.onChange(); } });
  scrollArea('log', x + 16, top + 50, w - 34, h - 62, (lx, ly, lw) => {
    const y0 = ly;
    for (const l of app.state.log) {
      const head = !l.startsWith(' ');
      ly += para(l.trim(), lx + (head ? 0 : 10), ly, lw - (head ? 0 : 10), { size: 12.5, bold: head ? 800 : 400, color: head ? PAL.brassHi : PAL.soft }) + (head ? 3 : 1);
    }
    return ly - y0;
  }, { stickEnd: true });
}

/** 배너: 가운데 틈이 벌어지며 띠가 열리고, 글이 안쪽에서 앞으로 나옴. 끝나면 다시 닫힘 */
export function drawBanner() {
  drawToast();
  const { W, H, ctx } = ui;
  const b = app.banner;
  if (!b) return;
  const t = (ui.now - b.t0) / 1200;
  if (t >= 1) { app.banner = null; return; }
  ui.animating = true;
  if (t < 0) return;
  const ms = t * 1200;
  const cy = H * 0.42;
  const size = Math.min(54, W * 0.115);
  // 틈이 먼저 그어지고(준비) 위아래로 열림
  const slit = ui.reduced ? 1 : easeOut(clamp(ms / 90, 0, 1));
  const gap = ui.reduced ? 1 : ms < 800 ? CURVES.rail(clamp((ms - 70) / 190, 0, 1)) : 1 - clamp((ms - 800) / 190, 0, 1) ** 2;
  const near = ui.reduced ? 1 : detent(clamp((ms - 190) / 260, 0, 1));
  const half = Math.max(1.5, size * gap);
  ctx.save();
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, 'rgba(10,7,5,0)');
  g.addColorStop(0.5, b.danger ? 'rgba(40,14,66,.92)' : 'rgba(18,12,8,.92)');
  g.addColorStop(1, 'rgba(10,7,5,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, cy - half, W, half * 2);
  const line = ctx.createLinearGradient(0, 0, W, 0);
  line.addColorStop(0.1, 'rgba(201,150,74,0)');
  line.addColorStop(0.5, b.danger ? PAL.watch : PAL.brassHi);
  line.addColorStop(0.9, 'rgba(201,150,74,0)');
  ctx.fillStyle = line;
  const lw = W * slit;
  ctx.fillRect(W / 2 - lw / 2, cy - half, lw, 2.5);
  ctx.fillRect(W / 2 - lw / 2, cy + half - 2.5, lw, 2.5);
  if (gap > 0.05) {
    ctx.beginPath();
    ctx.rect(0, cy - half, W, half * 2);
    ctx.clip();
    const k = mixNum(0.72, 1, near);
    ctx.translate(W / 2, cy);
    ctx.scale(k, k);
    label(b.text, 0, 0, { size, title: true, align: 'center', color: b.danger ? '#e4ccff' : PAL.gold, stroke: PAL.ink, strokeWidth: 7 });
  }
  ctx.restore();
}

const TURN_FADE = 100;

/** 턴이 넘어갈 때마다 화면 가운데에서 숫자가 한 칸 굴러 올라옴. 이어서 넘어가는 동안에는 띠를 열어 둔 채 숫자만 바뀜 */
export function drawTurnMark() {
  const mark = app.turnMark;
  if (!mark) return;
  const t = ui.now - mark.t0;
  const rest = t - mark.ms - 50; // 다음 턴이 조금 늦게 와도 깜박이지 않게 잠깐 더 둠
  if (rest >= TURN_FADE || app.focusId != null || app.targeting) { app.turnMark = null; return; }
  ui.animating = true;
  if (app.banner) return;
  const { W, H, ctx } = ui;
  const size = Math.min(76, W * 0.17, H * 0.17);
  const half = size * 0.72;
  const cy = H * 0.42;
  const roll = ui.reduced ? 1 : detent(clamp(t / (mark.ms * 0.45), 0, 1));
  const open = ui.reduced || mark.joined ? 1 : easeOut(clamp(t / (mark.ms * 0.25), 0, 1));
  const opts = { size, title: 'always', color: PAL.gold, stroke: PAL.ink, strokeWidth: 7 };
  ctx.save();
  ctx.globalAlpha *= 1 - clamp(rest / TURN_FADE, 0, 1);
  const across = (rgb, a) => {
    const g = ctx.createLinearGradient(W / 2 - size * 3, 0, W / 2 + size * 3, 0);
    [[0, 0], [0.5, a], [1, 0]].forEach(([at, v]) => g.addColorStop(at, `rgba(${rgb},${v})`));
    return g;
  };
  ctx.fillStyle = across('18,12,8', 0.82);
  ctx.fillRect(W / 2 - size * 3, cy - half * open, size * 6, half * 2 * open);
  ctx.fillStyle = across('240,200,120', 0.95);
  for (const y of [cy - half * open, cy + half * open - 2]) ctx.fillRect(W / 2 - size * 3, y, size * 6, 2);
  ctx.beginPath();
  ctx.rect(0, cy - half * open, W, half * 2 * open);
  ctx.clip();
  const small = { ...opts, size: size * 0.58 };
  const nw = textWidth(String(mark.turn), opts);
  const x = W / 2 - (nw + size * 0.12 + textWidth('턴', small)) / 2;
  label('턴', x + nw + size * 0.12, cy + size * 0.12, small);
  label(mark.turn, x + nw, cy + (1 - roll) * half * 2, { ...opts, align: 'right' });
  if (roll < 1) label(mark.turn - 1, x + nw, cy - roll * half * 2, { ...opts, align: 'right' });
  ctx.restore();
}

const TOAST_MS = 2600;

/** 알림: 위에서 표가 튀어나와 걸렸다가 다시 들어감 */
function drawToast() {
  const { W, safe } = ui;
  const n = app.toast;
  if (!n) return;
  const t = ui.now - n.t0;
  if (t > TOAST_MS) { app.toast = null; return; }
  ui.animating = true;
  const go = ui.reduced ? 1 : t < TOAST_MS - 170 ? detent(clamp(t / 300, 0, 1)) : 1 - ((t - TOAST_MS + 170) / 170) ** 2;
  const w = Math.min(W - 32, textWidth(n.text, { size: 14, bold: 800 }) + 44);
  const y = safe.t + 16 - (1 - go) * (safe.t + 72);
  plate(W / 2 - w / 2, y, w, 46, { cut: 9, rivets: false });
  label(n.text, W / 2, y + 23, { size: 14, bold: 800, align: 'center', color: PAL.gold, max: w - 28 });
}
