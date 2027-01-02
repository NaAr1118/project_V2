// 보스: 시계탑 거신. 부위마다 캐릭터 하나이고, 쓰는 법은 data/characters.js 와 같습니다. 몸 전체의 규칙은 src/rules/body.js
//
// body : 이 부위가 붙은 보스의 이름 (같은 이름끼리 한 몸)   part : 부위의 짧은 이름
// core : 이 부위가 부서지면 보스가 쓰러짐                     move 가 null 이면 스스로 움직이지 못함
// 부위를 나누는 기준은 '독립적인 행동을 수행할 만한가' (사용자 지정). 새 부위에는 혼자 하는 행동을 꼭 넣을 것
// 거리는 차지한 칸 가운데 가장 가까운 칸부터, 방향 지정의 길은 부위의 가운데 칸부터 잼 (자기 몸은 지나감)

const BODY = '시계탑 거신';

export const BOSS = {
  bossRight: {
    name: '거신의 오른팔', role: '철퇴', part: '오른팔', body: BODY, symbol: '오', hp: 18,
    weapon: '증기 철퇴', strike: 'punch',
    move: null,
    attack: { name: '내려찍기', aim: 'area', range: [1, 3], damage: 6, splash: 0.5, cost: 4 },
    skill: { name: '대지 분쇄', kind: 'blast', aim: 'area', range: [1, 3], power: 12, splash: 0.5, cooldown: 6, cost: 7, description: '정해 둔 칸에 12 피해, 주변 6칸의 적에게 절반 피해.' },
    description: '가까운 곳을 내려찍는 팔. 부수면 거신의 앞이 안전해진다.',
  },
  bossLeft: {
    name: '거신의 왼팔', role: '대포', part: '왼팔', body: BODY, symbol: '왼', hp: 16,
    weapon: '팔에 달린 대포', strike: 'shell',
    move: null,
    attack: { name: '포격', aim: 'area', range: [3, 9], damage: 5, splash: 0.5, cost: 5 },
    skill: { name: '관통 포격', kind: 'shot', aim: 'line', range: [1, 10], power: 9, pierce: true, cooldown: 6, cost: 6, description: '한 방향의 모두에게 9 피해.' },
    description: '멀리 쏘는 팔. 포격은 2칸 안으로 붙으면 맞지 않는다.',
  },
  bossLegs: {
    name: '거신의 다리', role: '다리', part: '다리', body: BODY, symbol: '다', hp: 18,
    weapon: '무쇠 발', strike: 'punch',
    move: { name: '거신의 걸음', type: 'dash', range: 2, ram: 3, cost: 4, description: '몸 전체가 한 방향으로 2번 전진한다. 막는 적은 부딪힐 때마다 3 피해.' },
    attack: { name: '발 구르기', aim: 'self', range: [1, 1], damage: 5, cost: 4 },
    skill: null,
    description: '몸을 옮기고 발밑을 밟는 다리. 부수면 거신이 움직이지 못하고, 몸통으로 가는 길이 열린다.',
  },
  bossTorso: {
    name: '거신의 몸통', role: '동력로', part: '몸통', body: BODY, core: true, symbol: '몸', hp: 32,
    weapon: '가슴의 동력로', strike: 'spark',
    move: null,
    attack: { name: '증기 방출', aim: 'self', range: [1, 1], damage: 4, cost: 3 },
    skill: { name: '동력로 폭주', kind: 'blast', aim: 'area', range: [1, 9], power: 12, splash: 0.5, splashRadius: 2, cooldown: 4, cost: 9, description: '정해 둔 칸에 12 피해, 2칸 안의 적에게 절반 피해.' },
    description: '거신을 움직이는 동력로. 부수면 거신이 쓰러진다.',
  },
};
