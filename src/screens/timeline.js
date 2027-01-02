// 시간표: 앞으로 9턴 동안 누가 언제 발동하는지.
//   왼쪽 끝이 지금. 아군은 한 줄씩 발동하는 턴까지 막대로, 감시로 공개된 적은 발동하는 칸에, 나머지 적은 몇 턴째 충전 중인지만
//   줄을 누르면 그 캐릭터에게 명령. 휴대폰 가로에서는 높이가 모자라 모두 한 줄에 모음

import { focusUnit } from '../app/commands.js';
import { confirmTurn } from '../app/flow.js';
import { planVisible, planning, unordered } from '../app/phase.js';
import { turnSlide } from '../board/token-view.js';
import { app, human, sideColor } from '../app/store.js';
import { planName } from '../app/unit-text.js';
import { aliveUnits, channelOf, isIdle, isRushed, planOf, stats, turnsLeft, turnsSpent, unitById } from '../rules/index.js';
import { button, charMark, cutPath, fillRect, glow, hit, hpColor, label, mounted, PAL, plate, ui } from '../ui/index.js';
import { SIDE_W } from './layout.js';

const SPAN = 9; // 보여주는 턴 수
const HEAD = 17;
const FOE_H = 24;
const PAD = 8;
const NAME_W = 34;
const KEYS_W = 78; // 오른쪽의 확인·배속 버튼

/** 손가락으로 누를 수 있는 줄 높이 (화면 배율이 작으면 더 높게) */
const rowH = () => Math.max(30, Math.ceil(29 / ui.s));
/** 보스전이면 맨 아래 줄은 부위마다 한 칸 */
const bossParts = () => app.state.units.filter((u) => u.body);
const lastRowH = () => (bossParts().length ? Math.max(36, Math.ceil(29 / ui.s) + 2) : FOE_H);
const allyRows = () => app.state.units.filter((u) => u.side === human());
const barH = (mode) => (mode === 'short' ? 52 : PAD * 2 + HEAD + allyRows().length * rowH() + FOE_H + lastRowH());

/** 시간표가 차지하는 높이 */
export const timelineRoom = (mode) => barH(mode) + 6;

function barBox(mode) {
  const { W, H, safe } = ui;
  const h = barH(mode);
  if (mode === 'short') return { x: safe.l + SIDE_W + 2, y: H - safe.b - h - 4, w: W - safe.l - safe.r - SIDE_W * 2 - 4, h };
  const w = Math.min(W - safe.l - safe.r - 12, 720);
  return { x: W / 2 - w / 2, y: H - safe.b - h - 4, w, h };
}

/** 확인: 누르면 시간이 흐름. 모두 정하면 테두리가 깜박임. 아직 정하지 않은 캐릭터는 하던 것을 계속하거나 1턴 기다림 */
export function goKey(x, y, w, h) {
  const left = planning() ? unordered().length : 0;
  button('go', x, y, w, h, { primary: !left && planning(), disabled: !planning(), onTap: confirmTurn, draw: (bx, by, bw, bh) => {
    if (!left && planning()) {
      cutPath(bx + 4, by + 4, bw - 8, bh - 8, 6);
      ui.ctx.strokeStyle = `rgba(255,246,214,${(0.25 + 0.75 * glow(1200)).toFixed(2)})`;
      ui.ctx.lineWidth = 2.5;
      ui.ctx.stroke();
    }
    label('확인', bx + bw / 2, by + bh * 0.36, { size: 19, title: true, align: 'center', color: '#fff8e6', stroke: PAL.ink, strokeWidth: 3 });
    label(left ? `${left}명 대기` : planning() ? '턴 시작' : '진행 중', bx + bw / 2, by + bh * 0.7, { size: 11.5, bold: 800, align: 'center', color: left ? PAL.soft : '#fff8e6', stroke: left ? null : PAL.ink, strokeWidth: 2.5 });
  } });
}

export function drawTimeline(mode, m, spec, speedKey) {
  const box = barBox(mode);
  mounted(m, spec, 'down', box, () => {
    plate(box.x, box.y, box.w, box.h, { cut: 9, rivets: false });
    hit('timeline', box.x, box.y, box.w, box.h);
    if (mode === 'short') return oneLine(box);
    const { x, y, w, h } = box;
    const keysX = x + w - KEYS_W - PAD;
    const speedH = 46;
    // 두 번 눌러도 배속이 바뀌지 않게, 시간이 흐르는 동안에도 확인 버튼의 자리를 비우지 않음
    goKey(keysX, y + PAD, KEYS_W, h - PAD * 2 - speedH - 6);
    speedKey(keysX, y + h - PAD - speedH, KEYS_W, speedH);
    rows(x + PAD, y + PAD, keysX - x - PAD * 2);
  });
}

