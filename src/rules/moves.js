// 이동 처리. 이동 유형은 세 가지이고, 정의는 data/characters.js 의 move.
//
//   walk 일반형 — 고른 경로를 턴마다 1칸씩 걷는다. 앞이 막히면 거기서 끝
//   leap 도약형 — 고른 칸으로 한 번에. 사이의 것은 뛰어넘고, 그 칸에 다른 것이 있으면 그 앞에 떨어짐
//   dash 돌진형 — 정한 방향으로 range 번 전진을 시도, 한 번에 처리. 적이 막고 있으면 ram 피해를 주고 횟수를 1 씀.
//                 그 적이 쓰러지면 그 칸으로 들어가고, 아니면 남은 횟수만큼 다시 부딪힘. 아군에는 막히기만 함
// 같은 턴에는 일반형과 도약형이 먼저 함께 움직이고, 그다음 돌진형이 함께 움직인다.

import { hexStep } from '../hex.js';
import { stride } from './body.js';
import { applyHits, damageOf } from './hits.js';
import { springMines } from './mines.js';
import { planMoveOf } from './skills.js';
import { addLog, alliesNear, inBounds, key, planOf, record, unitAt, unitLabel } from './state.js';

/** 도착해서 생긴 수리를 돌려준다 (피해를 모두 적용한 뒤에 처리할 것) */
export function resolveMoves(state, units) {
  const movers = units.map((u) => ({ u, p: planOf(state, u), def: planMoveOf(state, u) }));
  const dashes = movers.filter((m) => m.def.type === 'dash' && !m.u.body);
  const arrived = [...stepTogether(state, movers.filter((m) => m.def.type !== 'dash')), ...dashes];
  dashTogether(state, dashes);
  for (const { u, p, def } of movers.filter((m) => m.u.body)) stride(state, u, p, def); // 보스의 걸음은 맨 끝
  const heals = [];
  for (const { u, p, def } of arrived) {
    if (p.walked && u.hp > 0 && def.landHeal) for (const ally of alliesNear(state, u)) heals.push({ a: u, ally, amount: def.landHeal });
    p.path = [{ x: u.x, y: u.y }]; // 남은 길은 없음
  }
  return heals;
}

/** 움직이기 시작함 (걷는 이동은 칸마다) */
function setOff(state, { u, p }) {
  addLog(state, `  ${unitLabel(state, u)} 이동${p.walked ? ` (${p.walked + 1}칸째)` : ''}`);
  p.walked = (p.walked ?? 0) + 1;
}

// ---------- 일반형 · 도약형 ----------

/** 걷는 캐릭터는 다음 1칸, 도약하는 캐릭터는 도착 칸까지 함께 움직인다. 이동을 끝낸 것들을 돌려줌 */
function stepTogether(state, movers) {
  const jobs = movers.map((m) => ({ m, u: m.u, wants: m.def.type === 'leap' ? m.p.path.toReversed() : [m.p.path[0]], from: { x: m.u.x, y: m.u.y } }));
  settle(state, jobs);
  const arrived = [];
  const blocked = [];
  for (const { m, from } of jobs) {
    const { u, p, def } = m;
    if (u.x === from.x && u.y === from.y) {
      addLog(state, `  ${unitLabel(state, u)}: 길이 막혀 멈춤`);
      blocked.push(u);
      arrived.push(m);
      continue;
    }
    record(state, 'move', { unitId: u.id, path: [from, { x: u.x, y: u.y }], leap: def.type === 'leap' });
    setOff(state, m);
    if (def.type === 'walk' && p.path.length > 1) Object.assign(p, { path: p.path.slice(1), at: state.turn + 1 }); // 다음 칸은 다음 턴에
    else arrived.push(m);
  }
  springMines(state);
  for (const u of blocked) record(state, 'status', { unitId: u.id, text: '길 막힘' });
  return arrived;
}

/**
 * 원하는 칸으로 모두 함께 옮긴다. jobs: [{ u, wants: 가고 싶은 칸들, 앞의 것부터 }]
 * 앞사람이 비킨 칸에는 이어서 들어갈 수 있다. 같은 칸을 여럿이 노리면 아무도 들어가지 못하고, 다음으로 원하는 칸이 있으면 그리로 간다.
 */
function settle(state, jobs) {
  const contested = new Set();
  let left = jobs;
  for (;;) {
    const claims = new Map();
    for (const j of left) {
      const [c] = j.wants;
      if (!c || unitAt(state, c.x, c.y) || contested.has(key(c.x, c.y))) continue;
      claims.set(key(c.x, c.y), [...(claims.get(key(c.x, c.y)) ?? []), j]);
    }
    const sure = [...claims.values()].filter((js) => js.length === 1).flat();
    for (const { u, wants: [c] } of sure) Object.assign(u, { x: c.x, y: c.y });
    left = left.filter((j) => !sure.includes(j));
    if (sure.length) continue;
    for (const k of claims.keys()) contested.add(k);
    const others = left.filter((j) => j.wants.length > 1);
    if (!others.length) return;
    for (const j of others) j.wants.shift();
  }
}

// ---------- 돌진형 ----------

/** 돌진하는 캐릭터들이 한 번씩 번갈아 전진을 시도한다. 같은 차례의 피해는 한꺼번에 적용 */
function dashTogether(state, movers) {
  const runs = movers.map((m) => ({ ...m, left: m.def.range, begun: false }));
  for (;;) {
    const going = runs.filter((r) => r.left > 0 && r.u.hp > 0);
    if (!going.length) break;
    const hits = [];
    for (const r of going) {
      r.left -= 1;
      r.next = hexStep(r.u, r.p.dir);
      const wall = !inBounds(state, r.next.x, r.next.y);
      const v = wall ? null : unitAt(state, r.next.x, r.next.y);
      const ram = !!v && v.side !== r.u.side;
      if (wall) r.left = 0;
      if (ram) hits.push({ a: r.u, victim: v, damage: damageOf(state, r.def.ram) });
      if (r.begun || wall || (v && !ram)) continue;
      setOff(state, r);
      r.begun = true;
    }
    applyHits(state, hits);
    const jobs = going.filter((r) => r.u.hp > 0 && inBounds(state, r.next.x, r.next.y)).map((r) => ({ u: r.u, wants: [r.next], from: { x: r.u.x, y: r.u.y } }));
    settle(state, jobs);
    for (const { u, from } of jobs) {
      if (u.x !== from.x || u.y !== from.y) record(state, 'move', { unitId: u.id, path: [from, { x: u.x, y: u.y }], dash: true });
    }
    springMines(state);
  }
  for (const r of runs) {
    if (r.begun) continue;
    addLog(state, `  ${unitLabel(state, r.u)}: 길이 막혀 돌진하지 못함`);
    record(state, 'status', { unitId: r.u.id, text: '길 막힘' });
  }
}
