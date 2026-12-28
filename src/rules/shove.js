// 밀치기와 밀려남, 충돌, 기절, 시기 늦추기.

import { hexBeyond, hexCenter, hexNeighbors, hexStep } from '../hex.js';
import { showForm, spendStage, startCooldown } from './acting.js';
import { typed } from './aim.js';
import { skillDamage } from './damage.js';
import { reroute } from './paths.js';
import { triggerWatches } from './predict.js';
import { planSkillOf } from './skills.js';
import { addLog, barrierAt, foesNear, inBounds, isBeat, planOf, record, unitAt, unitById, unitLabel } from './state.js';
import { isBasicOnly, logBasicOnly } from './zones.js';

/** 밀려날 칸: 미는 쪽에서 목표 칸을 지나 한 칸 더 (맵 밖이면 null) */
export function pushDest(state, from, target) {
  const to = hexBeyond(from, target);
  return inBounds(state, to.x, to.y) ? to : null;
}

/**
 * 같은 시기의 밀치기: 이동이 끝난 뒤, 공격·기술보다 먼저 처리 (같은 시기의 공격은 밀려난 위치를 맞힘).
 * 밀려난 적의 공격·기술은 새 위치에서 유형별 규칙을 따르고(settleAims), 이동은 도착 칸에 닿지 않게 되면 실패한다.
 * 밀려날 칸에 다른 캐릭터·장막이 있으면 충돌: 위치는 그대로이고 밀려나던 쪽이 기절한다.
 * 기절(unit.stunned)은 이번 턴 끝까지이고, 아직 행동 전이면 예정 행동이 취소된다 (맵 끝은 밀리지 않기만 함).
 */
export function resolvePushes(state, pushers, timing, extraHits, after) {
  const jobs = [];
  for (const a of pushers) {
    const { target, skill } = planOf(state, a);
    const suppressed = isBasicOnly(state, a);
    if (triggerWatches(state, a, 'skill', null, extraHits).cancel) continue;
    const def = planSkillOf(state, a);
    const { name, power = 0, aim, stun } = def; // 밀치기(push)의 피해는 충전했을 때만
    addLog(state, `  ${unitLabel(state, a)}: [${name}]`);
    if (!suppressed) showForm(state, a, def);
    spendStage(state, a);
    if (skill !== 'push') startCooldown(a, def, skill); // 밀치기(push)에는 재사용 대기가 없음
    record(state, 'cast', { attackerId: a.id, kind: 'push', self: aim === 'self', x: target.x, y: target.y });
    if (suppressed) {
      logBasicOnly(state, a, '기술 효과 없음');
      continue;
    }
    const v = unitAt(state, target.x, target.y);
    const victims = aim === 'self' ? foesNear(state, a) : v && (v.side !== a.side || def.friendly) ? [v] : [];
    if (!victims.length) addLog(state, '    밀어낼 적이 없음');
    for (const e of victims) {
      jobs.push({ v: e, to: pushDest(state, a, e), by: a.id });
      if (power && e.side !== a.side) extraHits.push({ a, victim: e, damage: skillDamage(state, a, e, power) });
      if (stun) after.stuns.push({ v: e, by: a.id });
    }
  }
  shove(state, jobs, timing);
}

/** 맞은 적이 밀려날 칸: 방향 공격은 그 방향, 나머지는 중심에서 멀어지는 쪽 */
export function knockDest(state, { v, from, dir }) {
  const c = hexCenter(from.x, from.y, 1);
  const far = (n) => { const p = hexCenter(n.x, n.y, 1); return Math.hypot(p.cx - c.cx, p.cy - c.cy); };
  const to = dir != null ? hexStep(v, dir) : hexNeighbors(v.x, v.y).sort((m, n) => far(n) - far(m))[0];
  return inBounds(state, to.x, to.y) ? to : null;
}

