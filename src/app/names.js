// 화면에 쓰는 이름과 설명: 행동, 전투 구조, 지정 방식, 기술, 시너지.

import { GAME_DATA } from '../../data/index.js';
import { isBeat, isSurveil, isWatchDev, signed, WATCH_ACTS, watchPenalty } from '../rules/index.js';
import { app } from './store.js';

export const ACTION_NAME = { move: '이동', attack: '공격', skill: '기술', charge: '충전', none: '없음' };

export const TURN_MODES = {
  stage: ['충전 행동', '한 턴 구조예요. 충전은 이동·공격과 같은 행동 하나이고, 쌓은 단계에 따라 이동·공격·고유 기술이 다른 기술로 바뀌어요. 바뀐 기술을 쓰면 충전이 모두 사라져요. 와해꾼이 적을 밀 수 있어요.'],
  classic: ['기존 구조', '모든 행동이 한 턴 안에 끝나고, 공격은 시기를 늦출수록 강해져요.'],
  push: ['기존 구조 + 밀치기', '기존 구조에 와해꾼의 밀치기만 더했어요.'],
  windup: ['턴 충전', '큰 기술은 준비 1턴과 발사 1턴으로 나뉘고 목표 칸은 준비 때 고정돼요. 와해꾼이 적을 밀 수 있고, 시기를 늦춰도 공격이 강해지지 않아요.'],
};

export const CAST_MODE = '충전 전투';
export const BEAT_MODE = '작은 턴 전투';

export const AIM_MODES = {
  typed: ['세 유형 (범위·대상·방향)', '범위는 칸을, 대상은 캐릭터를, 방향은 6방향 중 하나를 골라요. 실행할 때 범위와 대상은 사거리를 벗어나면 취소되고, 방향은 사용자를 따라가요.'],
  tile: ['이전 방식 (칸만 지정)', '모든 행동이 칸을 골라요. 밀려나도 정한 칸에 그대로 나가요.'],
};

export const AIM_NAME = { area: '범위', unit: '대상', line: '방향', shot: '투사체', sweep: '방향 범위', self: '주변', walk: '일반', leap: '도약', dash: '돌진' };

/** 이동 유형마다 기술 설명 뒤에 붙이는 글 */
export const MOVE_TIP = {
  walk: '앞이 막히면 멈춘다.',
  leap: '그 칸에 누가 있으면 그 앞에 떨어진다.',
  dash: '그 적이 쓰러지면 계속 나아간다.',
};

const AIM_TIP = {
  area: '칸을 지정. 실행할 때 그 칸이 사거리 밖이면 취소',
  unit: '캐릭터를 지정. 움직여도 따라가고, 실행할 때 사거리 밖이면 취소',
  shot: '6방향 중 하나. 내가 움직이면 함께 움직이고 취소되지 않음. 처음 만나는 캐릭터 하나만 맞고, 아군도 막거나 맞음',
  sweep: '6방향 중 하나. 내가 움직이면 함께 움직이고 취소되지 않음. 길 위의 모두가 맞고, 아군도 맞음',
};

/** 화면에 보여줄 지정 방식. 방향 지정 공격은 투사체형(shot)과 범위형(sweep)으로 나눔 */
export const aimKind = (attack, aim) => (aim !== 'line' ? aim : attack.pierce ? 'sweep' : 'shot');

export const aimTip = (aim) => (AIM_TIP[aim] ? `${AIM_TIP[aim]}. ` : '');
export const WATCH_ACT_NAME = { move: '진입', attack: '공격', skill: '기술' };
export const PENALTY_NAME = { stop: '이동 정지', reflect: '피해 반사', expose: '노출', counter: '반격' };
export const WATCH_MODE_NAME = { respond: '감시 · 대응 행동', basic: '감시 · 기본 행동만', reveal: '감시 · 충전 공개와 대응 이동', detect: '감시 · 감지 (전원 재선택)', detectMove: '감시 · 감지 (추가 이동)', detectAct: '감시 · 감지 (추가 행동)', zone: '예측 · 구역형', timing: '예측 · 시기형', target: '예측 · 표적형' };

const GRADE_NAME = { major: '메이저', minor: '마이너' };
/** 역할군과, 메이저·마이너 구성의 전투이면 그 유형 */
export const roleText = (c) => [c.role, app.state?.grades && GRADE_NAME[c.grade]].filter(Boolean).join(' ');

