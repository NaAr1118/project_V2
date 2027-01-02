// 상단·안내판·결과 화면의 글.

import { crewOf, isWatchSkill, moveOf, sideName, stats, unitById } from '../rules/index.js';
import { targetingDef } from './commands.js';
import { unordered } from './phase.js';
import { app, human } from './store.js';

/** 상단에 보일 단계 이름과 곁들이는 글 */
export function phaseText() {
  const { state } = app;
  if (state.phase === 'setup') return ['전투 준비', `${crewOf(state).length}/${state.crew}명 배치`];
  if (app.showing) return ['시간이 흐르는 중', ''];
  if (state.winner) return ['전투 종료', ''];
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
  if (type === 'dash') return '돌진할 방향';
  return steps ? `${steps.length + 1}/${range}번째 칸` : '이동할 칸';
}

function aimGuide(def, attack) {
  if (isWatchSkill(def)) return '감시할 범위의 가운데 칸';
  if (def.kind === 'push') return '밀어낼 방향';
  if (def.kind === 'pull') return '끌어당길 방향';
  if (def.kind === 'mine') return '지뢰를 놓을 빈 칸';
  if (def.aim === 'line') return attack ? '공격할 방향' : '기술을 쓸 방향';
  if (def.aim !== 'unit') return attack ? '공격할 칸' : '기술을 쓸 칸';
  if (attack) return '공격할 적';
  if (def.kind === 'haste') return '가속할 아군';
  if (def.kind === 'cover') return '대신 맞아 줄 아군';
  if (def.kind === 'swap') return '자리를 바꿀 아군';
  return def.kind !== 'heal' ? '기술을 쓸 적' : def.power ? '수리할 아군' : '보호막을 줄 아군';
}

export function resultText() {
  const w = app.state.winner;
  if (w === 'draw') return ['무승부', '승부가 나지 않았습니다'];
  const boss = app.state.units.find((u) => u.body)?.body;
  if (boss) return w === human() ? ['승리', `${app.state.turn}턴 만에 ${boss}을 쓰러뜨렸습니다`] : ['패배', `${boss}에게 ${app.state.turn}턴 만에 쓰러졌습니다`];
  return [w === human() ? '승리' : '패배', `${sideName(app.state, w)}이(가) ${app.state.turn}턴에 전장을 차지했습니다`];
}
