// 상단·안내판·결과 화면의 글.

import { isWatchSkill, moveOf, planOf, planSkillOf, sideName, stats, unitById } from '../rules/index.js';
import { targetingDef } from './commands.js';
import { responding, unordered } from './phase.js';
import { app, human } from './store.js';
import { planName } from './unit-text.js';

/** 상단에 보일 단계 이름과 곁들이는 글 */
export function phaseText() {
  const { state } = app;
  if (app.showing) return ['시간이 흐르는 중', ''];
  if (state.winner) return ['전투 종료', ''];
  if (responding()) return ['대응 선택', '피할지 고르기'];
  if (state.phase === 'execute') return ['시간이 흐르는 중', ''];
  const todo = unordered();
  return todo.length ? ['명령할 차례', todo.length > 2 ? `${todo.length}명` : todo.map((u) => stats(state, u).name).join(', ')] : ['명령 완료', '확인을 누르면 시작'];
}

/** 범위를 고르는 중의 안내: [캐릭터 이름, 고를 것, 지금까지 고른 길로 확정할 수 있는지] */
export function guideText() {
  const { state, targeting: { unitId, action, steps } } = app;
  const u = unitById(state, unitId);
  const what = action === 'move' ? moveGuide(moveOf(state, u), steps) : aimGuide(targetingDef(), action === 'attack');
  return [stats(state, u).name, `${what} 선택`, !!steps?.length];
}

function moveGuide({ type, range }, steps) {
  if (responding()) return '피할 칸';
  if (type === 'dash') return '돌진할 방향';
  return steps ? `${steps.length + 1}/${range}번째 칸` : '이동할 칸';
}

function aimGuide(def, attack) {
  if (isWatchSkill(def)) return '감시 구역의 가운데 칸';
  if (def.kind === 'push') return '밀어낼 방향';
  if (def.aim === 'line') return attack ? '공격할 방향' : '기술을 쓸 방향';
  if (def.aim !== 'unit') return attack ? '공격할 칸' : '기술을 쓸 칸';
  if (attack) return '공격할 적';
  return def.kind !== 'heal' ? '기술을 쓸 적' : def.power ? '수리할 아군' : '보호막을 줄 아군';
}

/** 감시 대응 안내판. 보일 필요가 없으면 null */
export function alertInfo() {
  const { state } = app;
  if (!responding() || app.showing || app.targeting || app.focusId != null || state.winner) return null;
  const items = state.response.threats.map(({ enemyId, allyIds }) => {
    const e = unitById(state, enemyId);
    const p = planOf(state, e);
    const aimed = allyIds.map((id) => stats(state, unitById(state, id)).name).join(', ');
    return `${stats(state, e).name}: 지금 발동 · ${planName(e, p)} → ${aimed}${planSkillOf(state, e, p).aim === 'unit' ? ' (따라오는 공격)' : ''}`;
  });
  return {
    title: '적이 아군을 노리고 있어요',
    items,
    help: '노려진 아군(금색 테두리)을 눌러 바로 1칸 피할 수 있어요. 피하면 충전하던 행동을 모두 잃어요. 따라오는 공격은 1칸 옮겨도 사거리 안이면 맞아요.',
    button: Object.values(state.response.plans).some((p) => p.action !== 'none') ? '대응 확정' : '피하지 않고 진행',
  };
}

export function resultText() {
  const w = app.state.winner;
  if (w === 'draw') return ['무승부', '승부가 나지 않았습니다'];
  return [w === human() ? '승리' : '패배', `${sideName(app.state, w)}이(가) ${app.state.turn}턴에 전장을 차지했습니다`];
}
