// 캐릭터가 쓰는 기술의 정의: 공격·이동·고유 기술·밀치기·큰 기술, 충전 단계에 따라 바뀌는 기술.
//
// 충전 행동 구조(turnMode 'stage'): 쌓은 단계(unit.stage)에 맞는 기술(forms)로 바뀐다.
// 턴 충전 구조(turnMode 'windup'): 고유 기술 자리에 큰 기술(heavy)이 들어가고 준비('windup')와 발사('fire')로 나뉜다.

import { isBeat, isCast, planOf, stats } from './state.js';

// ---------- 주시자의 감시·예측 ----------

export const isWatchDev = (dev) => dev?.kind === 'watch';
/** 구역형 예측이 지켜볼 수 있는 행동 */
export const WATCH_ACTS = ['move', 'attack', 'skill'];
/** 감시 구역의 효과 (나머지 mode 는 그 턴만 켜지는 예측) */
const SURVEIL_MODES = ['respond', 'basic', 'detect', 'detectMove', 'detectAct', 'reveal'];
export const isDetect = (mode) => mode.startsWith('detect');
export const isSurveil = (dev) => isWatchDev(dev) && SURVEIL_MODES.includes(dev.mode);

/** 예측에 걸린 행동(act)의 대가. 없으면 null */
export const watchPenalty = (state, dev, act) =>
  (dev.penalty ?? state.data.rules.watch?.penalties?.[dev.mode] ?? {})[act] ?? null;

// ---------- 가진 기술 ----------

export const ownSkillOf = (state, unit) => stats(state, unit).skill ?? null;

/** 턴 충전 구조의 큰 기술 (고유 기술을 대신함). 없으면 null */
export const heavyOf = (state, unit) => (state.turnMode === 'windup' && ownSkillOf(state, unit)?.windup) || null;

/** 둘째 기술: 메이저는 자기 역할, 마이너는 다른 역할의 기술 (맵의 grades 가 켜진 전투에서만). 없으면 null */
export const secondOf = (state, unit) => ((state.grades || isCast(state) || isBeat(state)) && stats(state, unit).second) || null;

/** [공격]을 할 수 있는 캐릭터인지 */
export const hasAttack = (state, unit) => !stats(state, unit).noAttack;

/** 밀치기. 없으면 null */
export const pushOf = (state, unit) => (['push', 'windup', 'stage', 'cast', 'beat'].includes(state.turnMode) && stats(state, unit).push) || null;

/** 기술 행동의 기본 기술: 큰 기술이 있으면 준비 또는 발사, 아니면 고유 기술 */
export const defaultSkill = (state, unit) => (heavyOf(state, unit) ? (unit.windup ? 'fire' : 'windup') : null);

// ---------- 충전 단계에 따라 바뀌는 기술 ----------

export const maxStage = (state) => state.data.rules.chargeAction?.maxStage ?? 0;

/** 쌓여 있는 충전 단계 */
export function stageOf(state, unit) {
  if (isCast(state)) return planOf(state, unit)?.release ? unit.stage : 0; // 더 충전한 단계는 충전해 둔 그 행동에만
  return state.turnMode === 'stage' ? unit.stage ?? 0 : 0;
}

/** 기술을 강화하는 단계: 쌓은 충전 + 시너지로 이번 행동에만 더해진 단계 */
const powerStage = (state, unit) => stageOf(state, unit) + (unit.fx?.stage ?? 0);

/** 충전 단계에 맞는 기술로 바꾼 정의. 단계별 기술(forms)이 없으면 그대로 */
function formOf(state, def, stage) {
  if (!def?.forms || stage <= 0) return def;
  const n = Math.min(stage, def.forms.length);
  const form = def.forms[n - 1];
  const plus = (form.plus ?? 0) + (stage - n) * (state.data.rules.chargeAction?.overflow ?? 0);
  const out = { ...def, ...form, form: n };
  for (const f of ['damage', 'power']) if (def[f] != null && def.kind !== 'delay') out[f] = def[f] + plus;
  return out;
}

/** 지금 단계로 쓰는 [공격]의 정의 */
export function attackOf(state, unit) {
  const { range, damage, aim, pierce, lunge, attack, attackForms } = stats(state, unit);
  return formOf(state, { name: '공격', range, damage, aim, pierce, lunge, ...attack, forms: attackForms }, powerStage(state, unit));
}

