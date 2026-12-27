// 행동 버튼의 목록.

import { GAME_DATA } from '../../data/index.js';
import {
  attackableTiles, attackAim, attackOf, canCharge, canChargeUp, chargeBlocked, chargeBonus, hasAttack, secondOf, skillReady, stats,
  skillTiles, editPlanOf, heavyOf, isSurveil, isWatchDev, maxStage, moveOf, skillAim, skillOf, speedOf, stageOf,
  WATCH_ACTS, watchPenalty, zoneOf,
} from '../rules/index.js';
import { aimKind, aimTip, skillBrief, skillDesc, MOVE_TIP, PENALTY_NAME, WATCH_ACT_NAME } from './names.js';
import { choosingBonus, reselecting, responding } from './phase.js';
import { app } from './store.js';
import { attackReach, formNote, pushText } from './unit-text.js';

export function actionTitle() {
  return responding() ? '대응 행동 · 바로 수행' : choosingBonus() ? '추가 행동 · 전투 시작 전' : reselecting() ? '행동 다시 선택' : '행동 선택';
}

/** 고를 수 있는 행동 버튼: [{ act, watch, skill, tone, icon, title, aim, desc, brief, note, disabled, cur }] */
export function actionList(u) {
  const { state } = app;
  const extra = choosingBonus();
  const list = [moveItem(u)];
  if (!(extra && state.bonus.moveOnly)) {
    if (hasAttack(state, u)) list.push(attackItem(u));
    list.push(...ownSkillItems(u));
    if (secondOf(state, u)) list.push(secondItem(u));
    if (skillOf(state, u, 'push')) list.push(pushItem(u));
    if (state.turnMode === 'stage' && !extra) list.push(chargeItem(u));
  }
  list.push(waitItem(u));
  // cur: 지금 정해 둔 행동
  const plan = editPlanOf(state, u);
  return list.map((a) => ({ ...a, cur: isCurrent(a, plan) }));
}

const isCurrent = (a, plan) => plan.action === a.act
  && (a.act !== 'skill' || ((plan.skill || null) === (a.skill ?? null) && (!a.watch || plan.watchAct === a.watch)));

function moveItem(u) {
  const move = moveOf(app.state, u);
  const base = { act: 'move', tone: 'move', icon: 'move', note: formNote(move) };
  if (!move.form) return { ...base, title: '이동', desc: `인접한 칸으로 ${move.range}칸`, brief: `인접 ${move.range}칸` };
  return {
    ...base, title: `이동: ${move.name}`, aim: move.type, desc: `${move.description} ${MOVE_TIP[move.type]}`,
    brief: { walk: `시기마다 1칸씩 ${move.range}칸`, leap: `한 번에 ${move.range}칸까지`, dash: `${move.range}번 전진 · 충돌 피해 ${move.ram}` }[move.type],
  };
}

function attackItem(u) {
  const { state } = app;
  const atk = attackOf(state, u);
  const aim = aimKind(atk, attackAim(state, u));
  const base = { act: 'attack', tone: 'attack', icon: 'attack', title: atk.form ? `공격: ${atk.name}` : '공격', aim, note: formNote(atk) };
  if (!attackableTiles(state, u).length) return { ...base, disabled: true, desc: '사거리 안에 적이 없음', brief: '사거리 안에 적 없음' };
  const maxCharge = canCharge(state, u) ? Math.min(GAME_DATA.rules.charge?.maxStage ?? 0, speedOf(state, u) - 1) : 0;
  const tip = choosingBonus() ? ' · 충전 없음' : maxCharge > 0 ? ` · 시기를 낮출수록 충전 (최대 +${chargeBonus(state, maxCharge)})` : '';
  const brief = attackReach(u);
  return { ...base, disabled: false, desc: `${atk.form ? `${atk.description} ` : aimTip(aim)}${brief}${tip}`, brief };
}

/** 고유 기술 버튼: 감시 구역 / 구역 예측 / 준비와 발사 / 그 밖의 기술 */
function ownSkillItems(u) {
  const { state } = app;
  if (heavyOf(state, u)) return windupItems(u, heavyOf(state, u));
  const dev = skillOf(state, u);
  if (!dev) return [];
  const off = skillReady(state, u) ? null : `재사용 대기 중 · ${u.cooldown}턴 뒤 사용 가능`;
  if (isWatchDev(dev) && dev.mode === 'zone') return zoneWatchItems(dev, off);
  return [isSurveil(dev) ? surveilItem(u, dev, off) : plainSkillItem(u, dev, off)];
}

const surveilItem = (u, dev, off) => ({
  act: 'skill', tone: 'watch', icon: 'watch', title: zoneOf(app.state, u) ? '감시 구역 옮기기' : '감시 구역 정하기',
  disabled: !!off, desc: off ?? skillDesc(dev), brief: off ?? skillBrief(dev), note: formNote(dev),
});

