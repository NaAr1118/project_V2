// 전투 정의 (헥스 맵, 홀수 행이 오른쪽으로 반 칸 밀린 배치)
//
// VERSION : 게임의 버전 (사용자 지정). 조금 고치면 V1.6 → V1.7, 전투 구조가 바뀌면 V2.0
//
// name  : 전투 1, 전투 2 …   description : 고르는 화면의 한 줄 설명   crew : 데려갈 수 있는 아군의 수
// tiles : 한 줄이 한 행. o 는 아군을 배치할 수 있는 칸, 나머지 글자는 data/terrain.js 의 char 값
//         . 필드 (지금은 효과 없는 타일 한 종류)
// foes  : 적의 배치. character 는 data/characters.js 의 키.
//         cells 는 보스의 부위가 차지하는 칸 [x, y] 들. 이때 x, y 는 그중 가운데 칸
//         x 는 왼쪽부터, y 는 위에서부터 0으로 시작
//
// 객체 하나를 복사해 id 와 내용을 바꾸면 메뉴의 목록에 추가됩니다.

export const VERSION = 'V1.6';

export const MAPS = [
  {
    id: 'b1', name: '전투 1', description: '뒷골목 순찰대. 좁은 골목에서 빠른 적과 싸운다', crew: 3,
    tiles: [
      '.........',
      'oo.......',
      'oo.......',
      'oo.......',
      'oo.......',
      'oo.......',
      '.........',
    ],
    foes: [
      { character: 'guard', x: 6, y: 3 },
      { character: 'hound', x: 7, y: 1 },
      { character: 'hound', x: 7, y: 5 },
    ],
  },
  {
    id: 'b2', name: '전투 2', description: '시계탑 앞마당. 단단한 골렘이 앞을 막는다', crew: 4,
    tiles: [
      '............',
      '............',
      'ooo.........',
      'ooo.........',
      'ooo.........',
      'ooo.........',
      'ooo.........',
      '............',
    ],
    foes: [
      { character: 'golem', x: 9, y: 4 },
      { character: 'guard', x: 9, y: 3 },
      { character: 'guard', x: 9, y: 5 },
      { character: 'sniper', x: 10, y: 4 },
      { character: 'hound', x: 9, y: 2 },
    ],
  },
  {
    id: 'b3', name: '전투 3', description: '포위된 광장. 양쪽에서 폭탄 인형이 몰려온다', crew: 4,
    tiles: [
      '.............',
      '.............',
      '.....ooo.....',
      '.....ooo.....',
      '.....ooo.....',
      '.....ooo.....',
      '.....ooo.....',
      '.............',
      '.............',
    ],
    foes: [
      { character: 'bomber', x: 2, y: 2 },
      { character: 'bomber', x: 10, y: 6 },
      { character: 'hound', x: 1, y: 5 },
      { character: 'hound', x: 11, y: 3 },
      { character: 'guard', x: 11, y: 5 },
      { character: 'tinker', x: 12, y: 4 },
    ],
  },
  {
    id: 'b4', name: '전투 4', description: '시계탑 꼭대기. 포격을 뚫고 수문장을 쓰러뜨린다', crew: 4,
    tiles: [
      '..............',
      '..............',
      'ooo...........',
      'ooo...........',
      'ooo...........',
      'ooo...........',
      'ooo...........',
      'ooo...........',
      '..............',
      '..............',
    ],
    foes: [
      { character: 'warlord', x: 9, y: 5 },
      { character: 'guard', x: 8, y: 3 },
      { character: 'tinker', x: 11, y: 5 },
      { character: 'mortar', x: 12, y: 7 },
    ],
  },
  {
    id: 'boss', boss: true, name: '보스전', description: '시계탑 거신. 네 부위가 따로 행동한다. 부위를 부수고 몸통을 멈춰라', crew: 4,
    tiles: [
      '.............',
      '.............',
      'ooo..........',
      'ooo..........',
      'ooo..........',
      'ooo..........',
      'ooo..........',
      '.............',
      '.............',
    ],
    foes: [
      { character: 'bossRight', x: 8, y: 2, cells: [[8, 2], [7, 2], [9, 2]] },
      { character: 'bossLeft', x: 8, y: 6, cells: [[8, 6], [7, 6], [9, 6]] },
      { character: 'bossLegs', x: 8, y: 4, cells: [[8, 4], [8, 3], [8, 5]] },
      { character: 'bossTorso', x: 9, y: 4, cells: [[9, 4], [10, 4], [9, 3], [9, 5]] },
    ],
  },
];
