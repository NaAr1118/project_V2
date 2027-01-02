// 공격과 기술 처리. 같은 턴의 공격·기술은 모두 계산한 뒤 한꺼번에 적용한다 (서로 쓰러뜨릴 수 있음).
//   1) 한 명씩 누구를 얼마나 맞히는지 계산(strike·useSkill)  2) 피해 → 수리 → 기절 적용(applyResults)

import { hexDistance, hexNeighbors, hexStep } from '../hex.js';
import { startCooldown } from './acting.js';
import { lineHits } from './aim.js';
import { applyHits, damageOf } from './hits.js';
import { layMine } from './mines.js';
import { delayUnit, stunUnit } from './shove.js';
import { attackOf, planSkillOf } from './skills.js';
import { addLog, aliveUnits, alliesNear, apart, foesNear, inBounds, planOf, record, stats, unitAt, unitLabel } from './state.js';

/** results: 결과를 모을 곳 { hits: [{ a, victim, damage }], heals: [{ a, ally, amount, shield }], stuns: [{ v, by }], recoils: [{ a, dir }] } */
export function resolveActions(state, actors, results) {
  for (const a of actors) (planOf(state, a).action === 'attack' ? strike : useSkill)(state, a, results);
}

/** 모은 결과를 적용한다 */
export function applyResults(state, { hits, heals, stuns, recoils = [] }) {
  applyHits(state, hits);
  for (const r of recoils) kickBack(state, r);
  applyHeals(state, heals);
  record(state, 'mark', { name: 'after' });
  for (const { v, by } of stuns.filter((s) => s.v.hp > 0)) {
    addLog(state, `    ${unitLabel(state, v)}: 기절${stunUnit(state, v, by) ? ' (충전을 잃음)' : ''}`);
  }
}

/** 그 칸에서 a 의 공격에 맞을 적 (없으면 null) */
function victimAt(state, a, x, y) {
  const v = unitAt(state, x, y);
  return v && v.side !== a.side ? v : null;
}

// ---------- 공격 ----------

function strike(state, a, { hits, stuns }) {
  const plan = planOf(state, a);
  const { target } = plan;
  const atk = attackOf(state, a);
  if (atk.lunge) lungeTo(state, a, target);
  const marks = attackMarks(state, a, atk, plan);
  if (atk.suicide) hits.push({ a, victim: a, damage: a.hp });
  if (atk.suicide && !marks.length) return addLog(state, `  ${unitLabel(state, a)}: 주변에 아무도 없이 터짐`);
  if (!marks.length) {
    addLog(state, `  ${unitLabel(state, a)}의 공격이 빗나감${atk.aim === 'self' ? '' : ' (빈 칸)'}`);
    record(state, 'miss', { attackerId: a.id, x: target.x, y: target.y });
    return;
  }
  for (const { v, ratio, main } of marks) {
    hits.push({ a, victim: v, damage: damageOf(state, Math.floor(atk.damage * ratio)) });
    if (atk.stun && main) stuns.push({ v, by: a.id });
  }
}

/** 공격이 맞히는 캐릭터들: [{ v, ratio: 피해 비율, main: 목표 칸의 적인지 }] */
function attackMarks(state, a, atk, plan) {
  const all = (list) => list.map((v) => ({ v, ratio: 1 }));
  if (atk.aim === 'self') return all(foesNear(state, a));
  if (atk.aim === 'line') return all(lineHits(state, a, plan)); // 방향 지정은 아군도 맞음
  const victim = victimAt(state, a, plan.target.x, plan.target.y);
  const near = atk.splash ? foesNear(state, a, 1, plan.target).filter((v) => v !== victim).map((v) => ({ v, ratio: atk.splash })) : [];
  return victim ? [{ v: victim, ratio: 1, main: true }, ...near] : near;
}

/** 대상 옆의 빈 칸 중 가장 가까운 곳으로 뛰어든다 */
function lungeTo(state, a, target) {
  if (hexDistance(a, target) <= 1) return;
  const spot = hexNeighbors(target.x, target.y)
    .filter((c) => inBounds(state, c.x, c.y) && !unitAt(state, c.x, c.y))
    .sort((m, n) => hexDistance(a, m) - hexDistance(a, n))[0];
  if (!spot) return;
  record(state, 'lunge', { unitId: a.id, path: [{ x: a.x, y: a.y }, { x: spot.x, y: spot.y }] });
  Object.assign(a, { x: spot.x, y: spot.y });
}

/** 쏜 반동으로 반대 방향으로 1칸 물러난다. 막혀 있으면 그대로 */
function kickBack(state, { a, dir }) {
  const back = hexNeighbors(a.x, a.y).find((c) => hexDistance(hexStep(c, dir), a) === 0);
  if (a.hp <= 0 || !inBounds(state, back.x, back.y) || unitAt(state, back.x, back.y)) return;
  Object.assign(a, back);
  record(state, 'knock', { unitId: a.id, ...back, by: a.id });
  addLog(state, `    ${unitLabel(state, a)}: 반동으로 1칸 물러남`);
}

// ---------- 기술 ----------

