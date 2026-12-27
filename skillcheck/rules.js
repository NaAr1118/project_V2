// 스킬체크 전투의 규칙. 화면을 모르는 순수 함수만 둡니다.
//
// 공격 한 번 = 스킬체크 여러 개가 차례로 지나감 → 그중 하나에 맞춰 한 번 누름 → 그 부위를 때림
//   맞추면 그 부위의 피해, 범위를 벗어나 누르거나 끝까지 누르지 않으면 빗나감
// 판정은 누른 시각만으로 합니다. 화면을 몇 번 그렸는지(주사율, 끊김)는 결과에 영향을 주지 않습니다.

import { CHECKS, FIGHTERS, PARTS } from './data.js';

export const newBattle = () => ({ turn: 1, hero: FIGHTERS.hero.hp, enemy: FIGHTERS.enemy.hp, winner: null, attacks: [] });

const between = ([a, b], r) => a + (b - a) * r;

/**
 * 공격 한 번의 스킬체크들. 시간은 공격을 시작한 때부터의 ms
 * [{ part, damage, window, from: 고리가 나타남, at: 가장 좋은 순간, until: 판정이 끝남 }]
 */
export function makeChecks(random = Math.random) {
  const all = Object.keys(PARTS);
  const parts = [...all];
  while (parts.length < CHECKS.count) parts.push(all[Math.floor(random() * all.length)]);
  for (let i = parts.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [parts[i], parts[j]] = [parts[j], parts[i]];
  }
  let t = CHECKS.ready;
  return parts.map((part) => {
    const window = Math.round(PARTS[part].window * between(CHECKS.ease, random()));
    const at = t + Math.round(between(CHECKS.approach, random()));
    const check = { part, damage: PARTS[part].damage, window, from: t, at, until: at + window };
    t = check.until + CHECKS.gap;
    return check;
  });
}

/**
 * time 에 눌렀을 때의 결과. 첫 고리가 나타나기 전이면 null (누르지 않은 것으로 봄)
 * { index, part, hit, off } — off: 가장 좋은 순간과의 차이 ms (빨랐으면 음수)
 */
export function judge(checks, time) {
  const index = checks.findLastIndex((c) => time >= c.from);
  if (index < 0) return null;
  const c = checks[index];
  const off = time - c.at;
  return { index, part: c.part, hit: Math.abs(off) <= c.window, off };
}

/** 공격 결과를 적용한다. result 가 null 이면 끝까지 누르지 않은 것. 준 피해를 돌려줌 */
export function heroStrikes(battle, checks, result) {
  const damage = result?.hit ? checks[result.index].damage : 0;
  battle.enemy = Math.max(0, battle.enemy - damage);
  battle.attacks.push({ part: result?.part ?? null, hit: !!result?.hit, off: result ? Math.round(result.off) : null, damage });
  if (battle.enemy === 0) battle.winner = 'hero';
  return damage;
}

/** 적의 차례: 고를 것 없이 정해진 피해를 준다 */
export function enemyStrikes(battle) {
  battle.hero = Math.max(0, battle.hero - FIGHTERS.enemy.damage);
  if (battle.hero === 0) battle.winner = 'enemy';
  else battle.turn += 1;
}
