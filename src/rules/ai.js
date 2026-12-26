// 간단한 AI: 계획 단계에서 한 진영의 행동을 정한다.
// - 장치(rules.aiSpecials): 크게 다친 아군이 있으면 수리, 두 명 이상 맞힐 수 있으면 범위 공격
// - 사거리 안에 적이 있으면 그 칸을 공격 (체력이 낮은 적 우선). aiSpecials 면 두 턴에 한 번은 충전
// - 없으면 가장 가까운 적 쪽으로 이동
// - 행동 시기는 충전할 때를 빼면 자기 속도 (가장 빠르게)
// - 턴 충전 구조: 큰 기술은 적이 겹쳐 있거나 공격할 적이 없을 때 준비하고, 목표 칸 주변에 적이 있으면 발사
//   상대가 충전을 끝냈으면 두 턴에 한 번은 옆으로 피하고(목표 칸은 모름), 공격은 충전 중인 적을 우선
// - 충전 행동 구조: 공격할 적이 없으면 두 턴에 한 번은 다가가는 대신 충전 (감시 구역 안에서는 하지 않음)
// - 감시 표식이 붙으면(행동이 공개될 예정) 피하기 쉬운 충전 공격은 하지 않고, 이동할 때는 구역 밖을 고른다

import { hexDistance } from '../hex.js';
import { attackAim, attackReaches, deviceReady, deviceTiles, linePath, skillAim } from './aim.js';
import { canCharge } from './damage.js';
import { moveTiles, reachableTiles } from './paths.js';
import { canChargeUp, planAttack, planCharge, planDevice, planMove, setTiming } from './plan.js';
import { attackOf, canBoostMove, deviceOf, heavyOf, moveOf, skillOf } from './skills.js';
import { aliveUnits, cellOf, key, speedOf, stats, unitAt } from './state.js';
import { chargeBlocked, inWatchZone, isMarked } from './zones.js';

const AI_CHARGE = 2; // 충전할 때 늦추는 시기 수
const DODGE_RANGE = 3; // 충전을 끝낸 적에게서 이 거리 안이면 피할 수 있음

export function planSide(state, side) {
  const mine = aliveUnits(state).filter((u) => u.side === side);
  const foes = aliveUnits(state).filter((u) => u.side !== side);
  const specials = !!state.data.rules.aiSpecials;
  const taken = new Set();
  for (const u of mine) {
    setTiming(state, u, speedOf(state, u));
    const marked = isMarked(state, u);
    const slowTurn = (state.turn + u.id) % 2 === 1;
    if (specials && planAiDevice(state, u, foes)) continue;
    if (specials && slowTurn && !u.windup && foes.some((f) => f.windup && hexDistance(u, f) <= DODGE_RANGE) && planDodge(state, u, taken)) continue;
    const reach = foes.filter((f) => attackReaches(state, u, f)).sort((a, b) => !!b.windup - !!a.windup || a.hp - b.hp);
    if (reach.length) {
      const at = attackAim(state, u) === 'self' ? u : reach[0];
      planAttack(state, u, at.x, at.y);
      if (specials && slowTurn && !marked && canCharge(state, u)) setTiming(state, u, speedOf(state, u) - AI_CHARGE);
      continue;
    }
    if (specials && slowTurn && canChargeUp(state, u) && !chargeBlocked(state, u) && planCharge(state, u)) continue;
    const target = foes.slice().sort((a, b) => hexDistance(u, a) - hexDistance(u, b))[0];
    if (!target) continue;
    const [, maxR] = attackOf(state, u).range;
    // 멀리 있으면 충전을 강화 이동에 씀
    const boost = specials && canBoostMove(state, u) && hexDistance(u, target) - maxR >= 2;
    let best = null;
    for (const { x, y, to, rams } of moveChoices(state, u, boost)) {
      const k = key(x, y);
      if (taken.has(k)) continue;
      const d = hexDistance({ x, y }, target);
      const watched = marked && state.zones.some((z) => z.side !== side && inWatchZone(z, x, y));
      const score = Math.abs(d - maxR) + (attackReaches(state, u, target, { x, y }) ? 0 : 0.5) + (watched ? 10 : 0) - rams;
      if (!best || score < best.score) best = { score, to, k };
    }
    if (best) {
      taken.add(best.k);
      planMove(state, u, best.to.x, best.to.y, boost);
    }
  }
}

/** 고를 수 있는 이동: [{ x, y: 멈출 칸, to: 고를 칸, rams: 돌진으로 부딪히는 횟수 }]. 제자리는 이동하지 않음 */
function moveChoices(state, u, boost) {
  const { type, range } = moveOf(state, u, boost);
  const stay = { x: u.x, y: u.y, to: u, rams: 0 };
  if (type !== 'dash') return [stay, ...moveTiles(state, u, boost).filter((c) => type !== 'leap' || !unitAt(state, c.x, c.y)).map((c) => ({ ...c, to: c, rams: 0 }))];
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

/** 수리·범위 공격 장치를 쓸 만하면 계획하고 true */
function planAiDevice(state, u, foes) {
  const dev = heavyOf(state, u) ? deviceOf(state, u) : skillOf(state, u);
  if (!deviceReady(state, u)) return false;
  const tiles = deviceTiles(state, u);
  if (dev.kind === 'heal') {
    const lost = (t) => { const a = unitAt(state, t.x, t.y); return stats(state, a).hp - a.hp; };
    if (skillAim(state, dev) === 'self') return aliveUnits(state).some((a) => a.side === u.side && hexDistance(u, a) <= 1 && lost(a) >= dev.power) && planDevice(state, u, u.x, u.y);
    const best = tiles.sort((a, b) => lost(b) - lost(a))[0];
    return !!best && lost(best) >= dev.power && planDevice(state, u, best.x, best.y);
  }
  if (dev.kind === 'blast') {
    const caught = (t) => foes.filter((f) => hexDistance(t, f) <= (dev.splashRadius ?? 1)).length;
    if (u.windup) return caught(u.windup) > 0 && planDevice(state, u, u.windup.x, u.windup.y);
    const best = tiles.filter((t) => foes.some((f) => f.x === t.x && f.y === t.y)).sort((a, b) => caught(b) - caught(a))[0];
    return !!best && caught(best) >= (heavyOf(state, u) && !foes.some((f) => attackReaches(state, u, f)) ? 1 : 2) && planDevice(state, u, best.x, best.y);
  }
  return false;
}
