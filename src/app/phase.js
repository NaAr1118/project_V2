// 지금 무엇을 하는 중인지, 무엇을 할 수 있고 무엇이 보이는지. 상태를 읽기만 합니다.

import { aliveUnits, canPlan, canStillAct, hasOrder, inWatchZone, isBeat, isCast, isIdle, isSeen, ownSkillOf, planOf, zoneOf } from '../rules/index.js';
import { app, human } from './store.js';

/** 전투 중 감시 대응을 고르는 중인지 */
export const responding = () => !!app.state.response;

export const planning = () => (app.state.phase === 'plan' || responding()) && !app.state.winner && !app.revealing && !app.showing;

/** 감지로 상대 행동을 보고 다시 고르는 중인지 */
export const reselecting = () => app.state.phase === 'plan' && !!app.state.reselect?.sides.includes(human());

/** 감지로 노려진 아군의 추가 행동을 고르는 중인지 */
export const choosingBonus = () => app.state.phase === 'plan' && !!app.state.bonus;

/** 고른 추가 행동(있으면). 추가 이동 때문에 원래 행동이 취소될지도 알려줌 */
export function bonusOf(u) {
  const { state } = app;
  const p = state.bonus?.plans[u.id];
  if (!p || p.action === 'none') return null;
  const main = planOf(state, u);
  const breaks = p.action === 'move' ? !canStillAct(state, u, p.path.at(-1))
    : main.skill === 'fire' ? true // 발사 전에 다른 행동을 하면 충전이 풀림
    : p.action === 'skill' && !p.skill && main.action === 'skill' && !main.skill && (ownSkillOf(state, u).cooldown ?? 0) > 0;
  return { ...p, breaks };
}

/** 충전의 목표 칸을 화면에 보여도 되는지: 적의 것은 감지로 공개됐을 때만 */
export const windupVisible = (u) => u.side === human() || !!u.windup?.seen || app.state.revealed.includes(u.id);

/** 전투 중에도 고를 것이 남아 있을 수 있는지 (감시 대응) */
const canRespondLater = () => app.state.units.some((u) => u.side === human() && ownSkillOf(app.state, u)?.mode === 'respond');

/** 계획을 화면에 보여도 되는지: 적은 전투가 시작되거나 감지됐을 때만. 감시 대응이 있으면 전투 중에도 차례가 온 적만 */
export function planVisible(u) {
  const { state } = app;
  if (u.side === human() || state.revealed.includes(u.id)) return true;
  if (isBeat(state)) return isSeen(state, u) || !!state.response?.threats.some((x) => x.enemyId === u.id);
  if (state.phase === 'plan') return isCast(state) && isSeen(state, u);
  if (state.winner || (!isCast(state) && !canRespondLater())) return true;
  const t = planOf(state, u)?.timing;
  if (responding()) return t > state.currentTick || state.response.threats.some((x) => x.enemyId === u.id);
  return state.currentTick != null && t >= state.currentTick;
}

/** 충전 전투: 무엇을 충전하는지 화면에 보여도 되는지. 적의 것은 우리 감시 구역 안에서만 */
export const chargeVisible = (u) => u.side === human() || app.state.zones.some((z) => z.side === human() && z.effect === 'reveal' && inWatchZone(z, u.x, u.y));

/** 행동을 정했는지. 감시 구역이 있는 주시자는 대기해도 감시를 유지하므로 정한 것으로 봄 (무엇을 해도 유지되는 주시자는 대기할 까닭이 없어 제외) */
export const isReady = (u) => (isBeat(app.state) ? hasOrder(app.state, u) : hasAction(u));
const hasAction = (u) => !!planOf(app.state, u) && (planOf(app.state, u).action !== 'none' || (!!zoneOf(app.state, u) && !ownSkillOf(app.state, u).steady));

/** 작은 턴 전투: 다음 행동을 정해야 하는 아군 / 그중 아직 정하지 않은 아군 */
export const idleCrew = () => app.state.units.filter((u) => u.side === human() && isIdle(app.state, u));
export const unordered = () => idleCrew().filter((u) => !hasOrder(app.state, u));
/** 전장에서 명령을 기다리는 표시를 할 캐릭터인지 */
export const waitsOrder = (id) => isBeat(app.state) && app.state.phase === 'plan' && planning() && unordered().some((u) => u.id === id);

export const canCommand = (u) => u.side === human() && planning() && canPlan(app.state, u);
export const canSetTiming = (u) => planning() && canPlan(app.state, u) && !app.state.bonus && !app.state.response;

/** 전투 중 행동 시기별 캐릭터 (보여도 되는 것만): [{ timing, unit }] */
export function battleOrder() {
  if (app.showing?.order) return app.showing.order;
  const { state } = app;
  return aliveUnits(state).map((unit) => ({ timing: planOf(state, unit)?.timing, unit }))
    .filter(({ timing, unit }) => timing && planOf(state, unit).action !== 'none' && planVisible(unit));
}

/** 전투를 보여주는 중인지 (마지막 시기의 연출 중에는 규칙이 이미 다음 턴으로 넘어가 있음) */
export const battling = () => !!app.showing || app.state.phase === 'execute';