/** 세로줄과 턴 숫자. 한 칸의 너비를 돌려줌 */
function grid(gx, y, gw, h) {
  const cw = gw / SPAN;
  for (let i = 0; i < SPAN; i++) {
    fillRect(gx + cw * (i + 1) - 1, y + HEAD, 1, h - HEAD, i % 3 === 2 ? 'rgba(240,210,150,.4)' : 'rgba(240,210,150,.14)');
    label(i + 1, gx + cw * (i + 0.5), y + HEAD / 2, { size: 12, bold: 800, align: 'center', color: i % 3 === 2 ? PAL.gold : PAL.soft });
  }
  return cw;
}

function unitDisc(u, cx, cy, r) {
  const { ctx } = ui;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, 7);
  ctx.fillStyle = sideColor(u.side);
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = PAL.ink;
  ctx.stroke();
  charMark(u.character, stats(app.state, u).symbol, cx, cy, r * 1.15);
}

function rows(x, y, w) {
  const rh = rowH();
  const gx = x + NAME_W;
  const gw = w - NAME_W;
  const team = allyRows();
  label(`${app.state.turn}턴`, x + NAME_W / 2 - 2, y + HEAD / 2, { size: 12, bold: 800, align: 'center', color: PAL.gold });
  const cw = grid(gx, y, gw, HEAD + team.length * rh + FOE_H);
  team.forEach((u, i) => crewRow(u, x, y + HEAD + i * rh, w, rh, gx, gw, cw));
  foeRows(x, y + HEAD + team.length * rh, w, gx, cw);
  nowLine(gx, y + HEAD, HEAD + team.length * rh + FOE_H - HEAD);
}

/** 왼쪽 끝의 '지금' 선. 턴이 넘어갈 때마다 번쩍임 */
function nowLine(x, y, h) {
  const k = turnSlide();
  fillRect(x - 2 - 3 * k, y, 3 + 6 * k, h, `rgba(255,214,120,${(0.5 + 0.5 * k).toFixed(2)})`);
}

function crewRow(u, x, y, w, h, gx, gw, cw) {
  const { ctx } = ui;
  const cy = y + h / 2;
  const alive = u.hp > 0;
  const plan = planOf(app.state, u);
  const cur = u.id === (app.targeting?.unitId ?? app.focusId);
  const todo = alive && planning() && unordered().includes(u);
  if (cur) fillRect(x - 3, y + 1, w + 6, h - 2, 'rgba(255,214,120,.16)');
  ctx.save();
  if (!alive) ctx.globalAlpha *= 0.35;
  unitDisc(u, x + 14, cy, Math.min(12, h * 0.4));
  ctx.restore();
  if (alive) hit(`row-${u.id}`, x, y, w, h, { cursor: 'pointer', onTap: () => focusUnit(u) });
  const note = (text, color, alpha = 1) => label(text, gx + 6, cy, { size: 13, bold: 800, color, alpha, max: gw - 10 });
  if (!alive) return note('쓰러짐', PAL.muted);
  if (u.stunned) return note('기절', PAL.warn);
  if (todo) return note('▶ 행동을 정해 주세요', PAL.gold, 0.6 + 0.4 * glow(1200));
  if (isIdle(app.state, u) && !plan.wait && plan.action === 'none') return note('…', PAL.muted);
  const channel = channelOf(app.state, u, plan);
  const hurt = channel && unitById(app.state, plan.targetId);
  // 되풀이하는 수리는 체력이 다 찰 때까지의 길이로
  const left = channel ? turnsLeft(app.state, u) - 1 + Math.max(1, Math.ceil((stats(app.state, hurt).hp - hurt.hp) / channel.power)) : isRushed(app.state, u) ? 1 : turnsLeft(app.state, u);
  const slide = turnsSpent(app.state, u) ? turnSlide() : 0; // 한 턴이 지날 때마다 한 칸씩 당겨짐
  const bw = Math.max(cw * 0.5, cw * Math.min(left + slide, SPAN) - 2);
  const color = plan.wait ? '#6b5d4c' : plan.action === 'move' ? '#3d6fb8' : plan.action === 'attack' ? '#b06a1c' : '#7a4bb0';
  cutPath(gx, y + 4, bw, h - 8, 4);
  ctx.fillStyle = color;
  ctx.fill();
  if (left <= SPAN) fillRect(gx + bw - 4, y + 4, 4, h - 8, PAL.gold); // 발동하는 때
  const name = plan.wait ? '기다림' : `${planName(u, plan)}${channel ? ` · 매 턴 +${channel.power}` : isRushed(app.state, u) ? ' · 가속' : ''}`;
  // 막대가 짧으면 이름을 오른쪽 빈 자리에
  const inside = bw > 74;
  label(name, inside ? gx + 6 : gx + bw + 5, cy, { size: 12.5, bold: 800, color: '#fff', max: inside ? bw - 14 : gw - bw - 8 });
}

