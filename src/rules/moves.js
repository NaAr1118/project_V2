// 이동 처리.

import { showForm, spendStage } from './acting.js';
import { deviceDamage } from './damage.js';
import { triggerWatches } from './predict.js';
import { delayUnit } from './shove.js';
import { moveOf } from './skills.js';
import { addLog, alliesNear, barrierAt, cellOf, foesNear, key, planOf, record, unitAt, unitLabel } from './state.js';

/** 같은 시기의 이동을 한 칸씩 동시에 진행. 같은 칸을 노리면 둘 다 멈춘다. */
export function resolveMoves(state, allMovers, timing, extraHits, after) {
  // 예측에 걸려 '이동 정지'를 당한 캐릭터는 출발하지 않음
  const movers = allMovers.filter((u) => {
    const dest = planOf(state, u).path.at(-1);
    return !triggerWatches(state, u, 'move', dest, extraHits).cancel;
  });
  for (const u of movers) {
    const p = planOf(state, u);
    if (!moveOf(state, u, p.boost).leap) continue;
    // 뛰어넘기: 길 위에서 가장 멀리 있는 빈 칸으로 바로 이동
    const free = p.path.findLast((c) => !unitAt(state, c.x, c.y) && !barrierAt(state, c.x, c.y));
    p.path = [free ?? p.path[0]];
  }
  const progress = new Map(movers.map((u) => [u, 0]));
  const starts = new Map(movers.map((u) => [u, { x: u.x, y: u.y }]));
  const stuck = [];
  const longest = Math.max(0, ...movers.map((u) => planOf(state, u).path.length));
  for (let step = 0; step < longest; step++) {
    let pending = movers.filter((u) => progress.get(u) === step && step < planOf(state, u).path.length);
    let changed = true;
    while (changed && pending.length) {
      changed = false;
      const claims = new Map();
      for (const u of pending) {
        const next = planOf(state, u).path[step];
        if (unitAt(state, next.x, next.y) || barrierAt(state, next.x, next.y)) continue;
        const k = key(next.x, next.y);
        claims.set(k, [...(claims.get(k) ?? []), u]);
      }
      for (const [k, us] of claims) {
        if (us.length !== 1) continue;
        const { x, y } = cellOf(k);
        us[0].x = x;
        us[0].y = y;
        progress.set(us[0], step + 1);
        pending = pending.filter((p) => p !== us[0]);
        changed = true;
      }
    }
    for (const u of pending) {
      addLog(state, `  ${unitLabel(state, u)}: 길이 막혀 멈춤`);
      stuck.push(u);
    }
  }
  const landings = [];
  for (const u of movers) {
    if (!progress.get(u)) continue;
    const { boost } = planOf(state, u);
    const def = moveOf(state, u, boost);
    record(state, 'move', { unitId: u.id, path: [starts.get(u), ...planOf(state, u).path.slice(0, progress.get(u))], leap: !!def.leap });
    addLog(state, `  ${unitLabel(state, u)} ${boost ? `[${def.name}]` : '이동'}`);
    if (!boost) continue;
    showForm(state, u, def);
    spendStage(state, u);
    landings.push([u, def]);
  }
  for (const u of stuck) record(state, 'status', { unitId: u.id, text: '길 막힘' });
  for (const [u, def] of landings) land(state, u, def, timing, extraHits, after);
}

/** 강화 이동으로 도착한 곳에서 일어나는 효과 */
function land(state, u, def, timing, hits, after) {
  for (const v of foesNear(state, u)) {
    if (def.impact) hits.push({ a: u, victim: v, damage: deviceDamage(state, u, v, def.impact) });
    if (def.landKnock) after.knocks.push({ v, from: { x: u.x, y: u.y }, by: u.id });
    if (def.landDelay) delayUnit(state, v, def.landDelay, timing, u.id);
  }
  if (def.landHeal) for (const ally of alliesNear(state, u)) after.heals.push({ a: u, ally, amount: def.landHeal });
}
