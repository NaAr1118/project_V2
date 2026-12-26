// 행동 버튼의 목록.

import { GAME_DATA } from '../../data/index.js';
import {
  attackableTiles, attackAim, attackOf, canBoostMove, canCharge, canChargeUp, chargeBlocked, chargeBonus, deviceOf,
  deviceReady, deviceTiles, editPlanOf, heavyOf, isSurveil, isWatchDev, maxStage, moveOf, skillAim, skillOf, speedOf,
  stageOf, stats, WATCH_ACTS, watchPenalty, zoneOf,
} from '../rules/index.js';
import { aimTip, deviceBrief, deviceDesc, PENALTY_NAME, WATCH_ACT_NAME } from './names.js';
import { choosingBonus, reselecting, responding } from './phase.js';
import { app } from './store.js';
import { formNote, pushText } from './unit-text.js';

export function actionTitle() {
  return responding() ? '대응 행동 · 바로 수행' : choosingBonus() ? '추가 행동 · 전투 시작 전' : reselecting() ? '행동 다시 선택' : '행동 선택';
}

/** 고를 수 있는 행동 버튼: [{ act, watch, skill, tone, icon, title, aim, desc, brief, note, disabled, cur }] */
export function actionList(u) {
  const { state } = app;
  const s = stats(state, u);
  const ep = editPlanOf(state, u);
  const extra = choosingBonus();
  const swap = responding();
  const holding = zoneOf(state, u);
  const out = [];
  const add = (a) => out.push({ ...a, cur: a.cur ?? ep.action === a.act });
  add({ act: 'move', tone: 'move', icon: 'move', title: '이동', desc: `인접한 칸으로 ${GAME_DATA.rules.moveRange}칸`, brief: `인접 ${GAME_DATA.rules.moveRange}칸`, cur: ep.action === 'move' && !ep.boost, note: canBoostMove(state, u) ? { on: false, text: '충전은 그대로 남아요' } : formNote(moveOf(state, u)) });
  if (canBoostMove(state, u)) {
    const def = moveOf(state, u, true);
    add({ act: 'move', boost: true, tone: 'charge', icon: 'move', title: `강화 이동: ${def.name}`, desc: def.description, brief: `${def.range}칸까지 이동`, cur: ep.action === 'move' && !!ep.boost, note: formNote(def) });
  }

  if (!(extra && state.bonus.moveOnly)) {
    const aim = attackAim(state, u);
    const reach = attackableTiles(state, u).length > 0;
    const maxCh = !canCharge(state, u) ? 0 : Math.min(GAME_DATA.rules.charge?.maxStage ?? 0, speedOf(state, u) - 1);
    const tip = extra ? ' · 충전 없음' : maxCh > 0 ? ` · 시기를 낮출수록 충전 (최대 +${chargeBonus(state, maxCh)})` : '';
    const atk = attackOf(state, u);
    const dist = aim === 'self' ? '주변 6칸' : aim === 'line' ? `길이 ${atk.range[1]}칸` : `사거리 ${atk.range[0]}~${atk.range[1]}`;
    add({
      act: 'attack', tone: 'attack', icon: 'attack', title: atk.form ? `공격: ${atk.name}` : '공격', aim, disabled: !reach, note: formNote(atk),
      desc: reach ? `${atk.form ? `${atk.description} ` : aimTip(aim)}${dist} · 피해 ${atk.damage}${tip}` : '사거리 안에 적이 없음',
      brief: reach ? `${dist} · 피해 ${atk.damage}` : '사거리 안에 적 없음',
    });

    const dev = heavyOf(state, u) ? deviceOf(state, u) : skillOf(state, u);
    const ready = deviceReady(state, u);
    const heavy = heavyOf(state, u);
    const cooling = `재충전 중 · ${u.cooldown}턴 뒤 사용 가능`;
    const noTarget = dev && skillAim(state, dev) === 'unit' && !deviceTiles(state, u, null).length;
    const curDev = ep.action === 'device' && !ep.skill;
    if (isSurveil(dev)) {
      add({
        act: 'device', tone: 'watch', icon: 'watch', title: holding ? '감시 구역 옮기기' : '감시 구역 정하기', disabled: !ready, cur: curDev,
        desc: ready ? deviceDesc(dev) : cooling, brief: ready ? deviceBrief(dev) : cooling, note: formNote(dev),
      });
    } else if (isWatchDev(dev) && dev.mode === 'zone') {
      for (const a of WATCH_ACTS) {
        const pen = PENALTY_NAME[watchPenalty(state, dev, a)] ?? '효과 없음';
        add({
          act: 'device', watch: a, tone: 'watch', icon: 'watch', title: `예측: 구역 ${WATCH_ACT_NAME[a]}`, disabled: !ready, cur: curDev && ep.watchAct === a,
          desc: ready ? `구역에서 ${WATCH_ACT_NAME[a]}한 적 → ${pen}` : cooling, brief: ready ? `걸린 적 → ${pen}` : cooling,
        });
      }
    } else if (heavy) {
      const canFire = deviceReady(state, u, 'fire');
      if (u.windup) {
        add({
          act: 'device', skill: 'fire', tone: 'charge', icon: 'charge', title: `발사: ${heavy.name}`, aim: skillAim(state, heavy), disabled: !canFire, cur: ep.action === 'device' && ep.skill === 'fire',
          desc: canFire ? '고정한 칸으로 발사. 시기는 행동 시기 패널에서 정함' : '고정한 칸이 사거리 밖이라 발사할 수 없음', brief: canFire ? '고정한 칸으로 발사' : '고정한 칸이 사거리 밖',
        });
      }
      if (!extra) {
        add({
          act: 'device', skill: 'windup', tone: 'charge', icon: 'charge', title: `${u.windup ? '다시 준비' : '준비'}: ${heavy.name}`, aim: skillAim(state, heavy), cur: ep.action === 'device' && ep.skill === 'windup',
          desc: u.windup ? '지금 충전을 버리고 새 칸에 조준 (1턴)' : `이번 턴은 충전, 다음 턴부터 발사. 목표 칸은 바꿀 수 없음. ${heavy.description}`, brief: u.windup ? '새 칸에 다시 조준' : '이번 턴 준비, 다음 턴 발사',
        });
      }
    } else if (dev) {
      const ok = ready && !noTarget;
      const none = `사거리 안에 ${dev.kind === 'heal' ? '아군' : '적'}이 없음`;
      add({
        act: 'device', tone: isWatchDev(dev) ? 'watch' : 'device', icon: isWatchDev(dev) ? 'watch' : 'device', title: `${isWatchDev(dev) ? '예측' : '장치'}: ${dev.name}`,
        aim: skillAim(state, dev), disabled: !ok, cur: curDev, note: formNote(dev),
        desc: ok ? deviceDesc(dev) : ready ? none : cooling, brief: ok ? deviceBrief(dev) : ready ? none : cooling,
      });
    }
    const push = skillOf(state, u, 'push');
    if (push) {
      add({
        act: 'device', skill: 'push', tone: 'device', icon: 'push', title: `밀치기: ${push.name}`, aim: skillAim(state, push), cur: ep.action === 'device' && ep.skill === 'push',
        desc: push.form ? `${push.description} 피해 ${push.power}` : pushText(u), brief: push.form ? `주변 적을 모두 밀기 · 피해 ${push.power}` : '옆 칸 적을 1칸 밀기', note: formNote(push),
      });
    }
    if (state.turnMode === 'stage' && !extra) {
      const can = canChargeUp(state, u);
      const blocked = chargeBlocked(state, u);
      add({
        act: 'charge', tone: 'charge', icon: 'charge', title: `충전 ${stageOf(state, u)}/${maxStage(state)}`, disabled: !can,
        desc: !can ? '이미 최대 단계예요' : `이번 턴의 행동으로 1단계 충전. 이동·공격·장치가 다른 기술로 바뀌고, 쓸 때까지 남아요${blocked ? '. 지금은 감시 구역 안이라 실패해요' : ''}`,
        brief: !can ? '이미 최대 단계' : blocked ? '감시 구역 안이라 실패' : '행동이 다른 기술로 바뀜',
      });
    }
  }
  add({
    act: 'none', tone: 'none', icon: 'wait', title: swap ? '바꾸지 않기' : extra ? '추가 행동 안 함' : '대기',
    desc: swap ? '원래 정한 행동을 그 시기에 그대로 함' : extra ? '원래 행동만 그대로 함' : holding ? '지금 감시 구역을 그대로 유지' : u.windup ? '충전을 그대로 유지' : '이번 턴은 아무것도 하지 않음',
    brief: swap || extra ? '원래 행동 그대로' : holding ? '감시 구역 유지' : u.windup ? '충전 유지' : '이번 턴 쉬기',
  });
  return out;
}
