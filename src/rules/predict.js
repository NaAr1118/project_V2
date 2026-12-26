// 주시자의 예측.
//
// 주시자가 계획 단계에서 적의 행동을 예측해 두면, 주시자의 행동 시기가 왔을 때 예측이 켜지고
// 그 턴이 끝날 때까지 조건에 맞는 적 '전원'이 대가를 치른다 (같은 시기의 적도 포함 — 동시 처리).
// 주시자는 누구의 행동 시기도 바꾸지 않는다.
//   zone   — 지정 구역에서 지정 행동(진입 = 구역 안 칸으로 이동 / 공격 / 장치)을 한 적
//   timing — 주시자와 같은 시기에 행동한 적 (주시자의 시기가 곧 예측 시기)
//   target — 지정한 아군을 공격·장치로 노린 적
// 빗나감(아무도 걸리지 않음)의 비용은 그 턴의 행동을 예측에 쓴 것 자체 (추가 불이익 없음).

import { spendStage, startCooldown } from './acting.js';
import { computeDamage } from './damage.js';
import { isSurveil, skillOf, watchPenalty } from './skills.js';
import { addLog, planOf, record, unitById, unitLabel } from './state.js';
import { targetsUnit } from './threat.js';
import { inWatchZone } from './zones.js';

/** 주시자의 시기에 예측을 켠다 */
export function armWatches(state, watchers, timing) {
  for (const u of watchers) {
    const dev = skillOf(state, u);
    const p = planOf(state, u);
    startCooldown(u, dev);
    if (isSurveil(dev)) continue; // 감시 구역은 zones.js 에서 처리
    state.watches.push({
      watcherId: u.id, side: u.side, mode: dev.mode, dev, timing,
      x: p.target.x, y: p.target.y, radius: dev.radius ?? 1, act: p.watchAct, allyId: p.allyId, caught: new Set(),
    });
    spendStage(state, u);
    const what = dev.mode === 'zone' ? `구역 주시 (${{ move: '진입', attack: '공격', device: '장치' }[p.watchAct]})`
      : dev.mode === 'timing' ? `시기 ${timing} 주시`
        : `${unitLabel(state, unitById(state, p.allyId))} 엄호 주시`;
    addLog(state, `  ${unitLabel(state, u)}: [${dev.name}] ${what}`);
    record(state, 'device', { attackerId: u.id, kind: 'watch', x: p.target.x, y: p.target.y });
  }
}

/**
 * 캐릭터 u 의 행동(act)이 켜져 있는 예측에 걸리는지 확인하고 대가를 적용한다.
 * dest: 이동이면 도착 칸. 반환값 { cancel, reflect }
 */
export function triggerWatches(state, u, act, dest, hits) {
  const out = { cancel: false, reflect: false };
  for (const w of state.watches ?? []) {
    if (w.side === u.side || w.caught.has(u.id)) continue;
    let hit = false;
    if (w.mode === 'zone') {
      const at = act === 'move' ? dest : u;
      hit = act === w.act && !!at && inWatchZone(w, at.x, at.y);
    } else if (w.mode === 'timing') {
      hit = state.currentTick === w.timing;
    } else if (w.mode === 'target') {
      const ally = unitById(state, w.allyId);
      hit = act !== 'move' && !!ally && targetsUnit(state, u, ally);
    }
    if (!hit) continue;
    let pen = watchPenalty(state, w.dev, act);
    if (!pen) continue;
    w.caught.add(u.id);
    const watcher = unitById(state, w.watcherId);
    if (pen === 'reflect' && act !== 'attack') pen = 'expose';
    if (pen === 'counter' && !(watcher?.hp > 0)) pen = 'expose';
    const name = { stop: act === 'move' ? '이동 정지' : '행동 취소', reflect: '피해 반사', expose: '노출', counter: '반격' }[pen];
    addLog(state, `  ⌖ ${unitLabel(state, u)}이(가) 예측에 걸림 → ${name}`);
    record(state, 'status', { unitId: u.id, text: `주시: ${name}` });
    if (pen === 'stop') out.cancel = true;
    else if (pen === 'reflect') out.reflect = true;
    else if (pen === 'expose') u.exposed = true;
    else if (pen === 'counter') hits.push({ a: watcher, victim: u, damage: null, counter: true });
  }
  // 반격 피해는 노출 여부까지 반영해 마지막에 계산
  for (const h of hits) if (h.counter && h.damage == null) h.damage = computeDamage(state, h.a, h.victim, 0, 0);
  return out;
}