/** 충전으로 [공격]에 더해지는 피해 */
export const attackBoost = (state, unit) => attackOf(state, unit).damage - stats(state, unit).damage;

/**
 * [이동]의 정의. 충전이 있으면 언제나 그 단계의 강화 이동 (시너지로 더해진 단계는 이동에 쓰지 않음)
 * type: walk(일반형) · leap(도약형) · dash(돌진형) — 처리 방법은 moves.js
 */
export const moveOf = (state, unit, boost = movesBoosted(state, unit)) => (isDodging(state) ? DODGE : tired(state, unit, formOf(state, { name: '이동', type: 'walk', range: state.data.rules.moveRange, ...stats(state, unit).move, forms: stats(state, unit).moveForms }, boost ? stageOf(state, unit) : 0)));

/** 작은 턴 전투에서 이어서 이동하는 것인지 (지난 행동이 이동. 공격이나 기술을 쓰면 풀림) */
export const isMovingOn = (state, unit) => isBeat(state) && !!unit.justMoved;
const tired = (state, unit, move) => (isMovingOn(state, unit) ? { ...move, cost: move.cost + state.data.rules.beat.againMove } : move);

/** 충전 전투와 작은 턴 전투의 감시 대응에서 할 수 있는 단 하나의 행동 */
const DODGE = { name: '대응 이동', type: 'walk', range: 1, instant: true, description: '바로 1칸 이동한다.' };
/** 그 전투에서 감시 대응을 고르는 중인지 (1칸 이동만 할 수 있음) */
export const isDodging = (state) => (isCast(state) || isBeat(state)) && !!state.response;

/** 계획한 이동의 정의. 걷는 중이면 출발할 때의 것 (충전은 첫 칸에서 이미 사라짐) */
export const planMoveOf = (state, unit, plan = planOf(state, unit)) => plan.going ?? moveOf(state, unit, !!plan.boost);

/** 지금 이동하면 강화 이동이 되는지. 감지의 추가 이동은 충전을 쓰지 않음 */
export const movesBoosted = (state, unit) => stageOf(state, unit) > 0 && !state.bonus && !isDodging(state) && !!stats(state, unit).moveForms;

/** 기술 자리에서 쓰는 기술의 원래 정의 (강화 없음) */
export function baseSkillOf(state, unit, skill) {
  if (skill === 'second') return secondOf(state, unit);
  if (skill === 'push') return pushOf(state, unit) && { ...pushOf(state, unit), kind: 'push' };
  if (skill === 'windup' || skill === 'fire') {
    return heavyOf(state, unit) && { ...heavyOf(state, unit), kind: skill === 'fire' ? 'blast' : 'windup' };
  }
  return ownSkillOf(state, unit);
}

/** 기술 자리에서 쓰는 기술의 정의 (충전 강화 포함). skill 이 없으면 고유 기술 */
export const skillOf = (state, unit, skill) => formOf(state, baseSkillOf(state, unit, skill), powerStage(state, unit));

// ---------- 계획한 행동 ----------

/** 공격이나 고유 기술·밀치기인지 (목표가 있는 행동) */
export const usesSkill = (plan) => plan.action === 'attack' || plan.action === 'skill';
/** 공격·기술 계획이 실제로 쓰는 기술 */
export const planSkillOf = (state, unit, plan = planOf(state, unit)) =>
  (plan.action === 'attack' ? attackOf(state, unit) : skillOf(state, unit, plan.skill));
/** 주시자의 기술(감시·예측)를 쓰는 계획인지 */
export const isWatching = (state, unit) => {
  const p = planOf(state, unit);
  return p.action === 'skill' && !p.skill && isWatchDev(ownSkillOf(state, unit));
};
/** 그중 감시 구역을 정하는 계획인지 */
export const isSurveying = (state, unit) => isWatching(state, unit) && isSurveil(ownSkillOf(state, unit));
/** 밀치기 계획인지 */
export const isPushing = (state, unit) => {
  const p = planOf(state, unit);
  return p.action === 'skill' && baseSkillOf(state, unit, p.skill)?.kind === 'push';
};
