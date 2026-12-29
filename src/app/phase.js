// 지금 무엇을 하는 중인지, 무엇을 할 수 있고 무엇이 보이는지. 상태를 읽기만 합니다.

import { canPlan, hasOrder, isIdle, isSeen } from '../rules/index.js';
import { app, human } from './store.js';

/** 감시 대응을 고르는 중인지 */
export const responding = () => !!app.state.response;

/** 명령을 내릴 수 있는 때인지 */
export const planning = () => (app.state.phase === 'plan' || responding()) && !app.state.winner && !app.showing;

/** 시간이 흐르는 중인지 (연출 중에는 규칙이 이미 다음으로 넘어가 있음) */
export const battling = () => !!app.showing || app.state.phase === 'execute';

/** 행동을 화면에 보여도 되는지: 적은 우리 감시 구역 안이거나 아군을 노리다 감지됐을 때만 */
export const planVisible = (u) => u.side === human() || isSeen(app.state, u) || !!app.state.response?.threats.some((t) => t.enemyId === u.id);

/** 다음 행동을 정해야 하는 아군 */
export const idleCrew = () => app.state.units.filter((u) => u.side === human() && isIdle(app.state, u));
/** 그중 아직 정하지 않은 아군 */
export const unordered = () => idleCrew().filter((u) => !hasOrder(app.state, u));
/** 전장에서 명령을 기다리는 표시를 할 캐릭터인지 */
export const waitsOrder = (id) => app.state.phase === 'plan' && planning() && unordered().some((u) => u.id === id);

export const canCommand = (u) => u.side === human() && planning() && canPlan(app.state, u);
