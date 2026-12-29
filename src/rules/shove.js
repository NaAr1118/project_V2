// 밀치기와 밀려남, 충돌, 기절, 발동 늦추기.

import { hexBeyond } from '../hex.js';
import { damageOf } from './hits.js';
import { reroute } from './paths.js';
import { planSkillOf } from './skills.js';
import { addLog, inBounds, planOf, record, unitAt, unitById, unitLabel } from './state.js';

/** 밀려날 칸: 미는 쪽에서 목표 칸을 지나 한 칸 더 (맵 밖이면 null) */
export function pushDest(state, from, target) {
  const to = hexBeyond(from, target);
  return inBounds(state, to.x, to.y) ? to : null;
}

/** 같은 턴의 밀치기를 함께 처리한다. 공격·기술보다 먼저라, 같은 턴의 공격은 밀려난 위치를 맞힘 */
export function resolvePushes(state, pushers, { hits }) {
  const jobs = [];
  for (const a of pushers) {
    const { target } = planOf(state, a);
    const def = planSkillOf(state, a);
    addLog(state, `  ${unitLabel(state, a)}: [${def.name}]`);
    record(state, 'cast', { attackerId: a.id, kind: 'push', x: target.x, y: target.y });
    const v = unitAt(state, target.x, target.y);
    if (!v || (v.side === a.side && !def.friendly)) {
      addLog(state, '    밀어낼 적이 없음');
      continue;
    }
    jobs.push({ v, to: pushDest(state, a, v), by: a.id });
    if (def.power && v.side !== a.side) hits.push({ a, victim: v, damage: damageOf(state, def.power) });
  }
  shove(state, jobs);
}

/**
 * 여러 캐릭터를 한꺼번에 1칸씩 밀어낸다. jobs: [{ v, to, by }] (to 가 null 이면 맵 끝)
 * 밀려날 칸에 다른 캐릭터가 있으면 충돌: 위치는 그대로이고 밀려나던 쪽이 기절한다. 맵 끝이나 같은 편이 민 것은 밀리지 않기만 함
 */
function shove(state, jobs) {
  const free = jobs.filter(({ to }) => to && !unitAt(state, to.x, to.y));
  for (const j of jobs) {
    const { v, to, by } = j;
    const friend = unitById(state, by).side === v.side;
    const same = (o) => !!to && o.to.x === to.x && o.to.y === to.y;
    if (!free.includes(j) || free.some((o) => o !== j && (o.v === v || same(o)))) {
      if (!friend && to && (!free.includes(j) || free.some((o) => o.v !== v && same(o)))) {
        record(state, 'crash', { unitId: v.id, x: to.x, y: to.y, by });
        const stopped = stunUnit(state, v, by);
        addLog(state, `    ${unitLabel(state, v)}: 뒤와 충돌해 기절${stopped ? ' (충전을 잃음)' : ''}`);
        continue;
      }
      addLog(state, `    ${unitLabel(state, v)}: 뒤가 막혀 밀리지 않음`);
      record(state, 'status', { unitId: v.id, text: '막힘', by });
      continue;
    }
    Object.assign(v, { x: to.x, y: to.y });
    addLog(state, `    ${unitLabel(state, v)}을(를) 1칸 밀어냄`);
    record(state, 'knock', { unitId: v.id, x: to.x, y: to.y, by });
    record(state, 'status', { unitId: v.id, text: '밀려남', by });
    if (friend) moveAgain(state, v);
    else loseCharge(state, v, by);
  }
}

/** 아직 하지 않은 행동인지. 이동은 같은 턴의 공격이 끝난 뒤에 함 */
const isPending = (state, p) => p.action !== 'none' && (p.at > state.turn || (p.action === 'move' && p.at === state.turn));

/** 밀려난 적은 충전하던 행동을 잃는다. 같은 턴에 발동하는 공격은 그대로 나감 */
function loseCharge(state, v, by) {
  const p = planOf(state, v);
  if (!isPending(state, p)) {
    p.broken = true; // 되풀이하는 기술은 이번까지만
    return;
  }
  p.action = 'none';
  addLog(state, `    ${unitLabel(state, v)}: 충전을 잃음`);
  record(state, 'status', { unitId: v.id, text: '충전 잃음', lost: true, by });
}

/** 같은 편에 밀려난 캐릭터의 이동은 새 자리에서 이어 감. 닿지 않게 되면 실패 */
function moveAgain(state, v) {
  const p = planOf(state, v);
  if (p.action !== 'move' || !isPending(state, p)) return;
  const path = reroute(state, v, p);
  if (path) p.path = path;
  else {
    p.action = 'none';
    addLog(state, `    ${unitLabel(state, v)}: 밀려나서 이동 실패`);
  }
}

/** 기절: 충전하던 행동을 잃는다. 잃은 것이 있는지 반환 */
export function stunUnit(state, v, by) {
  const p = planOf(state, v);
  const stopped = isPending(state, p);
  if (stopped) p.action = 'none';
  v.stunned = true;
  record(state, 'status', { unitId: v.id, text: stopped ? '기절! 행동 취소' : '기절!', by });
  return stopped;
}

/** 충전 중이면 발동을 power 턴 늦춘다. 같은 충전에는 한 번만 */
export function delayUnit(state, v, power, by) {
  const p = planOf(state, v);
  if (!isPending(state, p) || p.at === state.turn) {
    addLog(state, `    ${unitLabel(state, v)}은(는) 충전 중이 아니라 효과 없음`);
  } else if (p.delayed) {
    addLog(state, `    ${unitLabel(state, v)}은(는) 이미 늦춰진 충전이라 효과 없음`);
    record(state, 'status', { unitId: v.id, text: '이미 늦춰짐', by });
  } else {
    Object.assign(p, { at: p.at + power, delayed: true });
    addLog(state, `    ${unitLabel(state, v)}의 발동이 ${power}턴 늦춰짐`);
    record(state, 'status', { unitId: v.id, text: `${power}턴 늦춰짐`, by });
  }
}
