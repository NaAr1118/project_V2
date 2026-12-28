// 전장의 계획 표시: 이동·공격·고유 기술 계획, 감시 구역, 고를 수 있는 범위, 시너지.

import { rangeTiles, targetTiles } from '../app/commands.js';
import { WATCH_ACT_NAME } from '../app/names.js';
import { bonusOf, chargeVisible, planVisible, responding, windupVisible } from '../app/phase.js';
import { app, human } from '../app/store.js';
import { relationsOf, synergyCards } from '../app/synergy-text.js';
import { whenText } from '../app/unit-text.js';
import { hexDistance, hexNeighbors } from '../hex.js';
import {
  actualTiming, aimCell, aliveUnits, cellOf, chargeOf, ownSkillOf, editPlanOf, inBounds, isBeat, isCast, isSurveil, isWatchDev, keepsZone, lineHits, movesBoosted, planAim,
  planLine, planMoveOf, planOf, planSkillOf, pushDest, skillOf, spreadOf, tilesWhere, turnsLeft, unitById, usesSkill, walkSteps,
} from '../rules/index.js';
import { glow, label, PAL, ui } from '../ui/index.js';
import { HEX, px, tilePoint } from './camera.js';
import { drawAround, hexMark, ring, tag, wire, withoutTags } from './marks.js';

/** 이동·범위·구역·계획 표시. playing: 연출 중인지 */
export function drawPlans(playing) {
  const { state, targeting } = app;
  for (const b of state.barriers ?? []) {
    hexMark(b.x, b.y, 3, { fill: 'rgba(230,236,240,.5)', stroke: '#f4f7fa', dash: [4, 3] });
    tag('장막', tilePoint(b.x, b.y), 0.62, '#f4f7fa');
  }
  // 감시 구역 (턴이 지나도 유지)
  for (const z of state.zones) {
    const watcher = unitById(state, z.watcherId);
    const p = planOf(state, watcher);
    const ending = p && !['none', 'charge'].includes(p.action) && !keepsZone(state, watcher, p) && (state.currentTick == null || p.timing < state.currentTick);
    drawZone(z, z.radius, true, ending && z.side === human() ? `◉ 감시 ~${whenText(watcher, p) + 1}까지` : `◉ 감시 중${z.aura === 'noCharge' && state.turnMode === 'stage' ? ' · 충전 불가' : ''}${z.exposes ? ' · 노출' : ''}`);
  }
  // 충전의 목표 칸 (준비 중이거나 충전을 끝낸 캐릭터. 발사 계획은 아래에서 따로 그림)
  for (const u of aliveUnits(state)) {
    if (!windupVisible(u)) continue;
    const p = planOf(state, u);
    if (p?.action === 'skill' && p.skill === 'windup') drawWindup(p.target, '⚡ 준비 · 턴 끝');
    else if (u.windup && !(p?.action === 'skill' && p.skill === 'fire' && planVisible(u))) drawWindup(u.windup, '⚡ 목표 칸');
  }
  if (targeting) {
    for (const c of rangeTiles()) hexMark(c.x, c.y, 4, { fill: 'rgba(255,255,255,.07)', stroke: 'rgba(255,255,255,.4)', width: 1, dash: [3, 4] });
    const col = PAL[targeting.action];
    const a = 0.6 + 0.4 * glow(2400);
    for (const k of targetTiles()) {
      const { x, y } = cellOf(k);
      hexMark(x, y, 4, { fill: `${col}66`, stroke: col, width: 2.4, alpha: a });
    }
    if (targeting.steps?.length) {
      const u = unitById(state, targeting.unitId);
      const { x, y } = targeting.steps.at(-1);
      drawMove(u, { ...editPlanOf(state, u), action: 'move', path: targeting.steps, boost: movesBoosted(state, u), timing: startOf(u) });
      tag('다시 누르면 여기까지', tilePoint(x, y), 1.05, PAL.gold);
    }
  }
  const hi = targeting ? targeting.unitId : app.focusId;
  if (hi != null) hexMark(unitById(state, hi).x, unitById(state, hi).y, 2, { stroke: PAL.gold, width: 3.5 });

  // 계획 (내 캐릭터는 항상, 적은 보여도 될 때만). 이미 실행된 행동은 숨김
  const shown = aliveUnits(state).flatMap((u) => {
    const res = state.response?.plans[u.id];
    if (res && res.action !== 'none') return [[u, res]]; // 대응을 고르면 원래 행동은 하지 않음
    const bonus = bonusOf(u);
    return bonus ? [...(bonus.breaks ? [] : [[u, planOf(state, u)]]), [u, bonus]] : [[u, planOf(state, u)]];
  });
  for (const [u, p] of shown) {
    if (!p || !planVisible(u)) continue;
    // 대응을 고르는 동안에는 지금 시기의 행동이 아직 실행 전
    if (!p.response && state.currentTick != null && (p.timing > state.currentTick || (p.timing === state.currentTick && !responding()))) continue;
    // 전투 중에는 남은 계획을 흐리게만 (지금 벌어지는 일이 먼저 보이게)
    const dimmed = state.currentTick != null && !responding();
    ui.ctx.save();
    if (dimmed) {
      ui.ctx.globalAlpha *= 0.32;
      withoutTags(() => drawPlan(u, p));
    } else {
      drawPlan(u, p);
    }
    ui.ctx.restore();
  }
  if (!playing && (state.phase !== 'execute' || responding())) drawSynergies();
  // 전투 중 켜져 있는 예측 (주시자의 시기가 지난 뒤에도 턴 끝까지 유지)
  for (const w of state.watches ?? []) {
    const u = unitById(state, w.watcherId);
    if (u) drawWatch(u, { target: { x: w.x, y: w.y }, timing: w.timing, watchAct: w.act, allyId: w.allyId }, true);
  }
}

