// 맵 정의 (헥스 맵, 홀수 행이 오른쪽으로 반 칸 밀린 배치)
//
// tiles : 한 줄이 한 행. 글자는 data/terrain.js 의 char 값
//         . 필드 (지금은 효과 없는 타일 한 종류)
// units : 시작 배치. character 는 data/characters.js 의 키.
//         x 는 왼쪽부터, y 는 위에서부터 0으로 시작
// grades: true 면 메이저·마이너 구성의 전투. 캐릭터가 둘째 기술(characters.js 의 second)을 함께 씀
//
// 새 맵을 만들려면 객체 하나를 복사해 id 와 내용을 바꾸면 맵 선택 목록에 추가됩니다.

const BASE_MAPS = [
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
  {
    // 재미 검증용 시험판. 세로 11행은 휴대폰 세로 화면의 너비, 가로 15열은 높이에 맞춘 크기
    id: 'legion',
    name: '시계탑 대로 (시험판)',
    description: '까마귀단 8명 대 경비대 5기 · 엘리트 2',
    grades: true,
    tiles: [
      '...............',
      '...............',
      '...............',
      '...............',
      '...............',
      '...............',
      '...............',
      '...............',
      '...............',
      '...............',
      '...............',
    ],
    units: [
      // 역할군마다 메이저, 마이너 순서. 위쪽과 아래쪽에 역할군이 하나씩 있는 네 명 조로 섬
      { character: 'sweeper', side: 'player', x: 3, y: 7 },
      { character: 'riveter', side: 'player', x: 3, y: 3 },
      { character: 'disruptor', side: 'player', x: 4, y: 2 },
      { character: 'breaker', side: 'player', x: 3, y: 9 },
      { character: 'medic', side: 'player', x: 2, y: 4 },
      { character: 'mender', side: 'player', x: 4, y: 8 },
      { character: 'oracle', side: 'player', x: 2, y: 8 },
      { character: 'watcher', side: 'player', x: 3, y: 1 },

      { character: 'colossus', side: 'enemy', x: 10, y: 7 },
      { character: 'guard', side: 'enemy', x: 10, y: 9 },
      { character: 'sniper', side: 'enemy', x: 12, y: 6 },
      { character: 'duelist', side: 'enemy', x: 11, y: 3 },
      { character: 'hound', side: 'enemy', x: 11, y: 1 },
    ],
  },
];

// 전투 구조의 시험판: 같은 전장과 편성에서 전투 구조만 바꿈
//   cast 충전 전투 (data/cast.js, src/rules/cast.js) · beat 작은 턴 전투 (data/beat.js, src/rules/beat.js)
const modeMap = (turnMode, from, id, name, description) => ({ ...BASE_MAPS.find((m) => m.id === from), id, name, description, turnMode });

export const MAPS = [
  ...BASE_MAPS,
  modeMap('beat', 'field', 'beat4', '작은 턴 전투 · 4명 (시험판)', '행동마다 다른 턴 수를 충전 · 4명 대 5기'),
  modeMap('cast', 'field', 'cast4', '충전 전투 · 4명 (시험판)', '행동 대부분을 한 턴 충전 · 4명 대 5기'),
  modeMap('cast', 'legion', 'cast8', '충전 전투 · 8명 (시험판)', '행동 대부분을 한 턴 충전 · 8명 대 5기'),
];