function useSkill(state, a, results) {
  const { skill, target } = planOf(state, a);
  const def = planSkillOf(state, a);
  startCooldown(a, def, skill);
  const again = planOf(state, a).ticks > 0; // 되풀이하는 중이면 결과만 보여줌
  planOf(state, a).ticks = (planOf(state, a).ticks ?? 0) + 1;
  addLog(state, `  ${unitLabel(state, a)}: [${def.name}]`);
  if (!again) record(state, 'cast', { attackerId: a.id, kind: def.kind, x: target.x, y: target.y, radius: def.splashRadius ?? (def.kind === 'blast' ? 1 : 0) });
  SKILL_EFFECTS[def.kind](state, a, def, target, results);
}

/** 기술 종류(kind)별 효과. 새 종류는 여기에 더함 (밀치기·끌어당기기·자리 바꾸기는 shove.js, 감시는 scan.js) */
const SKILL_EFFECTS = {
  /** 목표 칸에 피해, 주변 6칸(splashRadius)의 적에게 splash 비율만큼 피해 */
  blast(state, a, def, target, { hits }) {
    const center = victimAt(state, a, target.x, target.y);
    if (center) hits.push({ a, victim: center, damage: damageOf(state, def.power) });
    for (const v of aliveUnits(state)) {
      const d = apart(target, v);
      if (d < 1 || d > (def.splashRadius ?? 1) || v.side === a.side) continue;
      hits.push({ a, victim: v, damage: damageOf(state, Math.floor(def.power * def.splash)) });
    }
    if (!hits.some((h) => h.a === a)) addLog(state, '    맞은 적 없음');
  },
  /** 방향의 길에서 맞는 캐릭터에게 피해 (아군도 맞음) */
  shot(state, a, def, target, { hits, recoils }) {
    const plan = planOf(state, a);
    const met = lineHits(state, a, plan);
    for (const v of met) hits.push({ a, victim: v, damage: damageOf(state, def.power) });
    if (!met.length) addLog(state, '    맞은 적 없음');
    if (def.recoil) recoils.push({ a, dir: plan.dir });
  },
  /** 목표 칸에 지뢰를 놓는다 */
  mine(state, a, def, target) { layMine(state, a, def, target); },
  /** 목표한 아군이 받을 피해를 turns 턴 동안 대신 받는다 */
  cover(state, a, def, target) {
    const ally = unitAt(state, target.x, target.y);
    if (ally?.side !== a.side) return addLog(state, '    지킬 대상이 없음');
    ally.cover = { by: a.id, until: state.turn + def.turns };
    addLog(state, `    ${unitLabel(state, ally)}을(를) ${def.turns}턴 동안 대신 맞아 줌`);
    record(state, 'status', { unitId: ally.id, text: '지켜 줌', by: a.id });
  },
  /** 목표 칸의 아군을 power 만큼 수리. 주변 지정이면 자신과 주변 아군 모두. shield: 보호막 */
  heal(state, a, def, target, { heals }) {
    if (def.aim === 'self') return alliesNear(state, a).forEach((ally) => heals.push({ a, ally, amount: def.power, shield: def.shield }));
    const ally = unitAt(state, target.x, target.y);
    if (ally?.side === a.side) heals.push({ a, ally, amount: def.power, shield: def.shield });
    else addLog(state, '    수리할 대상이 없음');
  },
  /** 목표한 아군에게 가속을 준다. 쓰는 것은 battle.js */
  haste(state, a, def, target) {
    const ally = unitAt(state, target.x, target.y);
    if (ally?.side !== a.side) return addLog(state, '    가속할 대상이 없음');
    ally.haste = def.power;
    addLog(state, `    ${unitLabel(state, ally)}: 가속 ${def.power}`);
    record(state, 'status', { unitId: ally.id, text: `가속 ${def.power}`, by: a.id });
  },
  /** 목표한 적이 충전 중이면 발동을 power 턴 늦춤 */
  delay(state, a, def, target) {
    const v = victimAt(state, a, target.x, target.y);
    if (v) delayUnit(state, v, def.power, a.id);
    else addLog(state, '    빗나감 (빈 칸)');
  },
};

function applyHeals(state, heals) {
  for (const { a, ally, amount: power, shield } of heals) {
    if (ally.hp <= 0) continue;
    if (shield) {
      ally.shield = { amount: Math.max(shield, ally.shield?.amount ?? 0), until: state.turn + state.data.rules.shieldTurns };
      record(state, 'status', { unitId: ally.id, text: `보호막 ${ally.shield.amount}`, by: a.id });
      addLog(state, `    ${unitLabel(state, ally)}: 보호막 ${ally.shield.amount}`);
    }
    if (!power) continue;
    const amount = Math.min(power, stats(state, ally).hp - ally.hp);
    if (amount <= 0) {
      addLog(state, `    ${unitLabel(state, ally)}은(는) 이미 멀쩡함`);
      continue;
    }
    ally.hp += amount;
    record(state, 'heal', { unitId: ally.id, amount, by: a.id });
    addLog(state, `    ${unitLabel(state, ally)} ${amount} 수리`);
  }
}