/** 시너지가 걸린 캐릭터, 고른 캐릭터의 관계 */
function drawSynergies() {
  const { state } = app;
  if (state.winner) return;
  for (const c of synergyCards()) {
    for (const u of c.lit) {
      if (u.hp <= 0) continue;
      hexMark(u.x, u.y, 1, { stroke: PAL.synergy, width: 3, dash: c.tone === 'on' ? [] : [6, 4] });
      tag(`✦ ${c.name}${c.tone === 'on' ? '' : '?'}`, tilePoint(u.x, u.y), 1.12, PAL.synergy);
    }
  }
  const u = app.focusId == null ? null : unitById(state, app.focusId);
  if (!u) return;
  for (const r of relationsOf(u)) {
    const to = tilePoint(r.other.x, r.other.y);
    wire(tilePoint(u.x, u.y), to, PAL.synergy, 3, [2, 6]);
    tag(r.text, to, 1.12, PAL.synergy);
  }
}

/** 지금 고르는 행동이 시작될 시기 (대응이면 지금) */
const startOf = (u) => (app.state.response ? editPlanOf(app.state, u).timing : actualTiming(app.state, u));

/** 이동 계획: 걷기는 칸마다 도착하는 시기, 도약은 도착 칸, 돌진은 지나갈 칸 */
function drawMove(u, p) {
  const { state } = app;
  const color = u.side === human() ? '#6ea8ff' : '#ff7a6b';
  const def = planMoveOf(state, u, p);
  const start = p === planOf(state, u) ? whenText(u, p) : p.timing;
  const walked = Number.isFinite(start) ? walkSteps(p, start) : p.path.length;
  const when = p.bonus ? '추가' : p.response ? '대응' : start;
  const from = tilePoint(u.x, u.y);
  const end = p.path.at(-1);
  const to = tilePoint(end.x, end.y);
  const arrive = isBeat(state) && !p.response && p === planOf(state, u) ? turnsLeft(state, u, p) : null; // 작은 턴 전투: 몇 턴 뒤에 도착하는지
  const number = (text, c) => label(text, c.x, c.y, { size: Math.max(12, px(15)), bold: 800, align: 'center', stroke: PAL.ink });
  if (def.type === 'walk') {
    const n = p.bonus ? 1 : walked;
    let prev = from;
    p.path.forEach((c, i) => {
      const next = tilePoint(c.x, c.y);
      const gone = i >= n; // 시기가 모자라 버려지는 칸
      wire(prev, next, gone ? PAL.muted : color, gone ? 2.5 : 5, gone ? [3, 6] : []);
      ring(next, HEX * (i === p.path.length - 1 ? 0.45 : 0.34), gone ? PAL.muted : color);
      number(gone ? '×' : arrive != null ? arrive - p.path.length + 1 + i : !Number.isFinite(start) ? i + 1 : i ? Math.floor(start) - i : when, next);
      prev = next;
    });
  } else {
    if (def.type === 'dash') for (const c of p.path) hexMark(c.x, c.y, 8, { fill: `${color}2e`, stroke: color, width: 1.8 });
    wire(from, to, color, def.type === 'dash' ? 8 : 4, def.type === 'dash' ? [] : [3, 8]);
    ring(to, HEX * 0.45, color);
    number(arrive ?? (Number.isFinite(start) || p.bonus || p.response ? when : ''), to);
  }
  if (!p.boost && !(isCast(state) && p.release) && !isBeat(state)) return;
  if (def.landDelay || def.landHeal) drawAround(end, 1, def.landHeal ? PAL.good : PAL.charge);
  if (isBeat(state) && u.side === human()) return;
  tag(`⚡ ${def.name}`, to, -0.95, PAL.charge);
}

