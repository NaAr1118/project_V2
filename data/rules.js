// 전투·턴 규칙

export const RULES = {
  sides: {
    player: { name: '놋쇠 까마귀단', color: '#2f6fdb' },
    enemy: { name: '시계탑 경비대', color: '#d63a3a' },
  },
  humanSide: 'player',

  // 모든 캐릭터의 이동 범위 (타일 수). 1 = 인접한 칸으로만 이동
  moveRange: 1,

  // 피해 = max(minDamage, 공격자 damage - 대상 defense)
  minDamage: 1,
  // 공격한 칸에 아군이 있어도 피해를 줄지
  friendlyFire: false,

  // 이 턴 수가 지나면 무승부 (0 = 제한 없음)
  maxTurns: 30,

  // 전투 단계에서 속도 한 단계씩 넘어가는 시간(ms)
  tickDelayMs: 700,
};
