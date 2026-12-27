// 스킬체크 전투의 규칙. 화면을 모르는 순수 함수만 둡니다.
//
// 공격 한 번 = 스킬체크 여러 개가 함께 떠 있고, 누를 순간은 하나씩 차례로 옴 → 그중 하나에 맞춰 한 번 누름 → 그 부위를 때림
//   맞추면 그 부위의 피해, 범위를 벗어나 누르거나 끝까지 누르지 않으면 빗나감
// 판정은 누른 시각만으로 합니다. 화면을 몇 번 그렸는지(주사율, 끊김)는 결과에 영향을 주지 않습니다.

import { CHECKS, FIGHTERS, PARTS } from './data.js';

export const newBattle = () => ({ turn: 1, hero: FIGHTERS.hero.hp, enemy: FIGHTERS.enemy.hp, winner: null, attacks: [] });

const between = ([a, b], r) => a + (b - a) * r;

/**
 * 공격 한 번의 스킬체크들을 누를 순간이 빠른 순서로. 시간은 공격을 시작한 때부터의 ms
 * [{ part, damage, window, from: 고리가 나타남, at: 가장 좋은 순간, until: 판정이 끝남 }]
 * 떠 있는 시간(from ~ until)은 서로 겹치지만, 판정(at ± window)은 CHECKS.apart 넘게 떨어져 있다.
 */
export function makeChecks(random = Math.random) {
  const checks = [];
  for (const [i, part] of shuffled(random).entries()) {
    const window = Math.round(PARTS[part].window * between(CHECKS.ease, random()));
    const before = checks.find((c) => c.part === part);
    const free = before ? before.until + 60 : CHECKS.ready + i * 70; // 같은 자리에 고리가 둘 뜨지 않게
    let at = i ? checks[i - 1].until + between(CHECKS.apart, random()) + window : CHECKS.ready + between(CHECKS.first, random());
    if (before) at = Math.max(at, free + CHECKS.again);
    at = Math.ceil(at);
    // 나중에 올 고리가 먼저 나타나 순서가 바뀌어 보이지 않게
    const from = Math.round(Math.max(free, at - between(CHECKS.approach, random()), checks[i - 1]?.from ?? 0));
    checks.push({ part, damage: PARTS[part].damage, window, from, at, until: at + window });
  }
  return checks;
}

/** 네 부위 한 번씩과 아무 부위나 한 번 더. 같은 부위가 잇달아 오지는 않음 */
function shuffled(random) {
  const all = Object.keys(PARTS);
  const parts = [...all];
  while (parts.length < CHECKS.count) parts.push(all[Math.floor(random() * all.length)]);
  do {
    for (let i = parts.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [parts[i], parts[j]] = [parts[j], parts[i]];
    }
  } while (parts.some((p, i) => p === parts[i + 1]));
  return parts;
}

const EARLY = 300; // 첫 판정보다 이만큼 넘게 앞서 누른 것은 실수로 보고 세지 않음

/**
 * time 에 눌렀을 때의 결과. 첫 판정이 아직 멀었으면 null (누르지 않은 것으로 봄)
 * { index, part, hit, off } — 판정 범위가 가장 가까운 체크로 봄. off: 가장 좋은 순간과의 차이 ms (빨랐으면 음수)
 */
export function judge(checks, time) {
  if (time < checks[0].at - checks[0].window - EARLY) return null;
  const far = (c) => Math.abs(time - c.at) - c.window;
  const index = checks.reduce((best, c, i) => (far(c) < far(checks[best]) ? i : best), 0);
  const c = checks[index];
  return { index, part: c.part, hit: far(c) <= 0, off: time - c.at };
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
