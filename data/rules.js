// 전투·턴 규칙

export const RULES = {
  sides: {
    player: { name: '놋쇠 까마귀단', color: '#2f6fdb' },
    enemy: { name: '시계탑 경비대', color: '#d63a3a' },
  },
  humanSide: 'player',

  // 실제 피해는 이 값보다 작아지지 않음
  minDamage: 1,

  // 공격이나 기술 없이 이어서 이동할 때 더 드는 턴
  againMove: 2,
  // 기절과 보호막이 이어지는 턴 수
  stunTurns: 2,
  shieldTurns: 5,

  // 이만큼 이상 충전한 기술은 큰 기술로 보아 크게 연출
  heavyCost: 5,

  // 이 턴 수가 지나면 무승부
  maxTurns: 150,
};
