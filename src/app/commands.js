// 선택과 명령 (계획 단계, 감시 대응, 추가 행동)
//
//   캐릭터 선택 → 확대 + 정보 / 행동 패널
//   → 행동 버튼 → 확대 해제, 범위 표시 (이전 행동은 취소됨)
//   → 여러 칸을 걷는 이동은 한 칸씩 경로를 고름 (마지막 칸을 다시 누르면 거기까지)
//   → 범위 안 선택 = 행동 확정(대기 상태) / 범위 밖 선택·우클릭·Esc = 취소

import { hexDistance } from '../hex.js';
import {
  dropAct, isBeat, keepOn, planOf, planWait, attackableTiles, attackAim, attackOf, clearPlan, planHold, planRelease, ownSkillOf, skillTiles, isWatchDev, key, moveOf, moveTiles, nextSteps, planAttack, planCharge,
  planSkill, planMove, skillAim, skillOf, tilesWhere, unitAt, unitById,
} from '../rules/index.js';
import { planning, waitsOrder } from './phase.js';
import { app } from './store.js';
import { changed } from './windows.js';

export function focusUnit(u) {
  app.targeting = null;
  app.focusId = u && u.hp > 0 ? u.id : null;
  if (app.focusId != null) app.lastFocusId = app.focusId;
  app.detailOpen = false;
  app.zoomPan.x = app.zoomPan.y = 0;
  changed();
}

/** 명령하지 않고 닫으면 전장을 보려는 것이므로, 그 캐릭터는 저절로 다시 열지 않음 */
export function closeFocus() {
  if (waitsOrder(app.focusId)) app.passed.push(app.focusId);
  app.focusId = null;
  changed();
}

/** 행동 버튼: 이전 행동을 취소하고 범위 선택 상태로 */
export function chooseAction(action, watchAct, skill) {
  const { state } = app;
  const u = unitById(state, app.focusId);
  if (!u || !planning()) return;
  if (action === 'release' || action === 'hold') {
    (action === 'hold' ? planHold : planRelease)(state, u);
    app.focusId = null;
    return changed();
  }
  if (action === 'keep' || action === 'wait') {
    // 작은 턴 전투: 하던 충전으로 되돌리기, 기다리기 (watchAct 자리에 턴 수)
    if (action === 'wait') planWait(state, u, watchAct);
    else if (!planOf(state, u).busy) keepOn(state, u);
    app.focusId = null;
    return changed();
  }
  if (!(isBeat(state) && dropAct(state, u))) clearPlan(state, u);
  if (action === 'drop') return changed(); // 충전 전투·작은 턴 전투: 패널을 연 채로 새 행동을 고름
  app.focusId = null;
  if (action === 'charge') {
    planCharge(state, u);
    app.targeting = null;
    return changed();
  }
  const def = action === 'move' ? moveOf(state, u) : null;
  // steps: 한 칸씩 고르는 중인 경로 (여러 칸을 걷는 이동만)
  const steps = def?.type === 'walk' && def.range > 1 ? [] : null;
  app.targeting = action === 'none' ? null : { unitId: u.id, action, watchAct, skill, steps };
  const fixed = app.targeting && fixedTarget(u);
  if (fixed) {
    planTarget(u, fixed);
    app.targeting = null;
  }
  changed();
}

/** 지금 고른 기술의 지정 유형. 이동이면 null */
export function targetingAim() {
  const { state, targeting } = app;
  const u = unitById(state, targeting.unitId);
  if (targeting.action === 'attack') return attackAim(state, u);
  return targeting.action === 'skill' ? skillAim(state, skillOf(state, u, targeting.skill)) : null;
}

/** 고를 칸이 없어서 바로 확정하는 행동이면 그 칸, 아니면 null */
function fixedTarget(u) {
  const { state, targeting } = app;
  if (targeting.skill === 'fire') return u.windup; // 준비 때 고정한 칸
  if (targetingAim() === 'self') return u;
  // 시기형 예측의 시기는 행동 시기 노브로 정함
  const dev = ownSkillOf(state, u);
  return targeting.action === 'skill' && isWatchDev(dev) && dev.mode === 'timing' ? u : null;
}

/** 고른 칸으로 계획을 정한다 */
function planTarget(u, { x, y }) {
  const { state } = app;
  const { action, watchAct, skill } = app.targeting;
  if (action === 'move') planMove(state, u, x, y);
  else if (action === 'skill') planSkill(state, u, x, y, { watchAct, skill });
  else planAttack(state, u, x, y);
}

/** 걸을 칸을 하나 더 고른다. 걸을 수 있는 만큼 골랐으면 확정 */
function addStep(u, cell) {
  const { state, targeting } = app;
  targeting.steps.push(cell);
  if (targeting.steps.length === moveOf(state, u).range) finishSteps();
  else changed();
}

/** 지금까지 고른 칸으로 이동을 확정한다 */
export function finishSteps() {
  const { state, targeting } = app;
  const { steps } = targeting;
  const { x, y } = steps.at(-1);
  planMove(state, unitById(state, targeting.unitId), x, y, steps);
  app.targeting = null;
  changed();
}

/** 한 단계 뒤로: 범위 선택 취소 또는 패널 닫기 */
export function cancelCommand() {
  if (app.targeting) {
    app.targeting = null;
    changed();
  } else if (app.focusId != null) closeFocus();
}

/** 지금 고를 수 있는 칸들의 key */
export function targetTiles() {
  const { state, targeting } = app;
  if (!targeting) return new Set();
  const u = unitById(state, targeting.unitId);
  if (targeting.action === 'move') {
    const cells = targeting.steps ? nextSteps(state, targeting.steps.at(-1) ?? u) : moveTiles(state, u);
    return new Set(cells.map((c) => key(c.x, c.y)));
  }
  const tiles = targeting.action === 'skill' ? skillTiles(state, u, targeting.skill) : attackableTiles(state, u);
  return new Set(tiles.map((t) => key(t.x, t.y)));
}

/** 대상 지정을 고를 때 옅게 보여줄 사거리 칸 */
export function rangeTiles() {
  const { state, targeting } = app;
  if (!targeting || targetingAim() !== 'unit') return [];
  const u = unitById(state, targeting.unitId);
  const [lo, hi] = (targeting.action === 'attack' ? attackOf(state, u) : skillOf(state, u, targeting.skill)).range;
  return tilesWhere(state, (x, y) => {
    const d = hexDistance(u, { x, y });
    return d >= lo && d <= hi;
  });
}

/** 전장의 칸을 눌렀을 때 (맵 밖이면 null) */
export function tapTile(cell) {
  const { state, targeting } = app;
  if (!cell) return cancelCommand();
  const { x, y } = cell;
  const clicked = unitAt(state, x, y);
  if (targeting) {
    const last = targeting.steps?.at(-1);
    if (last && last.x === x && last.y === y) return finishSteps();
    const open = targetTiles().has(key(x, y));
    if (open && targeting.steps) return addStep(unitById(state, targeting.unitId), { x, y });
    if (open) planTarget(unitById(state, targeting.unitId), cell);
    app.targeting = null; // 범위 안 = 확정, 범위 밖 = 취소
    return changed();
  }
  if (app.focusId != null) {
    if (clicked && clicked.id !== app.focusId) return focusUnit(clicked);
    return closeFocus();
  }
  if (clicked) focusUnit(clicked);
}
