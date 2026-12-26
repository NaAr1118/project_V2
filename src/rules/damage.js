// 피해 계산과 턴 내 충전.

import { attackAim } from './aim.js';
import { attackBoost } from './skills.js';
import { planOf, stats } from './state.js';
import { actualTiming, topTiming } from './synergy.js';
import { exposedByZone } from './zones.js';

/** [공격]을 턴 내 충전할 수 있는지. 턴 충전·충전 행동 구조와 대상 지정 공격(피하기 어려움)은 제외 */
export const canCharge = (state, unit) => !['windup', 'stage'].includes(state.turnMode) && attackAim(state, unit) !== 'unit';

/**
 * 충전 단계 = 속도 - 고른 시기 (최대 rules.charge.maxStage). [공격]에만 적용.
 * 계획 단계에서는 지금 노브 위치로 미리 계산하고, 전투가 시작되면 plan.charge 에 고정된다.
 */
export function chargeOf(state, unit) {
  const p = planOf(state, unit);
  if (!p || p.action !== 'attack' || !canCharge(state, unit)) return 0;
  if (p.charge != null) return p.charge;
  const max = state.data.rules.charge?.maxStage ?? 0;
  return Math.max(0, Math.min(max, topTiming(state, unit) - actualTiming(state, unit)));
}

export const chargeBonus = (state, stage) => stage * (state.data.rules.charge?.perStage ?? 0);

/** 노출 상태면 받는 피해가 늘어남 */
const exposeBonus = (state, unit) => (unit.exposed || exposedByZone(state, unit) ? state.data.rules.watch?.exposeBonus ?? 0 : 0);

/** 시너지로 이번 턴에 더해지거나 빠지는 피해 */
const fxDamage = (unit) => unit.fx?.damage ?? 0;

/** 공격 피해. charge(턴 내 충전)와 boost(충전 행동)를 주지 않으면 공격자의 지금 상태에서 읽는다. */
export function computeDamage(state, attacker, defender, charge = chargeOf(state, attacker), boost = attackBoost(state, attacker)) {
  const a = stats(state, attacker);
  const d = stats(state, defender);
  const raw = a.damage + chargeBonus(state, charge) + boost + fxDamage(attacker) - (d.defense ?? 0) + exposeBonus(state, defender);
  return Math.max(state.data.rules.minDamage, raw);
}

export function deviceDamage(state, attacker, defender, power) {
  return Math.max(state.data.rules.minDamage, power + fxDamage(attacker) - (stats(state, defender).defense ?? 0) + exposeBonus(state, defender));
}
