// 작은 턴 전투(turnMode 'beat')의 캐릭터 기술. data/characters.js 의 값 위에 덮어씁니다. (소모 턴의 예시 3·5 는 사용자 지정, 나머지 수치와 새 기술은 Claude 제안)
//
// 이 구조에서는 행동마다 정해진 턴 수(cost)만큼 충전한 뒤 발동하고, 발동한 캐릭터부터 다음 행동을 고릅니다 (src/rules/beat.js).
//   cost : 행동을 정한 뒤 발동할 때까지의 턴 수. 이동(move)·공격(attack)·고유 기술(skill)·둘째 기술(second)·밀치기(push)에 각각 적음
//          일반형(walk) 이동은 cost 만큼 준비한 뒤 턴마다 1칸씩 걸음 (3칸이면 cost + 3)
//   대상 지정(aim 'unit') 공격은 상대를 따라가 거의 피할 수 없으므로 약한 공격에만 씀
//   cooldown : 다시 쓸 수 있을 때까지의 턴 수
// 나머지 값의 뜻은 characters.js 와 cast.js 의 설명과 같습니다. 여기 없는 값(이름, 역할, 그림 등)은 characters.js 를 그대로 씁니다.

const NO_FORMS = { moveForms: null, attackForms: null };

export const BEAT_KITS = {
  // ---------- 아군 ----------
  sweeper: {
    ...NO_FORMS, hp: 14, range: [1, 3], damage: 5, aim: 'line', attack: { name: '산탄', pierce: true, cost: 3 },
    move: { name: '증기 돌진', type: 'dash', range: 3, ram: 3, cost: 3, description: '한 방향으로 3번 전진한다. 적이 막으면 부딪힐 때마다 3 피해.' },
    skill: { name: '과열 포격', kind: 'blast', aim: 'area', range: [1, 4], power: 10, splash: 0.5, cooldown: 0, cost: 5, description: '정해 둔 칸에 10 피해, 주변 6칸의 적에게 절반 피해.' },
    second: { role: '청소부', name: '보일러 폭발', kind: 'blast', aim: 'area', range: [1, 4], power: 16, splash: 0.5, splashRadius: 2, cooldown: 0, cost: 8, description: '정해 둔 칸에 16 피해, 2칸 안의 적에게 절반 피해.' },
  },
  disruptor: {
    ...NO_FORMS, hp: 11, range: [1, 3], damage: 4, aim: 'unit', attack: { name: '섬광 폭탄', stun: true, splash: 0.5, cost: 4 },
    move: { name: '갈고리 도약', type: 'leap', range: 2, cost: 2, description: '다른 캐릭터를 뛰어넘어 2칸까지 이동한다.' },
    push: { name: '갈고리 걸기', aim: 'line', range: [1, 1], power: 1, friendly: true, cost: 2, description: '옆 칸의 캐릭터를 1칸 밀어낸다. 적은 1 피해를 받고 충전을 잃는다. 아군은 충전을 그대로 유지한다.' },
    skill: { name: '교란탄', kind: 'delay', aim: 'unit', range: [1, 4], power: 3, cooldown: 4, cost: 1, description: '충전 중인 적의 발동을 3턴 늦춘다. 같은 충전에는 한 번만 통한다.' },
  },
  mender: {
    ...NO_FORMS, hp: 20, range: [1, 1], damage: 6, aim: 'self', attack: { name: '렌치 회오리', cost: 3 },
    move: { name: '현장 출동', type: 'walk', range: 3, landHeal: 2, cost: 1, description: '턴마다 1칸씩 3칸까지 걷고, 도착하면 자신과 주변 아군을 2 수리한다.' },
    skill: { name: '정밀 수리', kind: 'heal', aim: 'unit', range: [0, 2], power: 7, cooldown: 0, cost: 4, description: '2칸 안의 아군 하나를 7 수리한다.' },
    second: { role: '수선인', name: '방열판', kind: 'heal', aim: 'unit', range: [0, 3], power: 0, shield: 6, cooldown: 6, cost: 1, description: '3칸 안의 아군 하나에게 5턴 동안 피해를 6 막는 보호막을 준다.' },
  },
  watcher: {
    ...NO_FORMS, hp: 10, range: [2, 5], damage: 4, aim: 'area', attack: { name: '전기 불꽃', cost: 3 },
    move: { name: '활공', type: 'leap', range: 3, cost: 3, description: '다른 캐릭터를 뛰어넘어 3칸까지 이동한다.' },
    skill: { name: '관측 렌즈', kind: 'watch', mode: 'reveal', aim: 'area', range: [0, 6], radius: 2, steady: true, cooldown: 0, cost: 1 },
    second: { role: '주시자', name: '전기 폭풍', kind: 'blast', aim: 'area', range: [2, 5], power: 9, splash: 0.7, cooldown: 0, cost: 6, description: '정해 둔 칸에 9 피해, 주변 6칸의 적에게 70% 피해.' },
  },

  // ---------- 적 ----------
  guard: {
    ...NO_FORMS, hp: 15, range: [1, 2], damage: 5, aim: 'line', attack: { name: '톱니 창', pierce: true, cost: 3 },
    move: { name: '태엽 돌격', type: 'dash', range: 2, ram: 2, cost: 3, description: '한 방향으로 2번 전진한다. 적이 막으면 부딪힐 때마다 2 피해.' },
    skill: { name: '방패 강타', kind: 'blast', aim: 'area', range: [1, 1], power: 9, splash: 0, cooldown: 0, cost: 5, description: '옆 칸 하나에 9 피해.' },
  },
  golem: {
    ...NO_FORMS, hp: 25, range: [1, 1], damage: 7, aim: 'self', attack: { name: '지면 강타', cost: 4 },
    move: { name: '육중한 돌진', type: 'dash', range: 2, ram: 3, cost: 4, description: '한 방향으로 2번 전진한다. 적이 막으면 부딪힐 때마다 3 피해.' },
    skill: { name: '증기 폭발', kind: 'blast', aim: 'area', range: [1, 3], power: 12, splash: 0.5, cooldown: 0, cost: 7, description: '정해 둔 칸에 12 피해, 주변 6칸의 적에게 절반 피해.' },
  },
  sniper: {
    ...NO_FORMS, hp: 8, range: [1, 6], damage: 7, aim: 'line', attack: { name: '고압탄', cost: 5 },
    move: { name: '재배치', type: 'leap', range: 2, cost: 3, description: '2칸까지 이동한다.' },
    skill: null,
  },
  hound: {
    ...NO_FORMS, hp: 8, range: [1, 3], damage: 4, aim: 'unit', attack: { name: '덮치기', lunge: true, cost: 3 },
    move: { name: '사냥 도약', type: 'leap', range: 3, cost: 2, description: '3칸까지 뛰어든다.' },
    skill: null,
  },
};
