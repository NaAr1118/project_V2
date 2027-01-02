// 캐릭터가 쓰는 행동의 정의: 공격·이동·고유 기술·둘째·셋째 기술·밀치기. 값은 data/characters.js

import { planOf, stats } from './state.js';

export const attackOf = (state, unit) => stats(state, unit).attack;

/** 기술 자리에서 쓰는 기술의 정의. skill 이 없으면 고유 기술. 없으면 null */
export function skillOf(state, unit, skill) {
  const s = stats(state, unit);
  if (skill === 'push') return s.push ? { ...s.push, kind: 'push' } : null;
  return s[skill ?? 'skill'] ?? null;
}

/** 그 기술의 재사용 대기를 적는 곳 (밀치기에는 쓰지 말 것) */
export const cooldownKey = (skill) => ({ second: 'cooldown2', third: 'cooldown3' })[skill] ?? 'cooldown';
/** 우리 편에게 쓰는 기술인지 */
export const helpsAlly = (def) => ['heal', 'haste', 'cover', 'swap'].includes(def.kind);

/** 적의 행동을 공개하는 감시 기술인지 */
export const isWatchSkill = (def) => def?.kind === 'watch';

// ---------- 이동 ----------

/** 이어서 이동하는 것인지 (지난 행동이 이동. 공격이나 기술을 쓰면 풀림) */
export const isMovingOn = (unit) => !!unit.justMoved;

/** 지금 이동하면 쓰는 정의. 보스의 팔과 몸통처럼 스스로 움직이지 못하면 null. type: walk(일반형) · leap(도약형) · dash(돌진형) — 처리 방법은 moves.js */
export function moveOf(state, unit) {
  const { move } = stats(state, unit);
  return move && isMovingOn(unit) ? { ...move, cost: move.cost + state.data.rules.againMove } : move;
}

/** 계획한 이동의 정의. 아직 고르는 중이면 지금 쓸 수 있는 이동 */
export const planMoveOf = (state, unit, plan = planOf(state, unit)) => plan.move ?? moveOf(state, unit);

// ---------- 계획한 행동 ----------

/** 공격이나 기술·밀치기인지 (목표가 있는 행동) */
export const usesSkill = (plan) => plan.action === 'attack' || plan.action === 'skill';
/** 공격·기술 계획이 실제로 쓰는 기술 */
export const planSkillOf = (state, unit, plan = planOf(state, unit)) =>
  (plan.action === 'attack' ? attackOf(state, unit) : skillOf(state, unit, plan.skill));

const planKind = (state, unit) => {
  const p = planOf(state, unit);
  return p.action === 'skill' ? planSkillOf(state, unit, p).kind : null;
};
/** 감시하는 계획인지 */
export const isSurveying = (state, unit) => planKind(state, unit) === 'watch';
/** 매 턴 되풀이하는 기술의 계획이면 그 정의, 아니면 null */
export function channelOf(state, unit, plan = planOf(state, unit)) {
  const def = plan.action === 'skill' ? planSkillOf(state, unit, plan) : null;
  return def?.channel ? def : null;
}
/** 자리를 바꾸는 기술(밀치기·끌어당기기·자리 바꾸기)의 계획인지. 같은 턴의 공격보다 먼저 처리 */
export const isPushing = (state, unit) => ['push', 'pull', 'swap'].includes(planKind(state, unit));
