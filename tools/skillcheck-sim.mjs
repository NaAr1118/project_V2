// 스킬체크 전투의 모의 대전: 손이 정확한 정도(ms)와 고르는 방법에 따라 승률이 어떻게 달라지는지 봅니다.
// 사람의 승률이 아니라, 늘 같은 부위만 노리는 것이 정답이 되지 않는지 보는 비교용입니다.
// 사용법: node tools/skillcheck-sim.mjs [판수]
import { CHECKS, FIGHTERS, PARTS } from '../skillcheck/data.js';
import { enemyStrikes, heroStrikes, judge, makeChecks, newBattle } from '../skillcheck/rules.js';

const games = Number(process.argv[2] ?? 4000);
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
/** 표준편차가 sigma 인 손이 앞뒤 window 안에 들어올 확률 */
const erf = (x) => { const t = 1 / (1 + 0.3275911 * x); return 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); };
const chance = (window, sigma) => erf(window / sigma / Math.SQRT2);

const IDS = Object.keys(PARTS);
const EASES = [0, 1, 2, 3, 4, 5, 6].map((i) => CHECKS.ease[0] + (CHECKS.ease[1] - CHECKS.ease[0]) * ((i + 0.5) / 7));
/** 지나간 부위들(prefix) 다음에 나올 부위의 가짓수. 부위마다 한 번 + 하나 더라는 것을 아는 사람의 짐작 */
const NEXT = {};
(function spread(prefix) {
  if (prefix.length === CHECKS.count) return 1;
  let ways = 0;
  for (const id of IDS) {
    if (prefix.at(-1) === id) continue;
    const all = [...prefix, id];
    const missing = IDS.filter((x) => !all.includes(x)).length;
    if (missing > CHECKS.count - all.length || all.filter((x) => x === id).length > 2) continue;
    const n = spread(all);
    (NEXT[prefix] ??= {})[id] = n;
    ways += n;
  }
  return ways;
})([]);

/** 이길 확률이 가장 높게 고르는 방법. win(hp, turns): 적의 남은 체력과 남은 공격 수에 따른 승률 */
function solve(sigma) {
  const wins = {};
  const waits = {};
  const win = (hp, turns) => (hp <= 0 ? 1 : turns <= 0 ? 0 : wins[`${hp},${turns}`] ??= wait(hp, turns, []));
  const take = (hp, turns, id, window) => { const p = chance(window, sigma); return p * win(hp - PARTS[id].damage, turns - 1) + (1 - p) * win(hp, turns - 1); };
  const wait = (hp, turns, prefix) => (prefix.length === CHECKS.count ? win(hp, turns - 1) : waits[`${hp},${turns},${prefix}`] ??= (() => {
    let sum = 0; let n = 0;
    for (const [id, ways] of Object.entries(NEXT[prefix])) {
      const later = wait(hp, turns, [...prefix, id]);
      for (const e of EASES) sum += (ways / EASES.length) * Math.max(later, take(hp, turns, id, PARTS[id].window * e));
      n += ways;
    }
    return sum / n;
  })());
  return { take, wait };
}

const POLICIES = {
  ...Object.fromEntries(Object.entries(PARTS).map(([id, p]) => [`${p.name}만`, (cs) => cs.findIndex((c) => c.part === id)])),
  '맨 처음 것': () => 0,
  // 다음 고리가 무엇일지 모르고 하나씩 보며 고름 / 떠 있는 고리를 모두 견주어 고름. 사람은 이 사이
  '하나씩 보고': (cs, b, best) => {
    const turns = Math.ceil(b.hero / FIGHTERS.enemy.damage);
    const i = cs.findIndex((c, k) => best.take(b.enemy, turns, c.part, c.window) >= best.wait(b.enemy, turns, cs.slice(0, k + 1).map((x) => x.part)));
    return i < 0 ? cs.length - 1 : i;
  },
  '견주어 고름': (cs, b, best) => {
    const turns = Math.ceil(b.hero / FIGHTERS.enemy.damage);
    const values = cs.map((c) => best.take(b.enemy, turns, c.part, c.window));
    return values.indexOf(Math.max(...values));
  },
};

for (const sigma of [25, 40, 60, 80]) {
  const best = solve(sigma);
  console.log(`\n손의 오차 ${sigma}ms`);
  for (const [name, pick] of Object.entries(POLICIES)) {
    let wins = 0; let turns = 0; const used = {};
    for (let g = 0; g < games; g++) {
      const b = newBattle();
      while (!b.winner) {
        const cs = makeChecks();
        const c = cs[pick(cs, b, best)];
        used[c.part] = (used[c.part] ?? 0) + 1;
        heroStrikes(b, cs, judge(cs, c.at + gauss() * sigma));
        if (!b.winner) enemyStrikes(b);
      }
      wins += b.winner === 'hero'; turns += b.turn;
    }
    const total = Object.values(used).reduce((a, x) => a + x, 0);
    console.log(`  ${name.padEnd(7, '　')} 승률 ${String(Math.round(wins / games * 100)).padStart(3)}%  평균 ${(turns / games).toFixed(1)}턴  ${/보고|견주/.test(name) ? Object.entries(PARTS).map(([id, p]) => `${p.name} ${Math.round((used[id] ?? 0) / total * 100)}%`).join(' · ') : ''}`);
  }
}
