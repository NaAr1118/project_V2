// 유닛 종류 정의 — 숫자를 바꾸고 새로고침하면 바로 반영됩니다.
//
// hp        : 최대 체력
// attack    : 공격력
// defense   : 방어력 (받는 피해에서 빼는 값)
// move      : 한 턴에 쓸 수 있는 이동력 (지형마다 소모량이 다름, data/terrain.js 참고)
// range     : [최소 사거리, 최대 사거리] (맨해튼 거리, 1 = 바로 옆 칸)
// bonusVs   : 특정 유닛을 공격할 때 추가 공격력  예) { cavalry: 3 }
// moveCostOverride : 이 유닛만 다르게 적용할 지형 이동 비용  예) { forest: 3 }
// symbol    : 지도에 표시될 글자

export const UNITS = {
  soldier: {
    name: '보병',
    symbol: '보',
    hp: 10,
    attack: 5,
    defense: 2,
    move: 3,
    range: [1, 1],
    description: '균형 잡힌 기본 병종.',
  },
  spear: {
    name: '창병',
    symbol: '창',
    hp: 10,
    attack: 4,
    defense: 3,
    move: 3,
    range: [1, 1],
    bonusVs: { cavalry: 4 },
    description: '기병에게 강하다.',
  },
  archer: {
    name: '궁수',
    symbol: '궁',
    hp: 8,
    attack: 5,
    defense: 1,
    move: 3,
    range: [2, 3],
    description: '2~3칸 떨어진 적을 공격. 붙으면 반격하지 못한다.',
  },
  cavalry: {
    name: '기병',
    symbol: '기',
    hp: 12,
    attack: 6,
    defense: 2,
    move: 5,
    range: [1, 1],
    moveCostOverride: { forest: 3, hill: 3 },
    description: '빠르지만 숲과 언덕에서 느려진다.',
  },
};
