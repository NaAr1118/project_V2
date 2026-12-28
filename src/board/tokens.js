// 전장의 말: 화면에 보이는 캐릭터. 규칙은 먼저 끝까지 계산되므로 위치·체력은 state 가 아니라 말(token)이 따로 갖고 있습니다.
//   평소에는 실제 값을 부드럽게 따라가고, 연출 중에는 연출이 값을 바꾸고 자세(pose)를 정합니다.

import { planVisible } from '../app/phase.js';
import { app } from '../app/store.js';
import { hexCenter } from '../hex.js';
import { chargeTurns, isBeat, isCast, planOf, stageOf, turnsLeft, turnsSpent } from '../rules/index.js';
import { ui } from '../ui/index.js';
import { HEX } from './camera.js';

// 캐릭터 id → 말
//   x, y, hp, stage, shield, stunned : 보이는 값. lag: 줄어드는 중인 체력 막대
//   cx, cy : 맵 좌표의 위치, a : 투명도
//   ox, oy, lift, scale, flash : 연출의 자세 (밀림, 띄움, 크기, 번쩍임)
const tokens = new Map();
export const resetTokens = () => tokens.clear();
export const tokenOf = (id) => tokens.get(id);

/** 말에 붙는 충전 숫자. 작은 턴 전투에서는 발동까지 남은 턴이고, 무엇인지 모르는 적은 ?와 지금까지 충전한 턴 */
function chargeMark(u) {
  const { state } = app;
  if (isCast(state)) return chargeTurns(u);
  if (!isBeat(state)) return stageOf(state, u);
  const p = planOf(state, u);
  if (!p || p.action === 'none') return 0;
  return planVisible(u) ? turnsLeft(state, u) : `?${turnsSpent(state, u)}`;
}

/** 화면에 보이는 값. 연출 중에는 순서표가 바꾸고, 끝나면 실제 값에 맞춤 */
const shownOf = (u) => ({ x: u.x, y: u.y, hp: u.hp, stage: chargeMark(u), shield: u.shield?.amount ?? 0, stunned: !!u.stunned });

const newToken = (u) => ({ ...hexCenter(u.x, u.y, HEX), a: u.hp > 0 ? 1 : 0, lag: u.hp, ...shownOf(u) });

/** 캐릭터의 말. 없으면 지금 모습으로 만든다 */
export function ensureToken(u) {
  if (!tokens.has(u.id)) tokens.set(u.id, newToken(u));
  return tokens.get(u.id);
}
/** 보이는 값을 실제 값에 맞추고 자세를 되돌린다 */
export const syncToken = (tk, u) => Object.assign(tk, shownOf(u), { ox: 0, oy: 0, lift: 0, scale: 1, flash: 0 });

/** 말을 한 걸음 움직인다. pose: 연출 중이면 자세를 정하는 함수, 아니면 null */
export function updateTokens(dt, pose) {
  for (const u of app.state.units) {
    const tk = ensureToken(u);
    if (pose) pose(tk);
    else {
      syncToken(tk, u);
      glide(tk, u, dt);
    }
    const lag = ui.reduced ? tk.hp : tk.lag + (tk.hp - tk.lag) * (1 - Math.exp(-dt / 160));
    tk.lag = Math.abs(lag - tk.hp) < 0.05 ? tk.hp : lag;
    if (tk.lag !== tk.hp) ui.animating = true;
  }
}
/** 실제 위치로 부드럽게 따라감 */
function glide(tk, u, dt) {
  const at = hexCenter(u.x, u.y, HEX);
  const shown = u.hp > 0 ? 1 : 0;
  const t = ui.reduced ? 1 : 1 - Math.exp(-dt / 110);
  tk.cx += (at.cx - tk.cx) * t;
  tk.cy += (at.cy - tk.cy) * t;
  tk.a += (shown - tk.a) * t;
  if (Math.hypot(at.cx - tk.cx, at.cy - tk.cy) + Math.abs(shown - tk.a) < 0.02) Object.assign(tk, { cx: at.cx, cy: at.cy, a: shown });
  else ui.animating = true;
}
