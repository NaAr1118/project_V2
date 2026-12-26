// 공격과 장치 처리. 같은 시기의 공격·장치는 모두 계산한 뒤 한꺼번에 적용한다 (서로 쓰러뜨릴 수 있음).
//   1) 예측 판정  2) 한 명씩 누구를 얼마나 맞히는지 계산(strike·useDevice)  3) 피해 → 수리 → 노출·기절·밀려남 적용

import { hexDistance, hexNeighbors } from '../hex.js';
import { showForm, spendStage, startCooldown } from './acting.js';
import { linePath } from './aim.js';
import { chargeOf, computeDamage, deviceDamage } from './damage.js';
import { triggerWatches } from './predict.js';
import { delayUnit, knockDest, shove, stunUnit } from './shove.js';
import { attackOf, baseSkillOf, planDeviceOf } from './skills.js';
import {
  addLog, aliveUnits, alliesNear, barrierAt, foesNear, inBounds, planOf, record, stats, unitAt, unitLabel,
} from './state.js';
import { scoreRivals } from './synergy.js';
import { chained } from './threat.js';
import { isBasicOnly, logBasicOnly } from './zones.js';

/**
 * hits  : [{ a, victim, damage }] 이미 모인 피해(도착 피해·반격 등)에 더해 함께 적용
 * after : 피해를 적용한 뒤에 처리할 것 { heals, knocks, stuns, exposes }
 */
export function resolveActions(state, allActors, timing, hits, after) {
  // 예측 판정을 먼저 모두 끝낸 뒤(노출 등) 피해를 계산 — 같은 시기는 동시 처리
  const reflected = new Set();
  const actors = allActors.filter((a) => {
    const r = triggerWatches(state, a, planOf(state, a).action, null, hits);
    if (r.reflect) reflected.add(a);
    return !r.cancel;
  });
  for (const a of actors) {
    if (planOf(state, a).action === 'attack') strike(state, a, reflected.has(a), hits, after);
    else useDevice(state, a, timing, hits, after);
  }
  applyHits(state, hits);
  applyHeals(state, after.heals);
  applyAftermath(state, after, timing);
}

/** 그 칸에서 a 의 공격에 맞을 캐릭터 (없으면 null) */
function victimAt(state, a, x, y) {
  const v = unitAt(state, x, y);
  return v && (v.side !== a.side || state.data.rules.friendlyFire) ? v : null;
}

// ---------- 공격 ----------

function strike(state, a, reflected, hits, after) {
  const plan = planOf(state, a);
  const { target } = plan;
  const basicOnly = isBasicOnly(state, a);
  const victim = victimAt(state, a, target.x, target.y);
  const atk = attackOf(state, a);
  if (!basicOnly) showForm(state, a, atk);
  if (atk.lunge) lungeTo(state, a, target);
  const marks = attackMarks(state, a, atk, plan, victim);
  spendStage(state, a);
  if (!marks.length) {
    addLog(state, `  ${unitLabel(state, a)}의 공격이 빗나감${atk.aim === 'self' ? '' : ' (빈 칸)'}`);
    record(state, 'miss', { attackerId: a.id, x: target.x, y: target.y });
    return;
  }
  const charge = basicOnly ? 0 : chargeOf(state, a);
  const boost = basicOnly ? 0 : atk.damage - stats(state, a).damage;
  if (basicOnly && chargeOf(state, a) > 0) logBasicOnly(state, a, '충전 보너스 없음');
  if (basicOnly && atk.form) logBasicOnly(state, a, '강화 효과 없음');
  if (charge > 0) addLog(state, `  ${unitLabel(state, a)}: 충전 ${charge}단계 공격`);
  if (atk.form) addLog(state, `  ${unitLabel(state, a)}: [${atk.name}]`);
  if (reflected) {
    // 피해 반사: 공격자가 자기 공격을 그대로 맞음
    hits.push({ a, victim: a, damage: computeDamage(state, a, a, charge, boost), reflected: true });
    return;
  }
  // 기본 행동만: 강화로 늘어난 대상과 부가 효과가 빠지고 하나만 맞힘
  for (const { v, ratio } of basicOnly ? marks.slice(0, 1) : marks) {
    const damage = ratio === 1 ? computeDamage(state, a, v, charge, boost) : deviceDamage(state, a, v, Math.floor(atk.damage * ratio));
    hits.push({ a, victim: v, damage });
    if (basicOnly) continue;
    if (atk.knock) after.knocks.push({ v, from: { x: a.x, y: a.y }, dir: atk.pierce ? plan.dir : null, by: a.id });
    if (atk.stun && v === victim) after.stuns.push({ v, by: a.id });
    if (atk.expose) after.exposes.push({ v, by: a.id });
  }
}

