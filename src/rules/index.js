// 규칙 엔진의 창구 — 화면(DOM)과 무관한 순수 로직. 밖(진행·화면·연출·시험)에서는 이 파일로만 불러 씁니다.
//
// 한 턴의 흐름
//   1) 계획 단계(plan): 모든 캐릭터가 [이동]·[공격]·[고유 기술]·[충전] 중 하나와 행동 시기(1 ~ 속도)를 정함 → plan.js
//   2) 전투 시작 → 실행 단계(execute): 행동 시기가 높은 것부터 한 단계씩 처리 → battle.js, resolve.js
//      같은 시기의 행동은 동시에 처리 (이동을 먼저 함께 처리한 뒤, 공격 피해를 한꺼번에 적용)
//   3) 모든 시기가 끝나면 다음 턴의 계획 단계로
//
// 계획은 양쪽이 동시에 숨긴 채 확정 (상대 계획을 보고 고르는 구조·예비 행동 없음).
// 행동 시기를 실행 중에 바꾸거나 취소할 수 있는 것은 와해꾼의 교란탄(delay)뿐.
// 예외: 주시자의 '대응'(respond.js)과 '감지'(detect.js).
//
// 파일은 아래로 갈수록 위의 것을 씁니다 (서로 물고 물리지 않음. tests/structure.test.js 가 확인)
//   state 상태 → skills 기술 정의 → aim 지정 방식 · paths 경로 → threat 누구를 노리는지 · zones 감시 구역 → synergy 시너지
//   → damage 피해 · hits 피해 적용 → plan 계획 → predict 예측 · shove 밀치기 · moves 이동 · strikes 공격과 기술 · cast 충전 전투 → resolve 한 시기 처리
//   → respond 감시 대응 · again 엘리트의 두 번째 행동 · beat 작은 턴 전투 → battle 턴 진행 → detect 확정과 감지 / ai 적의 계획

export {
  key, cellOf, tilesWhere, createGame, sideName, stats, inBounds, aliveUnits, unitAt, unitById, speedOf, maxSpeed, planOf, battleData, isBeat, isCast,
} from './state.js';
export {
  isWatchDev, isSurveil, WATCH_ACTS, watchPenalty, usesSkill, ownSkillOf, secondOf, hasAttack, heavyOf, pushOf, skillOf, planSkillOf,
  maxStage, stageOf, attackOf, attackBoost, moveOf, isDodging, planMoveOf, movesBoosted, isMovingOn,
} from './skills.js';
export { attackAim, skillAim, planAim, planLine, lineHits, aimCell, attackReaches, attackableTiles, skillReady, skillTiles } from './aim.js';
export { reachableTiles, moveTiles, nextSteps, walkSteps } from './paths.js';
export { spreadOf } from './threat.js';
export { inWatchZone, zoneOf, isMarked, isBasicOnly, chargeBlocked, isSeen, keepsZone } from './zones.js';
export {
  signed, rivalPairs, rolePairs, rivalScore, sharedTargets, plannedFx, topTiming, actualTiming, actingAt,
} from './synergy.js';
export { canCharge, chargeOf, chargeBonus, computeDamage } from './damage.js';
export {
  editPlanOf, canPlan, canChargeUp, planMove, planAttack, planCharge, planSkill, clearPlan, setTiming, canStillAct,
} from './plan.js';
export { planRelease, planHold, readyPlan, chargeTurns } from './cast.js';
export { dropAct, hasOrder, isIdle, keepOn, planWait, turnsLeft, turnsSpent } from './beat.js';
export { pushDest } from './shove.js';
export { startBattle, runNextTick } from './battle.js';
export { confirmPlans } from './detect.js';
export { planSide } from './ai.js';
