// 규칙 엔진의 창구 — 화면(DOM)과 무관한 순수 로직. 밖(진행·화면·연출·시험)에서는 이 파일로만 불러 씁니다.
//
// 전투의 흐름 (자세한 규칙은 battle.js)
//   1) 할 일이 없는 캐릭터가 있으면 멈춤(phase 'plan'): 그 캐릭터가 [이동]·[공격]·[기술]·[기다리기] 중 하나를 정함 → plan.js
//   2) startBattle 로 충전을 시작하고, runNextTurn 을 부를 때마다 한 턴이 흐름(phase 'execute')
//      그 턴에 발동하는 행동은 함께 처리: 밀치기 → 공격·기술 → 이동 → resolve.js
//   3) 발동을 마친 캐릭터가 생기면 다시 1)
// 예외: 감시 구역의 적이 아군을 노리면 발동 직전에 멈춰 피할지 고름 (respond.js)
//
// 파일은 아래로 갈수록 위의 것을 씁니다 (서로 물고 물리지 않음. tests/structure.test.js 가 확인)
//   state 상태 → skills 행동의 정의 → aim 지정 방식 · paths 경로 → threat 누구를 노리는지 · acting 목표 확정 → zones 감시 구역 → plan 계획
//   → hits 피해 → shove 밀치기 · moves 이동 · strikes 공격과 기술 → resolve 한 턴 처리 → respond 감시 대응 → battle 진행 → ai 적의 판단

export {
  key, cellOf, tilesWhere, createGame, sideName, stats, aliveUnits, unitAt, unitById, planOf,
} from './state.js';
export {
  attackOf, skillOf, isWatchSkill, moveOf, isMovingOn, planMoveOf, usesSkill, planSkillOf, isSurveying,
} from './skills.js';
export { planLine, lineHits, aimCell, attackableTiles, skillReady, skillTiles } from './aim.js';
export { moveTiles, nextSteps } from './paths.js';
export { spreadOf } from './threat.js';
export { zoneOf, isSeen } from './zones.js';
export { editPlanOf, canPlan, planMove, planAttack, planSkill, clearPlan } from './plan.js';
export { damageOf } from './hits.js';
export { pushDest } from './shove.js';
export { isIdle, hasOrder, turnsLeft, turnsSpent, planWait, dropAct, keepOn, startBattle, runNextTurn } from './battle.js';
export { planSide } from './ai.js';