function drawPlan(u, p) {
  const { state } = app;
  const when = p.bonus ? '추가' : p.response ? '대응' : whenText(u, p);
  const from = tilePoint(u.x, u.y);
  if (p.action === 'move') return drawMove(u, p);
  if (p.ready) return drawReady(u, p, when, from);
  if (p.action === 'charge') return tag(`⚡ 충전 · ${when}`, from, -0.95, PAL.charge);
  if (!usesSkill(p)) return;
  if (p.skill === 'windup') return; // 목표 칸 표시에서 그림
  if (p.action === 'skill' && isWatchDev(ownSkillOf(state, u)) && !p.skill) return drawWatch(u, p);

  const aim = planAim(state, u, p);
  // 지금 위치 기준의 목표 칸. 사거리를 벗어나 있으면 계획한 곳에 '사거리 밖'으로 표시
  const now = aimCell(state, u, p);
  const followed = !now && aim === 'unit' ? unitById(state, p.targetId) : null;
  const cell = now ?? followed ?? p.target;
  const lost = now ? '' : ' · 사거리 밖';
  const t = tilePoint(cell.x, cell.y);
  const self = cell.x === u.x && cell.y === u.y;
  const attack = p.action === 'attack';
  const dev = planSkillOf(state, u, p);
  const col = attack ? '#ffae2b' : p.skill === 'fire' ? PAL.charge : PAL.skill;
  if (aim === 'line') for (const n of planLine(state, u, p)) hexMark(n.x, n.y, 8, { stroke: col, width: 1.5, dash: [3, 3] });
  if (!self) wire(from, t, col, 3, attack ? [7, 6] : [3, 6]);
  if (aim !== 'self') hexMark(cell.x, cell.y, 6, { fill: `${col}2e`, stroke: col, width: 3 });
  if (attack && dev.pierce && p.dir != null) for (const n of planLine(state, u, p)) hexMark(n.x, n.y, 6, { fill: `${col}2e`, stroke: col, width: 2 });
  if (attack && aim === 'line') for (const v of lineHits(state, u, p)) if (v.side === u.side) tag('아군도 맞음', tilePoint(v.x, v.y), 1.05, PAL.warn);
  const spread = aim === 'self' ? 1 : spreadOf(dev);
  if (spread) drawAround(cell, spread, col);
  if (attack) {
    const ch = p.bonus ? 0 : chargeOf(state, u);
    return tag(`${dev.form || p.release || isBeat(state) ? `⚡ ${dev.name}` : '공격'} · ${when}${ch ? ` ⚡${ch}` : ''}${lost}`, t, -0.95, '#ffd48a');
  }
  const to = dev.kind === 'push' && !self && pushDest(state, u, cell);
  if (to) {
    const d = tilePoint(to.x, to.y);
    wire(t, d, col, 5);
    ring(d, HEX * 0.35, col, [4, 3]);
  }
  tag(`${dev.form || p.release ? `⚡ ${dev.name}` : { fire: '⚡ 발사', push: '밀치기' }[p.skill] ?? dev.name} · ${when}${lost}`, t, self ? 1.05 : -0.95, col);
}

