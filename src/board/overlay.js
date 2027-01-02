// 전장의 계획 표시: 이동·공격·기술 계획, 고를 수 있는 범위.

import { rangeTiles, targetTiles } from '../app/commands.js';
import { planVisible } from '../app/phase.js';
import { app, human } from '../app/store.js';
import { planLabel, whenText } from '../app/unit-text.js';
import { hexDistance } from '../hex.js';
import {
  aimCell, aliveUnits, bodyAhead, cellsOf, cellOf, isSurveying, lineHits, moveOf, planLine, planMoveOf, planOf, planSkillOf, pushDest, spreadOf, tilesWhere, turnsLeft, unitAt, unitById, usesSkill,
} from '../rules/index.js';
import { glow, icon, label, PAL } from '../ui/index.js';
import { HEX, px, tilePoint } from './camera.js';
import { drawAround, hexMark, ring, tag, wire } from './marks.js';

/** 이동·범위·구역·계획 표시 */
export function drawPlans() {
  const { state, targeting } = app;
  if (state.phase === 'setup') return drawZone();
  drawMines();
  if (targeting) drawTargeting();
  const hi = targeting ? targeting.unitId : app.focusId;
  if (hi != null) for (const c of cellsOf(unitById(state, hi))) hexMark(c.x, c.y, 2, { stroke: PAL.gold, width: 3.5 });
  // 계획 (내 캐릭터는 항상, 적은 보여도 될 때만).
  for (const u of aliveUnits(state)) if (planVisible(u)) drawPlan(u, planOf(state, u));
}

/** 전투 준비: 배치할 수 있는 칸과 고른 캐릭터 */
function drawZone() {
  const { state, setup } = app;
  for (const c of state.zone) hexMark(c.x, c.y, 4, { fill: `${PAL.move}4d`, stroke: PAL.move, width: 2.2, alpha: 0.7 + 0.3 * glow(2400) });
  for (const u of state.units) if (u.character === setup.pick) for (const c of cellsOf(u)) hexMark(c.x, c.y, 2, { stroke: PAL.gold, width: 3.5 });
}

/** 우리가 놓은 지뢰 (상대의 것은 보이지 않음) */
function drawMines() {
  for (const m of app.state.mines) {
    if (m.side !== human()) continue;
    const c = tilePoint(m.x, m.y);
    hexMark(m.x, m.y, 6, { stroke: '#ffcf6b', width: 1.6, dash: [3, 3] });
    icon('mine', c.x, c.y, px(HEX * 0.95), PAL.ink, 0.22);
    icon('mine', c.x, c.y, px(HEX * 0.95), '#ffcf6b', 0.1);
  }
}

/** 고를 수 있는 칸과 지금까지 고른 길 */
function drawTargeting() {
  const { state, targeting } = app;
  for (const c of rangeTiles()) hexMark(c.x, c.y, 4, { fill: 'rgba(255,255,255,.07)', stroke: 'rgba(255,255,255,.4)', width: 1, dash: [3, 4] });
  const col = PAL[targeting.action];
  const alpha = 0.6 + 0.4 * glow(2400);
  for (const k of targetTiles()) {
    const { x, y } = cellOf(k);
    hexMark(x, y, 4, { fill: `${col}66`, stroke: col, width: 2.4, alpha });
  }
  if (!targeting.steps?.length) return;
  const u = unitById(state, targeting.unitId);
  const { x, y } = targeting.steps.at(-1);
  drawWalk(u, targeting.steps, (i) => moveOf(state, u).cost + 1 + i);
  tag('다시 누르면 여기까지', tilePoint(x, y), 1.05, PAL.gold);
}

const moveColor = (u) => (u.side === human() ? '#6ea8ff' : '#ff7a6b');
const number = (text, c) => label(text, c.x, c.y, { size: Math.max(12, px(15)), bold: 800, align: 'center', stroke: PAL.ink });

/** 걷는 길. textAt: 칸마다 적을 글 (몇 턴 뒤에 닿는지) */
function drawWalk(u, path, textAt) {
  let prev = tilePoint(u.x, u.y);
  path.forEach((c, i) => {
    const next = tilePoint(c.x, c.y);
    wire(prev, next, moveColor(u), 5, []);
    ring(next, HEX * (i === path.length - 1 ? 0.45 : 0.34), moveColor(u));
    number(textAt(i), next);
    prev = next;
  });
}

