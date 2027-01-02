// 한 진영의 행동을 정하는 AI. 행동을 정할 차례인 캐릭터만 정한다.
// - 줄 피해를 발동할 때까지의 턴 수로 나눠 비교하고, 오래 걸릴수록 상대가 자리를 비울 것으로 보아 낮게 침
// - 상대가 무엇을 충전하는지는 보지 않음. 보이는 것(몇 턴째 충전 중인지)만 씀
// - 충전하던 공격이 헛되게 됐고 아직 한참 남았으면 그만두고 새로 정함

import { hexDistance, hexStep } from '../hex.js';
import { attackableTiles, attackReaches, skillReady, skillTiles } from './aim.js';
import { dropAct, hasOrder, isIdle, keepOn, turnsLeft, turnsSpent } from './battle.js';
import { bodyAhead } from './body.js';
import { moveChoices } from './paths.js';
import { canPlan, planAttack, planMove, planSkill } from './plan.js';
import { attackOf, isMovingOn, moveOf, planSkillOf, skillOf, usesSkill } from './skills.js';
import { aliveUnits, apart, cellsOf, defaultPlan, key, planOf, stats, unitAt } from './state.js';
import { targetsUnit } from './threat.js';

const STAY = 0.9; // 한 턴이 지날 때마다 상대가 그 자리에 남아 있을 가능성
const GIVE_UP = 3; // 이보다 적게 남은 충전은 헛되어도 그대로 둠

/** value: 상대마다 얼마나 먼저 노릴지의 배수 (자동 대전에서 작전을 비교할 때 씀) */
export function planSide(state, side, value = () => 1) {
  const team = aliveUnits(state).filter((v) => v.side === side);
  const foes = aliveUnits(state).filter((u) => u.side !== side);
  const taken = new Set();
  for (const u of team) {
    if (isIdle(state, u) && !hasOrder(state, u)) chooseAct(state, u, foes, taken, value);
    else if (planOf(state, u).busy && canPlan(state, u) && usesSkill(planOf(state, u)) && turnsLeft(state, u) >= GIVE_UP && worth(state, u, planOf(state, u)) <= 0) {
      dropAct(state, u);
      chooseAct(state, u, foes, taken, value);
      if (planOf(state, u).action === 'none') keepOn(state, u);
    }
  }
}

/** 상대가 cost 턴 뒤에도 그 자리에 있을 가능성. 막 충전을 시작한 상대는 자리를 지킬 가능성이 큼 */
const stays = (state, v, cost) => STAY ** Math.max(0, cost - (turnsSpent(state, v) === 0 ? 1 : 0));

function chooseAct(state, u, foes, taken, value) {
  let best = { score: 0, plan: null };
  const look = (ok) => {
    const p = planOf(state, u);
    // 같은 값이면 늘 같은 것만 고르지 않게 조금 흔듦
    const sway = 1 + ((state.turn * 7 + u.id * 5 + p.cost * 3) % 5) * 0.06;
    const score = ok ? (worth(state, u, p, (v) => ((v.side === u.side ? 1 : value(v)) * (v.side === u.side || p.targetId != null || v.body ? 1 : stays(state, v, p.cost)))) / (p.cost + 1)) * sway : 0;
    if (score > best.score) best = { score, plan: p };
    state.plans[u.id] = defaultPlan();
  };
  state.plans[u.id] = defaultPlan();
  for (const c of attackableTiles(state, u)) if (useful(state, u, attackOf(state, u), c)) look(planAttack(state, u, c.x, c.y));
  for (const skill of [null, 'second']) {
    const def = skillOf(state, u, skill);
    if (!def || !['blast', 'heal', 'shot'].includes(def.kind) || !def.power || !skillReady(state, u, skill)) continue;
    for (const c of skillTiles(state, u, skill)) if (useful(state, u, def, c)) look(planSkill(state, u, c.x, c.y, { skill }));
  }
  if (best.plan) state.plans[u.id] = best.plan;
  else if (u.body) advance(state, u, foes);
  else approach(state, u, foes, taken, value);
}