/** 공격이 맞히는 적들: [{ v, ratio }]. victim 은 목표 칸의 적 (없을 수 있음) */
function attackMarks(state, a, atk, plan, victim) {
  const all = (list) => list.map((v) => ({ v, ratio: 1 }));
  if (atk.aim === 'self') return all(foesNear(state, a));
  if (atk.pierce && plan.dir != null) {
    return all(linePath(state, a, plan.dir, atk.range[1]).map((c) => unitAt(state, c.x, c.y)).filter((v) => v && v.side !== a.side));
  }
  const near = atk.splash ? foesNear(state, a, 1, plan.target).filter((v) => v !== victim).map((v) => ({ v, ratio: atk.splash })) : [];
  return victim ? [...all([victim, ...chained(state, a, victim, atk.chain ?? 0)]), ...near] : near;
}

/** 대상 옆의 빈 칸 중 가장 가까운 곳으로 뛰어든다 */
function lungeTo(state, a, target) {
  if (hexDistance(a, target) <= 1) return;
  const spot = hexNeighbors(target.x, target.y)
    .filter((c) => inBounds(state, c.x, c.y) && !unitAt(state, c.x, c.y) && !barrierAt(state, c.x, c.y))
    .sort((m, n) => hexDistance(a, m) - hexDistance(a, n))[0];
  if (!spot) return;
  record(state, 'lunge', { unitId: a.id, path: [{ x: a.x, y: a.y }, { x: spot.x, y: spot.y }] });
  Object.assign(a, { x: spot.x, y: spot.y });
}

// ---------- 장치 ----------

function useDevice(state, a, timing, hits, after) {
  const { skill, target } = planOf(state, a);
  const basicOnly = isBasicOnly(state, a);
  const dev = basicOnly ? baseSkillOf(state, a, skill) : planDeviceOf(state, a);
  if (skill === 'fire') a.windup = null;
  else startCooldown(a, dev);
  addLog(state, `  ${unitLabel(state, a)}: [${dev.name}]`);
  if (!basicOnly) showForm(state, a, dev);
  spendStage(state, a);
  const radius = basicOnly ? 0 : dev.aim === 'self' ? 1 : dev.splashRadius ?? (dev.kind === 'blast' ? 1 : 0);
  record(state, 'device', { attackerId: a.id, kind: dev.kind, self: dev.aim === 'self', x: target.x, y: target.y, radius });
  if (basicOnly) {
    // 기본 행동만: blast 는 목표 칸 피해만 남고, 나머지 장치는 효과 자체가 부가 효과라 사라짐
    logBasicOnly(state, a, dev.kind === 'blast' ? '범위 피해 없음' : '장치 효과 없음');
    if (dev.kind !== 'blast') return;
  }
  DEVICE_EFFECTS[dev.kind]?.(state, a, dev, target, { basicOnly, timing, hits, after });
}

