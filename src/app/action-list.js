// 행동 버튼의 목록.

import {
  attackableTiles, attackOf, channelOf, cooldownKey, helpsAlly, isMovingOn, isWatchSkill, moveOf, planOf, skillOf, skillReady, skillTiles, turnsLeft, turnsSpent,
} from '../rules/index.js';
import { aimKind, aimTip, costText, skillBrief, skillDesc } from './names.js';
import { app } from './store.js';
import { attackReach, planName } from './unit-text.js';

/**
 * 고를 수 있는 행동 버튼: [{ act, skill, turns, tone, icon, title, aim, desc, brief, note, disabled, cur }]
 * act: move·attack·skill·wait 와 keep(하던 충전 계속)·drop(그만두기). turns: 기다릴 턴, brief: 좁은 화면의 한 줄 설명, cur: 지금 정해 둔 행동
 */
export function actionList(u) {
  const { state } = app;
  const plan = planOf(state, u);
  if (plan.busy) return busyList(u, plan);
  const own = skillOf(state, u);
  const push = skillOf(state, u, 'push');
  const list = [
    moveItem(u), attackItem(u),
    ...(own ? [skillItem(u, own)] : []),
    ...(skillOf(state, u, 'second') ? [skillItem(u, skillOf(state, u, 'second'), 'second')] : []),
    ...(skillOf(state, u, 'third') ? [skillItem(u, skillOf(state, u, 'third'), 'third')] : []),
    ...(push ? [skillItem(u, push, 'push')] : []),
  ].map((a) => ({ ...a, cur: plan.action === a.act && (a.act !== 'skill' || (plan.skill || null) === a.skill) }));
  if (u.kept) list.unshift({ act: 'keep', tone: 'charge', icon: 'charge', title: '하던 충전 계속하기', cur: false, desc: '그만두지 않은 것으로 되돌림', brief: '그만두지 않고 되돌리기' });
  for (const turns of [1, 3]) {
    list.push({ act: 'wait', turns, tone: 'none', icon: 'wait', title: `${turns}턴 기다리기`, cur: !!plan.wait && plan.cost === turns, desc: '그동안 아무것도 하지 않고, 끝나면 다시 정함', brief: '끝나면 다시 정하기' });
  }
  return list;
}

/** 충전 중: 계속하거나 그만두거나 */
function busyList(u, plan) {
  const { state } = app;
  const channel = plan.ticks ? channelOf(state, u, plan) : null;
  const left = channel ? '체력이 다 찰 때까지 매 턴 회복' : `${turnsLeft(state, u)}턴 뒤에 끝남`;
  const lost = channel ? '이미 회복한 체력은 그대로' : `충전한 ${turnsSpent(state, u)}턴은 사라짐`;
  return [
    { act: 'keep', tone: 'charge', icon: 'charge', title: `계속: ${plan.wait ? '기다리기' : planName(u, plan)}`, cur: true, desc: left, brief: left },
    { act: 'drop', tone: 'none', icon: 'close', title: '그만두고 다시 정하기', cur: false, desc: lost, brief: lost },
  ];
}

/** 충전에 드는 턴을 붙인 설명. off: 쓸 수 없는 까닭 */
const texts = (def, desc, brief, off = null) => ({
  disabled: !!off, desc: off ?? `${costText(def)} 충전한 뒤 발동. ${desc}`, brief: off ?? `${costText(def)} · ${brief}`,
});

function moveItem(u) {
  const def = moveOf(app.state, u);
  const brief = [`${def.range}칸`, def.ram && `충돌 ${def.ram}`, def.landHeal && `도착 수리 ${def.landHeal}`].filter(Boolean).join(' · ');
  return {
    act: 'move', tone: 'move', icon: 'move', title: def.name, aim: def.type, ...texts(def, def.description, brief),
    note: isMovingOn(u) ? `연속 이동 +${app.state.data.rules.againMove}턴` : null,
  };
}

function attackItem(u) {
  const { state } = app;
  const def = attackOf(state, u);
  const aim = aimKind(def);
  const reach = attackReach(u);
  return {
    act: 'attack', tone: 'attack', icon: 'attack', title: def.name, aim,
    ...texts(def, `${aimTip(aim)}${reach}`, reach, attackableTiles(state, u).length ? null : '사거리 안에 적이 없음'),
  };
}

function skillItem(u, def, skill = null) {
  const { state } = app;
  const watch = isWatchSkill(def);
  const off = !skillReady(state, u, skill) ? `재사용 대기 중 · ${u[cooldownKey(skill)]}턴 뒤 사용 가능`
    : def.aim === 'unit' && !skillTiles(state, u, skill).length ? `${def.channel ? '옆 칸' : '사거리 안'}에 ${helpsAlly(def) ? '아군' : '적'}이 없음` : null;
  return {
    act: 'skill', skill, tone: watch ? 'watch' : 'skill', icon: { watch: 'watch', push: 'push', pull: 'pull', swap: 'swap', haste: 'haste', shot: 'attack', mine: 'mine', cover: 'shield' }[def.kind] ?? 'gear',
    title: def.name, aim: aimKind(def),
    ...texts(def, skillDesc(def), skillBrief(def), off),
  };
}
