// 간단한 AI: 계획 단계에서 한 진영의 행동을 정한다.
// - 고유 기술(rules.aiSpecials): 크게 다친 아군이 있으면 수리, 두 명 이상 맞힐 수 있으면 범위 공격
// - 사거리 안에 적이 있으면 그 칸을 공격 (체력이 낮은 적 우선). aiSpecials 면 두 턴에 한 번은 충전
// - 없으면 가장 가까운 적 쪽으로 이동
// - 행동 시기는 충전할 때를 빼면 자기 속도 (가장 빠르게)
// - 턴 충전 구조: 큰 기술은 적이 겹쳐 있거나 공격할 적이 없을 때 준비하고, 목표 칸 주변에 적이 있으면 발사
//   상대가 충전을 끝냈으면 두 턴에 한 번은 옆으로 피하고(목표 칸은 모름), 공격은 충전 중인 적을 우선
// - 충전 행동 구조: 공격할 적이 없으면 두 턴에 한 번은 다가가는 대신 충전 (감시 구역 안에서는 하지 않음)
// - 감시 표식이 붙으면(행동이 공개될 예정) 피하기 쉬운 충전 공격은 하지 않고, 이동할 때는 구역 밖을 고른다

import { hexDistance } from '../hex.js';
import { attackAim, attackReaches, skillReady, skillTiles, linePath, skillAim } from './aim.js';
import { canCharge } from './damage.js';
import { moveTiles, reachableTiles } from './paths.js';
import { canChargeUp, planAttack, planCharge, planSkill, planMove, setTiming } from './plan.js';
import { attackOf, ownSkillOf, heavyOf, moveOf, planMoveOf, skillOf } from './skills.js';
import { aliveUnits, cellOf, defaultPlan, key, planOf, speedOf, stats, unitAt } from './state.js';
import { chargeBlocked, inWatchZone, isMarked } from './zones.js';

const AI_CHARGE = 2; // 충전할 때 늦추는 시기 수
const DODGE_RANGE = 3; // 충전을 끝낸 적에게서 이 거리 안이면 피할 수 있음

export function planSide(state, side) {
  const mine = aliveUnits(state).filter((u) => u.side === side);
  const foes = aliveUnits(state).filter((u) => u.side !== side);
  const taken = new Set();
  for (const u of mine) {
    const end = planUnit(state, u, foes, taken);
    if (stats(state, u).again) planAgain(state, u, foes, taken, end);
  }
}

/** 한 캐릭터의 행동을 정하고, 그 행동이 끝났을 때 서 있을 칸을 돌려준다 */
function planUnit(state, u, foes, taken) {
  const specials = !!state.data.rules.aiSpecials;
  const stay = { x: u.x, y: u.y };
  setTiming(state, u, speedOf(state, u));
  const marked = isMarked(state, u);
  const slowTurn = isSlowTurn(state, u);
  if (specials && planAiSkill(state, u, foes)) return stay;
  if (specials && slowTurn && !u.windup && foes.some((f) => f.windup && hexDistance(u, f) <= DODGE_RANGE) && planDodge(state, u, taken)) return planOf(state, u).path.at(-1);
  const reach = foes.filter((f) => attackReaches(state, u, f)).sort((a, b) => !!b.windup - !!a.windup || a.hp - b.hp);
  if (reach.length) {
    const at = attackAim(state, u) === 'self' ? u : reach[0];
    planAttack(state, u, at.x, at.y);
    if (specials && slowTurn && !marked && canCharge(state, u)) setTiming(state, u, speedOf(state, u) - AI_CHARGE);
    return stay;
  }
  if (specials && slowTurn && !stats(state, u).again && canChargeUp(state, u) && !chargeBlocked(state, u) && planCharge(state, u)) return stay;
  const target = foes.slice().sort((a, b) => hexDistance(u, a) - hexDistance(u, b))[0];
  if (!target) return stay;
  const [, maxR] = attackOf(state, u).range;
  let best = null;
  for (const { x, y, to, rams } of moveChoices(state, u)) {
    const k = key(x, y);
    if (taken.has(k)) continue;
    const d = hexDistance({ x, y }, target);
    const watched = marked && state.zones.some((z) => z.side !== u.side && inWatchZone(z, x, y));
    const score = Math.abs(d - maxR) + (attackReaches(state, u, target, { x, y }) ? 0 : 0.5) + (watched ? 10 : 0) - rams;
    if (!best || score < best.score) best = { score, to, k };
  }
  if (!best) return stay;
  taken.add(best.k);
  planMove(state, u, best.to.x, best.to.y);
  return cellOf(best.k);
}

