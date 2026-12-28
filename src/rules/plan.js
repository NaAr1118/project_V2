// 계획 단계: 행동과 행동 시기를 정한다. 감지의 추가 행동과 감시 대응을 고를 때도 같은 함수를 쓴다.

import { aimCell, aimFields, attackAim, canAttackTile, skillReady, skillTiles, inRange, skillAim, typed } from './aim.js';
import { reroute, routeTo } from './paths.js';
import { attackOf, defaultSkill, isDodging, maxStage, moveOf, movesBoosted, planSkillOf, skillOf, stageOf, WATCH_ACTS } from './skills.js';
import { defaultPlan, inBounds, isBeat, isCast, planOf, speedOf, timeOf, unitAt } from './state.js';
import { topTiming } from './synergy.js';
import { isSeen } from './zones.js';

export const BONUS_TIMING = 99; // 어떤 행동 시기보다도 먼저

export const bonusPlan = () => ({ action: 'none', path: [], target: null, timing: BONUS_TIMING, charge: 0, bonus: true });

/** 대응은 감지한 시기의 행동들보다 한발 먼저 (교란탄·밀치기로 그 행동을 늦추거나 취소할 수 있음) */
export const responsePlan = (state) => ({ action: 'none', path: [], target: null, timing: state.currentTick + 0.5, charge: 0, response: true });

/** 지금 명령을 받는 계획: 추가 행동이나 감시 대응을 고르는 중이면 그 행동, 아니면 원래 행동 */
export const editPlanOf = (state, unit) => state.bonus?.plans[unit.id] ?? state.response?.plans[unit.id] ?? planOf(state, unit);

/** 지금 행동을 고를 수 있는지. 감지로 공개된 뒤에는 재선택하는 쪽 또는 추가 행동을 받은 캐릭터만, 전투 중에는 감시 대응만 */
export function canPlan(state, unit) {
  if (state.response) return unit.hp > 0 && !!state.response.plans[unit.id];
  if (state.phase !== 'plan' || unit.hp <= 0 || !state.plans[unit.id]) return false;
  if (isBeat(state) && unit.stunned) return false;
  if ((isCast(state) || isBeat(state)) && isSeen(state, unit)) return false; // 드러난 행동은 보인 그대로 발동
  if (!state.detected) return true;
  if (state.bonus) return !!state.bonus.plans[unit.id];
  return !!state.reselect && state.reselect.sides.includes(unit.side) && !state.revealed.includes(unit.id);
}

/** 이동만 고를 수 있는 중인지: 추가 이동, 충전 전투의 감시 대응 */
const moveOnly = (state) => !!state.bonus?.moveOnly || isDodging(state);

/** 이전 행동의 흔적을 지우고 새 행동을 적는다. 시기는 유지하되, 시기가 없는 행동(충전 준비)이었으면 속도로 되돌림 */
function fillPlan(state, unit, plan, fields) {
  const timing = plan.timing || speedOf(state, unit);
  if (isCast(state)) Object.assign(plan, { ready: null, hold: false, release: false });
  Object.assign(plan, { path: [], target: null, targetId: null, dir: null, skill: null, boost: false, stage: stageOf(state, unit), timing }, fields);
}

/** 작은 턴 전투: 행동이 소모하는 턴. 일반형 이동은 cost 만큼 준비한 뒤 턴마다 1칸씩 걸음 */
function beatFields(state, def, fields) {
  const steps = def.type === 'walk' ? fields.path.length : 0;
  return { cost: def.cost + steps, steps, since: state.turn, timing: timeOf(state.turn + def.cost + (steps ? 1 : 0)) };
}

/** 고른 행동을 적는다. 충전 전투에서는 바로 하는 행동(def.instant)이 아니면 이번 턴에 충전하고 다음 턴에 발동 */
function commit(state, unit, def, fields) {
  const plan = editPlanOf(state, unit);
  if (isCast(state) && !def.instant) fillPlan(state, unit, plan, { action: 'charge', ready: fields });
  else fillPlan(state, unit, plan, isBeat(state) && !state.response ? { ...fields, wait: false, ...beatFields(state, def, fields) } : fields);
  return true;
}

/** 충전 전투에서 새 행동을 고르는 동안에는 지난 충전의 단계를 쓰지 않는다. 고르지 못했으면 발동 계획으로 되돌림 */
function afresh(state, unit, choose) {
  const plan = planOf(state, unit);
  const was = plan?.release && !state.response; // 대응은 원래 계획을 건드리지 않음
  if (was) plan.release = false;
  const ok = choose();
  if (was && !ok) plan.release = true;
  return ok;
}

/** [충전]을 고를 수 있는지. 감시 구역 안인지는 실행하는 순간에 따짐 (chargeBlocked) */
export const canChargeUp = (state, unit) => state.turnMode === 'stage' && !state.bonus && stageOf(state, unit) < maxStage(state);

