// 스킬체크 전투의 수치. 여기만 고치면 균형이 바뀝니다. (수치는 모두 Claude 제안)

/** 부위: damage 피해, color 고리의 색 */
export const PARTS = {
  leg: { name: '다리', color: '#6fc3ff', damage: 8 },
  arm: { name: '팔', color: '#7ee08a', damage: 11 },
  body: { name: '몸통', color: '#ffb02e', damage: 14 },
  head: { name: '머리', color: '#ff6f8e', damage: 20 },
};

/** 공격 한 번에 나오는 스킬체크. 모두 똑같고 부위와 오는 순간만 다름 */
export const CHECKS = {
  strikes: 3, // 공격 한 번에 누를 수 있는 횟수. 빗나가도 한 번으로 셈
  each: 2, // 부위마다 나오는 횟수. 순서는 매번 다름
  ready: 520, // 다가가서 첫 고리가 나타날 때까지
  approach: 1200, // 고리가 나타나서 누를 순간까지. 이 동안 다른 고리와 함께 보임
  window: 75, // 판정 범위: 가장 좋은 순간의 앞뒤 ms
  apart: [220, 360], // 한 고리의 판정이 끝나고 다음 고리의 판정이 시작될 때까지. 고리는 겹쳐 떠도 판정은 겹치지 않음
};

export const FIGHTERS = {
  hero: { name: '까마귀 사수', hp: 30 },
  enemy: { name: '태엽 문지기', hp: 180, damage: 6 },
};
