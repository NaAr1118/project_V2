// 주시자의 감시 구역 (기술 kind: 'watch').
//
// 다른 행동을 해도 계속 남고, 다시 쓰면 새 위치로 옮겨 가며, 주시자가 쓰러지면 사라진다.
// 구역 안에서 충전 중인 적의 행동·노리는 곳·발동하는 턴이 드러나고(isSeen),
// 그 적이 아군을 노리는 순간 그 아군은 충전하던 것을 버리고 1칸 피할 수 있다 (respond.js)

import { hexDistance } from '../hex.js';
import { settleAims } from './acting.js';
import { isSurveying, skillOf } from './skills.js';
import { addLog, planOf, record, unitById, unitLabel } from './state.js';

/** 감시 구역이 덮는 칸인지 */
export const inWatchZone = (z, x, y) => hexDistance(z, { x, y }) <= z.radius;

/** 캐릭터가 정한 감시 구역. 없으면 null */
export const zoneOf = (state, unit) => state.zones.find((z) => z.watcherId === unit.id) ?? null;

/** 충전 중인 행동이 상대의 감시 구역에서 드러나 있는지 */
export function isSeen(state, unit) {
  const p = planOf(state, unit);
  return !!p?.busy && p.action !== 'none' && state.zones.some((z) => z.side !== unit.side && inWatchZone(z, unit.x, unit.y));
}

/** 이번 턴에 발동하는 감시 구역을 켜거나 옮긴다. 같은 턴의 다른 모든 행동보다 먼저 */
export function openZones(state, actors) {
  const watchers = actors.filter((u) => isSurveying(state, u));
  settleAims(state, watchers);
  for (const u of watchers) {
    const { action, target } = planOf(state, u);
    if (action === 'none') continue; // 사거리를 벗어나 취소됨
    const { name, radius } = skillOf(state, u);
    const old = zoneOf(state, u);
    state.zones = state.zones.filter((z) => z !== old);
    state.zones.push({ watcherId: u.id, side: u.side, x: target.x, y: target.y, radius });
    addLog(state, `  ${unitLabel(state, u)}: [${name}] 감시 구역 ${old ? '이동' : '설정'}`);
    record(state, 'cast', { attackerId: u.id, kind: 'watch', x: target.x, y: target.y });
  }
}

/** 주시자가 쓰러진 구역을 없앤다 */
export function dropOrphanZones(state) {
  state.zones = state.zones.filter((z) => {
    const w = unitById(state, z.watcherId);
    if (w.hp <= 0) addLog(state, `  ${unitLabel(state, w)}이(가) 쓰러져 감시 종료`);
    return w.hp > 0;
  });
}
