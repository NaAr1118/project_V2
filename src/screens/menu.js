// 시작 메뉴와 결과 화면.

import { GAME_DATA } from '../../data/index.js';
import { startGame } from '../app/flow.js';
import { fx, FX_PIECES, setFx } from '../app/fx.js';
import { resultText } from '../app/hud-text.js';
import { AIM_MODES, TURN_MODES } from '../app/names.js';
import { openSettings, setMenuMode } from '../app/settings.js';
import { app, human } from '../app/store.js';
import { openMenu } from '../app/windows.js';
import { drawMiniMap } from '../board/minimap.js';
import { bigGear, blockAll, button, label, machine, measure, MECH, mixNum, mounted, PAL, para, plate, rising, scrollArea, ui, whileLocked } from '../ui/index.js';
import { chooser, dim } from './parts.js';

let canResume = false; // 나가는 동안 '계속하기'가 새로 생기지 않게 적어 둠

/** open: 메뉴 화면인지. 큰 톱니가 돌며 양쪽 판을 레일로 밀어 넣고, 나갈 때는 거꾸로 돌며 끌어냄 */
export function drawMenu(mode, open) {
  const m = machine('menu', open, MECH.gate);
  if (!m.shown) return;
  if (open) canResume = !!app.state && !app.state.winner;
  const { W, H, safe } = ui;
  const spin = ui.reduced ? 0 : ui.now / 9000 + m.go * 1.3;
  if (!ui.reduced) ui.animating = true;
  const R = Math.min(Math.max(W, H) * 0.3, 330);
  const off = (1 - m.go) * R * 1.5; // 화면 밖으로 물러난 거리
  bigGear(W * (mode === 'tall' ? 0.95 : 0.07) + (mode === 'tall' ? off : -off), H * (mode === 'tall' ? 0.09 : 0.86), R, 20, spin, '#8a5d2c', 0.3);
  bigGear(W * (mode === 'tall' ? 0.04 : 0.95) + (mode === 'tall' ? -off : off), H * (mode === 'tall' ? 0.95 : 0.12), R * 0.8, 16, -spin * 1.25, '#6b4a28', 0.34);
  if (open) blockAll('menu');

  const two = mode !== 'tall';
  const w = Math.min(W - safe.l - safe.r - 32, two ? 900 : 460);
  const x = W / 2 - w / 2;
  const colW = two ? (w - 28) / 2 : w;
  const title = (tx, y, tw) => {
    const y0 = y;
    const size = Math.min(tw / 6, mode === 'short' ? 40 : 62);
    label('헥사 택틱스', tx + tw / 2, y + size * 0.6, { size, title: true, align: 'center', color: PAL.gold, stroke: '#3b210a', strokeWidth: 9 });
    y += size * 1.2 + 4;
    return y + para('증기와 톱니의 도시. 놋쇠 까마귀단의 네 사람이 시계탑에 맞선다', tx, y, tw, { size: 14, align: 'center', color: PAL.soft }) - y0;
  };
  const maps = (tx, y, tw) => {
    const y0 = y;
    const mh = mode === 'short' ? 66 : 88;
    if (canResume) {
      button('resume', tx, y, tw, 50, { primary: true, text: '계속하기', size: 18, onTap: () => { app.menu = false; app.onChange(); } });
      y += 60;
    }
    GAME_DATA.maps.forEach((map, i) => {
      rising(ui.measuring ? 1e9 : m.since, i + 1, tx, y, tw, mh, () => button(`map-${map.id}`, tx, y, tw, mh, { onTap: () => startGame(map.id), draw: (bx, by, bw, bh) => {
        const pw = bh * 1.35;
        drawMiniMap(map, bx + 12, by + 8, pw, bh - 16);
        const lx = bx + pw + 26;
        label(map.name, lx, by + bh * 0.36, { size: 20, title: true, color: PAL.brassHi, max: bw - pw - 36 });
        label(map.description ?? '', lx, by + bh * 0.68, { size: 12.5, color: PAL.soft, max: bw - pw - 36 });
      } }));
      y += mh + 10;
    });
    return y - y0;
  };
  const options = (tx, y, tw) => {
    const y0 = y;
    const { turnMode, aimMode } = GAME_DATA.rules;
    const inner = (yy) => {
      let h = chooser('m-piece', '말의 모습', FX_PIECES, fx.piece, '전장에 서 있는 말. 전투 중에도 설정에서 바꿀 수 있어요.', tx + 16, yy, tw - 32, (v) => setFx('piece', v)) + 12;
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
  // 왼쪽 묶음은 왼쪽 레일, 오른쪽 묶음은 오른쪽 레일. 세로 화면에서는 위아래로 놓이지만 나오는 쪽은 같음
  const onRail = (side, col, tx, y) => {
    if (ui.measuring || !m.moving) return col(tx, y, colW);
    const h = measure(() => col(tx, y, colW));
    mounted({ ...m, live: true }, MECH.gate, side, { x: tx, y, w: colW, h }, () => col(tx, y, colW));
    return h;
  };
  const all = (tx, y) => {
    if (two) return Math.max(onRail('left', left, tx, y), onRail('right', options, tx + colW + 28, y));
    const h = onRail('left', left, tx, y) + 6;
    return h + onRail('right', options, tx, y + h);
  };
  const room = H - safe.t - safe.b - 20;
  const total = measure(() => all(x, 0));
  const gap = Math.max(0, (room - total) / 2);
  // 움직이는 동안에는 화면 밖까지 그려야 하므로 스크롤 영역 없이
  if (m.moving) whileLocked(!m.live, () => all(x, safe.t + 10 + gap - (ui.scrolls.get(`menu-${mode}`)?.y ?? 0)));
  else scrollArea(`menu-${mode}`, x, safe.t + 10 + gap, w, room - gap, (tx, ty) => all(tx, ty), { fade: false });
}

let ended = null; // 내려가는 동안 보여줄 결과

/** 결과: 큰 톱니가 뒤로 감겼다가 돌면서 판을 아래에서 들어 올리고, 버튼이 차례로 솟아오름 */
export function drawResult(mode) {
  const m = machine('result', app.result, MECH.jack);
  if (!m.shown) return;
  if (app.result) ended = { text: resultText(), winner: app.state.winner };
  const { W, H } = ui;
  dim(0.72 * Math.min(1, m.go));
  if (app.result) blockAll('result');
  const w = Math.min(W - 40, 420);
  const h = mode === 'short' ? 250 : 320;
  const x = W / 2 - w / 2;
  const y = H / 2 - h / 2 + (mode === 'short' ? 14 : 24);
  const r = mode === 'short' ? 66 : 96;
  mounted(m, MECH.jack, 'down', { x, y: y - r, w, h: h + r }, () => resultPlate(m, x, y, w, h, r));
}

function resultPlate(m, x, y, w, h, r) {
  const { W } = ui;
  const [title, sub] = ended.text;
  const win = ended.winner === human();
  bigGear(W / 2, y + 6, r, 18, ui.reduced ? 0 : ui.now / 5000 + mixNum(-2.4, 0, m.go), win ? PAL.brass : '#6d5a4c');
  if (!ui.reduced) ui.animating = true;
  plate(x, y, w, h);
  label(title, W / 2, y + h * 0.22, { size: 54, title: true, align: 'center', color: win ? PAL.gold : ended.winner === 'draw' ? PAL.text : PAL.warn, stroke: PAL.ink, strokeWidth: 8 });
  para(sub, x + 24, y + h * 0.4, w - 48, { size: 14.5, align: 'center', color: PAL.soft });
  const key = (i, id, by, bh, opts) => rising(m.since, i, x + 24, by, w - 48, bh, () => button(id, x + 24, by, w - 48, bh, opts));
  key(2, 'again', y + h - 130, 54, { primary: true, text: '다시 하기', size: 20, onTap: () => startGame(app.state.mapId) });
  key(5, 'to-menu', y + h - 68, 48, { text: '맵 선택', onTap: openMenu });
}
