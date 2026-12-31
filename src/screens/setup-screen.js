// 전투 준비 화면: 전장 아래에서 올라오는 판에서 캐릭터를 고르고, 전장의 배치 칸에 놓는다. 하는 일은 app/setup.js
//   목록 · 고른 캐릭터의 한 줄 소개 · [자세히] [빼기/데려가기] · [전투 시작]
//   자세한 정보는 전장 위에 펼침. 데스크톱에서는 고르면 왼쪽에 늘 보임

import { startFight } from '../app/flow.js';
import { isPlaced, pickCrew, showDetail, toggleCrew } from '../app/setup.js';
import { app, aiSide, human, sideColor } from '../app/store.js';
import { crewOf, sideName } from '../rules/index.js';
import {
  button, charMark, drum, ease, hit, icon, label, machine, measure, medallion, MECH, mounted, PAL, plate, scrollArea, ui,
} from '../ui/index.js';
import { HUD_H, SIDE_W } from './layout.js';
import { unitDetail } from './unit-panel.js';

const EDGE_PAD = 10;
const CARD_GAP = 6;
const KEY_H = 48;
const LINE_H = 24;
export const DETAIL_W = 300; // 데스크톱의 왼쪽 정보
/** 목록 한 줄에 놓는 수와 칸 높이 */
const gridOf = (mode) => (mode === 'tall' ? { cols: 4, h: 50 } : { cols: 8, h: mode === 'short' ? 56 : 58 });
const roster = () => app.state.data.roster;
const rowsOf = (mode) => Math.ceil(roster().length / gridOf(mode).cols);
const barHeight = (mode) => EDGE_PAD * 2 + rowsOf(mode) * (gridOf(mode).h + CARD_GAP) - CARD_GAP + (mode === 'short' ? 0 : LINE_H + KEY_H + CARD_GAP);

/** 준비 판이 차지하는 높이 */
export const setupRoom = (mode) => barHeight(mode) + 6;

function barPlace(mode) {
  const { W, H, safe } = ui;
  const h = barHeight(mode);
  if (mode === 'short') return { x: safe.l + SIDE_W + 2, y: H - safe.b - h - 4, w: W - safe.l - safe.r - SIDE_W * 2 - 4, h };
  const w = Math.min(W - safe.l - safe.r - 12, 760);
  return { x: W / 2 - w / 2, y: H - safe.b - h - 4, w, h };
}

const charOf = (id) => app.state.data.characters[id];
const isOurs = (id) => roster().includes(id);

let shown = null; // 정보가 들어가는 동안 보여줄 캐릭터

/** open: 전장 화면인지 */
export function drawSetup(mode, open) {
  const on = open && app.state.phase === 'setup';
  const m = machine('setup', on, MECH.sheet);
  if (m.shown) {
    const box = barPlace(mode);
    mounted(m, MECH.sheet, 'down', box, () => bar(mode, box));
    if (mode === 'short') sideKeys(m);
  }
  const { pick, open: wide } = app.setup;
  if (pick) shown = pick;
  detailPlate(mode, on && !!pick && (wide || mode === 'wide'));
}

function bar(mode, { x, y, w, h }) {
  plate(x, y, w, h, { cut: 11, rivets: false });
  hit('setup', x, y, w, h);
  const { cols, h: ch } = gridOf(mode);
  const cw = (w - EDGE_PAD * 2 - CARD_GAP * (cols - 1)) / cols;
  roster().forEach((id, i) => crewCard(id, x + EDGE_PAD + (i % cols) * (cw + CARD_GAP), y + EDGE_PAD + Math.floor(i / cols) * (ch + CARD_GAP), cw, ch));
  if (mode === 'short') return;
  const ly = y + EDGE_PAD + rowsOf(mode) * (ch + CARD_GAP) - CARD_GAP + LINE_H / 2 + 2;
  const iw = w - EDGE_PAD * 2;
  drum('setup-line', app.setup.pick, { x: x + EDGE_PAD, y: ly - LINE_H / 2, w: iw, h: LINE_H }, (id) => label(hint(id), x + w / 2, ly, { size: 13, bold: 800, align: 'center', color: id ? PAL.soft : PAL.gold, max: iw }));
  const ky = y + h - EDGE_PAD - KEY_H;
  const startW = iw * 0.42;
  const kw = (iw - startW - CARD_GAP * 2) / 2;
  if (mode === 'wide') toggleKey(x + EDGE_PAD, ky, kw * 2 + CARD_GAP, KEY_H); // 정보는 왼쪽에 늘 보임
  else pickKeys((i) => [x + EDGE_PAD + i * (kw + CARD_GAP), ky, kw, KEY_H]);
  startKey(x + w - EDGE_PAD - startW, ky, startW, KEY_H);
}

/** 고른 캐릭터의 한 줄 소개 */
function hint(id) {
  if (!id) return '데려갈 캐릭터를 고르세요. 적을 눌러 살펴볼 수도 있어요';
  const c = charOf(id);
  return `${c.role} ${c.name} · ${c.description.split('.')[0]}`;
}

