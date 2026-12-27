// 자동 대전: 균형을 볼 때 씀. node tools/simulate.mjs [맵 id] [판 수] [단순|보통|숙련] [쓰지 않을 역할군]
//   단순: 아군도 적과 같은 AI (이동·공격·수리만)
//   숙련: 적이 할 행동을 어림짐작하고(자주 틀림), 이번 턴의 결과가 가장 좋아지도록 아군의 행동을 하나씩 고쳐 가며 정함 (한 턴 앞만 봄)
//   보통: 숙련과 같지만 떠올리는 행동이 절반뿐이고 판단도 자주 틀림
// 사람은 이 사이 어딘가이므로, 승률의 크기보다 서로의 차이와 역할군을 뺐을 때·수치를 바꿨을 때의 변화를 볼 것
import { GAME_DATA } from '../data/index.js';
import { hexDistance, hexNeighbors } from '../src/hex.js';
import {
  aliveUnits, attackableTiles, attackAim, canChargeUp, clearPlan, createGame, hasAttack, inBounds, moveOf, moveTiles, planAttack, planCharge, planMove,
  planSide, planSkill, runNextTick, skillAim, skillOf, skillReady, skillTiles, spreadOf, startBattle, stats, unitAt, unitById,
} from '../src/rules/index.js';
import { buildScene } from '../src/stage/scene.js';

