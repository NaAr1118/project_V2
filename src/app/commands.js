// 선택과 명령 (계획 단계, 감시 대응, 추가 행동)
//
//   캐릭터 선택 → 확대 + 정보 / 행동 패널
//   → 행동 버튼 → 확대 해제, 범위 표시 (이전 행동은 취소됨)
//   → 범위 안 선택 = 행동 확정(대기 상태) / 범위 밖 선택·우클릭·Esc = 취소

import { hexDistance } from '../hex.js';
import {
  attackableTiles, attackAim, attackOf, clearPlan, deviceOf, deviceTiles, isWatchDev, key, planAttack, planCharge,
  planDevice, planMove, reachableTiles, skillAim, skillOf, unitAt, unitById,
} from '../rules/index.js';
import { planning } from './phase.js';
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

export function closeFocus() {
  app.focusId = null;
  changed();
}

/** 행동 버튼: 이전 행동을 취소하고 범위 선택 상태로 */
export function chooseAction(action, watchAct, skill, boost = false) {
  const { state } = app;
  const u = unitById(state, app.focusId);
  if (!u || !planning()) return;
  clearPlan(state, u);
  app.focusId = null;
  if (action === 'charge') {
    planCharge(state, u);
    app.targeting = null;
    return changed();
  }
  app.targeting = action === 'none' ? null : { unitId: u.id, action, watchAct, skill, boost };
  // 자기 주변에 쓰는 기술은 고를 칸이 없음 — 바로 확정
  const aim = action === 'attack' ? attackAim(state, u) : action === 'device' ? skillAim(state, skillOf(state, u, skill)) : null;
  if (aim === 'self') {
    if (action === 'attack') planAttack(state, u, u.x, u.y);
    else planDevice(state, u, u.x, u.y, { skill });
    app.targeting = null;
  }
  // 발사는 준비 때 고정한 칸으로 — 바로 확정
  if (skill === 'fire') {
    planDevice(state, u, u.windup.x, u.windup.y, { skill });
    app.targeting = null;
  }
  // 시기형 예측은 고를 칸이 없음 — 바로 확정 (예측 시기는 행동 시기 노브로)
  const dev = deviceOf(state, u);
  if (action === 'device' && isWatchDev(dev) && dev.mode === 'timing') {
    planDevice(state, u, u.x, u.y);
    app.targeting = null;
  }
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
    return new Set([...reachableTiles(state, u, targeting.boost).keys()].filter((k) => k !== key(u.x, u.y)));
  }
  const tiles = targeting.action === 'device' ? deviceTiles(state, u, targeting.skill) : attackableTiles(state, u);
  return new Set(tiles.map((t) => key(t.x, t.y)));
}

/** 대상 지정을 고를 때 옅게 보여줄 사거리 칸 */
export function rangeTiles() {
  const { state, targeting } = app;
  if (!targeting) return [];
  const u = unitById(state, targeting.unitId);
  const attack = targeting.action === 'attack';
  const dev = targeting.action === 'device' && skillOf(state, u, targeting.skill);
  if ((attack ? attackAim(state, u) : dev && skillAim(state, dev)) !== 'unit') return [];
  const [lo, hi] = attack ? attackOf(state, u).range : dev.range;
  const out = [];
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const d = hexDistance(u, { x, y });
      if (d >= lo && d <= hi) out.push({ x, y });
    }
  }
  return out;
}

/** 전장의 칸을 눌렀을 때 (맵 밖이면 null) */
export function tapTile(cell) {
  const { state, targeting } = app;
  if (!cell) return cancelCommand();
  const { x, y } = cell;
  const clicked = unitAt(state, x, y);
  if (targeting) {
    const u = unitById(state, targeting.unitId);
    if (targetTiles().has(key(x, y))) {
      if (targeting.action === 'move') planMove(state, u, x, y, targeting.boost);
      else if (targeting.action === 'device') planDevice(state, u, x, y, { watchAct: targeting.watchAct, skill: targeting.skill });
      else planAttack(state, u, x, y);
    }
    app.targeting = null; // 범위 안 = 확정, 범위 밖 = 취소
    return changed();
  }
  if (app.focusId != null) {
    if (clicked && clicked.id !== app.focusId) return focusUnit(clicked);
    return closeFocus();
  }
  if (clicked) focusUnit(clicked);
}
