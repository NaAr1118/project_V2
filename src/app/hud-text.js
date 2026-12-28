// 상단·안내판·결과 화면의 글.

import {
  aimCell, aliveUnits, isBeat, isCast, isDodging, ownSkillOf, isSurveil, isWatchDev, moveOf, planAim, planOf, usesSkill, sideName, skillOf, stageOf, stats, unitAt, unitById,
} from '../rules/index.js';
import { targetingAim } from './commands.js';
import { BEAT_MODE, CAST_MODE, TURN_MODES, WATCH_ACT_NAME } from './names.js';
import { choosingBonus, isReady, reselecting, responding, unordered } from './phase.js';
import { app, human } from './store.js';
import { actionName, planName, skillLabel } from './unit-text.js';

/** 상단에 보일 단계 이름과 곁들이는 글 */
export function phaseText() {
  const { state } = app;
  if (isBeat(state)) return beatPhase();
  if (app.showing) return ['전투 진행 중', app.showing.tick ? `시기 ${app.showing.tick}` : ''];
  if (state.winner) return ['전투 종료', ''];
  if (responding()) return ['대응 선택', `시기 ${state.currentTick}`];
  if (state.phase === 'execute') return ['전투 진행 중', `시기 ${state.currentTick ?? '…'}`];
  const mine = aliveUnits(state).filter((u) => u.side === human());
  const name = app.revealing ? '작전 단계' : choosingBonus() ? '추가 행동 단계' : reselecting() ? '재선택 단계' : '작전 단계';
  return [name, `${mine.filter(isReady).length}/${mine.length} 준비`];
}

/** 작은 턴 전투의 단계 */
function beatPhase() {
  const { state } = app;
  if (state.winner && !app.showing) return ['전투 종료', ''];
  if (responding() && !app.showing) return ['대응 선택', '피할지 고르기'];
  if (app.showing || state.phase === 'execute') return ['시간이 흐르는 중', ''];
  const todo = unordered();
  return todo.length ? ['명령할 차례', todo.length > 2 ? `${todo.length}명` : todo.map((u) => stats(state, u).name).join(', ')] : ['명령 완료', '곧 진행해요'];
}

export const modeText = () => (isBeat(app.state) ? BEAT_MODE : isCast(app.state) ? CAST_MODE : `${TURN_MODES[app.state.turnMode]?.[0] ?? ''}${app.state.aimMode === 'typed' ? ' · 세 유형' : ''}`);

/** 범위를 고르는 중의 안내: [캐릭터 이름, 고를 것, 지금까지 고른 길로 확정할 수 있는지] */
export function guideText() {
  const { state, targeting } = app;
  const u = unitById(state, targeting.unitId);
  const isDev = targeting.action === 'skill';
  const dev = isDev && targeting.skill === 'second' ? skillOf(state, u, 'second') : ownSkillOf(state, u);
  const aim = targetingAim();
  let what = { move: '이동할 칸', attack: '공격할 칸', skill: '기술을 쓸 칸' }[targeting.action];
  if (targeting.action === 'move') {
    const { type, range } = moveOf(state, u);
    if (isDodging(state)) what = '피할 칸';
    if (type === 'dash') what = '돌진할 방향';
    if (targeting.steps) what = `${targeting.steps.length + 1}/${range}번째 칸`;
  }
  if (aim === 'unit') what = !isDev ? '공격할 적' : dev?.kind === 'heal' ? (dev.power ? '수리할 아군' : '보호막을 줄 아군') : '기술을 쓸 적';
  if (aim === 'line') what = isDev ? '기술을 쓸 방향' : '공격할 방향';
  if (targeting.skill === 'windup') what = '고정할 목표 칸';
  if (targeting.skill === 'push' || (isDev && dev?.kind === 'push')) what = aim === 'line' ? '밀어낼 방향' : '밀어낼 적이 있는 칸';
  if (isDev && isWatchDev(dev)) what = isSurveil(dev) ? '감시 구역의 가운데 칸' : dev.mode === 'target' ? '엄호할 아군' : `주시할 구역(${WATCH_ACT_NAME[targeting.watchAct]})의 가운데 칸`;
  return [stats(state, u).name, `${what} 선택`, !!targeting.steps?.length];
}

export const confirmLabel = () => (responding() ? '대응 확정' : choosingBonus() ? '추가 행동 확정' : reselecting() ? '다시 확정' : '전투 시작');

/** 감지·대응 안내판. 보일 필요가 없으면 null */
export function alertInfo() {
  const { state } = app;
  const extra = choosingBonus();
  const swap = responding();
  if (!(extra || swap || reselecting()) || app.showing || app.revealing || app.targeting || app.focusId != null || state.winner) return null;
  const swapped = swap && Object.values(state.response.plans).some((p) => p.action !== 'none');
  const items = (swap ? state.response.threats.map((t) => t.enemyId) : state.revealed).map((id) => {
    const e = unitById(state, id);
    const p = planOf(state, e);
    const c = p.target && (p.skill === 'windup' ? p.target : aimCell(state, e, p));
    const v = c && unitAt(state, c.x, c.y);
    const aimed = swap ? state.response.threats.find((t) => t.enemyId === id).allyIds.map((a) => stats(state, unitById(state, a)).name).join(', ') : v ? stats(state, v).name : '';
    const what = isDodging(state) ? `${isBeat(state) ? '지금 발동' : `시기 ${p.timing}`} · ${planName(e, p)}` : p.action === 'skill' ? skillLabel(e, p) : `시기 ${p.timing} · ${p.action === 'none' ? '대기' : actionName(e, p)}${e.windup ? ' (충전 중, 목표 칸 공개)' : ''}`;
    return `${stats(state, e).name}: ${what}${stageOf(state, e) ? ` ⚡${stageOf(state, e)}` : ''}${aimed ? ` → ${aimed}` : ''}${isBeat(state) && usesSkill(p) && planAim(state, e, p) === 'unit' ? ' (따라오는 공격)' : ''}`;
  });
  return {
    title: swap ? '적이 아군을 노리고 있어요' : '위험 감지: 적의 행동이 공개됐어요',
    items,
    help: isDodging(state) ? '노려진 아군(금색 테두리)을 눌러 바로 1칸 피할 수 있어요. 피하면 충전하던 행동을 모두 잃어요. 따라오는 공격은 1칸 옮겨도 사거리 안이면 맞아요.'
      : swap ? '노려진 아군(금색 테두리)을 눌러 바로 할 행동으로 바꿀 수 있어요. 바꾸면 원래 행동은 하지 않아요.'
      : !extra ? '아군의 행동과 시기를 다시 고를 수 있어요. 적의 선택은 바뀌지 않아요.'
      : `노려진 아군(금색 테두리)은 전투 전에 ${state.bonus.moveOnly ? '한 번 이동할' : '한 번 더 행동할'} 수 있어요. 이동해서 원래 행동의 범위를 벗어나면 그 행동은 취소돼요.`,
    button: swap && !swapped ? (isDodging(state) ? '피하지 않고 진행' : '바꾸지 않고 진행') : confirmLabel(),
  };
}

export function resultText() {
  const w = app.state.winner;
  if (w === 'draw') return ['무승부', '승부가 나지 않았습니다'];
  return [w === human() ? '승리' : '패배', `${sideName(app.state, w)}이(가) ${app.state.turn}턴에 전장을 차지했습니다`];
}
