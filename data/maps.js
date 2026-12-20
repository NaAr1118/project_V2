// 맵 정의 (헥스 맵, 홀수 행이 오른쪽으로 반 칸 밀린 배치)
//
// tiles : 한 줄이 한 행. 글자는 data/terrain.js 의 char 값
//         . 평지   f 숲   h 언덕   ~ 물   C 요새
// units : 시작 배치. character 는 data/characters.js 의 키.
//         x 는 왼쪽부터, y 는 위에서부터 0으로 시작
//
// 새 맵을 만들려면 객체 하나를 복사해 id 와 내용을 바꾸면 맵 선택 목록에 추가됩니다.

export const MAPS = [
  {
    id: 'river',
    name: '강변 전투',
    description: '강을 사이에 둔 5 대 5 전투',
    tiles: [
      '...f...~....',
      '.C.f...~..f.',
      '.......h....',
      '...h...~....',
      '.......~.f..',
      '...f........',
      '.......~..C.',
      '...f...~....',
    ],
    units: [
      { character: 'knight', side: 'player', x: 2, y: 3 },
      { character: 'swordsman', side: 'player', x: 2, y: 4 },
      { character: 'archer', side: 'player', x: 1, y: 3 },
      { character: 'scout', side: 'player', x: 2, y: 2 },
      { character: 'mage', side: 'player', x: 1, y: 5 },

      { character: 'knight', side: 'enemy', x: 9, y: 4 },
      { character: 'swordsman', side: 'enemy', x: 9, y: 3 },
      { character: 'archer', side: 'enemy', x: 10, y: 3 },
      { character: 'scout', side: 'enemy', x: 9, y: 5 },
      { character: 'mage', side: 'enemy', x: 10, y: 2 },
    ],
  },
  {
    id: 'skirmish',
    name: '작은 교전',
    description: '규칙을 빠르게 시험하는 3 대 3',
    tiles: [
      '.......',
      '..f.h..',
      '.......',
      '..h.f..',
      '.......',
    ],
    units: [
      { character: 'swordsman', side: 'player', x: 0, y: 1 },
      { character: 'archer', side: 'player', x: 0, y: 2 },
      { character: 'scout', side: 'player', x: 0, y: 3 },

      { character: 'knight', side: 'enemy', x: 6, y: 1 },
      { character: 'archer', side: 'enemy', x: 6, y: 2 },
      { character: 'swordsman', side: 'enemy', x: 6, y: 3 },
    ],
  },
];