/** 기술 설명. 예측은 방식(mode)에 따라 설명을 만들어 씀 (설정에서 방식을 바꿀 수 있으므로) */
export function skillDesc(dev) {
  if (!isWatchDev(dev)) return dev.description ?? '';
  if (isSurveil(dev)) {
    const effect = dev.mode === 'reveal'
      ? `구역 안에서 충전 중인 적이 무엇을, 어디에, 언제 쓸지 보여준다. 그 적이 아군을 노리는 순간, 노려진 아군은 ${app.state && isBeat(app.state) ? '충전하던 행동을' : '충전과 남은 행동을'} 버리고 바로 1칸 피할 수 있다.`
      : dev.mode === 'respond'
      ? `구역 안의 적이 아군을 노리는 순간, 아직 행동하지 않은 그 아군이 행동을 바꿔 바로 수행할 수 있다.${dev.aura === 'noCharge' ? ' 구역 안의 적은 충전할 수 없다.' : ''}${dev.exposes ? ` 구역 안의 적은 받는 피해 +${GAME_DATA.rules.watch.exposeBonus}.` : ''}`
      : dev.mode === 'basic'
      ? '구역 안의 적은 충전 보너스와 기술의 부가 효과가 빠진다.'
      : `턴이 끝날 때 구역 안의 적에게 표식. 다음 턴에 양쪽이 행동을 확정하면 표식 붙은 적의 행동이 공개되고, ${{
        detect: '행동 선택 단계로 돌아가 다시 고를 수 있다.',
        detectMove: '그 행동에 노려진 아군은 전투 전에 1칸 추가로 이동할 수 있다. 원래 행동의 범위를 벗어나면 그 행동은 취소된다.',
        detectAct: '그 행동에 노려진 아군은 전투 전에 이동·공격·고유 기술 중 하나를 추가로 할 수 있다. 원래 행동을 할 수 없게 되면 취소된다.',
      }[dev.mode]}`;
    return `목표 칸과 주변 ${dev.radius ?? 1}칸을 감시한다. ${dev.steady ? '다른 행동을 해도 계속 유지.' : '이동이나 공격을 할 때까지 턴이 지나도 유지.'} ${effect}`;
  }
  const pens = WATCH_ACTS.map((a) => [a, watchPenalty(app.state ?? { data: GAME_DATA }, dev, a)]).filter(([, v]) => v)
    .map(([a, v]) => `${WATCH_ACT_NAME[a]} → ${PENALTY_NAME[v]}`).join(', ');
  const head = {
    zone: `구역(목표 칸과 주변 ${dev.radius ?? 1}칸)과 행동 하나를 지목.`,
    timing: '주시자 자신의 행동 시기를 예측 시기로 삼아, 그 시기에 행동한 적을 노림.',
    target: '아군 하나를 지목해, 그 아군을 노린 적을 노림.',
  }[dev.mode] ?? '';
  return `${head} 주시자의 시기부터 이번 턴 끝까지, 걸린 적 전원이 대가를 치른다 (${pens}).`;
}

/** 좁은 화면의 행동 버튼에 쓰는 한 줄 설명 */
export function skillBrief(dev) {
  return {
    heal: `${dev.aim === 'self' ? '주변 ' : ''}아군 ${[dev.power && `체력 +${dev.power}`, dev.shield && `보호막 ${dev.shield}`].filter(Boolean).join(' · ')}`,
    push: `${dev.aim === 'self' ? '주변 적을 모두' : '옆 칸 적을'} 1칸 밀기 · 피해 ${dev.power}`,
    mark: `${dev.splashRadius ? `${dev.splashRadius}칸 안 ` : ''}적이 받는 피해 +${GAME_DATA.rules.watch.exposeBonus}`,
    blast: `피해 ${dev.power} · 주변 ${Math.round((dev.splash ?? 0) * 100)}%`,
    delay: `${dev.splashRadius ? `${dev.splashRadius}칸 안 ` : ''}${app.state && isBeat(app.state) ? `적의 발동을 ${dev.power}턴` : `적의 시기를 ${dev.power}`} 늦춤`,
    watch: isSurveil(dev) ? `반경 ${dev.radius ?? 1}칸 감시` : WATCH_MODE_NAME[dev.mode],
    barrier: '증기 장막',
  }[dev.kind] ?? '';
}

/** 시너지 설명. 수치는 데이터에서 읽음 */
export function synergyDesc(id) {
  const s = GAME_DATA.synergies[id];
  const fx = (e) => `최대 속도 ${signed(e.speed)}, 피해 ${signed(e.damage)}`;
  if (id === 'rivalry') return `라이벌 둘이 같은 적을 노리면 발동. 승점이 높은 쪽은 ${fx(s.ahead)}, 낮은 쪽은 ${fx(s.behind)} (동점이면 둘 다 낮은 쪽). 라이벌보다 먼저 행동해 그 적을 처치하면 승점 ${s.score}.`;
  return `동경받는 캐릭터가 그 시기에 적과 아군을 통틀어 혼자 행동하면 발동. 그 행동은 충전 ${s.self.stage}단계 높게 처리하고, 동경하는 캐릭터는 이번 턴 피해 ${signed(s.admirer.damage)}.`;
}
