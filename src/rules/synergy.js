// 관계와 시너지 (data/synergies.js).
//
// 관계는 같은 편 캐릭터 사이에서만 적용된다. 효과(unit.fx)는 그 턴에만 남고, 승점(state.scores)은 전투가 끝날 때까지 쌓인다.
//   과열 경쟁(rivalry) — 라이벌 둘이 같은 적을 노리면 발생. 계획을 바꿀 때마다 다시 판정하고 전투를 시작할 때 고정.
//     승점에 따라 두 캐릭터가 고를 수 있는 최대 속도와 피해가 바뀜. 라이벌이 아직 행동하기 전에 그 적을 처치한 쪽이 승점을 얻음
//   본보기(example) — 시기를 처리하기 직전에 판정. 동경받는 캐릭터가 그 시기에 혼자 행동하면 발생.
//     대기는 행동이 아님. 감시 대응으로 끼어든 행동은 그 시기의 행동으로 세지만, 대응 행동 자체로는 발생하지 않음

import { aimCell } from './aim.js';
import { walkSteps } from './paths.js';
import { isSurveying, planMoveOf, usesSkill } from './skills.js';
import { addLog, aliveUnits, planOf, record, speedOf, stats, unitById, unitLabel } from './state.js';
import { canStrike, threatens } from './threat.js';
import { chargeBlocked } from './zones.js';

export const signed = (n) => (n > 0 ? `+${n}` : `${n}`);

const synergiesOf = (state, id) => {
  const syn = state.data.synergies?.[id];
  return syn ? { syn, relations: (state.data.relations ?? []).filter((r) => r.type === syn.relation) } : { relations: [] };
};

const matesOf = (state, side, character) => aliveUnits(state).filter((u) => u.side === side && u.character === character);
const sidesOf = (state) => Object.keys(state.data.rules.sides);

/** 전장에 함께 있는 라이벌들: [{ key, units: [a, b] }] */
export function rivalPairs(state) {
  return synergiesOf(state, 'rivalry').relations.flatMap(({ members: [m, n] }) => sidesOf(state).flatMap((side) =>
    matesOf(state, side, m).flatMap((a) => matesOf(state, side, n).filter((b) => b !== a).map((b) => ({ key: `${a.id}-${b.id}`, units: [a, b] })))));
}

/** 동경 관계: [{ model, admirers }] — model 이 동경받는 쪽 */
export function rolePairs(state) {
  const { relations } = synergiesOf(state, 'example');
  return aliveUnits(state).map((model) => ({
    model,
    admirers: aliveUnits(state).filter((u) => u.side === model.side && u !== model
      && relations.some((r) => r.to === model.character && r.from === u.character)),
  })).filter((r) => r.admirers.length);
}

export const rivalScore = (state, pair, unit) => state.scores[pair.key]?.[unit.id] ?? 0;

/** 지금 계획대로면 라이벌 둘이 함께 노리는 적들. 감시 대응과 같은 기준(효과 적용 범위)으로 본다 */
export function sharedTargets(state, { units }) {
  const aims = (u, foe) => threatens(state, u, foe) && canStrike(state, u);
  return aliveUnits(state).filter((foe) => foe.side !== units[0].side && units.every((u) => aims(u, foe)));
}

/** 과열 경쟁이 일어나면 unit 이 받을 효과 */
function rivalEffect(state, pair, unit) {
  const { syn } = synergiesOf(state, 'rivalry');
  const other = pair.units.find((u) => u !== unit);
  return rivalScore(state, pair, unit) > rivalScore(state, pair, other) ? syn.ahead : syn.behind;
}

/** 지금 계획대로 전투를 시작하면 unit 이 받을 시너지 효과 { speed, damage } (계획 단계의 미리 보기와 전투 시작에 함께 씀) */
export function plannedFx(state, unit) {
  const fx = { speed: 0, damage: 0 };
  for (const pair of rivalPairs(state)) {
    if (!pair.units.includes(unit) || !sharedTargets(state, pair).length) continue;
    const e = rivalEffect(state, pair, unit);
    fx.speed += e.speed;
    fx.damage += e.damage;
  }
  return fx;
}

/** 고를 수 있는 가장 높은 행동 시기: 속도 + 시너지의 속도 변화. 계획 단계에서는 지금 계획에 따라 바로 바뀜 */
export function topTiming(state, unit) {
  const by = state.phase === 'plan' ? plannedFx(state, unit).speed : unit.fx?.speed ?? 0;
  return Math.max(1, Math.min(state.data.rules.maxSpeed ?? 9, speedOf(state, unit) + by));
}

/**
 * 실제로 행동할 시기. 계획 단계에서 고른 시기가 최대값보다 높으면 최대값으로 본다.
 * 고른 값(plan.timing)은 남겨 두므로 최대값이 돌아오면 함께 돌아오고, 전투를 시작할 때 고정된다.
 */
export function actualTiming(state, unit) {
  const { timing } = planOf(state, unit);
  return state.phase === 'plan' ? Math.min(timing, topTiming(state, unit)) : timing;
}

