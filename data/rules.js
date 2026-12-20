// 전투·턴 규칙 — 밸런스 조정용 값들

export const RULES = {
  sides: {
    player: { name: '청색 왕국', color: '#2f6fdb' },
    enemy: { name: '적색 군단', color: '#d63a3a' },
  },
  firstSide: 'player',

  // 피해 = max(minDamage, 공격력 + 상성 보너스 - 방어력 - 지형 방어)
  minDamage: 1,
  // true 이면 체력이 깎인 유닛은 공격력도 비례해서 줄어듦
  damageScalesWithHp: true,

  // 공격받은 유닛이 살아 있고 사거리 안이면 반격
  counterAttack: true,
  // 반격 피해 배율 (1 = 일반 공격과 같음)
  counterMultiplier: 1,

  // 이 턴 수가 지나면 무승부 (0 = 제한 없음)
  maxTurns: 30,

  // 적 AI 행동 사이 대기 시간(ms)
  aiStepDelayMs: 450,
};
