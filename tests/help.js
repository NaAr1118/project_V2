// 시험이 함께 쓰는 것: 전투를 바로 시작하기
import { GAME_DATA } from '../data/index.js';
import {
  aliveUnits, attackableTiles, beginBattle, createGame, deployUnit, freeCells, isIdle, moveTiles, planAttack, planMove, planSkill, skillReady, skillTiles,
} from '../src/rules/index.js';

/** 처음 네 캐릭터와 자리 (전투 2) */
export const CREW = [
  { character: 'sweeper', x: 2, y: 3 }, { character: 'disruptor', x: 2, y: 5 }, { character: 'mender', x: 2, y: 4 }, { character: 'watcher', x: 1, y: 4 },
];

/** 아군을 놓고 시작한 전투. crew: [{ character, x, y }] 또는 캐릭터의 키 목록(빈 칸에 차례로 놓음) */
export function fight(mapId = 'b2', crew = mapId === 'b2' ? CREW : GAME_DATA.roster) {
  const g = createGame(GAME_DATA, mapId);
  for (const c of crew.slice(0, g.crew)) deployUnit(g, c.character ?? c, c.character ? c : freeCells(g)[0]);
  beginBattle(g);
  return g;
}

/** 그 편의 할 일 없는 캐릭터마다 쓸 수 있는 행동을 아무거나 고른다. rnd(n): 0 이상 n 미만의 정수 */
export function planRandom(g, side, rnd) {
  for (const u of aliveUnits(g).filter((v) => v.side === side && isIdle(g, v))) {
    const acts = [
      ...moveTiles(g, u).map((c) => () => planMove(g, u, c.x, c.y)), ...attackableTiles(g, u).map((c) => () => planAttack(g, u, c.x, c.y)),
    ];
    const pools = [acts.slice(0, moveTiles(g, u).length), acts.slice(moveTiles(g, u).length)];
    for (const skill of [null, 'second', 'third', 'push']) if (skillReady(g, u, skill)) pools.push(skillTiles(g, u, skill).map((c) => () => planSkill(g, u, c.x, c.y, { skill })));
    const pool = pools.filter((p) => p.length)[rnd(pools.filter((p) => p.length).length)];
    pool?.[rnd(pool.length)]();
  }
}