/**
 * 충전이 있으면 언제나 그 단계의 강화 이동이고, 충전을 모두 쓴다.
 * 돌진형은 (x, y) 가 있는 방향만 정한다. steps: 일반형에서 한 칸씩 직접 고른 경로 [{ x, y }] (없으면 가장 짧은 길)
 */
export const planMove = (state, unit, x, y, steps = null) => canPlan(state, unit) && afresh(state, unit, () => pickMove(state, unit, x, y, steps));

function pickMove(state, unit, x, y, steps) {
  const plan = editPlanOf(state, unit);
  if (!steps && x === unit.x && y === unit.y) {
    fillPlan(state, unit, plan, { action: 'none' });
    return true;
  }
  const route = routeTo(state, unit, x, y, steps);
  if (!route) return false;
  const def = moveOf(state, unit);
  // 대응 이동은 대응이 끝난 뒤에도 같은 정의로 처리되게 적어 둠
  return commit(state, unit, def, { action: 'move', boost: movesBoosted(state, unit), ...route, ...(isDodging(state) && { going: def }) });
}

export const planAttack = (state, unit, x, y) => canPlan(state, unit) && afresh(state, unit, () => pickAttack(state, unit, x, y));

function pickAttack(state, unit, x, y) {
  if (moveOnly(state) || !inBounds(state, x, y) || !canAttackTile(state, unit, x, y)) return false;
  const fields = aimFields(state, unit, attackAim(state, unit), attackOf(state, unit).range, x, y);
  return commit(state, unit, attackOf(state, unit), { action: 'attack', ...fields });
}

export function planCharge(state, unit) {
  if (!canPlan(state, unit) || !canChargeUp(state, unit)) return false;
  fillPlan(state, unit, editPlanOf(state, unit), { action: 'charge' });
  return true;
}

/**
 * 기술 사용 계획. 구역형 예측은 opts.watchAct('move' | 'attack' | 'skill')로 지켜볼 행동을 정한다.
 * opts.skill 로 밀치기('push')·충전 준비('windup')·발사('fire')를 고른다. 충전 준비는 시기 없이 턴 끝에 끝남(timing 0).
 */
export const planSkill = (state, unit, x, y, opts = {}) => canPlan(state, unit) && afresh(state, unit, () => pickSkill(state, unit, x, y, opts));

function pickSkill(state, unit, x, y, opts) {
  if (moveOnly(state)) return false;
  const skill = opts.skill ?? defaultSkill(state, unit);
  if (!skillReady(state, unit, skill)) return false;
  if (!skillTiles(state, unit, skill).some((t) => t.x === x && t.y === y)) return false;
  const dev = skillOf(state, unit, skill);
  const plan = { action: 'skill', skill, ...aimFields(state, unit, skillAim(state, dev), dev.range, x, y) };
  if (skill === 'windup') plan.timing = 0;
  if (dev.kind === 'watch' && dev.mode === 'zone') {
    const act = opts.watchAct ?? 'move';
    if (!WATCH_ACTS.includes(act)) return false;
    plan.watchAct = act;
  }
  if (dev.kind === 'watch' && dev.mode === 'target') plan.allyId = unitAt(state, x, y).id;
  return commit(state, unit, dev, plan);
}

export function clearPlan(state, unit) {
  if (!canPlan(state, unit)) return false;
  if (state.bonus) {
    state.bonus.plans[unit.id] = bonusPlan();
    return true;
  }
  if (state.response) {
    state.response.plans[unit.id] = responsePlan(state);
    return true;
  }
  const timing = planOf(state, unit).timing || speedOf(state, unit);
  state.plans[unit.id] = { ...defaultPlan(state, unit), timing };
  return true;
}

/** 행동 시기를 정한다 (1 ~ 고를 수 있는 최대 속도 사이로 자동 제한). 충전 준비에는 시기가 없음 */
export function setTiming(state, unit, timing) {
  if (!canPlan(state, unit) || state.bonus || state.response || planOf(state, unit).skill === 'windup') return false;
  planOf(state, unit).timing = Math.max(1, Math.min(topTiming(state, unit), Math.round(timing)));
  return true;
}

/** 캐릭터가 pos 에 있을 때 원래 행동의 목표 칸이 여전히 범위 안인지 */
export function canStillAct(state, unit, pos) {
  const p = planOf(state, unit);
  if (['none', 'charge'].includes(p.action)) return true; // 위치와 무관
  const at = { ...unit, x: pos.x, y: pos.y };
  if (p.action === 'move') return !!reroute(state, at, p);
  if (typed(state)) return (p.skill !== 'fire' || !!unit.windup) && !!aimCell(state, unit, p, pos);
  if (p.action === 'attack') return inRange(attackOf(state, unit).range, at, p.target);
  // 발사는 목표 칸이 고정이라 거리와 무관. 대신 그 자리에서 충전을 유지하고 있어야 함
  if (p.skill === 'fire') return !!unit.windup && at.x === unit.x && at.y === unit.y;
  return inRange(planSkillOf(state, unit).range, at, p.target);
}