/** 장치 종류(kind)별 효과. 새 종류는 여기에 더함 */
const DEVICE_EFFECTS = {
  /** 목표 칸에 피해, 주변 6칸(splashRadius)의 적에게 splash 비율만큼 피해 */
  blast(state, a, dev, target, { basicOnly, hits, after }) {
    const center = victimAt(state, a, target.x, target.y);
    if (center) hits.push({ a, victim: center, damage: deviceDamage(state, a, center, dev.power) });
    for (const v of basicOnly ? [] : aliveUnits(state)) {
      const d = hexDistance(target, v);
      if (d < 1 || d > (dev.splashRadius ?? 1) || !victimAt(state, a, v.x, v.y)) continue;
      hits.push({ a, victim: v, damage: deviceDamage(state, a, v, Math.floor(dev.power * (dev.splash ?? 0.5))) });
      if (dev.knock) after.knocks.push({ v, from: target, by: a.id });
    }
    if (!hits.some((h) => h.a === a)) addLog(state, '    맞은 적 없음');
  },
  /** 목표 칸의 아군(aim 'self' 면 자신과 주변 아군) 체력을 power 만큼 회복 */
  heal(state, a, dev, target, { after }) {
    const ally = unitAt(state, target.x, target.y);
    const allies = dev.aim === 'self' ? alliesNear(state, a) : ally && ally.side === a.side ? [ally] : [];
    for (const v of allies) after.heals.push({ a, ally: v, amount: dev.power, shield: dev.shield });
    if (!allies.length) addLog(state, '    수리할 대상이 없음');
  },
  /** 목표 칸(splashRadius 가 있으면 그 안)의 적이 아직 행동 전이면 행동 시기를 power 만큼 늦춤 */
  delay(state, a, dev, target, { timing }) {
    const victims = dev.splashRadius ? foesNear(state, a, dev.splashRadius, target) : [victimAt(state, a, target.x, target.y)].filter(Boolean);
    if (!victims.length) addLog(state, '    빗나감 (빈 칸)');
    for (const v of victims) delayUnit(state, v, dev.power, timing, a.id);
  },
  /** 목표 칸에 증기 장막: 다음 턴이 끝날 때까지 아무도 그 칸으로 이동할 수 없음 */
  barrier(state, a, dev, target) {
    state.barriers = state.barriers.filter((b) => !(b.x === target.x && b.y === target.y));
    state.barriers.push({ x: target.x, y: target.y, until: state.turn + (dev.duration ?? 1) });
  },
};

// ---------- 결과 적용 ----------

function applyHits(state, hits) {
  const standing = aliveUnits(state);
  for (const h of hits) {
    const { victim } = h;
    const blocked = Math.min(victim.shield?.amount ?? 0, h.damage);
    if (blocked) {
      victim.shield.amount -= blocked;
      h.damage -= blocked;
      addLog(state, `  ${unitLabel(state, victim)}: 보호막이 ${blocked} 막음`);
      record(state, 'status', { unitId: victim.id, text: `보호막 -${blocked}`, by: h.a.id });
    }
    victim.hp = Math.max(0, victim.hp - h.damage);
    record(state, 'hit', { attackerId: h.a.id, victimId: victim.id, damage: h.damage, counter: !!h.counter });
    const how = h.reflected ? ' (반사)' : h.counter ? ' (반격)' : '';
    addLog(state, `  ${unitLabel(state, h.a)} → ${unitLabel(state, victim)}: ${h.damage} 피해${how}${victim.hp === 0 ? ' (쓰러짐!)' : ''}`);
  }
  scoreRivals(state, hits, standing.filter((v) => v.hp <= 0));
}

function applyHeals(state, heals) {
  for (const { a, ally, amount: power, shield } of heals) {
    if (ally.hp <= 0) continue;
    if (shield) {
      ally.shield = { amount: Math.max(shield, ally.shield?.amount ?? 0), until: state.turn + 1 };
      record(state, 'status', { unitId: ally.id, text: `보호막 ${ally.shield.amount}`, by: a.id });
      addLog(state, `    ${unitLabel(state, ally)}: 보호막 ${ally.shield.amount}`);
    }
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

/** 피해를 모두 적용한 뒤: 아직 서 있는 캐릭터의 노출, 기절, 밀려남 */
function applyAftermath(state, { exposes, stuns, knocks }, timing) {
  record(state, 'mark', { name: 'after' });
  const alive = ({ v }) => v.hp > 0;
  for (const { v, by } of exposes.filter(alive)) {
    v.exposed = true;
    addLog(state, `    ${unitLabel(state, v)}: 노출`);
    record(state, 'status', { unitId: v.id, text: '노출', by });
  }
  for (const { v, by } of stuns.filter(alive)) {
    addLog(state, `    ${unitLabel(state, v)}: 기절${stunUnit(state, v, timing, by) ? ' (예정 행동 취소)' : ''}`);
  }
  shove(state, knocks.filter(alive).map((k) => ({ v: k.v, to: knockDest(state, k), by: k.by })), timing);
}
