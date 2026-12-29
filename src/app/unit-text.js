// 캐릭터의 계획·상태·능력치·기술을 알리는 글.

import { hexDistance } from '../hex.js';
import {
  aimCell, aliveUnits, attackOf, damageOf, isSeen, isSurveying, lineHits, planMoveOf, planOf, planSkillOf, skillOf, stats, turnsLeft, turnsSpent, unitAt,
} from '../rules/index.js';
import { aimKind, costText, skillDesc } from './names.js';
import { planVisible } from './phase.js';
import { app, human } from './store.js';

/** 몇 턴 뒤에 발동하는지 */
export const whenText = (u, p) => {
  const n = turnsLeft(app.state, u, p);
  return n > 0 ? `${n}턴 뒤` : '지금';
};

/** 이동·공격·기술 계획이 쓰는 기술의 이름 */
export const planName = (u, p) => (p.action === 'move' ? planMoveOf(app.state, u, p) : planSkillOf(app.state, u, p)).name;

/** 캐릭터가 하려는 행동: [{ text, warn }] */
export function planLines(u) {
  const { state } = app;
  const p = planOf(state, u);
  if (!planVisible(u)) {
    return [{ text: p.busy && p.action !== 'none' ? `${turnsSpent(state, u)}턴째 충전 중 · 무엇인지 알 수 없음 (감시 구역에 넣으면 보여요)` : '충전하고 있지 않음' }];
  }
  const own = [];
  const add = (text, warn = false) => own.push({ text, warn });
  if (p.action !== 'none') add(`[${planName(u, p)}] · ${whenText(u, p)} ${p.action === 'move' ? '도착' : '발동'}`);
  else if (p.wait) add(`${whenText(u, p)}까지 기다림`);
  else add(u.stunned ? '기절해서 움직일 수 없음' : '아직 행동을 정하지 않음');
  if (isSurveying(state, u)) add(`${whenText(u, p)}부터 새 구역 감시`);
  if (p.action === 'attack') attackLines(u, p, add);
  const res = state.response?.plans[u.id];
  if (!res) return own;
  const out = [{ text: `대응 행동: ${res.action === 'none' ? '피하지 않음' : '1칸 피하기'}` }, { ...own[0], text: `원래 행동: ${own[0].text}` }, ...own.slice(1)];
  if (res.action !== 'none') out.push({ text: '피하면 충전하던 행동을 잃어요', warn: true });
  return out;
}

/** 지금 발동하면 누가 맞는지 */
function attackLines(u, p, add) {
  const { state } = app;
  const { aim, damage } = attackOf(state, u);
  const hurt = (list) => list.map((v) => `${stats(state, v).name} ${damageOf(state, damage)} 피해`).join(', ');
  if (aim === 'self') {
    const near = aliveUnits(state).filter((v) => v.side !== u.side && hexDistance(u, v) === 1);
    return add(near.length ? `지금 주변의 적: ${hurt(near)}` : '지금은 주변에 적이 없음');
  }
  if (aim === 'line') {
    const met = lineHits(state, u, p);
    const [foes, mates] = [met.filter((v) => v.side !== u.side), met.filter((v) => v.side === u.side)];
    add(foes.length ? `지금 맞는 적: ${hurt(foes)}` : '지금은 맞는 적이 없음');
    if (mates.length) add(`아군도 맞아요: ${hurt(mates)}`, true);
    return;
  }
  const at = aimCell(state, u, p);
  const v = at && unitAt(state, at.x, at.y);
  add(!at ? '지금은 대상이 사거리 밖' : v && v.side !== u.side ? `지금 그 칸의 ${hurt([v])}` : '지금은 빈 칸');
}

/** 캐릭터의 지금 상태 알림: [{ tone, text }] */
export function statusNotes(u) {
  const { state } = app;
  const p = planOf(state, u);
  const out = [];
  if (isSeen(state, u)) out.push({ tone: 'watch', text: '◉ 감시로 드러남: 보이는 대로 발동해요. 밀거나 기절시키면 막을 수 있어요.' });
  else if (u.side !== human() && p.busy && p.action !== 'none') out.push({ tone: 'charge', text: '⚡ 충전 중: 밀거나 기절시키면 막을 수 있어요.' });
  if (u.shield?.amount > 0) out.push({ tone: 'plan', text: `보호막 ${u.shield.amount}: ${u.shield.until}턴 끝까지 피해를 막아요.` });
  return out;
}

/** 충전에 관한 숫자: [[이름, 값]]. 공격의 사거리·피해는 행동 버튼과 기술 설명에서 보여줌 */
export function statCells(u) {
  const { state } = app;
  if (planOf(state, u).action === 'none') return [['충전', '-']];
  const spent = ['충전한 턴', `${turnsSpent(state, u)}`];
  return planVisible(u) ? [['발동까지', `${turnsLeft(state, u)}`], spent] : [spent];
}

/** 공격의 거리와 피해 */
export function attackReach(u) {
  const { range, damage, aim } = attackOf(app.state, u);
  return `${aim === 'self' ? '주변 6칸' : aim === 'line' ? `길이 ${range[1]}칸` : `사거리 ${range[0]}~${range[1]}`} · 피해 ${damage}`;
}

/** 캐릭터가 가진 행동의 설명: [{ title, aim, text, foot }] */
export function skillBlocks(u) {
  const { state } = app;
  const { move, attack } = stats(state, u);
  const out = [
    { title: `이동 · ${move.name} (${costText(move)})`, aim: move.type, text: move.description },
    { title: `공격 · ${attack.name} (${costText(attack)})`, aim: aimKind(attack), text: attackReach(u) },
  ];
  for (const [skill, wait] of [[null, u.cooldown], ['second', u.cooldown2], ['push', 0]]) {
    const def = skillOf(state, u, skill);
    if (def) out.push({ title: `${def.name} (${costText(def)})`, aim: aimKind(def), text: skillDesc(def), foot: wait > 0 ? `재사용 대기 중 (${wait}턴)` : def.cooldown ? '사용 가능' : null });
  }
  return out;
}
