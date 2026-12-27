// 스킬체크 전투의 수치. 여기만 고치면 균형이 바뀝니다. (수치는 모두 Claude 제안)

/** 부위: damage 피해, window 판정 범위(가장 좋은 순간의 앞뒤 ms). 아픈 곳일수록 맞추기 어려움 */
export const PARTS = {
  leg: { name: '다리', damage: 8, window: 130 },
  arm: { name: '팔', damage: 11, window: 95 },
  body: { name: '몸통', damage: 14, window: 66 },
  head: { name: '머리', damage: 20, window: 38 },
};

/** 공격 한 번에 지나가는 스킬체크 */
export const CHECKS = {
  count: 5, // 부위마다 한 번씩 + 아무 부위나 한 번 더, 순서는 매번 다름
  ready: 520, // 다가가서 첫 고리가 나타날 때까지
  approach: [640, 960], // 고리가 줄어드는 시간. 공격마다, 체크마다 다름
  ease: [0.65, 1.5], // 판정 범위에 곱하는 값. 같은 부위도 쉬울 때와 어려울 때가 있음
  gap: 90, // 고리와 고리 사이
};

export const FIGHTERS = {
  hero: { name: '까마귀 검사', hp: 30 },
  enemy: { name: '태엽 문지기', hp: 60, damage: 6 },
};
