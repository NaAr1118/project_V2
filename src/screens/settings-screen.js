// 설정 화면.

import { GAME_DATA } from '../../data/index.js';
import { fx, FX_CLOSEUPS, FX_PIECES, FX_SPEEDS, nextCloseup, nextSpeed, setFx } from '../app/fx.js';
import { AIM_MODES, skillDesc, synergyDesc, TURN_MODES, WATCH_MODE_NAME } from '../app/names.js';
import {
  applySettings, exportSettings, relationOptions, resetSettings, SETTING_FIELDS, stepDraft, watchSkill,
} from '../app/settings.js';
import { aiSide, app, human, sideColor } from '../app/store.js';
import {
  blockAll, button, charMark, counter, fillRect, flip, label, machine, MECH, mounted, PAL, para, plate, resetScroll, scrollArea, ui, well,
} from '../ui/index.js';
import { chooser, dim, toggle } from './parts.js';

/** 설정: 사슬에 매달린 큰 판이 위에서 한 마디씩 내려옴 */
export function drawSettings(mode) {
  const m = machine('settings', app.settings, MECH.chain);
  if (!m.shown) return;
  const { W, H, safe } = ui;
  dim(0.78 * Math.min(1, m.go));
  if (app.settings) blockAll('settings');
  const small = mode !== 'wide';
  const w = Math.min(W - safe.l - safe.r - (small ? 8 : 60), 960);
  const top = safe.t + (small ? 4 : 24);
  const h = H - top - safe.b - (small ? 4 : 24);
  const x = safe.l + (W - safe.l - safe.r - w) / 2;
  const pad = small ? 16 : 26;
  mounted(m, MECH.chain, 'up', { x, y: top, w, h }, () => settingsPlate(mode, x, top, w, h, pad));
}

function settingsPlate(mode, x, top, w, h, pad) {
  const small = mode !== 'wide';
  const close = () => { app.settings = false; app.onChange(); };
  plate(x, top, w, h, { rivets: !small, alpha: 1 });
  label('캐릭터 설정', x + pad, top + 32, { size: 23, title: true, color: PAL.gold });
  button('set-close', x + w - pad - 44, top + 11, 48, 42, { iconName: 'close', iconSize: 15, onTap: close });
  // 아래 버튼: 좁으면 적용을 한 줄 전체로
  const iw = w - pad * 2;
  const split = mode === 'tall';
  const footH = split ? 112 : 62;
  const fy = top + h - footH - (small ? 6 : 14);
  const third = split ? (iw - 8) / 2 : (iw - 16) / 3;
  button('set-apply', x + pad, fy, split ? iw : third, 52, { primary: true, text: '적용하고 새 게임', size: 17, onTap: applySettings });
  const rest = split ? [x + pad, fy + 58] : [x + pad + third + 8, fy];
  button('set-reset', rest[0], rest[1], third, split ? 46 : 52, { text: '원래 값으로', onTap: () => { resetScroll('settings'); resetSettings(); } });
  button('set-export', rest[0] + third + 8, rest[1], third, split ? 46 : 52, { text: '설정 내보내기', onTap: exportSettings });
  scrollArea('settings', x + pad, top + 62, iw, fy - top - 72, settingsBody);
}

