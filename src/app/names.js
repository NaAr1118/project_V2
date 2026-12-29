// 화면에 쓰는 이름과 설명: 지정 방식, 이동 유형, 기술.

import { isWatchSkill } from '../rules/index.js';

export const AIM_NAME = { area: '범위', unit: '대상', shot: '투사체', sweep: '방향 범위', self: '주변', walk: '일반', leap: '도약', dash: '돌진' };

const AIM_TIP = {
  area: '칸을 지정. 발동할 때 그 칸이 사거리 밖이면 취소',
  unit: '캐릭터를 지정. 움직여도 따라가고, 발동할 때 사거리 밖이면 취소',
  shot: '6방향 중 하나. 내가 움직이면 함께 움직이고 취소되지 않음. 처음 만나는 캐릭터 하나만 맞고, 아군도 막거나 맞음',
  sweep: '6방향 중 하나. 내가 움직이면 함께 움직이고 취소되지 않음. 길 위의 모두가 맞고, 아군도 맞음',
};

/** 화면에 보여줄 지정 방식. 방향 지정은 투사체형(shot)과 범위형(sweep)으로 나눔 */
export const aimKind = (def) => (def.aim !== 'line' ? def.aim : def.pierce ? 'sweep' : 'shot');

export const aimTip = (aim) => (AIM_TIP[aim] ? `${AIM_TIP[aim]}. ` : '');

/** 행동에 드는 턴 */
export const costText = (def) => (def.type === 'walk' ? `${def.cost + 1}~${def.cost + def.range}턴` : `${def.cost}턴`);

/** 기술 설명 */
export const skillDesc = (def) => (!isWatchSkill(def) ? def.description ?? ''
  : `목표 칸과 주변 ${def.radius}칸을 감시한다. 다른 행동을 해도 계속 유지. 구역 안에서 충전 중인 적이 무엇을, 어디에, 언제 쓸지 보여준다. `
    + '그 적이 아군을 노리는 순간, 노려진 아군은 충전하던 행동을 버리고 바로 1칸 피할 수 있다.');

/** 좁은 화면의 행동 버튼에 쓰는 한 줄 설명 */
export function skillBrief(def) {
  switch (def.kind) {
    case 'heal': return `아군 ${[def.power && `체력 +${def.power}`, def.shield && `보호막 ${def.shield}`].filter(Boolean).join(' · ')}`;
    case 'push': return `1칸 밀기 · 피해 ${def.power}`;
    case 'blast': return `피해 ${def.power} · 주변 ${Math.round((def.splash ?? 0) * 100)}%`;
    case 'delay': return `적의 발동을 ${def.power}턴 늦춤`;
    case 'watch': return `반경 ${def.radius}칸 감시`;
    default: return '';
  }
}
