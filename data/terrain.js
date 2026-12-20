// 지형 정의
//
// char     : 맵 문자열(data/maps.js)에서 이 지형을 나타내는 글자
// moveCost : 들어갈 때 드는 이동력. null 이면 지나갈 수 없음
// defense  : 이 칸에 서 있는 유닛이 받는 방어 보너스
// heal     : 이 칸에서 자기 턴을 시작하면 회복하는 체력
// color    : 화면 표시 색

export const TERRAIN = {
  plain: { name: '평지', char: '.', moveCost: 1, defense: 0, heal: 0, color: '#9ccc65' },
  forest: { name: '숲', char: 'f', moveCost: 2, defense: 1, heal: 0, color: '#4f8a3a' },
  hill: { name: '언덕', char: 'h', moveCost: 2, defense: 2, heal: 0, color: '#b49a6a' },
  water: { name: '물', char: '~', moveCost: null, defense: 0, heal: 0, color: '#4f8fd8' },
  fort: { name: '요새', char: 'C', moveCost: 1, defense: 3, heal: 3, color: '#a8a8a8' },
};