/** 보스의 걸음: 몸 전체가 새로 밟을 칸들 */
function drawStride(u, p) {
  const { state } = app;
  const color = moveColor(u);
  for (let n = 1; n <= planMoveOf(state, u, p).range; n++) {
    for (const c of bodyAhead(state, u, p.dir, n).cells) hexMark(c.x, c.y, 8, { fill: `${color}2e`, stroke: color, width: 1.8 });
  }
  tag(`⚡ ${planLabel(u, p)} · ${whenText(u, p)}`, tilePoint(u.x, u.y), -1.2, PAL.charge);
}

/** 이동 계획: 걷기는 칸마다 도착하는 턴, 도약은 도착 칸, 돌진은 지나갈 칸 */
function drawMove(u, p) {
  const { state } = app;
  const color = moveColor(u);
  const def = planMoveOf(state, u, p);
  const arrive = turnsLeft(state, u, p);
  const end = p.path.at(-1);
  const to = tilePoint(end.x, end.y);
  if (def.type === 'walk') drawWalk(u, p.path, (i) => arrive - p.path.length + 1 + i);
  else {
    const dash = def.type === 'dash';
    if (dash) for (const c of p.path) hexMark(c.x, c.y, 8, { fill: `${color}2e`, stroke: color, width: 1.8 });
    wire(tilePoint(u.x, u.y), to, color, dash ? 8 : 4, dash ? [] : [3, 8]);
    ring(to, HEX * 0.45, color);
    number(arrive, to);
  }
  if (def.landHeal) drawAround(end, 1, PAL.good);
  if (u.side !== human()) tag(`⚡ ${def.name}`, to, -0.95, PAL.charge);
}

function drawPlan(u, p) {
  const { state } = app;
  if (p.action === 'move') return u.body ? drawStride(u, p) : drawMove(u, p);
  if (!usesSkill(p)) return;
  const def = planSkillOf(state, u, p);
  if (isSurveying(state, u) && def.aim === 'self') return tag(`◉ 모든 적 감시 · ${whenText(u, p)}`, tilePoint(u.x, u.y), 1.05, PAL.watch);
  if (isSurveying(state, u)) return drawScan(p.target, def.radius, `◉ 감시 · ${whenText(u, p)}`);

  // 지금 위치 기준의 목표 칸. 사거리를 벗어나 있으면 계획한 곳에 '사거리 밖'으로 표시
  const now = aimCell(state, u, p);
  const cell = now ?? (def.aim === 'unit' ? unitById(state, p.targetId) : p.target);
  const t = tilePoint(cell.x, cell.y);
  const self = cell.x === u.x && cell.y === u.y;
  const attack = p.action === 'attack';
  const col = attack ? '#ffae2b' : PAL.skill;
  if (def.aim === 'line') {
    for (const n of planLine(state, u, p)) hexMark(n.x, n.y, 8, def.pierce ? { fill: `${col}2e`, stroke: col, width: 2 } : { stroke: col, width: 1.5, dash: [3, 3] });
    if (attack || def.kind === 'shot') for (const v of lineHits(state, u, p)) if (v.side === u.side) tag('아군도 맞음', tilePoint(v.x, v.y), 1.05, PAL.warn);
  }
  if (!self) wire(tilePoint(u.x, u.y), t, col, 3, attack ? [7, 6] : [3, 6]);
  if (def.aim !== 'self') hexMark(cell.x, cell.y, 6, { fill: `${col}2e`, stroke: col, width: 3 });
  const spread = def.aim === 'self' ? 1 : spreadOf(def);
  if (spread) drawAround(def.aim === 'self' ? u : cell, spread, col);
  const to = def.kind === 'push' && !self && !unitAt(state, cell.x, cell.y)?.body && pushDest(state, u, cell);
  if (to) {
    const d = tilePoint(to.x, to.y);
    wire(t, d, col, 5);
    ring(d, HEX * 0.35, col, [4, 3]);
  }
  tag(`⚡ ${planLabel(u, p)} · ${whenText(u, p)}${now ? '' : ' · 사거리 밖'}`, t, self ? 1.05 : -0.95, attack ? '#ffd48a' : col);
}

/** 감시할 범위 */
function drawScan(center, radius, text) {
  const look = { fill: '#c99cff28', stroke: PAL.watch, width: 1.5, dash: [5, 3] };
  for (const { x, y } of tilesWhere(app.state, (tx, ty) => hexDistance(center, { x: tx, y: ty }) <= radius)) hexMark(x, y, 5, look);
  tag(text, tilePoint(center.x, center.y), -0.95, PAL.watch);
}