const zoneWatchItems = (dev, off) => WATCH_ACTS.map((watch) => {
  const penalty = PENALTY_NAME[watchPenalty(app.state, dev, watch)] ?? '효과 없음';
  return {
    act: 'skill', watch, tone: 'watch', icon: 'watch', title: `예측: 구역 ${WATCH_ACT_NAME[watch]}`, disabled: !!off,
    desc: off ?? `구역에서 ${WATCH_ACT_NAME[watch]}한 적 → ${penalty}`, brief: off ?? `걸린 적 → ${penalty}`,
  };
});

/** 둘째 기술. 마이너의 기술이면 어느 역할군의 것인지 함께 씀 */
function secondItem(u) {
  const { state } = app;
  const { role } = secondOf(state, u);
  const off = skillReady(state, u, 'second') ? null : `재사용 대기 중 · ${u.cooldown2}턴 뒤 사용 가능`;
  const item = plainSkillItem(u, skillOf(state, u, 'second'), off, 'second');
  if (role !== stats(state, u).role) item.note ??= { on: false, text: `다른 역할: ${role}` };
  return item;
}

function plainSkillItem(u, dev, cooling, skill = null) {
  const { state } = app;
  const aim = skillAim(state, dev);
  const noTarget = aim === 'unit' && !skillTiles(state, u, skill).length;
  const off = cooling ?? (noTarget ? `사거리 안에 ${dev.kind === 'heal' ? '아군' : '적'}이 없음` : null);
  const [tone, kind] = isWatchDev(dev) ? ['watch', '예측: '] : ['skill', ''];
  return {
    act: 'skill', skill, tone, icon: isWatchDev(dev) ? 'watch' : dev.kind === 'push' ? 'push' : 'gear', title: `${kind}${dev.name}`, aim, disabled: !!off, note: formNote(dev),
    desc: off ?? skillDesc(dev), brief: off ?? skillBrief(dev),
  };
}

function windupItems(u, heavy) {
  const { state } = app;
  const base = { act: 'skill', tone: 'charge', icon: 'charge', aim: skillAim(state, heavy) };
  const list = [];
  if (u.windup) {
    const ready = skillReady(state, u, 'fire');
    list.push({
      ...base, skill: 'fire', title: `발사: ${heavy.name}`, disabled: !ready,
      desc: ready ? '고정한 칸으로 발사. 시기는 행동 시기 패널에서 정함' : '고정한 칸이 사거리 밖이라 발사할 수 없음',
      brief: ready ? '고정한 칸으로 발사' : '고정한 칸이 사거리 밖',
    });
  }
  if (choosingBonus()) return list;
  list.push({
    ...base, skill: 'windup', title: `${u.windup ? '다시 준비' : '준비'}: ${heavy.name}`,
    desc: u.windup ? '지금 충전을 버리고 새 칸에 조준 (1턴)' : `이번 턴은 충전, 다음 턴부터 발사. 목표 칸은 바꿀 수 없음. ${heavy.description}`,
    brief: u.windup ? '새 칸에 다시 조준' : '이번 턴 준비, 다음 턴 발사',
  });
  return list;
}

function pushItem(u) {
  const { state } = app;
  const push = skillOf(state, u, 'push');
  return {
    act: 'skill', skill: 'push', tone: 'skill', icon: 'push', title: push.name, aim: skillAim(state, push), note: formNote(push),
    desc: push.form ? `${push.description} 피해 ${push.power}` : pushText(u),
    brief: push.form ? `주변 적을 모두 밀기 · 피해 ${push.power}` : '옆 칸 적을 1칸 밀기',
  };
}

function chargeItem(u) {
  const { state } = app;
  const base = { act: 'charge', tone: 'charge', icon: 'charge', title: `충전 ${stageOf(state, u)}/${maxStage(state)}` };
  if (!canChargeUp(state, u)) return { ...base, disabled: true, desc: '이미 최대 단계예요', brief: '이미 최대 단계' };
  const blocked = chargeBlocked(state, u);
  return {
    ...base, disabled: false,
    desc: `이번 턴의 행동으로 1단계 충전. 이동·공격·기술이 다른 기술로 바뀌고, 쓸 때까지 남아요${blocked ? '. 지금은 감시 구역 안이라 실패해요' : ''}`,
    brief: blocked ? '감시 구역 안이라 실패' : '행동이 다른 기술로 바뀜',
  };
}

function waitItem(u) {
  const [title, desc, brief] = responding() ? ['바꾸지 않기', '원래 정한 행동을 그 시기에 그대로 함', '원래 행동 그대로']
    : choosingBonus() ? ['추가 행동 안 함', '원래 행동만 그대로 함', '원래 행동 그대로']
    : zoneOf(app.state, u) ? ['대기', '지금 감시 구역을 그대로 유지', '감시 구역 유지']
    : u.windup ? ['대기', '충전을 그대로 유지', '충전 유지']
    : ['대기', '이번 턴은 아무것도 하지 않음', '이번 턴 쉬기'];
  return { act: 'none', tone: 'none', icon: 'wait', title, desc, brief };
}
