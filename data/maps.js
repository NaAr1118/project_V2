// 맵 정의
//
// tiles : 한 줄이 한 행. 글자는 data/terrain.js 의 char 값
//         . 평지   f 숲   h 언덕   ~ 물   C 요새
// units : 시작 배치. x 는 왼쪽부터, y 는 위에서부터 0으로 시작
//
// 새 맵을 만들려면 아래 객체 하나를 복사해 id 와 내용을 바꾸면 됩니다.
// 맵 선택 목록에 자동으로 추가됩니다.

export const MAPS = [
  {
    id: 'river-crossing',
    name: '강 건너기',
    description: '다리 두 곳을 두고 싸우는 기본 맵',
    tiles: [
      '..f.....~.....',
      '.Cf..h..~..f..',
      '..f...........',
      '........~.....',
      '..h.....~.....',
      '........~..h..',
      '..f...........',
      '........~..fC.',
      '..f.....~.....',
    ],
    units: [
      { type: 'soldier', side: 'player', x: 2, y: 3 },
      { type: 'soldier', side: 'player', x: 2, y: 5 },
      { type: 'spear', side: 'player', x: 1, y: 4 },
      { type: 'archer', side: 'player', x: 0, y: 3 },
      { type: 'archer', side: 'player', x: 0, y: 5 },
      { type: 'cavalry', side: 'player', x: 3, y: 4 },

      { type: 'soldier', side: 'enemy', x: 11, y: 3 },
      { type: 'soldier', side: 'enemy', x: 11, y: 4 },
      { type: 'spear', side: 'enemy', x: 12, y: 5 },
      { type: 'archer', side: 'enemy', x: 13, y: 3 },
      { type: 'cavalry', side: 'enemy', x: 10, y: 1 },
      { type: 'cavalry', side: 'enemy', x: 10, y: 7 },
    ],
  },
  {
    id: 'skirmish',
    name: '작은 교전',
    description: '빠르게 규칙을 시험해 보는 소형 맵',
    tiles: [
      '........',
      '..f..h..',
      '........',
      '..h..f..',
      '........',
    ],
    units: [
      { type: 'soldier', side: 'player', x: 0, y: 1 },
      { type: 'archer', side: 'player', x: 0, y: 3 },
      { type: 'cavalry', side: 'player', x: 1, y: 2 },

      { type: 'spear', side: 'enemy', x: 7, y: 1 },
      { type: 'archer', side: 'enemy', x: 7, y: 3 },
      { type: 'soldier', side: 'enemy', x: 6, y: 2 },
    ],
  },
];
