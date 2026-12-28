// 전투·턴 규칙

export const RULES = {
  sides: {
    player: { name: '놋쇠 까마귀단', color: '#2f6fdb' },
    enemy: { name: '시계탑 경비대', color: '#d63a3a' },
  },
  humanSide: 'player',

  // 속도(= 고를 수 있는 가장 높은 행동 시기)의 상한. 행동 시기는 1 ~ min(속도, maxSpeed)
  maxSpeed: 9,

  // 전투 구조 (플레이 테스트로 비교 중, 메뉴·설정에서 전환)
  //   classic : 기존 구조 — 모든 행동이 한 턴 안에 끝남. 시기를 늦추면 강해지는 턴 내 충전(charge) 있음
  //   push    : classic + 와해꾼의 밀치기
  //   stage   : 충전 행동 — 충전(chargeAction)이 이동·공격·기술과 같은 행동 하나. 한 턴 구조, 밀치기 있음, 다른 충전 방식 없음
  //   windup  : 턴 충전 — 큰 기술(skill.windup)은 준비 1턴 + 발사 1턴, 밀치기 있음, 턴 내 충전 없음
  turnMode: 'stage',

  // 행동의 지정 방식 (플레이 테스트로 비교 중, 메뉴·설정에서 전환)
  //   typed : 세 유형 — 행동마다 aim 값을 따름 (data/characters.js). 밀려난 적이 다른 오브젝트에 부딪히면 그 적의 예정 행동 취소
  //   tile  : 이전 규칙 — 모든 행동이 칸을 지정하고, 실행할 때 사거리를 다시 확인하지 않음
  aimMode: 'typed',

  // 충전 행동(turnMode 'stage'): 한 번에 1단계, 최대 maxStage. 턴이 지나도 남고, 강화된 행동 1회를 쓰면 모두 사라짐
  //   단계마다 다른 기술로 바뀜: data/characters.js 의 moveForms·attackForms·forms
  //   overflow : 시너지로 마지막 단계를 넘으면, 넘은 단계마다 마지막 기술의 피해·수리에 더하는 값
  chargeAction: { maxStage: 2, overflow: 2 },

  // 충전 공격(턴 내 충전, turnMode 가 windup·stage 이면 쓰지 않음): [공격]은 계획한 시기가 낮을수록 강해짐
  //   충전 단계 = 속도 - 고른 시기 (전투 시작 시점에 고정 — 교란탄으로 미뤄져도 늘지 않음)
  //   추가 피해 = min(단계, maxStage) × perStage
  charge: { perStage: 1, maxStage: 3 },

  // 주시자의 예측(기술 kind: 'watch')
  //   걸린 적이 치르는 대가: stop(그 행동 취소, 이동이면 제자리) · reflect(공격 피해가 공격자에게 되돌아감)
  //                          expose(노출: 이번 턴 동안 받는 피해 + exposeBonus) · counter(주시자가 즉시 반격)
  //   penalties: 예측 방식별 기본 대가. 캐릭터의 skill.penalty 로 덮어쓸 수 있음
  watch: {
    exposeBonus: 2,
    penalties: {
      zone: { move: 'stop', attack: 'counter', skill: 'expose' },
      timing: { move: 'stop', attack: 'counter', skill: 'expose' },
      target: { attack: 'reflect', skill: 'expose' },
    },
  },

  // 적 AI가 기술과 충전 공격을 쓸지 (false = 이동과 기본 공격만)
  aiSpecials: true,

  // 모든 캐릭터의 이동 범위 (타일 수). 1 = 인접한 칸으로만 이동
  moveRange: 1,

  // 피해 = max(minDamage, 공격자 damage + 더해지는 피해)
  minDamage: 1,
  // 공격한 칸에 아군이 있어도 피해를 줄지
  friendlyFire: false,

  // 작은 턴 전투(맵의 turnMode 'beat', data/beat.js): 상태가 이어지는 턴 수와 제한
  //   heavyCost : 이만큼 이상 충전한 기술은 큰 기술로 보아 크게 연출
  //   againMove : 공격이나 기술 없이 이어서 이동할 때 더 드는 턴
  beat: { againMove: 2, stunTurns: 2, exposeTurns: 4, shieldTurns: 5, heavyCost: 5, maxTurns: 150 },

  // 이 턴 수가 지나면 무승부 (0 = 제한 없음)
  maxTurns: 30,

  // 한 시기의 연출이 끝나고 다음 시기로 넘어가기까지 쉬는 시간(ms)
  tickDelayMs: 180,
};