/** 여러 적을 한꺼번에 1칸씩 밀어낸다. jobs: [{ v, to }] (to 가 null 이면 맵 끝) */
export function shove(state, jobs, timing) {
  const free = jobs.filter(({ to }) => to && !unitAt(state, to.x, to.y) && !barrierAt(state, to.x, to.y));
  for (const j of jobs) {
    const clash = free.some((o) => o !== j && (o.v === j.v || (j.to && o.to.x === j.to.x && o.to.y === j.to.y)));
    if (!free.includes(j) || clash) {
      // 충돌: 밀려날 칸에 오브젝트가 있거나, 함께 밀려난 다른 적과 같은 칸에서 부딪힘
      const crash = typed(state) && !byFriend(state, j) && (j.to && !free.includes(j) || free.some((o) => o.v !== j.v && o.to.x === j.to?.x && o.to.y === j.to?.y));
      if (crash) {
        record(state, 'crash', { unitId: j.v.id, x: j.to.x, y: j.to.y, by: j.by });
        const stopped = stunUnit(state, j.v, timing, j.by);
        addLog(state, `    ${unitLabel(state, j.v)}: 뒤와 충돌해 기절 ${stopped ? '(예정 행동 취소)' : '(이미 행동했거나 같은 시기라 취소할 행동 없음)'}`);
        continue;
      }
      addLog(state, `    ${unitLabel(state, j.v)}: 뒤가 막혀 밀리지 않음`);
      record(state, 'status', { unitId: j.v.id, text: '막힘', by: j.by });
      continue;
    }
    const { v, to } = j;
    v.x = to.x;
    v.y = to.y;
    addLog(state, `    ${unitLabel(state, v)}을(를) 1칸 밀어냄`);
    record(state, 'knock', { unitId: v.id, x: to.x, y: to.y, by: j.by });
    record(state, 'status', { unitId: v.id, text: '밀려남', by: j.by });
    if (!byFriend(state, j)) breakPrep(state, v, timing, j.by);
    const p = planOf(state, v);
    if (p?.action !== 'move' || !isPending(state, p, timing)) continue;
    const path = reroute(state, v, p);
    if (path) p.path = path;
    else {
      p.action = 'none';
      addLog(state, `    ${unitLabel(state, v)}: 밀려나서 이동 실패`);
    }
  }
}

/** 아직 하지 않은 행동인지. 작은 턴 전투의 이동은 같은 턴의 공격이 끝난 뒤에 함 */
const isPending = (state, p, timing) => p.action !== 'none' && (p.timing < timing || (isBeat(state) && p.action === 'move' && p.timing === timing));

/** 같은 편이 밀었는지 (아군을 비켜 주는 밀치기) */
const byFriend = (state, { v, by }) => by != null && unitById(state, by).side === v.side;

/** 충전 전투·작은 턴 전투: 밀려나거나 기절하면 충전해 둔 행동을 잃는다. 같은 시기에 발동하는 행동은 그대로 나감 */
function breakPrep(state, v, timing, by) {
  const p = planOf(state, v);
  if (isBeat(state)) {
    if (!isPending(state, p, timing)) return;
    p.action = 'none';
    addLog(state, `    ${unitLabel(state, v)}: 충전을 잃음`);
    record(state, 'status', { unitId: v.id, text: '충전 잃음', stage: 0, by });
    return;
  }
  if (!v.prep || (p.release && p.timing >= timing && p.action !== 'none')) return;
  v.prep = null;
  v.stage = 0;
  if (p.release || p.hold) p.action = 'none';
  addLog(state, `    ${unitLabel(state, v)}: 충전을 잃음`);
  record(state, 'status', { unitId: v.id, text: '충전 잃음', stage: 0, by });
}

/** 기절: 아직 행동 전이면 예정 행동이 취소됨. 취소됐는지 반환 */
export function stunUnit(state, v, timing, by) {
  const p = planOf(state, v);
  const stopped = isPending(state, p, timing);
  if (stopped) p.action = 'none';
  v.stunned = true;
  breakPrep(state, v, timing, by);
  record(state, 'status', { unitId: v.id, text: stopped ? '기절! 행동 취소' : '기절!', by });
  return stopped;
}

/** 아직 행동 전이면 시기를 늦춘다. 1 아래로 밀리면 행동 취소 */
export function delayUnit(state, v, power, timing, by) {
  const p = planOf(state, v);
  if (!p || p.timing >= timing || p.action === 'none') {
    addLog(state, `    ${unitLabel(state, v)}은(는) 이미 행동했거나 같은 시기라 효과 없음`);
  } else if (isBeat(state)) {
    if (p.delayed) {
      addLog(state, `    ${unitLabel(state, v)}은(는) 이미 늦춰진 충전이라 효과 없음`);
      record(state, 'status', { unitId: v.id, text: '이미 늦춰짐', by });
      return;
    }
    Object.assign(p, { timing: p.timing - power, delayed: true });
    addLog(state, `    ${unitLabel(state, v)}의 발동이 ${power}턴 늦춰짐`);
    record(state, 'status', { unitId: v.id, text: `${power}턴 늦춰짐`, by });
  } else if (p.timing - power < 1) {
    p.action = 'none';
    addLog(state, `    ${unitLabel(state, v)}의 행동이 취소됨 (시기 1 미만)`);
    record(state, 'status', { unitId: v.id, text: v.prep && p.release ? '다음 턴으로 밀림' : '취소', by });
  } else {
    p.timing -= power;
    if (!state.ticks.includes(p.timing)) state.ticks = [...state.ticks, p.timing].sort((x, y) => y - x);
    addLog(state, `    ${unitLabel(state, v)}의 행동이 시기 ${p.timing}로 늦춰짐`);
    record(state, 'status', { unitId: v.id, text: `지연 → ${p.timing}`, by });
  }
}
