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
export function skillDesc(def) {
  if (isWatchSkill(def) && def.aim === 'self') return '그 순간 모든 적이 충전하던 행동을 공개한다. 공개된 행동은 끝날 때까지 보이고, 그 뒤에 새로 정한 행동은 보이지 않는다.';
  if (def.channel) return `옆 칸의 아군 하나를 매 턴 ${def.power}씩 회복한다. 체력이 다 차거나, 떨어지거나, 그만둘 때까지 계속한다.`;
  if (def.kind === 'haste') return `${def.range[1]}칸 안의 아군 하나에게 가속 ${def.power}을 준다. 그 아군의 충전이 ${def.power}턴 이하로 남으면 가속이 사라지면서 행동을 바로 발동한다. 가속은 쓸 때까지 남는다.`;
  return !isWatchSkill(def) ? def.description ?? '' : `목표 칸과 주변 ${def.radius}칸 안의 적이 그 순간 충전하던 행동을 모두 공개한다. 공개된 행동은 끝날 때까지 보이고, 그 뒤에 새로 정한 행동은 보이지 않는다.`;
}

/** 좁은 화면의 행동 버튼에 쓰는 한 줄 설명 */
export function skillBrief(def) {
  switch (def.kind) {
    case 'haste': return `아군의 충전 ${def.power}턴 앞당김`;
    case 'heal': if (def.channel) return `옆 아군 매 턴 +${def.power}`;
      return `${def.aim === 'self' ? '나와 주변 아군' : '아군'} ${[def.power && `체력 +${def.power}`, def.shield && `보호막 ${def.shield}`].filter(Boolean).join(' · ')}`;
    case 'pull': return `앞으로 끌어옴 · 피해 ${def.power}`;
    case 'swap': return '아군과 자리 맞바꿈';
    case 'cover': return `아군 피해를 ${def.turns}턴 대신 받음`;
    case 'mine': return `지뢰 · 밟으면 피해 ${def.power}`;
    case 'shot': return `길이 ${def.range[1]}칸 · 피해 ${def.power}${def.recoil ? ' · 1칸 물러남' : ''}`;
    case 'push': return `1칸 밀기 · 피해 ${def.power}`;
    case 'blast': return `피해 ${def.power} · 주변 ${Math.round((def.splash ?? 0) * 100)}%`;
    case 'delay': return `적의 발동을 ${def.power}턴 늦춤`;
    case 'watch': if (def.aim === 'self') return '모든 적의 행동 공개';
      return `반경 ${def.radius}칸의 적 행동 공개`;
    default: return '';
  }
}