/** 이 계획이 지금 위치에서 얼마나 쓸모 있는지: 줄 피해(남은 체력까지), 쓰러뜨리면 덤, 같은 편이 맞으면 손해. weight: 적마다 치는 값 */
function worth(state, u, plan, weight = () => 1) {
  const now = state.plans[u.id];
  state.plans[u.id] = plan;
  const def = planSkillOf(state, u);
  let sum = 0;
  for (const v of aliveUnits(state)) {
    if (v === u || !targetsUnit(state, u, v)) continue;
    if (def.kind === 'heal') {
      const lost = stats(state, v).hp - v.hp;
      // 되풀이하는 수리는 여러 번 할 만큼 다쳤을 때만
      if (v.side === u.side) sum += def.channel ? (lost >= def.power * 2 ? def.power : 0) : Math.min(def.power, lost) - def.power / 2;
      continue;
    }
    if (v.side === u.side && plan.dir == null) continue;
    const full = plan.dir != null || plan.targetId === v.id || cellsOf(v).some((c) => c.x === plan.target.x && c.y === plan.target.y) || def.aim === 'self';
    const hit = Math.min(v.hp, Math.floor((def.power ?? def.damage) * (full ? 1 : def.splash)));
    if (!hit) continue;
    sum += (v.side === u.side ? -1 : weight(v)) * (hit + (hit >= v.hp ? 3 : 0));
  }
  state.plans[u.id] = now;
  return sum;
}

/** 따져 볼 만한 칸: 방향은 옆 칸만, 범위와 대상은 캐릭터가 있는 칸만 */
const useful = (state, u, def, c) => (def.aim === 'line' ? hexDistance(u, c) === 1 : def.aim === 'self' || !!unitAt(state, c.x, c.y));

/** 다음에 때릴 수 있는 자리로 이동하는 계획 */
function approach(state, u, foes, taken, value) {
  const target = foes.slice().sort((a, b) => value(b) - value(a) || apart(u, a) - apart(u, b) || a.hp - b.hp)[0];
  if (!target) return;
  const reach = attackOf(state, u).range[1];
  let best = null;
  for (const c of moveChoices(state, u)) {
    if (taken.has(key(c.x, c.y))) continue;
    const score = Math.abs(apart(c, target) - reach) * 2 - c.rams - (foes.some((f) => attackReaches(state, u, f, c)) ? 3 : 0)
      + (isMovingOn(u) ? ((state.turn * 5 + u.id * 3 + c.x * 7 + c.y * 11) % 5) * 0.5 : 0); // 이어서 이동하면 조금 흔들어 같은 자리를 오가지 않게
    if (!best || score < best.score) best = { ...c, score };
  }
  if (!best || (best.x === u.x && best.y === u.y && !best.rams)) return;
  taken.add(key(best.x, best.y));
  planMove(state, u, best.to.x, best.to.y);
}

/** 보스의 다리: 가장 가까운 상대 쪽으로 몸 전체를 옮기는 계획. 더 가까워지지 않으면 움직이지 않음. 움직이지 못하는 부위는 기다림 */
function advance(state, u, foes) {
  const move = moveOf(state, u);
  if (!move || !foes.length) return;
  const far = (cells) => Math.min(...foes.map((f) => apart({ cells }, f)));
  let best = { score: far(cellsOf(u)) * 2, dir: null };
  for (let dir = 0; dir < 6; dir++) {
    let at = null;
    let rams = 0;
    for (let n = 1; n <= move.range && !rams; n++) {
      const { wall, met, spots } = bodyAhead(state, u, dir, n);
      if (wall) break;
      if (met.length) rams = met.filter((v) => v.side !== u.side).length * (move.range - n + 1);
      else at = spots.find((s) => s.v === u).cells;
    }
    const score = far(at ?? cellsOf(u)) * 2 - rams;
    if (score < best.score) best = { score, dir };
  }
  if (best.dir == null) return;
  const to = hexStep(u, best.dir);
  planMove(state, u, to.x, to.y);
}
