// 여러 부위로 된 보스. 부위 하나하나가 캐릭터(unit)라서 체력·충전·행동·감시·기절이 따로이고, 아래의 것만 몸 전체의 일입니다.
//
//   - 부위는 여러 칸을 차지함(unit.cells). 범위·방향 공격이 여러 부위에 걸치면 부위마다 한 번씩 맞음
//   - 부위의 체력이 0 이 되면 그 부위의 행동을 쓸 수 없고, 차지하던 칸이 빔
//   - 몸통(core)이 부서지면 나머지 부위도 함께 무너짐
//   - 다리의 이동은 남은 부위 모두를 함께 옮김. 다른 부위의 충전은 그대로
//   - 밀거나 끌어당길 수 없음. 대신 맞은 부위의 충전이 끊김 (shove.js)
// 부위의 정의는 data/boss.js, 차지하는 칸은 data/maps.js 의 foes

import { hexStep } from '../hex.js';
import { applyHits, damageOf } from './hits.js';
import { springMines } from './mines.js';
import { addLog, aliveUnits, cellsOf, inBounds, record, sameBody, stats, unitAt, unitLabel } from './state.js';

/** 같은 몸의 남은 부위들 */
export const bodyOf = (state, u) => aliveUnits(state).filter((v) => sameBody(u, v));

/** u 의 몸이 dir 방향으로 n 칸 옮겨 가면 차지할 칸들: [{ v: 부위, cells }] */
function shifted(state, u, dir, n) {
  return bodyOf(state, u).map((v) => ({ v, cells: cellsOf(v).map((c) => { let to = c; for (let i = 0; i < n; i++) to = hexStep(to, dir); return to; }) }));
}

/** 몸 전체가 그리로 옮겨 갈 때: wall 은 맵 밖으로 나가는지, met 은 막고 있는 캐릭터들 */
export function bodyAhead(state, u, dir, n = 1) {
  const spots = shifted(state, u, dir, n);
  const cells = spots.flatMap((s) => s.cells);
  return {
    spots, cells, wall: cells.some((c) => !inBounds(state, c.x, c.y)),
    met: [...new Set(cells.map((c) => unitAt(state, c.x, c.y)).filter((v) => v && !sameBody(u, v)))],
  };
}

/** 다리의 이동: 돌진형처럼 range 번 전진을 시도한다. 막고 있는 적은 모두 ram 피해를 받고, 다 쓰러져 비면 그 칸으로 들어감 */
export function stride(state, u, p, def) {
  for (let i = 0; i < def.range && u.hp > 0; i++) {
    const { wall, met } = bodyAhead(state, u, p.dir);
    if (wall) {
      if (!i) record(state, 'status', { unitId: u.id, text: '길 막힘' });
      break;
    }
    if (!p.walked) addLog(state, `  ${unitLabel(state, u)}: 몸 전체가 움직임`);
    p.walked = (p.walked ?? 0) + 1;
    applyHits(state, met.filter((v) => v.side !== u.side).map((victim) => ({ a: u, victim, damage: damageOf(state, def.ram) })));
    const ahead = bodyAhead(state, u, p.dir);
    if (ahead.met.length) continue;
    const steps = ahead.spots.map(({ v, cells }) => {
      const from = { x: v.x, y: v.y };
      Object.assign(v, hexStep(from, p.dir), { cells });
      return { unitId: v.id, path: [from, { x: v.x, y: v.y }] };
    });
    record(state, 'stride', { unitId: u.id, steps });
    springMines(state);
    collapseBodies(state);
  }
}

/** 몸통을 잃은 몸의 나머지 부위를 무너뜨린다 */
export function collapseBodies(state) {
  for (const core of state.units.filter((u) => u.body && u.hp <= 0 && stats(state, u).core)) {
    for (const v of bodyOf(state, core)) {
      v.hp = 0;
      record(state, 'collapse', { unitId: v.id });
      addLog(state, `  ${unitLabel(state, v)}: 몸통을 잃고 무너짐`);
    }
  }
}