function crewCard(id, x, y, w, h) {
  const c = charOf(id);
  const placed = isPlaced(id);
  const picked = app.setup.pick === id;
  button(`crew-${id}`, x, y, w, h, { cur: picked, tone: placed ? PAL.move : PAL.edge, onTap: () => pickCrew(id), draw: (bx, by, bw, bh) => {
    const { ctx } = ui;
    const r = Math.min(bh * 0.31, bw * 0.19);
    const cx = bx + r + 7;
    const cy = by + bh / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 7);
    ctx.fillStyle = placed ? sideColor(human()) : '#4a4038';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = placed ? PAL.brassHi : PAL.ink;
    ctx.stroke();
    charMark(id, c.symbol, cx, cy, r * 1.15);
    const tx = cx + r + 5;
    const room = bx + bw - tx - 4;
    label(c.role, tx, by + bh * 0.31, { size: 11.5, bold: 800, color: placed ? PAL.gold : PAL.muted, max: room });
    label(c.name.split(' ')[0], tx, by + bh * 0.68, { size: Math.min(14, (room / 3) * 1.05), bold: 800, color: PAL.text, max: room });
    const k = ease(`placed-${id}`, placed ? 1 : 0, 180);
    if (k > 0.05) {
      ctx.beginPath();
      ctx.arc(cx - r * 0.72, cy - r * 0.78, 8 * k, 0, 7);
      ctx.fillStyle = PAL.gold;
      ctx.fill();
      icon('check', cx - r * 0.72, cy - r * 0.78, 12 * k, PAL.ink, 0.22);
    }
  } });
}

/** [자세히] [빼기/데려가기]. at(i): i 번째 버튼의 자리 */
function pickKeys(at) {
  button('setup-detail', ...at(0), { disabled: !app.setup.pick, cur: app.setup.open, text: '자세히', size: 14.5, onTap: () => showDetail(!app.setup.open) });
  toggleKey(...at(1));
}

function toggleKey(...place) {
  const { pick } = app.setup;
  const ours = pick && isOurs(pick);
  button('setup-toggle', ...place, { disabled: !ours, text: ours && !isPlaced(pick) ? '데려가기' : '빼기', size: 14.5, onTap: toggleCrew });
}

function startKey(x, y, w, h) {
  const n = crewOf(app.state).length;
  button('setup-start', x, y, w, h, { primary: n > 0, disabled: !n, onTap: startFight, draw: (bx, by, bw, bh) => {
    const color = n ? '#fff8e6' : PAL.text;
    label('전투 시작', bx + bw / 2, by + bh * 0.36, { size: 18, title: true, align: 'center', color, stroke: PAL.ink, strokeWidth: 3, max: bw - 8 });
    label(`${n}/${app.state.crew}명`, bx + bw / 2, by + bh * 0.74, { size: 12, bold: 800, align: 'center', color, stroke: PAL.ink, strokeWidth: 2.5 });
  } });
}

/** 휴대폰 가로: 버튼은 양옆 기둥에 */
function sideKeys(m) {
  const { W, H, safe } = ui;
  const w = SIDE_W - 8;
  const y = H - safe.b - 108;
  mounted(m, MECH.sheet, 'left', { x: safe.l + 4, y, w, h: 100 }, () => pickKeys((i) => [safe.l + 4, y + i * 52, w, 46]));
  const x = W - safe.r - SIDE_W + 4;
  mounted(m, MECH.sheet, 'right', { x, y: H - safe.b - 74, w, h: 64 }, () => startKey(x, H - safe.b - 74, w, 64));
}

function detailPlate(mode, on) {
  const m = machine('setup-detail', on, MECH.rail);
  if (!m.shown || !shown || !charOf(shown)) return;
  const { W, H, safe } = ui;
  const wide = mode === 'wide';
  const top = safe.t + (mode === 'short' ? 6 : HUD_H + 8);
  const bottom = H - safe.b - (wide ? 8 : setupRoom(mode) + 4);
  const w = wide ? DETAIL_W : mode === 'short' ? barPlace(mode).w : Math.min(W - safe.l - safe.r - 16, 560);
  const x = wide ? safe.l + 14 : W / 2 - w / 2 + (mode === 'short' ? (safe.l - safe.r) / 2 : 0);
  const body = (id) => (ix, iy, iw) => {
    const y = iy + header(id, ix, iy, iw - (wide && !app.setup.open ? 0 : 46)) + 12;
    return y + unitDetail({ character: id, cooldown: 0, cooldown2: 0, cooldown3: 0 }, ix, y, iw) - iy;
  };
  const pad = 16;
  const h = Math.min(bottom - top, measure(() => body(shown)(0, 0, w - pad * 2)) + pad * 2);
  mounted(m, MECH.rail, 'left', { x, y: top, w, h }, () => {
    plate(x, top, w, h, { cut: 12, rivets: false, alpha: 0.98 });
    hit('setup-info', x, top, w, h);
    drum('setup-info', shown, { x: x + 7, y: top + 7, w: w - 14, h: h - 14 }, (id) => scrollArea(`setup-${id}`, x + pad, top + pad, w - pad * 2, h - pad * 2, body(id)));
    if (!wide || app.setup.open) button('setup-close', x + w - 54, top + 10, 44, 40, { iconName: 'close', iconSize: 13, onTap: () => showDetail(false) });
  }, { shield: 'setup-info' });
}

function header(id, x, y, w) {
  const c = charOf(id);
  const side = isOurs(id) ? human() : aiSide();
  const r = 26;
  medallion(id, c.symbol, sideColor(side), x + r, y + r, r);
  const tx = x + r * 2 + 12;
  const tw = w - r * 2 - 12;
  label(c.name, tx, y + 13, { size: 19, title: true, max: tw });
  label(`${c.role} · ${sideName(app.state, side)}`, tx, y + 32, { size: 12.5, bold: 800, color: PAL.gold, max: tw });
  label(`HP ${c.hp}`, tx, y + 49, { size: 13, bold: 800, color: PAL.good });
  return r * 2;
}
