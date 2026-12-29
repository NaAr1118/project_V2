// 주시자의 감시 (기술 kind: 'watch').
//
// 발동하는 순간 목표 칸과 주변 radius 칸 안에 있는 적이 충전하던 행동을 공개한다(plan.seen). 구역은 남지 않는다.
// 공개된 행동은 끝나거나 사라질 때까지 행동·노리는 곳·발동하는 턴이 보이고, 그 뒤에 새로 정한 행동은 보이지 않는다.
// 공개하기만 할 뿐, 적의 충전이나 아군의 행동에는 영향이 없다.

import { settleAims } from './acting.js';
import { isSurveying, skillOf } from './skills.js';
import { addLog, foesNear, planOf, record, unitLabel } from './state.js';

/** 충전 중인 행동이 상대의 감시로 공개되었는지 */
export function isSeen(state, unit) {
  const p = planOf(state, unit);
  return !!p?.busy && p.action !== 'none' && !!p.seen;
}

/** 이번 턴에 발동하는 감시를 적용한다. 같은 턴의 다른 모든 행동보다 먼저 */
export function resolveScans(state, actors) {
  const watchers = actors.filter((u) => isSurveying(state, u));
  settleAims(state, watchers);
  for (const u of watchers) {
    const { action, skill, target } = planOf(state, u);
    if (action === 'none') continue; // 사거리를 벗어나 취소됨
    const { name, radius } = skillOf(state, u, skill);
    const found = foesNear(state, u, radius, target).filter((v) => planOf(state, v).busy && planOf(state, v).action !== 'none');
    addLog(state, `  ${unitLabel(state, u)}: [${name}] ${found.length ? '감시' : '감시 · 공개할 행동이 없음'}`);
    record(state, 'cast', { attackerId: u.id, kind: 'watch', x: target.x, y: target.y, radius });
    for (const v of found) {
      planOf(state, v).seen = true;
      addLog(state, `    ${unitLabel(state, v)}: 행동 공개`);
      record(state, 'status', { unitId: v.id, text: '행동 공개', by: u.id });
    }
  }
}