export function startRivalries(state) {
  const pairs = rivalPairs(state).map((pair) => ({ pair, targets: sharedTargets(state, pair) })).filter((r) => r.targets.length);
  // 모두 계산한 뒤 한꺼번에 적용
  const changes = aliveUnits(state).map((u) => [u, plannedFx(state, u)]);
  state.rivalries = pairs.map(({ pair, targets }) => ({ key: pair.key, ids: pair.units.map((u) => u.id), targetIds: targets.map((t) => t.id) }));
  for (const { pair, targets } of pairs) {
    const names = pair.units.map((u) => `${stats(state, u).name} ${rivalScore(state, pair, u)}`).join(' : ');
    addLog(state, `✦ [${synergiesOf(state, 'rivalry').syn.name}] ${targets.map((t) => stats(state, t).name).join(', ')}을(를) 두고 경쟁 (승점 ${names})`);
  }
  for (const [u, fx] of changes) {
    u.fx = { stage: 0, ...fx };
    if (!pairs.some(({ pair }) => pair.units.includes(u))) continue;
    addLog(state, `  ${unitLabel(state, u)}: 최대 속도 ${signed(fx.speed)}, 피해 ${signed(fx.damage)}`);
    // 라이벌끼리 가까이 있어도 글이 겹치지 않게 두 줄로
    for (const text of [`피해 ${signed(fx.damage)}`, `최대 속도 ${signed(fx.speed)}`]) record(state, 'synergy', { unitId: u.id, text });
  }
}

/** 라이벌이 아직 행동하기 전에, 함께 노리던 적을 처치했으면 승점 */
export function scoreRivals(state, hits, fallen) {
  for (const r of state.rivalries) {
    for (const v of fallen.filter((u) => r.targetIds.includes(u.id))) {
      for (const id of r.ids) {
        const u = unitById(state, id);
        const rival = unitById(state, r.ids.find((o) => o !== id));
        if (!hits.some((h) => h.a === u && h.victim === v) || planOf(state, rival).timing >= planOf(state, u).timing) continue;
        const score = (state.scores[r.key] ??= {});
        score[id] = (score[id] ?? 0) + synergiesOf(state, 'rivalry').syn.score;
        addLog(state, `  ✦ ${unitLabel(state, u)}: 먼저 처치해 승점 획득 (${score[id]} : ${score[rival.id] ?? 0})`);
        record(state, 'synergy', { unitId: id, text: `승점 ${score[id]} : ${score[rival.id] ?? 0}` });
      }
    }
  }
}

/** 이 시기에 행동하는(또는 감시 대응으로 이미 행동한) 캐릭터들. 여러 칸을 걸으면 걷는 시기마다 행동하는 것으로 셈 */
export const actingAt = (state, timing) =>
  aliveUnits(state).filter((u) => {
    const p = planOf(state, u);
    if (!p || (p.action === 'none' && !p.responded)) return false;
    if (p.respondedAt === timing) return true;
    const first = actualTiming(state, u);
    const last = p.action === 'move' && planMoveOf(state, u, p).type === 'walk' ? first - walkSteps(p, first) + 1 : first;
    return timing <= first && timing >= last;
  });

/**
 * 동경받는 캐릭터가 이 시기에 혼자 행동하는지 확인하고 효과를 준다.
 * 감시 구역은 다른 행동보다 먼저 켜지므로 zones 로 나누어 두 번 확인한다.
 */
export function checkExample(state, timing, zones) {
  const actors = actingAt(state, timing);
  const [u] = actors;
  const pair = actors.length === 1 && rolePairs(state).find((r) => r.model === u);
  if (!pair) return;
  const p = planOf(state, u);
  if (p.action === 'none' || p.walked || isSurveying(state, u) !== zones) return; // 걷는 이동은 출발할 때 한 번만
  // 실행하지 못할 행동은 본보기가 되지 않음
  if (usesSkill(p) ? !aimCell(state, u, p) : p.action === 'charge' && chargeBlocked(state, u)) return;
  const { syn } = synergiesOf(state, 'example');
  const skill = usesSkill(p);
  state.fired.push(u.id);
  addLog(state, `✦ [${syn.name}] ${unitLabel(state, u)}이(가) 시기 ${timing}에 혼자 행동`);
  if (skill) {
    u.fx.stage += syn.self.stage;
    addLog(state, `  ${unitLabel(state, u)}: 충전 ${syn.self.stage}단계 높은 행동`);
  }
  record(state, 'synergy', { unitId: u.id, text: `${syn.name}${skill ? ` · 충전 ${signed(syn.self.stage)}` : ''}` });
  for (const a of pair.admirers) {
    a.fx.damage += syn.admirer.damage;
    addLog(state, `  ${unitLabel(state, a)}: 이번 턴 피해 ${signed(syn.admirer.damage)}`);
    record(state, 'synergy', { unitId: a.id, text: `피해 ${signed(syn.admirer.damage)}` });
  }
}

/** 본보기의 충전 강화는 그 행동에만 */
export function endExample(state) {
  for (const u of state.units) if (u.fx) u.fx.stage = 0;
}
