// 시작 메뉴와 결과 화면.

import { GAME_DATA } from '../../data/index.js';
import { startGame } from '../app/flow.js';
import { fx, FX_PIECES, setFx } from '../app/fx.js';
import { resultText } from '../app/hud-text.js';
import { look, LOOK_STYLES } from '../app/look.js';
import { AIM_MODES, TURN_MODES } from '../app/names.js';
import { openSettings, setMenuMode } from '../app/settings.js';
import { app, human } from '../app/store.js';
import { openMenu } from '../app/windows.js';
import { drawMiniMap } from '../board/minimap.js';
import { bigGear, blockAll, button, ease, label, measure, PAL, para, plate, scrollArea, ui } from '../ui/index.js';
import { drawBackdrop } from './backdrop.js';
import { chooser, dim } from './parts.js';

export function drawMenu(mode) {
  if (!app.menu) return;
  const { W, H, safe } = ui;
  drawBackdrop();
  const spin = ui.reduced ? 0 : ui.now / 9000;
  if (!ui.reduced) ui.animating = true;
  const R = Math.min(Math.max(W, H) * 0.3, 330);
  bigGear(W * (mode === 'tall' ? 0.95 : 0.07), H * (mode === 'tall' ? 0.09 : 0.86), R, 20, spin, '#8a5d2c', 0.3);
  bigGear(W * (mode === 'tall' ? 0.04 : 0.95), H * (mode === 'tall' ? 0.95 : 0.12), R * 0.8, 16, -spin * 1.25, '#6b4a28', 0.34);
  blockAll('menu');

  const two = mode !== 'tall';
  const w = Math.min(W - safe.l - safe.r - 32, two ? 900 : 460);
  const x = W / 2 - w / 2;
  const colW = two ? (w - 28) / 2 : w;
  const title = (tx, y, tw) => {
    const y0 = y;
    const size = Math.min(tw / 6, mode === 'short' ? 40 : 62);
    label('헥사 택틱스', tx + tw / 2, y + size * 0.6, { size, title: true, align: 'center', color: PAL.gold, stroke: '#3b210a', strokeWidth: 9 });
    y += size * 1.2 + 4;
    label(`연출 시험판 · ${LOOK_STYLES[look.style]}`, tx + tw / 2, y + 8, { size: 16, bold: 800, align: 'center', color: PAL.brassHi });
    y += 24;
    return y + para('증기와 톱니의 도시. 놋쇠 까마귀단의 네 사람이 시계탑에 맞선다', tx, y, tw, { size: 14, align: 'center', color: PAL.soft }) - y0;
  };
  const maps = (tx, y, tw) => {
    const y0 = y;
    const mh = mode === 'short' ? 66 : 88;
    if (app.state && !app.state.winner) {
      button('resume', tx, y, tw, 50, { primary: true, text: '계속하기', size: 18, onTap: () => { app.menu = false; app.onChange(); } });
      y += 60;
    }
    for (const m of GAME_DATA.maps) {
      button(`map-${m.id}`, tx, y, tw, mh, { onTap: () => startGame(m.id), draw: (bx, by, bw, bh) => {
        const pw = bh * 1.35;
        drawMiniMap(m, bx + 12, by + 8, pw, bh - 16);
        const lx = bx + pw + 26;
        label(m.name, lx, by + bh * 0.36, { size: 20, title: true, color: PAL.brassHi, max: bw - pw - 36 });
        label(m.description ?? '', lx, by + bh * 0.68, { size: 12.5, color: PAL.soft, max: bw - pw - 36 });
      } });
      y += mh + 10;
    }
    return y - y0;
  };
  const options = (tx, y, tw) => {
    const y0 = y;
    const { turnMode, aimMode } = GAME_DATA.rules;
    const inner = (yy) => {
      let h = look.style === 'war' ? chooser('m-piece', '말의 모습', FX_PIECES, fx.piece, '전장에 서 있는 말. 전투 중에도 설정에서 바꿀 수 있어요.', tx + 16, yy, tw - 32, (v) => setFx('piece', v)) + 12 : 0;
      h += chooser('m-turn', '전투 구조', TURN_MODES, turnMode, TURN_MODES[turnMode][1], tx + 16, yy + h, tw - 32, (v) => setMenuMode('turnMode', v)) + 12;
      h += chooser('m-aim', '지정 방식', AIM_MODES, aimMode, AIM_MODES[aimMode][1], tx + 16, yy + h, tw - 32, (v) => setMenuMode('aimMode', v));
      return h;
    };
    const h = measure(() => inner(0)) + 30;
    plate(tx, y, tw, h, { rivets: false });
    inner(y + 15);
    y += h + 14;
    button('menu-settings', tx, y, tw, 50, { iconName: 'device', text: '캐릭터 설정', size: 16, onTap: openSettings });
    return y + 54 - y0;
  };
  const left = (tx, y, tw) => {
    const h = title(tx, y, tw) + (mode === 'short' ? 12 : 22);
    return h + maps(tx, y + h, tw);
  };
  const all = (tx, y) => {
    if (two) return Math.max(left(tx, y, colW), options(tx + colW + 28, y, colW));
    const h = left(tx, y, colW) + 6;
    return h + options(tx, y + h, colW);
  };
  const room = H - safe.t - safe.b - 20;
  const total = measure(() => all(x, 0));
  const off = Math.max(0, (room - total) / 2);
  scrollArea(`menu-${mode}`, x, safe.t + 10 + off, w, room - off, (tx, ty) => all(tx, ty), { fade: false });
}

export function drawResult(mode) {
  if (!app.result) return;
  const { W, H } = ui;
  const t = ease('result', 1, 1);
  dim(0.72 * t);
  blockAll('result');
  const [title, sub] = resultText();
  const win = app.state.winner === human();
  const w = Math.min(W - 40, 420);
  const h = mode === 'short' ? 250 : 320;
  const x = W / 2 - w / 2;
  const y = H / 2 - h / 2 + (mode === 'short' ? 14 : 24);
  bigGear(W / 2, y + 6, mode === 'short' ? 66 : 96, 18, ui.reduced ? 0 : ui.now / 5000, win ? PAL.brass : '#6d5a4c');
  if (!ui.reduced) ui.animating = true;
  plate(x, y, w, h);
  label(title, W / 2, y + h * 0.22, { size: 54, title: true, align: 'center', color: win ? PAL.gold : app.state.winner === 'draw' ? PAL.text : PAL.warn, stroke: PAL.ink, strokeWidth: 8 });
  para(sub, x + 24, y + h * 0.4, w - 48, { size: 14.5, align: 'center', color: PAL.soft });
  button('again', x + 24, y + h - 130, w - 48, 54, { primary: true, text: '다시 하기', size: 20, onTap: () => startGame(app.state.mapId) });
  button('to-menu', x + 24, y + h - 68, w - 48, 48, { text: '맵 선택', onTap: openMenu });
}
