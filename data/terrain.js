// 타일 정의 — 지금은 효과 없는 타일 한 종류만 사용합니다.
//
// char     : 맵 문자열(data/maps.js)에서 이 타일을 나타내는 글자
// moveCost : 들어갈 때 드는 이동력 (null 이면 지나갈 수 없음)
// color    : 화면 표시 색
//
// 나중에 장애물 등을 추가하려면 같은 형식으로 항목을 하나 더 만들면 됩니다.

export const TERRAIN = {
  ground: { name: '필드', char: '.', moveCost: 1, color: '#3b5a52' },
};