/** 두 턴에 한 번 오는, 충전이나 회피를 하는 턴 */
const isSlowTurn = (state, u) => (state.turn + u.id) % 2 === 1;

/**
 * 한 턴에 두 번 행동하는 캐릭터의 두 번째 행동 (again.js). 첫 행동을 마친 모습이라고 치고 정한다.
 * 충전하는 턴에는 충전으로 끝내서, 다음 턴에 큰 공격이 온다는 것이 전장에 보임
 */
function planAgain(state, u, foes, taken, end) {
  const first = planOf(state, u);
  const now = { x: u.x, y: u.y, stage: u.stage, cooldown: u.cooldown };
  const steps = first.action === 'move' && planMoveOf(state, u).type === 'walk' ? first.path.length : 1;
  Object.assign(u, end);
  if (first.action !== 'none') u.stage = 0;
  if (first.action === 'skill') u.cooldown = 1;
  state.plans[u.id] = defaultPlan(state, u);
  const rest = state.data.rules.aiSpecials && isSlowTurn(state, u) && canChargeUp(state, u) && !chargeBlocked(state, u);
  if (!rest || !planCharge(state, u)) planUnit(state, u, foes, taken);
  const timing = Math.min(stats(state, u).again, first.timing - steps);
  first.next = timing < 1 ? null : { ...planOf(state, u), timing };
  Object.assign(u, now);
  state.plans[u.id] = first;
}

/** 고를 수 있는 이동: [{ x, y: 멈출 칸, to: 고를 칸, rams: 돌진으로 부딪히는 횟수 }]. 제자리는 이동하지 않음 */
function moveChoices(state, u) {
  const { type, range } = moveOf(state, u);
  const stay = { x: u.x, y: u.y, to: u, rams: 0 };
  if (type !== 'dash') return [stay, ...moveTiles(state, u).filter((c) => type !== 'leap' || !unitAt(state, c.x, c.y)).map((c) => ({ ...c, to: c, rams: 0 }))];
  return [stay, ...[0, 1, 2, 3, 4, 5].flatMap((dir) => {
    const path = linePath(state, u, dir, range);
    const wall = path.findIndex((c) => unitAt(state, c.x, c.y));
    const free = wall < 0 ? path : path.slice(0, wall);
    const rams = wall >= 0 && unitAt(state, path[wall].x, path[wall].y).side !== u.side ? range - wall : 0;
    return free.length || rams ? [{ ...(free.at(-1) ?? { x: u.x, y: u.y }), to: path[0], rams }] : [];
  })];
}

/** 빈 옆 칸으로 비킨다 */
function planDodge(state, u, taken) {
  const spots = [...reachableTiles(state, u).keys()].filter((k) => {
    const { x, y } = cellOf(k);
    return !unitAt(state, x, y) && !taken.has(k);
  });
  if (!spots.length) return false;
  const k = spots[(state.turn + u.id) % spots.length];
  taken.add(k);
  const { x, y } = cellOf(k);
  return planMove(state, u, x, y);
}

/** 수리·범위 공격 기술을 쓸 만하면 계획하고 true */
function planAiSkill(state, u, foes) {
  const dev = heavyOf(state, u) ? ownSkillOf(state, u) : skillOf(state, u);
  if (!skillReady(state, u)) return false;
  const tiles = skillTiles(state, u);
  if (dev.kind === 'heal') {
    const lost = (t) => { const a = unitAt(state, t.x, t.y); return stats(state, a).hp - a.hp; };
    if (skillAim(state, dev) === 'self') return aliveUnits(state).some((a) => a.side === u.side && hexDistance(u, a) <= 1 && lost(a) >= dev.power) && planSkill(state, u, u.x, u.y);
    const best = tiles.sort((a, b) => lost(b) - lost(a))[0];
    return !!best && lost(best) >= dev.power && planSkill(state, u, best.x, best.y);
  }
  if (dev.kind === 'blast') {
    const caught = (t) => foes.filter((f) => hexDistance(t, f) <= (dev.splashRadius ?? 1)).length;
    if (u.windup) return caught(u.windup) > 0 && planSkill(state, u, u.windup.x, u.windup.y);
    const best = tiles.filter((t) => foes.some((f) => f.x === t.x && f.y === t.y)).sort((a, b) => caught(b) - caught(a))[0];
    return !!best && caught(best) >= (heavyOf(state, u) && !foes.some((f) => attackReaches(state, u, f)) ? 1 : 2) && planSkill(state, u, best.x, best.y);
  }
  return false;
}
