// 스킬체크 전투의 규칙. 화면을 모르는 순수 함수만 둡니다.
//
// 공격 한 번 = 스킬체크 여러 개가 함께 떠 있고, 누를 순간은 하나씩 차례로 옴 → 그중 CHECKS.strikes 번까지 골라 누름 → 누를 때마다 그 부위를 때림
//   맞추면 그 부위의 피해, 범위를 벗어나 누르면 빗나감(한 번을 씀). 다 누르거나 체크가 모두 지나가면 끝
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
  const { ready, approach, window, apart } = CHECKS;
  const checks = [];
  for (const [i, part] of shuffled(random).entries()) {
    const before = checks.find((c) => c.part === part);
    const at = Math.ceil(Math.max(
      i ? checks[i - 1].until + between(apart, random()) + window : ready + approach,
      before ? before.until + 60 + approach : 0, // 같은 자리에 고리가 둘 뜨지 않게
    ));
    checks.push({ part, damage: PARTS[part].damage, window, from: at - approach, at, until: at + window });
  }
  return checks;
}

/** 부위마다 CHECKS.each 번씩 섞은 것. 같은 부위 사이에는 다른 부위가 둘 넘게 들어감 */
function shuffled(random) {
  const parts = Object.keys(PARTS).flatMap((p) => Array(CHECKS.each).fill(p));
  do {
    for (let i = parts.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [parts[i], parts[j]] = [parts[j], parts[i]];
    }
  } while (parts.some((p, i) => parts.slice(i + 1, i + 3).includes(p)));
  return parts;
}

const EARLY = 300; // 첫 판정보다 이만큼 넘게 앞서 누른 것은 실수로 보고 세지 않음

/**
 * time 에 눌렀을 때의 결과. 첫 판정이 아직 멀었거나 남은 체크가 없으면 null (누르지 않은 것으로 봄)
 * { index, part, hit, off } — 판정 범위가 가장 가까운 체크로 봄. off: 가장 좋은 순간과의 차이 ms (빨랐으면 음수)
 * used: 이미 맞춘 체크의 번호들 (Set). 한 체크는 한 번만 맞출 수 있음
 */
export function judge(checks, time, used = new Set()) {
  if (time < checks[0].at - checks[0].window - EARLY) return null;
  const far = (i) => Math.abs(time - checks[i].at) - checks[i].window;
  const [index] = checks.map((_, i) => i).filter((i) => !used.has(i)).sort((a, b) => far(a) - far(b));
  if (index == null) return null;
  return { index, part: checks[index].part, hit: far(index) <= 0, off: time - checks[index].at };
}

/** 한 번 누른 결과를 적용한다. 준 피해를 돌려줌 */
export function heroStrikes(battle, checks, result) {
  const damage = result.hit ? checks[result.index].damage : 0;
  battle.enemy = Math.max(0, battle.enemy - damage);
  battle.attacks.push({ turn: battle.turn, part: result.part, hit: result.hit, off: Math.round(result.off), damage });
  if (battle.enemy === 0) battle.winner = 'hero';
  return damage;
}

/** 적의 차례: 고를 것 없이 정해진 피해를 준다 */
export function enemyStrikes(battle) {
  battle.hero = Math.max(0, battle.hero - FIGHTERS.enemy.damage);
  if (battle.hero === 0) battle.winner = 'enemy';
  else battle.turn += 1;
}
