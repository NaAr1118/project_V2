// 이동 처리. 이동 유형은 세 가지이고, 정의는 data/characters.js 의 moveForms (평소 이동은 1칸 일반형).
//
//   walk 일반형 — 고른 경로를 한 시기에 1칸씩 걷는다. 앞이 막히면 거기서 끝. 시기 1까지 걷고 남은 칸은 버림
//   leap 도약형 — 고른 칸으로 한 번에. 사이의 것은 뛰어넘고, 그 칸에 다른 것이 있으면 그 앞에 떨어짐
//   dash 돌진형 — 정한 방향으로 range 번 전진을 시도, 한 번에 처리. 적이 막고 있으면 ram 피해를 주고 횟수를 1 씀.
//                 그 적이 쓰러지면 그 칸으로 들어가고, 아니면 남은 횟수만큼 다시 부딪힘. 아군과 장막에는 막히기만 함
// 같은 시기에는 일반형과 도약형이 먼저 함께 움직이고, 그다음 돌진형이 함께 움직인다.

import { hexStep } from '../hex.js';
import { showForm, spendStage } from './acting.js';
import { deviceDamage } from './damage.js';
import { applyHits } from './hits.js';
import { triggerWatches } from './predict.js';
import { delayUnit } from './shove.js';
import { planMoveOf } from './skills.js';
import { addLog, alliesNear, barrierAt, foesNear, inBounds, key, planOf, record, unitAt, unitLabel } from './state.js';

/** extraHits: 예측에 걸려 생긴 피해를 더할 곳, after: 피해를 적용한 뒤에 처리할 것 (resolve.js) */
export function resolveMoves(state, allMovers, timing, extraHits, after) {
  const all = allMovers.map((u) => ({ u, p: planOf(state, u), def: planMoveOf(state, u) }));
  const arrived = []; // 이번에 이동을 끝낸 것
  // 예측에 걸려 '이동 정지'를 당한 캐릭터는 움직이지 않음
  const movers = all.filter((m) => {
    const goal = m.def.type === 'walk' ? m.p.path[0] : m.p.path.at(-1);
    if (!triggerWatches(state, m.u, 'move', goal, extraHits).cancel) return true;
    arrived.push(m);
    return false;
  });
  stepTogether(state, movers.filter((m) => m.def.type !== 'dash'), timing, arrived);
  dashTogether(state, movers.filter((m) => m.def.type === 'dash'), arrived);
  for (const m of arrived) {
    if (m.p.boost && m.p.walked && m.u.hp > 0) land(state, m.u, m.def, timing, after);
    m.p.path = [{ x: m.u.x, y: m.u.y }]; // 남은 길은 없음
  }
}

/** 움직이기 시작했음을 알리고, 강화 이동이면 충전을 쓴다 (걷는 이동은 첫 칸에서 한 번) */
function setOff(state, { u, p, def }) {
  addLog(state, `  ${unitLabel(state, u)} ${p.boost ? `[${def.name}]` : '이동'}${p.walked ? ` (${p.walked + 1}칸째)` : ''}`);
  if (!p.walked && p.boost) {
    showForm(state, u, def);
    spendStage(state, u);
  }
  p.walked = (p.walked ?? 0) + 1;
}

// ---------- 일반형 · 도약형 ----------

/** 걷는 캐릭터는 다음 1칸, 도약하는 캐릭터는 도착 칸까지 함께 움직인다 */
function stepTogether(state, movers, timing, arrived) {
  const jobs = movers.map((m) => ({ m, u: m.u, wants: m.def.type === 'leap' ? m.p.path.toReversed() : [m.p.path[0]], from: { x: m.u.x, y: m.u.y } }));
  settle(state, jobs);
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
    if (!walkOn(state, m, timing)) arrived.push(m);
  }
  for (const u of blocked) record(state, 'status', { unitId: u.id, text: '길 막힘' });
}

/** 걸을 칸이 남았으면 다음 시기로 넘긴다. 이동이 끝났으면 false */
function walkOn(state, { u, p, def }, timing) {
  if (def.type !== 'walk' || p.path.length <= 1) return false;
  const next = p.bonus ? 0 : Math.floor(timing) - 1; // 추가 행동은 전투 전에 끝나므로 이어지지 않음
  if (next < 1) {
    addLog(state, `  ${unitLabel(state, u)}: 남은 이동 ${p.path.length - 1}칸은 버림`);
    return false;
  }
  Object.assign(p, { path: p.path.slice(1), timing: next, going: def });
  if (!state.ticks.includes(next)) state.ticks = [...state.ticks, next].sort((a, b) => b - a);
  return true;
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
      if (!c || unitAt(state, c.x, c.y) || barrierAt(state, c.x, c.y) || contested.has(key(c.x, c.y))) continue;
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
function dashTogether(state, movers, arrived) {
  const runs = movers.map((m) => ({ ...m, left: m.def.range, begun: false }));
  arrived.push(...movers);
  for (;;) {
    const going = runs.filter((r) => r.left > 0 && r.u.hp > 0);
    if (!going.length) break;
    const hits = [];
    for (const r of going) {
      r.left -= 1;
      r.next = hexStep(r.u, r.p.dir);
      const wall = !inBounds(state, r.next.x, r.next.y) || barrierAt(state, r.next.x, r.next.y);
      const v = wall ? null : unitAt(state, r.next.x, r.next.y);
      if (wall) r.left = 0;
      else if (v && (v.side !== r.u.side || state.data.rules.friendlyFire)) hits.push({ a: r.u, victim: v, damage: deviceDamage(state, r.u, v, r.def.ram) });
      if (wall || r.begun || (v && !hits.some((h) => h.a === r.u))) continue;
      setOff(state, r);
      r.begun = true;
    }
    applyHits(state, hits);
    const jobs = going.filter((r) => r.u.hp > 0 && inBounds(state, r.next.x, r.next.y)).map((r) => ({ u: r.u, wants: [r.next], from: { x: r.u.x, y: r.u.y } }));
    settle(state, jobs);
    for (const { u, from } of jobs) {
      if (u.x !== from.x || u.y !== from.y) record(state, 'move', { unitId: u.id, path: [from, { x: u.x, y: u.y }], dash: true });
    }
  }
  for (const r of runs) {
    if (r.begun) continue;
    addLog(state, `  ${unitLabel(state, r.u)}: 길이 막혀 돌진하지 못함`);
    record(state, 'status', { unitId: r.u.id, text: '길 막힘' });
  }
}

/** 강화 이동으로 도착한 곳에서 일어나는 효과 */
function land(state, u, def, timing, after) {
  if (def.landDelay) for (const v of foesNear(state, u)) delayUnit(state, v, def.landDelay, timing, u.id);
  if (def.landHeal) for (const ally of alliesNear(state, u)) after.heals.push({ a: u, ally, amount: def.landHeal });
}
