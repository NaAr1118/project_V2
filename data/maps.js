// 맵 정의 (헥스 맵, 홀수 행이 오른쪽으로 반 칸 밀린 배치)
//
// tiles : 한 줄이 한 행. 글자는 data/terrain.js 의 char 값
//         . 필드 (지금은 효과 없는 타일 한 종류)
// units : 시작 배치. character 는 data/characters.js 의 키.
//         x 는 왼쪽부터, y 는 위에서부터 0으로 시작
//
// 새 맵을 만들려면 객체 하나를 복사해 id 와 내용을 바꾸면 맵 선택 목록에 추가됩니다.

export const MAPS = [
  {
    id: 'field',
    name: '시계탑 광장',
    description: '까마귀단 4명 대 경비대 5기',
    tiles: [
      '............',
      '............',
      '............',
      '............',
      '............',
      '............',
      '............',
      '............',
    ],
    units: [
      { character: 'sweeper', side: 'player', x: 2, y: 3 },
      { character: 'disruptor', side: 'player', x: 2, y: 5 },
      { character: 'mender', side: 'player', x: 2, y: 4 },
      { character: 'watcher', side: 'player', x: 1, y: 4 },

      { character: 'golem', side: 'enemy', x: 9, y: 4 },
      { character: 'guard', side: 'enemy', x: 9, y: 3 },
      { character: 'guard', side: 'enemy', x: 9, y: 5 },
      { character: 'sniper', side: 'enemy', x: 10, y: 4 },
      { character: 'hound', side: 'enemy', x: 9, y: 2 },
    ],
  },
  {
    id: 'skirmish',
    name: '뒷골목 교전',
    description: '까마귀단 4명 대 경비대 3기, 빠른 시험용',
    tiles: [
      '.......',
      '.......',
      '.......',
      '.......',
      '.......',
    ],
    units: [
      { character: 'sweeper', side: 'player', x: 0, y: 1 },
      { character: 'disruptor', side: 'player', x: 0, y: 3 },
      { character: 'mender', side: 'player', x: 1, y: 2 },
      { character: 'watcher', side: 'player', x: 0, y: 2 },

      { character: 'guard', side: 'enemy', x: 6, y: 1 },
      { character: 'sniper', side: 'enemy', x: 6, y: 2 },
      { character: 'hound', side: 'enemy', x: 6, y: 3 },
    ],
  },
];
