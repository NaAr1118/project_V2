// 캐릭터 정의 — 숫자를 바꾸면 바로 반영됩니다. (게임 화면의 "캐릭터 설정"에서도 바꿔 볼 수 있음)
//
// 매 턴 캐릭터는 [이동] 또는 [공격] 중 하나를 고릅니다.
//
// hp       : 최대 체력
// speed    : 속도. 클수록 먼저 행동. 행동 시기는 1 ~ speed 사이에서 고를 수 있음
// move     : 이동력 (지형마다 소모량이 다름, data/terrain.js 참고)
// range    : 공격 사거리 [최소, 최대] (헥스 칸 수, 1 = 바로 옆 칸)
// damage   : 공격 피해량
// defense  : 받는 피해에서 빼는 값 (없으면 0)
// symbol   : 맵에 표시될 글자

export const CHARACTERS = {
  knight: {
    name: '기사', symbol: '기',
    hp: 14, speed: 3, move: 2, range: [1, 1], damage: 5, defense: 2,
    description: '느리지만 단단하다.',
  },
  swordsman: {
    name: '검사', symbol: '검',
    hp: 11, speed: 5, move: 3, range: [1, 1], damage: 6, defense: 1,
    description: '빠르고 강한 근접 공격.',
  },
  archer: {
    name: '궁수', symbol: '궁',
    hp: 8, speed: 4, move: 2, range: [2, 3], damage: 4, defense: 0,
    description: '떨어진 칸을 공격하는 원거리형.',
  },
  scout: {
    name: '척후병', symbol: '척',
    hp: 8, speed: 7, move: 4, range: [1, 1], damage: 3, defense: 0,
    description: '가장 빠르게 먼저 움직인다.',
  },
  mage: {
    name: '마법사', symbol: '마',
    hp: 7, speed: 2, move: 2, range: [1, 3], damage: 8, defense: 0,
    description: '느리지만 피해가 크다.',
  },
};
