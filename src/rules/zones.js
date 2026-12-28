// 주시자의 감시 구역.
//
// skill.mode 가 respond·basic·detect 계열이면 '감시'. 예측(predict.js)과 달리 턴이 지나도 남는다.
//   - 주시자의 시기부터 켜지고, 주시자가 이동·공격을 하는 시기에 꺼짐. 대기·충전하면 유지
//   - 감시를 다시 쓰면 그 시기부터 새 위치로 옮겨 감 (그 전까지는 이전 위치에서 유효)
//   - 주시자가 쓰러지면 사라짐
// 효과
//   respond — 구역 안의 적이 아군을 노리는 행동을 하려는 순간, 아직 행동하지 않은 그 아군이 예정 행동을 즉시 수행하는
//            다른 행동으로 바꿀 수 있음 (respond.js). 구역 안의 적에게는 고유 효과 skill.aura 가 늘 적용됨
//   reveal — 충전 전투(cast.js)에서 구역 안의 적이 충전해 둔 행동의 종류·노리는 곳·시기를 보여줌.
//            그 적이 아군을 노리는 순간, 그 아군은 충전과 남은 행동을 버리고 1칸 피할 수 있음 (respond.js)
//   basic  — 구역 안의 적은 기본 행동만: 충전 보너스와 기술의 부가 효과가 빠짐
//   detect — 턴이 끝날 때 구역 안에 있던 적에게 표식(zone.marked). 다음 턴에 양쪽이 행동을 확정하면
//            표식 붙은 적의 행동이 공개되고, 감지한 쪽은 행동 선택 단계로 돌아가 다시 고름 (detect.js)
//   detectMove·detectAct — 공개까지는 detect 와 같고, 보상이 다름: 공개된 행동에 노려진 아군만 전투 시작 전에
//            추가 행동 1회 (detectMove 는 이동만). 원래 행동은 남지만, 할 수 없게 되면 취소됨

import { hexDistance } from '../hex.js';
import { settleAims, showForm, spendStage } from './acting.js';
import { isDetect, isSurveying, ownSkillOf, planMoveOf, skillOf } from './skills.js';
import { addLog, aliveUnits, isBeat, planOf, record, unitById, unitLabel } from './state.js';

/** 예측·감시 구역이 덮는 칸인지 */
export const inWatchZone = (w, x, y) => hexDistance(w, { x, y }) <= w.radius;
/** 조건에 맞는 상대의 감시 구역 안에 서 있는지 */
const inFoeZone = (state, unit, test) => state.zones.some((z) => test(z) && z.side !== unit.side && inWatchZone(z, unit.x, unit.y));

/** 캐릭터가 정한 감시 구역. 없으면 null */
export const zoneOf = (state, unit) => state.zones.find((z) => z.watcherId === unit.id) ?? null;
/** 감시 표식이 붙었는지 (이번 턴에 행동을 확정하면 공개됨) */
export const isMarked = (state, unit) => state.zones.some((z) => z.marked.includes(unit.id));

/** 상대의 '기본 행동만' 구역 안에 있는지 */
export const isBasicOnly = (state, unit) => inFoeZone(state, unit, (z) => z.effect === 'basic');

export function logBasicOnly(state, u, what) {
  addLog(state, `  ◉ ${unitLabel(state, u)}: 감시 구역 안이라 ${what}`);
  record(state, 'status', { unitId: u.id, text: `감시: ${what}` });
}

/** 상대 감시 구역의 고유 효과로 충전할 수 없는 위치인지 */
export const chargeBlocked = (state, unit) => inFoeZone(state, unit, (z) => z.aura === 'noCharge');
/** 상대 감시 구역 때문에 노출된 위치인지 */
export const exposedByZone = (state, unit) => inFoeZone(state, unit, (z) => z.exposes);

/** 충전 중인 행동이 있는지 (충전 전투, 작은 턴 전투) */
const isCharging = (state, unit) => (isBeat(state) ? planOf(state, unit)?.busy && planOf(state, unit).action !== 'none' : !!unit.prep);
/** 충전 중인 행동이 상대의 감시 구역에서 드러나 있는지 */
export const isSeen = (state, unit) => !!isCharging(state, unit) && inFoeZone(state, unit, (z) => z.effect === 'reveal');

/** 감시를 유지한 채 하는 행동인지: 강화 이동(keepZone), 또는 무엇을 해도 감시가 유지되는 캐릭터(skill.steady) */
export const keepsZone = (state, u, p = planOf(state, u)) => !!ownSkillOf(state, u)?.steady || p.action === 'move' && !!planMoveOf(state, u, p).keepZone;

/** 감시 구역은 같은 때의 다른 모든 행동보다 먼저 켜지고, 옮겨지고, 꺼진다 */
export function openZones(state, actors, timing) {
  settleAims(state, actors.filter((u) => isSurveying(state, u)));
  updateZones(state, actors, timing);
}

/** 이번 시기에 행동하는 주시자들의 구역을 켜고, 옮기고, 끈다. */
function updateZones(state, actors, timing) {
  const before = [...state.zones];
  const suppressed = new Set(actors.filter((u) => isBasicOnly(state, u)));
  for (const u of actors) {
    const p = planOf(state, u);
    const dev = skillOf(state, u);
    const old = before.find((z) => z.watcherId === u.id);
    const recast = isSurveying(state, u);
    if (recast && !suppressed.has(u)) showForm(state, u, dev);
    if (recast) spendStage(state, u);
    if (recast && suppressed.has(u)) {
      logBasicOnly(state, u, '기술 효과 없음');
    } else if (recast) {
      state.zones = state.zones.filter((z) => z !== old);
      state.zones.push({
        watcherId: u.id, side: u.side, effect: dev.mode, timing,
        aura: dev.mode === 'respond' ? dev.aura ?? null : null, exposes: !!dev.exposes,
        x: p.target.x, y: p.target.y, radius: dev.radius ?? 1, marked: [],
      });
      addLog(state, `  ${unitLabel(state, u)}: [${dev.name}] 감시 구역 ${old ? '이동' : '설정'}`);
      record(state, 'cast', { attackerId: u.id, kind: 'watch', x: p.target.x, y: p.target.y });
    } else if (old && !['none', 'charge'].includes(p.action) && !keepsZone(state, u)) {
      state.zones = state.zones.filter((z) => z !== old);
      addLog(state, `  ${unitLabel(state, u)}: 다른 행동을 해서 감시 종료`);
    }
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

/** 턴이 끝날 때 감지 구역 안의 적에게 표식 */
export function markZones(state) {
  for (const z of state.zones) {
    z.marked = !isDetect(z.effect) ? [] : aliveUnits(state)
      .filter((u) => u.side !== z.side && inWatchZone(z, u.x, u.y)).map((u) => u.id);
    for (const id of z.marked) addLog(state, `  ◉ ${unitLabel(state, unitById(state, id))}에게 감시 표식`);
  }
}
