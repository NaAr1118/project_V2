// 작은 턴 전투(beat.js)에서 한 진영의 행동을 정하는 AI. 행동을 정할 차례인 캐릭터만 정한다.
// - 줄 피해를 발동할 때까지의 턴 수로 나눠 비교하고, 오래 걸릴수록 상대가 자리를 비울 것으로 보아 낮게 침
// - 상대가 무엇을 충전하는지는 보지 않음. 보이는 것(몇 턴째 충전 중인지)만 씀
// - 충전하던 공격이 헛되게 됐고 아직 한참 남았으면 그만두고 새로 정함 (드러난 행동은 그만둘 수 없음)

import { attackableTiles, skillReady, skillTiles } from './aim.js';
import { approach, useful, worth } from './ai-cast.js';
import { dropAct, hasOrder, isIdle, keepOn, turnsLeft, turnsSpent } from './beat.js';
import { canPlan, planAttack, planSkill } from './plan.js';
import { attackOf, hasAttack, secondOf, skillOf, usesSkill } from './skills.js';
import { aliveUnits, defaultPlan, planOf } from './state.js';

const STAY = 0.9; // 한 턴이 지날 때마다 상대가 그 자리에 남아 있을 가능성
const GIVE_UP = 3; // 이보다 적게 남은 충전은 헛되어도 그대로 둠

export function planBeatSide(state, side) {
  const team = aliveUnits(state).filter((v) => v.side === side);
  const foes = aliveUnits(state).filter((u) => u.side !== side);
  const taken = new Set();
  for (const u of team) {
    if (isIdle(state, u) && !hasOrder(state, u)) chooseAct(state, u, foes, taken);
    else if (planOf(state, u).busy && canPlan(state, u) && usesSkill(planOf(state, u)) && turnsLeft(state, u) >= GIVE_UP && worth(state, u, planOf(state, u)) <= 0) {
      dropAct(state, u);
      chooseAct(state, u, foes, taken);
      if (planOf(state, u).action === 'none') keepOn(state, u);
    }
  }
}

/** 상대가 cost 턴 뒤에도 그 자리에 있을 가능성. 막 충전을 시작한 상대는 자리를 지킬 가능성이 큼 */
const stays = (state, v, cost) => STAY ** Math.max(0, cost - (turnsSpent(state, v) === 0 ? 1 : 0));

function chooseAct(state, u, foes, taken) {
  let best = { score: 0, plan: null };
  const look = (ok) => {
    const p = planOf(state, u);
    // 같은 값이면 늘 같은 것만 고르지 않게 조금 흔듦
    const sway = 1 + ((state.turn * 7 + u.id * 5 + p.cost * 3) % 5) * 0.06;
    const score = ok ? (worth(state, u, p, (v) => (v.side === u.side || p.targetId != null ? 1 : stays(state, v, p.cost))) / (p.cost + 1)) * sway : 0;
    if (score > best.score) best = { score, plan: p };
    state.plans[u.id] = defaultPlan(state, u);
  };
  state.plans[u.id] = defaultPlan(state, u);
  if (hasAttack(state, u)) for (const c of attackableTiles(state, u)) if (useful(state, u, attackOf(state, u), c)) look(planAttack(state, u, c.x, c.y));
  for (const skill of [null, 'second']) {
    if (skill && !secondOf(state, u)) continue;
    const def = skillOf(state, u, skill);
    if (!def || !['blast', 'heal'].includes(def.kind) || !def.power || !skillReady(state, u, skill)) continue;
    for (const c of skillTiles(state, u, skill)) if (useful(state, u, def, c)) look(planSkill(state, u, c.x, c.y, { skill }));
  }
  if (best.plan) state.plans[u.id] = best.plan;
  else approach(state, u, foes, taken);
}