/** 공개된 적은 발동하는 칸에, 나머지는 ?와 지금까지 충전한 턴 */
function foeRows(x, y, w, gx, cw) {
  const foes = aliveUnits(app.state).filter((u) => u.side !== human());
  label('적', x + 14, y + FOE_H / 2, { size: 13, bold: 800, align: 'center', color: '#ff9a8a' });
  const seen = foes.filter((u) => planVisible(u) && planOf(app.state, u).action !== 'none');
  if (!seen.length) label(bossParts().length ? '감시로 공개한 부위는 여기에 보여요' : '감시로 공개한 적은 여기에 보여요', gx + 6, y + FOE_H / 2, { size: 11.5, color: PAL.muted, max: cw * SPAN - 8 });
  const used = {};
  for (const u of seen) {
    const at = Math.max(1, Math.min(SPAN, turnsLeft(app.state, u)));
    const n = used[at] = (used[at] ?? 0) + 1;
    unitDisc(u, gx + cw * (Math.min(SPAN, at + turnSlide()) - 0.5) + (n - 1) * 9, y + FOE_H / 2, 10);
  }
  const parts = bossParts();
  if (parts.length) return parts.forEach((u, i) => partChip(u, x + (i * (w + 4)) / parts.length, y + FOE_H + 2, (w + 4) / parts.length - 4, lastRowH() - 2));
  hidden(foes.filter((u) => !seen.includes(u)), x, y + FOE_H, w);
}

/** 보스의 부위 하나: 문양, 지금 하는 일, 남은 체력. 누르면 그 부위의 정보 */
function partChip(u, x, y, w, h) {
  const { state } = app;
  const p = planOf(state, u);
  const broken = u.hp <= 0;
  const busy = p.busy && p.action !== 'none';
  const known = busy && planVisible(u);
  const max = stats(state, u).hp;
  cutPath(x, y, w, h, 5);
  ui.ctx.fillStyle = u.id === app.focusId ? 'rgba(255,214,120,.2)' : 'rgba(10,8,7,.55)';
  ui.ctx.fill();
  ui.ctx.strokeStyle = known ? PAL.watch : busy ? '#b8703a' : PAL.brassLo;
  ui.ctx.lineWidth = known ? 2 : 1.2;
  ui.ctx.stroke();
  ui.ctx.save();
  if (broken) ui.ctx.globalAlpha *= 0.35;
  unitDisc(u, x + 13, y + h / 2, 10);
  ui.ctx.restore();
  const tx = x + 26;
  const tw = w - 30;
  const [text, color] = broken ? ['파괴', PAL.muted] : u.stunned ? ['기절', PAL.warn] : known ? [`${turnsLeft(state, u)}턴 뒤`, '#e6d3ff'] : busy ? [`?${turnsSpent(state, u)}턴`, '#ffb0a2'] : ['–', PAL.muted];
  label(text, tx, y + h * 0.36, { size: 13, bold: 800, color, max: tw });
  fillRect(tx, y + h * 0.7, tw, 5, PAL.ink);
  if (!broken) fillRect(tx, y + h * 0.7, (tw * u.hp) / max, 5, hpColor(u.hp / max));
  if (!broken) hit(`part-${u.id}`, x, y, w, h, { cursor: 'pointer', onTap: () => focusUnit(u) });
}

function hidden(foes, x, y, w) {
  const step = Math.min(58, w / Math.max(1, foes.length));
  foes.forEach((u, i) => {
    const cx = x + 14 + i * step;
    unitDisc(u, cx, y + FOE_H / 2 + 1, 9);
    label(planOf(app.state, u).busy && planOf(app.state, u).action !== 'none' ? `?${turnsSpent(app.state, u)}턴` : '–', cx + 12, y + FOE_H / 2 + 1, { size: 12, bold: 800, color: '#ffb0a2', max: step - 24 });
  });
}

/** 휴대폰 가로: 발동하는 칸에 문양만 모아 보여줌 */
function oneLine({ x, y, w, h }) {
  const gx = x + 8;
  const cw = grid(gx, y + 3, w - 16, h - 6);
  const used = {};
  const cy = y + 3 + HEAD + (h - 6 - HEAD) / 2;
  const list = aliveUnits(app.state).filter((u) => planVisible(u) && planOf(app.state, u).action !== 'none');
  for (const u of list) {
    const at = Math.max(1, Math.min(SPAN, turnsLeft(app.state, u)));
    const n = used[at] = (used[at] ?? 0) + 1;
    unitDisc(u, gx + cw * (Math.min(SPAN, at + turnSlide()) - 1) + 11 + (n - 1) * 15, cy, 10);
  }
  nowLine(gx, y + 3 + HEAD, h - 6 - HEAD);
  if (!list.length) label('행동을 정하면 발동하는 턴이 여기에 보여요', x + w / 2, cy, { size: 12, align: 'center', color: PAL.soft, max: w - 20 });
}
