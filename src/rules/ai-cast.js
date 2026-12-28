// 충전 전투(cast.js)에서 한 진영의 행동을 정하는 AI.
// - 충전해 둔 행동은 맞을 상대가 남아 있으면 발동하고, 없으면 버리고 새로 정함 (드러난 행동은 바꿀 수 없음)
// - 충전이 없으면: 크게 다친 아군 수리 → 가장 많이 때릴 수 있는 공격 → 다음에 때릴 수 있는 자리로 이동
// - 충전 중인 적은 자리를 지킬 가능성이 커서 먼저 노림
// - 엘리트는 발동한 턴의 두 번째 행동으로 다시 충전하므로(nextCharge) 턴마다 발동함

import { hexDistance } from '../hex.js';
import { attackableTiles, attackReaches, skillReady, skillTiles } from './aim.js';
import { moveChoices } from './paths.js';
import { canPlan, planAttack, planMove, planSkill } from './plan.js';
import { attackOf, hasAttack, planSkillOf, secondOf, skillOf } from './skills.js';
import { aliveUnits, defaultPlan, key, planOf, speedOf, stats, unitAt } from './state.js';
import { targetsUnit } from './threat.js';

export function planCastSide(state, side) {
  const foes = aliveUnits(state).filter((u) => u.side !== side);
  const taken = new Set();
  for (const u of aliveUnits(state).filter((v) => v.side === side)) {
    const p = planOf(state, u);
    if (p.release && (!canPlan(state, u) || p.action === 'move' || worth(state, u, p) > 0)) {
      const second = Math.min(stats(state, u).again ?? 0, p.timing - 1);
      if (second >= 1) p.next = { ...defaultPlan(state, u), action: 'charge', timing: second }; // 무엇을 충전할지는 발동한 뒤에 정함
    } else choose(state, u, foes, taken);
  }
}

/** 이 계획이 지금 위치에서 얼마나 쓸모 있는지: 줄 피해(남은 체력까지), 쓰러뜨리면 덤, 같은 편이 맞으면 손해. weight: 적마다 치는 값 */
export function worth(state, u, plan, weight = (v) => (v.prep ? 1.3 : 1)) {
  const now = state.plans[u.id];
  state.plans[u.id] = plan;
  const def = planSkillOf(state, u);
  let sum = 0;
  for (const v of aliveUnits(state)) {
    if (v === u || !targetsUnit(state, u, v)) continue;
    if (def.kind === 'heal') {
      if (v.side === u.side) sum += Math.min(def.power, stats(state, v).hp - v.hp) - def.power / 2;
      continue;
    }
    if (v.side === u.side && plan.dir == null) continue;
    const full = plan.dir != null || plan.targetId === v.id || (plan.target.x === v.x && plan.target.y === v.y) || def.aim === 'self';
    const hit = Math.min(v.hp, Math.floor((def.power ?? def.damage) * (full ? 1 : def.splash ?? 0.5)));
    if (!hit) continue;
    sum += (v.side === u.side ? -1 : weight(v)) * (hit + (hit >= v.hp ? 3 : 0));
  }
  state.plans[u.id] = now;
  return sum;
}

function choose(state, u, foes, taken) {
  let best = { score: 0, plan: null };
  const look = (ok) => {
    const p = planOf(state, u);
    const score = ok ? worth(state, u, p.ready ?? p) : 0;
    if (score > best.score) best = { score, plan: p };
    state.plans[u.id] = defaultPlan(state, u);
  };
  state.plans[u.id] = defaultPlan(state, u);
  if (hasAttack(state, u)) for (const c of attackableTiles(state, u)) if (useful(state, u, attackOf(state, u), c)) look(planAttack(state, u, c.x, c.y));
  for (const skill of [null, secondOf(state, u) ? 'second' : null].filter((s, i) => !i || s)) {
    const def = skillOf(state, u, skill);
    if (!def || !['blast', 'heal'].includes(def.kind) || !def.power || !skillReady(state, u, skill)) continue;
    for (const c of skillTiles(state, u, skill)) if (useful(state, u, def, c)) look(planSkill(state, u, c.x, c.y, { skill }));
  }
  if (best.plan) state.plans[u.id] = best.plan;
  else approach(state, u, foes, taken);
  const { ready } = planOf(state, u);
  // 발동할 시기도 미리 정해 둠. 걷는 이동은 시기가 모자라면 칸을 버리므로 가장 빠르게
  const slow = ready?.action === 'move' ? 0 : (state.turn + u.id) % 2;
  if (ready) ready.timing = Math.max(1, speedOf(state, u) - slow);
}

/** 따져 볼 만한 칸: 방향은 옆 칸만, 범위와 대상은 캐릭터가 있는 칸만 */
export const useful = (state, u, def, c) => (def.aim === 'line' ? hexDistance(u, c) === 1 : def.aim === 'self' || !!unitAt(state, c.x, c.y));

/** 다음에 때릴 수 있는 자리로 이동하는 계획 */
export function approach(state, u, foes, taken) {
  const target = foes.slice().sort((a, b) => hexDistance(u, a) - hexDistance(u, b) || a.hp - b.hp)[0];
  if (!target) return;
  const reach = hasAttack(state, u) ? attackOf(state, u).range[1] : 3;
  let best = null;
  for (const c of moveChoices(state, u)) {
    if (taken.has(key(c.x, c.y))) continue;
    const score = Math.abs(hexDistance(c, target) - reach) * 2 - c.rams - (foes.some((f) => attackReaches(state, u, f, c)) ? 3 : 0);
    if (!best || score < best.score) best = { ...c, score };
  }
  if (!best || (best.x === u.x && best.y === u.y && !best.rams)) return;
  taken.add(key(best.x, best.y));
  planMove(state, u, best.to.x, best.to.y);
}

/**
 * 엘리트가 발동을 마친 뒤, 같은 턴의 두 번째 행동으로 할 충전을 정한다 (again.js).
 * 다음 턴에 발동할 것이라 이번 턴의 싸움에는 영향이 없고, 발동하고 선 자리에서 정해야 헛되지 않음
 */
export function nextCharge(state, u, timing) {
  const now = { ...state, phase: 'plan', plans: { ...state.plans } }; // 계획 함수는 계획 단계에서만 되므로
  choose(now, u, aliveUnits(state).filter((v) => v.side !== u.side), new Set());
  return { ...now.plans[u.id], timing };
}
