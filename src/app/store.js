// 화면 전체가 함께 쓰는 상태(app)와 진영.

import { GAME_DATA } from '../../data/index.js';

/** 화면 전체가 함께 쓰는 상태 */
export const app = {
  state: null,
  focusId: null, // 확대해서 보고 있는 캐릭터
  lastFocusId: null, // 패널이 닫히는 동안 보여줄 캐릭터
  targeting: null, // { unitId, action, skill, steps } — 범위를 표시하고 대상을 기다리는 중
  setup: { pick: null, open: false }, // 전투 준비: 고른 캐릭터(data/characters.js 의 키)와 정보를 펼쳤는지
  menu: false, settings: false, result: false, // 열려 있는 화면
  logOpen: false,
  detailOpen: false, // 휴대폰 패널에서 캐릭터 상세를 펼쳤는지
  // 화면 드래그 이동량: 평소 화면용(pan)과 확대 화면용(zoomPan, 캐릭터를 고를 때마다 0으로)
  pan: { x: 0, y: 0 },
  zoomPan: { x: 0, y: 0 },
  zoom: 1, // 평소 화면을 손으로 확대한 정도 (두 손가락, 휠)
  draft: null, draftId: null, // 설정 화면에서 고치는 중인 값과 고른 캐릭터
  banner: null, toast: null,
  reduced: false, // 움직임 줄이기
  turnMark: null, // 방금 넘어간 턴 { turn, t0, ms, joined } (화면 가운데의 글자)
  // main.js 가 채움
  // onEvents(done): 방금 일어난 일을 보여주고 끝나면 done 을 부름
  showing: null, // 연출을 보여주는 동안의 { turn } (규칙은 이미 다음으로 넘어가 있으므로 따로 적어 둠)
  onChange() {}, onEvents(done) { done(); }, onNewGame() {},
};

export const human = () => GAME_DATA.rules.humanSide;
export const aiSide = () => Object.keys(GAME_DATA.rules.sides).find((s) => s !== human());
export const sideColor = (side) => GAME_DATA.rules.sides[side]?.color ?? '#888';
