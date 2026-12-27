// 충전 전투(turnMode 'cast')의 캐릭터 기술. data/characters.js 의 값 위에 덮어씁니다. (수치와 새 기술은 Claude 제안)
//
// 이 구조에서는 행동을 정한 턴에 충전하고, 다음 턴에 정해 둔 칸·방향·대상으로 발동합니다 (src/rules/cast.js).
//   instant  : true 면 충전 없이 그 턴에 바로 함
//   friendly : (push) true 면 아군도 밀 수 있음. 밀린 아군은 충전을 잃지 않음
//   move     : 이동의 정의 { name, type, range, ... } — 값의 뜻은 characters.js 의 moveForms 와 같음
//   attack   : 공격에 더하는 값 { name, splash, stun, knock, expose, pierce }
//   moveForms, attackForms, skill.forms : 한 턴 더 충전했을 때의 기술 [1개]. 노리는 곳은 이미 정해졌으므로 aim 과 range 는 바꾸지 않음
// 여기 없는 값(이름, 역할, 그림 등)은 characters.js 를 그대로 씁니다.

export const CAST_KITS = {
  // ---------- 아군 ----------
  sweeper: {
    hp: 12, range: [1, 3], damage: 8, aim: 'line', attack: { name: '관통 산탄', pierce: true },
    move: { name: '증기 돌진', type: 'dash', range: 4, ram: 4, description: '한 방향으로 4번 전진한다. 적이 막으면 부딪힐 때마다 4 피해.' },
    moveForms: [{ name: '보일러 돌파', ram: 7, description: '부딪힐 때마다 7 피해.' }],
    attackForms: [{ name: '폭풍 산탄', plus: 5, knock: true, description: '길 위의 적을 더 세게 때리고 1칸 밀어낸다.' }],
    skill: {
      name: '과열 포격', kind: 'blast', aim: 'area', range: [1, 4], power: 9, splash: 0.5, cooldown: 0,
      description: '정해 둔 칸에 9 피해, 주변 6칸의 적에게 절반 피해.',
      forms: [{ name: '보일러 폭발', plus: 5, splashRadius: 2, description: '14 피해로 세지고 폭발이 2칸까지 퍼진다.' }],
    },
  },
  disruptor: {
    hp: 10, range: [1, 3], damage: 4, aim: 'area', attack: { name: '섬광 폭탄', stun: true, splash: 0.5 },
    move: { name: '갈고리 도약', type: 'leap', range: 2, instant: true, description: '다른 캐릭터를 뛰어넘어 2칸까지 바로 이동한다.' },
    moveForms: null,
    attackForms: [{ name: '대형 섬광탄', plus: 3, knock: true, description: '더 세게 때리고, 맞은 적을 밀어낸다.' }],
    push: { name: '갈고리 걸기', aim: 'line', range: [1, 1], power: 1, instant: true, friendly: true, description: '옆 칸의 캐릭터를 1칸 밀어낸다. 적은 충전을 잃고, 아군은 충전을 그대로 유지한다.' },
    skill: { name: '교란탄', kind: 'delay', aim: 'unit', range: [1, 3], power: 4, cooldown: 1, instant: true, description: '아직 행동하지 않은 적의 시기를 4 늦춘다. 1보다 아래로 밀리면 이번 턴에 발동하지 못한다.' },
  },
  mender: {
    range: [1, 1], damage: 6, aim: 'self', attack: { name: '렌치 회오리' },
    move: { name: '현장 출동', type: 'walk', range: 3, landHeal: 3, description: '시기마다 1칸씩 3칸까지 걷고, 도착하면 자신과 주변 아군을 3 수리한다.' },
    moveForms: null,
    attackForms: [{ name: '강철 회오리', plus: 4, knock: true, description: '더 세게 때리고 1칸 밀어낸다.' }],
    skill: {
      name: '정밀 수리', kind: 'heal', aim: 'unit', range: [0, 2], power: 8, cooldown: 0, description: '2칸 안의 아군 하나를 8 수리한다.',
      forms: [{ name: '광역 정비', plus: 2, splashRadius: 1, description: '대상과 그 주변의 아군을 모두 10 수리한다.' }],
    },
    second: { role: '수선인', name: '방열판', kind: 'heal', aim: 'unit', range: [0, 2], power: 0, shield: 6, cooldown: 1, instant: true, description: '2칸 안의 아군 하나에게 다음 턴 끝까지 피해를 6 막는 보호막을 바로 준다.' },
  },
  watcher: {
    hp: 9, range: [2, 5], damage: 6, aim: 'area', attack: { name: '전기 폭풍', splash: 0.5, expose: true },
    move: { name: '활공', type: 'leap', range: 4, description: '다른 캐릭터를 뛰어넘어 4칸까지 이동한다.' },
    moveForms: null,
    attackForms: [{ name: '대형 전기 폭풍', plus: 4, description: '더 세게 때린다.' }],
    skill: { name: '관측 렌즈', kind: 'watch', mode: 'reveal', aim: 'area', range: [0, 5], radius: 2, steady: true, cooldown: 0, instant: true },
    second: null,
  },
  riveter: {
    range: [1, 5], damage: 8, aim: 'line', attack: { name: '연발 리벳' },
    move: { name: '반동 도약', type: 'leap', range: 4, description: '다른 캐릭터를 뛰어넘어 4칸까지 이동한다.' },
    moveForms: null,
    attackForms: [{ name: '말뚝 리벳', plus: 4, pierce: true, description: '더 세지고 길 위의 모두를 뚫는다.' }],
    skill: {
      name: '리벳 세례', kind: 'blast', aim: 'area', range: [1, 4], power: 6, splash: 0.5, cooldown: 0, description: '정해 둔 칸에 6 피해, 주변 6칸의 적에게 절반 피해.',
      forms: [{ name: '리벳 폭풍', plus: 4, splashRadius: 2, description: '10 피해로 세지고 2칸까지 쏟아진다.' }],
    },
    second: { role: '수선인', name: '응급 용접', kind: 'heal', aim: 'unit', range: [0, 2], power: 5, cooldown: 0, description: '2칸 안의 아군 하나를 5 수리한다.' },
  },
  breaker: {
    range: [1, 1], damage: 8, aim: 'unit', attack: { name: '태엽 부수기', stun: true },
    move: { name: '지붕 타기', type: 'leap', range: 2, instant: true, description: '다른 캐릭터를 뛰어넘어 2칸까지 바로 이동한다.' },
    moveForms: null,
    attackForms: [{ name: '완전 분해', plus: 6, description: '훨씬 세게 때린다.' }],
    skill: { name: '지렛대 밀치기', kind: 'push', aim: 'line', range: [1, 1], power: 2, cooldown: 0, instant: true, friendly: true, description: '옆 칸의 캐릭터를 1칸 밀어낸다. 적은 2 피해를 받고 충전을 잃는다. 아군은 충전을 그대로 유지한다.' },
    second: {
      role: '청소부', name: '화약통', kind: 'blast', aim: 'area', range: [1, 3], power: 7, splash: 0.5, cooldown: 0, description: '정해 둔 칸에 7 피해, 주변 6칸의 적에게 절반 피해.',
      forms: [{ name: '화약 더미', plus: 4, description: '11 피해로 세진다.' }],
    },
  },
  medic: {
    hp: 11,
    move: { name: '긴급 투입', type: 'leap', range: 4, landHeal: 4, description: '다른 캐릭터를 뛰어넘어 4칸까지 이동하고, 도착하면 자신과 주변 아군을 4 수리한다.' },
    moveForms: null,
    skill: {
      name: '원격 대정비', kind: 'heal', aim: 'unit', range: [0, 4], power: 8, splashRadius: 1, cooldown: 0, description: '4칸 안의 아군과 그 주변 6칸의 아군을 모두 8 수리한다.',
      forms: [{ name: '전장 대정비', plus: 2, splashRadius: 2, shield: 4, description: '2칸까지 넓어지고 10 수리와 함께 보호막 4를 준다.' }],
    },
    second: { role: '수선인', name: '증기 방벽', kind: 'heal', aim: 'unit', range: [0, 4], power: 0, shield: 7, cooldown: 1, instant: true, description: '4칸 안의 아군 하나에게 다음 턴 끝까지 피해를 7 막는 보호막을 바로 준다.' },
  },
  oracle: {
    move: { name: '기구 활공', type: 'leap', range: 4, description: '다른 캐릭터를 뛰어넘어 4칸까지 이동한다.' },
    moveForms: null,
    skill: { name: '대형 렌즈', kind: 'watch', mode: 'reveal', aim: 'area', range: [0, 6], radius: 3, steady: true, cooldown: 0, instant: true },
    second: {
      role: '주시자', name: '약점 조명', kind: 'mark', aim: 'area', range: [1, 6], splashRadius: 1, cooldown: 0, description: '정해 둔 칸과 주변 6칸의 적을 그 턴 동안 노출시켜 받는 피해를 2 늘린다. 더 늦은 시기의 공격부터 적용된다.',
      forms: [{ name: '전장 조명', splashRadius: 2, description: '2칸까지 넓어진다.' }],
    },
  },

  // ---------- 적: 모든 행동이 충전형 ----------
  guard: {
    range: [1, 2], damage: 6, aim: 'line', attack: { name: '톱니 창', pierce: true },
    move: { name: '태엽 돌격', type: 'dash', range: 3, ram: 3, description: '한 방향으로 3번 전진한다. 적이 막으면 부딪힐 때마다 3 피해.' },
    moveForms: null, attackForms: null, skill: null,
  },
  golem: {
    range: [1, 1], damage: 7, aim: 'self', attack: { name: '지면 강타' },
    move: { name: '육중한 돌진', type: 'dash', range: 3, ram: 4, description: '한 방향으로 3번 전진한다. 적이 막으면 부딪힐 때마다 4 피해.' },
    moveForms: null, attackForms: null,
    skill: { name: '증기 폭발', kind: 'blast', aim: 'area', range: [1, 3], power: 9, splash: 0.5, cooldown: 0, description: '정해 둔 칸에 9 피해, 주변 6칸의 적에게 절반 피해.' },
  },
  sniper: {
    range: [1, 6], damage: 7, aim: 'line', attack: { name: '고압탄' },
    move: { name: '재배치', type: 'leap', range: 3, description: '3칸까지 이동한다.' },
    moveForms: null, attackForms: null, skill: null,
  },
  hound: {
    range: [1, 3], damage: 5, aim: 'area', attack: { name: '덮치기', lunge: true },
    move: { name: '사냥 도약', type: 'leap', range: 4, description: '4칸까지 뛰어든다.' },
    moveForms: null, attackForms: null, skill: null,
  },
  colossus: {
    hp: 26, range: [1, 1], damage: 6, aim: 'self', pierce: false, attack: { name: '대지 강타', knock: true },
    move: { name: '거상 돌진', type: 'dash', range: 3, ram: 5, description: '한 방향으로 3번 전진한다. 적이 막으면 부딪힐 때마다 5 피해.' },
    moveForms: null, attackForms: null,
    skill: { name: '증기 대분출', kind: 'blast', aim: 'area', range: [1, 4], power: 9, splash: 0.5, cooldown: 0, description: '정해 둔 칸에 9 피해, 주변 6칸의 적에게 절반 피해.' },
  },
  duelist: {
    hp: 18, range: [1, 3], damage: 5, aim: 'area', lunge: true, attack: { name: '정각 베기', splash: 0.5 },
    move: { name: '분침 걸음', type: 'leap', range: 4, description: '다른 캐릭터를 뛰어넘어 4칸까지 이동한다.' },
    moveForms: null, attackForms: null, skill: null,
  },
};