/** 충전 전투: 이번 턴에 충전을 시작하는 행동. 다음 턴에 향할 곳을 옅게 */
function drawReady(u, p, when, from) {
  const next = { ...p.ready, path: p.ready.path ?? [], timing: '다음 턴' };
  if (chargeVisible(u)) {
    ui.ctx.save();
    ui.ctx.globalAlpha *= 0.55;
    withoutTags(() => (next.action === 'move' ? drawMove(u, next) : drawAim(u, next)));
    ui.ctx.restore();
  }
  tag(`⚡ 충전 · ${when}`, from, -0.95, PAL.charge);
}

/** 공격·기술이 향하는 칸과 퍼지는 범위 */
function drawAim(u, p) {
  const { state } = app;
  const def = planSkillOf(state, u, p);
  const aim = planAim(state, u, p);
  const cell = aim === 'self' ? u : aimCell(state, u, p) ?? p.target;
  if (aim === 'line') for (const n of planLine(state, u, p)) hexMark(n.x, n.y, 6, { fill: '#ff9d4d2e', stroke: PAL.charge, width: 2 });
  else {
    wire(tilePoint(u.x, u.y), tilePoint(cell.x, cell.y), PAL.charge, 3, [3, 6]);
    hexMark(cell.x, cell.y, 6, { fill: '#ff9d4d44', stroke: PAL.charge, width: 3 });
  }
  const spread = aim === 'self' ? 1 : spreadOf(def);
  if (spread) drawAround(cell, spread, PAL.charge);
}

/** 충전의 목표 칸과 주변 6칸 */
function drawWindup(target, text) {
  for (const n of hexNeighbors(target.x, target.y)) if (inBounds(app.state, n.x, n.y)) hexMark(n.x, n.y, 8, { fill: '#ff9d4d1f', stroke: '#ff9d4dbb', width: 1.5, dash: [4, 3] });
  hexMark(target.x, target.y, 5, { fill: '#ff9d4d44', stroke: '#ff9d4d', width: 3 });
  tag(text, tilePoint(target.x, target.y), -0.95, PAL.charge);
}

function drawZone(center, radius, armed, text) {
  const { state } = app;
  const a = armed ? 0.7 + 0.3 * (state.phase === 'execute' ? glow(1400) : 1) : 1;
  const look = { fill: armed ? '#c99cff48' : '#c99cff28', stroke: PAL.watch, width: 1.5, dash: armed ? [] : [5, 3], alpha: a };
  for (const { x, y } of tilesWhere(state, (tx, ty) => hexDistance(center, { x: tx, y: ty }) <= radius)) hexMark(x, y, 5, look);
  tag(text, tilePoint(center.x, center.y), -0.95, PAL.watch);
}

/** 주시자의 예측 계획 표시: 구역형은 구역, 표적형은 지킬 아군, 시기형은 시기 */
function drawWatch(u, p, armed = false) {
  const { state } = app;
  const dev = armed ? ownSkillOf(state, u) : skillOf(state, u);
  if (isSurveil(dev)) return drawZone(p.target, dev.radius ?? 1, false, p.bonus ? '◉ 감시 · 추가' : p.response ? '◉ 감시 · 대응' : `◉ 감시 ${whenText(u, p)}부터`);
  if (dev.mode === 'zone') return drawZone(p.target, dev.radius ?? 1, armed, `◉ ${WATCH_ACT_NAME[p.watchAct]} · ${whenText(u, p)}~`);
  if (dev.mode === 'target') {
    const ally = unitById(state, p.allyId);
    if (!ally || ally.hp <= 0) return;
    hexMark(ally.x, ally.y, 3, { fill: '#c99cff33', stroke: PAL.watch, width: 2, dash: armed ? [] : [5, 3] });
    return tag(`◉ 엄호 · ${whenText(u, p)}~`, tilePoint(ally.x, ally.y), -0.95, PAL.watch);
  }
  tag(`◉ 시기 ${whenText(u, p)} 주시`, tilePoint(u.x, u.y), 1.2, PAL.watch);
}
