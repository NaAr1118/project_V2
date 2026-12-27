// 스킬체크 전투의 모의 대전: 손이 정확한 정도(ms)와 고르는 방법에 따라 승률이 어떻게 달라지는지 봅니다.
// 사람의 승률이 아니라, 고르는 방법끼리 견주고 적의 체력을 맞추는 데 씁니다.
// 사용법: node tools/skillcheck-sim.mjs [판수]
import { CHECKS, PARTS } from '../skillcheck/data.js';
import { enemyStrikes, heroStrikes, judge, makeChecks, newBattle } from '../skillcheck/rules.js';

const games = Number(process.argv[2] ?? 4000);
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());

/** 방법: 체크들을 받아 누를 것을 돌려줌 (CHECKS.strikes 개까지) */
const best = (cs) => [...cs].sort((a, b) => b.damage - a.damage).slice(0, CHECKS.strikes).sort((a, b) => a.at - b.at);
const POLICIES = {
  ...Object.fromEntries(Object.entries(PARTS).map(([id, p]) => [`${p.name}만`, (cs) => cs.filter((c) => c.part === id)])),
  '오는 대로': (cs) => cs.slice(0, CHECKS.strikes),
  '아무거나': (cs) => cs.map((c) => [Math.random(), c]).sort((a, b) => a[0] - b[0]).slice(0, CHECKS.strikes).map(([, c]) => c).sort((a, b) => a.at - b.at),
  '아픈 순서': best, // 체크가 모두 똑같으므로 이보다 나은 방법은 없음
};

for (const sigma of [25, 40, 60, 80]) {
  console.log(`\n손의 오차 ${sigma}ms`);
  for (const [name, pick] of Object.entries(POLICIES)) {
    let wins = 0; let turns = 0;
    for (let g = 0; g < games; g++) {
      const b = newBattle();
      while (!b.winner) {
        const cs = makeChecks();
        const used = new Set();
        for (const c of pick(cs)) {
          const r = judge(cs, c.at + gauss() * sigma, used);
          if (!r) continue;
          heroStrikes(b, cs, r);
          if (r.hit) used.add(r.index);
          if (b.winner) break;
        }
        if (!b.winner) enemyStrikes(b);
      }
      wins += b.winner === 'hero'; turns += b.turn;
    }
    console.log(`  ${name.padEnd(6, '　')} 승률 ${String(Math.round(wins / games * 100)).padStart(3)}%  평균 ${(turns / games).toFixed(1)}턴`);
  }
}
