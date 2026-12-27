// 한 턴에 두 번 행동하는 캐릭터(엘리트. data/characters.js 의 again).
//
// 두 행동 모두 계획 단계에서 함께 정한다 (plan.next, 적은 ai.js). 첫 행동의 시기가 지나면 두 번째 계획으로 바뀐다.
// 그래서 첫 행동을 늦추면 두 번째도 밀리고, 시기가 1 아래로 내려가면 두 번째는 사라진다.
// 첫 행동이 취소되기만 하면 두 번째는 그대로 하고, 기절하면 두 번째도 사라진다.
// 충전 전투에서 두 번째 행동은 늘 새 충전이고, 무엇을 충전할지는 첫 행동을 마친 자리에서 정함 (ai-cast.js 의 nextCharge).
// 충전에 실패하면(감시 구역) 그 충전을 믿고 정한 두 번째 행동도 취소된다.

import { nextCharge } from './ai-cast.js';
import { reroute } from './paths.js';
import { stageOf } from './skills.js';
import { addLog, aliveUnits, isCast, planOf, record, unitLabel } from './state.js';

/** 시기 timing 의 처리가 끝난 뒤, 첫 행동이 끝난 캐릭터의 두 번째 행동을 올린다 */
export function queueNext(state, timing) {
  for (const u of aliveUnits(state)) {
    const p = planOf(state, u);
    if (!p?.next || p.timing !== timing) continue; // 여러 칸을 걷는 중이면 다 걸은 뒤에
    const next = isCast(state) && !u.stunned ? nextCharge(state, u, p.next.timing) : p.next;
    p.next = null;
    if (next.action === 'none') continue;
    const at = Math.min(next.timing, timing - 1);
    const why = u.stunned ? '기절' : at < 1 ? '시기가 모자람' : next.stage > stageOf(state, u) ? '충전 부족' : null;
    const path = !why && next.action === 'move' ? reroute(state, u, next) : next.path;
    if (why || !path) {
      addLog(state, `  ${unitLabel(state, u)}: 두 번째 행동 취소 (${why ?? '길이 막힘'})`);
      record(state, 'status', { unitId: u.id, text: '두 번째 행동 취소' });
      continue;
    }
    state.plans[u.id] = { ...next, path, timing: at };
    if (!state.ticks.includes(at)) state.ticks = [...state.ticks, at].sort((a, b) => b - a);
  }
}
