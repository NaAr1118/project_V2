// 캐릭터 관계와 시너지 — 관계에 따라 전투 중에 조건이 맞으면 발생하는 효과
//
// RELATIONS : 누가 누구와 어떤 관계인지. 한 줄을 더하면 관계가 추가됩니다. 같은 편끼리만 적용
//   { type: 'rival',  members: [캐릭터, 캐릭터] }   서로 라이벌
//   { type: 'admire', from: 캐릭터, to: 캐릭터 }    from 이 to 를 동경 (한 방향)
//   캐릭터는 data/characters.js 의 키
//
// SYNERGIES : 관계 종류(relation)마다 발생하는 시너지와 수치
//   speed  : 이번 턴에 고를 수 있는 속도의 최대값에 더하는 값. 행동 시기 자체는 플레이어가 고름. 1 ~ rules.maxSpeed 를 넘지 않음
//   damage : 이번 턴 피해량에 더하는 값 (피해를 주는 공격과 기술에만)
//   stage  : 이번 행동을 몇 단계 더 충전한 것으로 볼지 (최대 단계를 넘을 수 있고, 쌓아 둔 단계와 별개)

export const RELATIONS = [
  { type: 'rival', members: ['sweeper', 'disruptor'] },
  { type: 'admire', from: 'disruptor', to: 'mender' },
];

export const SYNERGIES = {
  // 라이벌 둘이 같은 적을 노리면 발생. 계획을 바꾸면 바로 걸리거나 풀림. 상대보다 먼저 행동해 그 적을 처치하면 승점을 얻음
  rivalry: {
    name: '과열 경쟁', relation: 'rival', score: 1,
    ahead: { speed: -1, damage: 1 }, // 승점이 높은 쪽
    behind: { speed: 1, damage: -1 }, // 승점이 낮은 쪽 (동점이면 둘 다)
  },
  // 동경받는 캐릭터가 그 시기에 적과 아군을 통틀어 혼자 행동하면 발생
  example: {
    name: '본보기', relation: 'admire',
    self: { stage: 1 }, // 동경받는 쪽의 이번 행동
    admirer: { damage: 1 }, // 동경하는 쪽의 이번 턴
  },
};