let seed = 1;
const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const shuffled = (list) => list.map((v) => [random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

/** 한 캐릭터가 할 만한 행동들: (g) => 계획을 넣는 함수 */
function choices(g, u, ban) {
  const foes = aliveUnits(g).filter((f) => f.side !== u.side);
  const out = [(s, v) => clearPlan(s, v)];
  const ahead = moveOf(g, u).type === 'dash' ? moveTiles(g, u).filter((c) => hexDistance(u, c) === 1) : moveTiles(g, u).filter((c) => !unitAt(g, c.x, c.y));
  for (const c of ahead) out.push((s, v) => planMove(s, v, c.x, c.y));
  if (canChargeUp(g, u)) out.push((s, v) => planCharge(s, v));
  /** 방향은 옆 칸으로만, 범위는 적이 걸리는 칸만 */
  const spots = (tiles, aim, def) => (aim === 'line' ? tiles.filter((c) => hexDistance(u, c) === 1)
    : aim === 'area' ? tiles.filter((c) => foes.some((f) => hexDistance(f, c) <= Math.min(1, def.radius ?? spreadOf(def)))) : tiles);
  if (hasAttack(g, u)) for (const c of spots(attackableTiles(g, u), attackAim(g, u), { splash: 1 })) out.push((s, v) => planAttack(s, v, c.x, c.y));
  for (const id of [null, 'second', 'push']) {
    const def = skillOf(g, u, id);
    if (!def || !skillReady(g, u, id) || ban.includes(def.role ?? stats(g, u).role)) continue;
    for (const c of spots(skillTiles(g, u, id), skillAim(g, def), def)) out.push((s, v) => planSkill(s, v, c.x, c.y, { skill: id }));
  }
  return out;
}

const copy = (g) => { const { data, log, ...rest } = g; return { ...structuredClone(rest), data, log: [] }; };

/** 이번 턴을 끝까지 돌려 본 결과의 점수 */
function outcome(g, side) {
  const s = copy(g);
  startBattle(s);
  while (s.phase === 'execute') runNextTick(s);
  const all = aliveUnits(s);
  const foes = all.filter((u) => u.side !== side);
  let score = foes.length ? 0 : 200;
  for (const u of all) {
    const c = stats(s, u);
    const worth = u.hp + 7 + (c.elite ? 8 : 0) + (u.stage ?? 0) * (c.elite ? 4 : 1.5) + (u.shield?.amount ?? 0) * 0.3;
    if (u.side !== side) { score -= worth; continue; }
    const far = Math.min(...foes.map((f) => hexDistance(f, u)));
    score += worth - (foes.length ? Math.abs(far - (c.noAttack ? 3 : c.range[1])) * 0.5 : 0);
  }
  for (const z of s.zones) if (z.side === side) score += foes.filter((f) => hexDistance(f, z) <= z.radius).length * 0.8;
  return score;
}

/** 적의 행동을 어림짐작한다: 누가 약한지, 이번 턴에 충전할지를 조금씩 틀리게 봄 */
function guessFoes(g, side) {
  const s = copy(g);
  if (random() < 0.5) s.turn += 1;
  for (const u of s.units) if (u.side === side && u.hp > 0) u.hp = Math.max(1, u.hp + Math.round((random() - 0.5) * 10));
  planSide(s, side === 'player' ? 'enemy' : 'player');
  for (const u of aliveUnits(g)) if (u.side !== side) g.plans[u.id] = s.plans[u.id];
}

/** share: 행동을 떠올릴 확률, blur: 점수를 잘못 보는 정도, passes: 다시 살펴보는 횟수 */
function planWell(g, side, ban, { share, blur, passes }) {
  guessFoes(g, side);
  let best = outcome(g, side);
  for (let pass = 0; pass < passes; pass++) {
    for (const u of shuffled(aliveUnits(g).filter((v) => v.side === side))) {
      let plan = g.plans[u.id];
      for (const choose of choices(g, u, ban)) {
        g.plans[u.id] = structuredClone(plan);
        if (random() > share || !choose(g, u)) continue;
        const score = outcome(g, side) + random() * blur;
        if (score > best) { best = score; plan = g.plans[u.id]; }
      }
      g.plans[u.id] = plan;
    }
  }
}

function play(mapId, plan) {
  const g = createGame(GAME_DATA, mapId);
  // 판마다 조금 다르게: 아군 몇 명을 빈 옆 칸으로 옮겨 시작
  for (const u of g.units.filter((v) => v.side === 'player')) {
    const free = hexNeighbors(u.x, u.y).filter((c) => inBounds(g, c.x, c.y) && c.x < 6 && !unitAt(g, c.x, c.y));
    if (random() < 0.5 && free.length) Object.assign(u, free[Math.floor(random() * free.length)]);
  }
  const out = { turns: 0, contact: null, dealt: {}, scene: [], pauses: 0, dropped: 0 };
  while (!g.winner) {
    plan(g);
    startBattle(g);
    let ms = 0;
    const { turn } = g;
    while (g.phase === 'execute') {
      const before = Object.fromEntries(g.units.map((u) => [u.id, { x: u.x, y: u.y, hp: u.hp }]));
      runNextTick(g);
      if (g.response) out.pauses++;
      for (const e of g.events) {
        if (e.type === 'hit') { const c = unitById(g, e.attackerId).character; out.dealt[c] = (out.dealt[c] ?? 0) + e.damage; out.contact ??= turn; }
        if (e.type === 'heal' || (e.type === 'status' && e.text === '노출')) { const c = unitById(g, e.by).character; out.dealt[c] = (out.dealt[c] ?? 0) + (e.amount ?? 2); }
        if (e.text === '두 번째 행동 취소') out.dropped++;
      }
      ms += buildScene(g.events, before, { styleOf: (id) => stats(g, unitById(g, id)).strike, finale: !!g.winner, closeup: 'all' }).length + GAME_DATA.rules.tickDelayMs;
    }
    out.scene.push(ms);
    out.turns = turn;
  }
  return { ...out, winner: g.winner, left: aliveUnits(g).filter((u) => u.side === 'player').length };
}

const [mapId = 'legion', count = '30', level = '보통', without = ''] = process.argv.slice(2);
const n = Number(count);
const mean = (list) => (list.reduce((a, b) => a + b, 0) / list.length).toFixed(1);
const smart = (skill) => (g) => { planWell(g, 'player', without ? [without] : [], skill); planSide(g, 'enemy'); };
const plan = {
  단순: (g) => { planSide(g, 'player'); planSide(g, 'enemy'); },
  보통: smart({ share: 0.5, blur: 3, passes: 1 }),
  숙련: smart({ share: 1, blur: 0.01, passes: 2 }),
}[level];
const games = Array.from({ length: n }, () => play(mapId, plan));
const wins = games.filter((g) => g.winner === 'player');
const scenes = games.flatMap((g) => g.scene).sort((a, b) => a - b);
console.log(`${level}${without && ` (${without} 기술 없이)`}: 승률 ${Math.round((wins.length / n) * 100)}% · ${mean(games.map((g) => g.turns))}턴 · 이기면 ${wins.length ? mean(wins.map((g) => g.left)) : 0}명 남음 · 첫 충돌 ${mean(games.map((g) => g.contact ?? 0))}턴`
  + ` · 연출 한 턴 ${(scenes[Math.floor(scenes.length / 2)] / 1000).toFixed(1)}초(긴 턴 ${(scenes[Math.floor(scenes.length * 0.9)] / 1000).toFixed(1)}초) · 대응 멈춤 ${mean(games.map((g) => g.pauses / g.turns))}회/턴 · 엘리트 두 번째 행동 취소 ${mean(games.map((g) => g.dropped))}회`);
const sum = {};
for (const g of games) for (const [c, d] of Object.entries(g.dealt)) sum[c] = (sum[c] ?? 0) + d / n;
console.log('   한 판의 피해·수리·노출:', Object.entries(sum).sort((a, b) => b[1] - a[1]).map(([c, d]) => `${GAME_DATA.characters[c].name.split(' ').at(0)} ${d.toFixed(0)}`).join(', '));