function settingsBody(x, y, w) {
  const { draft } = app;
  const y0 = y;
  const pick = (f) => (v) => { draft[f] = v; app.onChange(); };
  y += para('적용하면 새 게임이 시작되고, 이 브라우저에만 저장돼요. 마음에 드는 값은 "설정 내보내기"로 복사해 Claude에게 붙여 넣으면 게임 파일에 반영해 드려요.', x, y, w, { size: 13, color: PAL.soft }) + 14;

  // 전투 연출: 누르면 바로 적용
  y += battleFx(x, y, w) + 16;
  fillRect(x, y, w, 1, PAL.brassLo);
  y += 14;

  // 규칙: 넓으면 두 칸
  const cols = w > 640 ? 2 : 1;
  const cw = (w - (cols - 1) * 24) / cols;
  const rules = [
    (rx, ry) => chooser('s-turn', '전투 구조', TURN_MODES, draft.turnMode, TURN_MODES[draft.turnMode][1], rx, ry, cw, pick('turnMode')),
    (rx, ry) => chooser('s-aim', '지정 방식', AIM_MODES, draft.aimMode, AIM_MODES[draft.aimMode][1], rx, ry, cw, pick('aimMode')),
    (rx, ry) => chooser('s-watch', '주시자 효과', WATCH_MODE_NAME, draft.watchMode, skillDesc({ ...watchSkill(), mode: draft.watchMode }), rx, ry, cw, pick('watchMode')),
    (rx, ry) => chooser('s-rival', '라이벌 관계 (과열 경쟁)', relationOptions('rival'), draft.rival, synergyDesc('rivalry'), rx, ry, cw, pick('rival')),
    (rx, ry) => chooser('s-admire', '동경 관계 (본보기)', relationOptions('admire'), draft.admire, synergyDesc('example'), rx, ry, cw, pick('admire')),
    (rx, ry) => {
      label('적이 고유 기술·충전 사용', rx + 2, ry + 9, { size: 13, bold: 800, color: PAL.brassHi });
      toggle('s-ai', rx, ry + 22, cw, draft.aiSpecials, () => pick('aiSpecials')(!draft.aiSpecials));
      return 74;
    },
  ];
  for (let i = 0; i < rules.length; i += cols) {
    y += Math.max(...rules.slice(i, i + cols).map((r, j) => r(x + j * (cw + 24), y))) + 16;
  }

  // 캐릭터 고르기
  fillRect(x, y, w, 1, PAL.brassLo);
  y += 14;
  const ids = Object.keys(draft.chars);
  const per = Math.max(4, Math.min(ids.length, Math.floor((w + 6) / 84)));
  const tw = (w - (per - 1) * 6) / per;
  ids.forEach((id, i) => {
    const c = GAME_DATA.characters[id];
    const foe = !GAME_DATA.maps.some((m) => m.units.some((u) => u.character === id && u.side === human()));
    button(`pick-${id}`, x + (i % per) * (tw + 6), y + Math.floor(i / per) * 62, tw, 56, {
      cur: app.draftId === id, tone: PAL.edge, onTap: () => { app.draftId = id; app.onChange(); },
      draw: (bx, by, bw, bh) => {
        const { ctx } = ui;
        ctx.beginPath();
        ctx.arc(bx + bw / 2, by + bh * 0.36, 13, 0, 7);
        ctx.fillStyle = sideColor(foe ? aiSide() : human());
        ctx.fill();
        charMark(id, c.symbol, bx + bw / 2, by + bh * 0.36, 14);
        label(c.role ?? c.name, bx + bw / 2, by + bh * 0.8, { size: 11.5, bold: 800, align: 'center', color: PAL.soft, max: bw - 6 });
      },
    });
  });
  y += Math.ceil(ids.length / per) * 62 + 12;
  flip('set-name', app.draftId, y + 10, (id) => label(GAME_DATA.characters[id].name, x + 2, y + 10, { size: 19, title: true, color: PAL.brassHi }));
  y += 30;

  // 능력치
  const vals = draft.chars[app.draftId];
  const fields = SETTING_FIELDS.filter(([f]) => vals[f] != null);
  const fc = Math.max(2, Math.floor((w + 14) / 200));
  const fw = (w - (fc - 1) * 14) / fc;
  fields.forEach(([f, name, lo, hi], i) => {
    const fx = x + (i % fc) * (fw + 14);
    const fy = y + Math.floor(i / fc) * 72;
    label(name, fx + 2, fy + 9, { size: 12.5, color: PAL.soft, max: fw });
    button(`${f}-minus`, fx, fy + 20, 46, 44, { iconName: 'minus', iconSize: 16, disabled: vals[f] <= lo, repeat: true, onTap: () => stepDraft(f, -1) });
    button(`${f}-plus`, fx + fw - 46, fy + 20, 46, 44, { iconName: 'plus', iconSize: 16, disabled: vals[f] >= hi, repeat: true, onTap: () => stepDraft(f, 1) });
    well(fx + 50, fy + 21, fw - 100, 40, { edge: PAL.brassLo });
    counter(`set-${f}`, vals[f], fx + fw / 2, fy + 41, fw - 104, 36, (v) => label(v, fx + fw / 2, fy + 41, { size: 20, title: true, align: 'center', max: fw - 104 }));
  });
  return y + Math.ceil(fields.length / fc) * 72 + 4 - y0;
}

function battleFx(x, y, w) {
  const y0 = y;
  label('전투 연출 (바로 적용)', x + 2, y + 10, { size: 19, title: true, color: PAL.brassHi });
  y += 30;
  const cw = (w - 14) / 2;
  const cell = (i, name, draw) => {
    const [cx, cy] = [x + (i % 2) * (cw + 14), y + Math.floor(i / 2) * 78];
    label(name, cx + 2, cy + 9, { size: 13, bold: 800, color: PAL.brassHi, max: i > 3 ? w : cw });
    draw(cx, cy + 22, cw);
  };
  cell(0, '속도', (cx, cy, full) => button('fx-pace', cx, cy, full, 46, { text: `×${fx.speed} ${FX_SPEEDS[fx.speed]}`, size: 16, onTap: nextSpeed }));
  cell(1, '특수 연출', (cx, cy, full) => button('fx-close', cx, cy, full, 46, { text: FX_CLOSEUPS[fx.closeup], size: full < 190 ? 13 : 16, onTap: nextCloseup }));
  cell(2, '흔들림·번쩍임·확대', (cx, cy, full) => toggle('fx-strong', cx, cy, full, fx.strong, () => setFx('strong', !fx.strong)));
  cell(3, '효과음', (cx, cy, full) => toggle('fx-sound', cx, cy, full, fx.sound, () => setFx('sound', !fx.sound)));
  cell(4, '말의 모습', (cx, cy) => button('fx-piece', cx, cy, w, 46, { text: FX_PIECES[fx.piece], size: 16, onTap: () => setFx('piece', fx.piece === 'sd' ? 'crest' : 'sd') }));
  cell(6, '명령을 마치면 자동 진행 (작은 턴 전투)', (cx, cy) => toggle('fx-auto', cx, cy, w, fx.auto, () => setFx('auto', !fx.auto)));
  cell(8, '명령할 캐릭터를 바로 크게 (작은 턴 전투)', (cx, cy) => toggle('fx-focus', cx, cy, w, fx.focus, () => setFx('focus', !fx.focus)));
  return 384 + y - y0;
}
