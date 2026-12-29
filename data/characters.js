// 캐릭터 정의 — 숫자를 바꾸면 바로 반영됩니다. (게임 화면의 "캐릭터 설정"에서도 일부를 바꿔 볼 수 있음)
//
// 세계관: 증기와 톱니바퀴로 돌아가는 스팀펑크 도시.
// 행동마다 정해진 턴 수(cost)만큼 충전한 뒤 발동하고, 발동한 캐릭터부터 다음 행동을 고릅니다 (src/rules/battle.js).
//
// name : 이름   role : 역할군   symbol : 문양이 없을 때 표시할 글자   hp : 최대 체력
// weapon : 공격 수단 (설명용, 화면에는 나오지 않음)
// strike : 공격 연출의 모양 (src/stage/styles.js). 멀리서: shell(산탄)·spark(폭죽)·bolt(전기)·shot(탄환),
//          다가가서: swing(휘두르기)·thrust(찌르기)·punch(주먹)·bite(물기). 규칙에는 영향 없음
//
// 행동: move(이동) · attack(공격) · skill(고유 기술) · second(둘째 기술) · third(셋째 기술) · push(밀치기). 없으면 null 이거나 적지 않음
//   name, description : 이름과 설명
//   cost  : 행동을 정한 뒤 발동할 때까지의 턴 수. 일반형(walk) 이동은 cost 만큼 준비한 뒤 턴마다 1칸씩 걸음 (3칸이면 cost + 3)
//   aim   : 지정 방식 (이동에는 없음)
//           area(범위 지정: 칸을 고름. 발동할 때 그 칸이 사거리 밖이면 취소)
//           unit(대상 지정: 캐릭터를 고름. 움직여도 따라가고, 발동할 때 사거리 밖이면 취소. 거의 피할 수 없으므로 약한 공격에만 씀)
//           line(방향 지정: 6방향 중 하나. 사용자를 따라 움직이고 취소되지 않음. 길이 = 최대 사거리, 최소 사거리는 무시)
//             투사체형 — 길에서 처음 만나는 캐릭터 하나만 맞음 (아군도 막고 맞음). 기본
//             범위형   — 길 위의 모든 캐릭터가 맞음 (아군도 맞음). pierce: true 를 적음
//           self(자기 주변 6칸)
//   range : 사거리 [최소, 최대] (헥스 칸 수. 0 = 자기 자신의 칸). 이동은 칸 수 하나
//   cooldown : (skill·second·third) 다시 쓸 수 있을 때까지의 턴 수
//   이동   : type — walk 일반형(한 칸씩 경로를 고르고 턴마다 1칸씩 걸음. 앞이 막히면 멈춤)
//                   leap 도약형(고른 칸으로 한 번에. 사이를 뛰어넘고, 그 칸에 누가 있으면 그 앞에 떨어짐)
//                   dash 돌진형(방향을 골라 range 번 전진을 시도. 적이 막으면 ram 피해를 주고, 쓰러지면 그 칸으로 들어감)
//            landHeal(도착하면 자신과 주변 아군을 수리)
//   공격   : damage(피해), pierce, stun(목표 칸의 적이 기절), splash(주변 6칸의 적에게 주는 피해 비율), lunge(대상 옆으로 뛰어듦)
//   기술   : kind — blast(목표 칸에 power 피해, splashRadius 칸 안의 적에게 splash 비율. splashRadius 가 없으면 주변 6칸)
//                   heal(아군 수리 power, 보호막 shield. channel: true 면 대상의 체력이 다 차거나 취소될 때까지 매 턴 되풀이)
//                   haste(아군에게 가속 power. 충전이 power 턴 이하로 남은 행동이 있으면 가속을 쓰고 바로 발동) · delay(충전 중인 적의 발동을 power 턴 늦춤)
//                   watch(감시. 발동하는 순간 목표 칸과 주변 radius 칸 안의 적이 충전하던 행동을 공개) · push(밀치기. push 에는 적지 않음)
//   밀치기 : power(피해), friendly(아군도 밀 수 있음. 아군은 피해가 없고 충전을 지킴)

export const CHARACTERS = {
  // ---------- 플레이어: 놋쇠 까마귀단 ----------

  // 청소부 — 강한 화력으로 적을 제거
  sweeper: {
    name: '브론웬 크레인', role: '청소부', symbol: '청', hp: 14,
    weapon: '증기압 산탄포', strike: 'shell',
    move: { name: '증기 돌진', type: 'dash', range: 3, ram: 3, cost: 3, description: '한 방향으로 3번 전진한다. 적이 막으면 부딪힐 때마다 3 피해.' },
    attack: { name: '산탄', aim: 'line', range: [1, 3], damage: 5, pierce: true, cost: 3 },
    skill: { name: '과열 포격', kind: 'blast', aim: 'area', range: [1, 4], power: 10, splash: 0.5, cooldown: 0, cost: 5, description: '정해 둔 칸에 10 피해, 주변 6칸의 적에게 절반 피해.' },
    second: { name: '보일러 폭발', kind: 'blast', aim: 'area', range: [1, 4], power: 16, splash: 0.5, splashRadius: 2, cooldown: 0, cost: 8, description: '정해 둔 칸에 16 피해, 2칸 안의 적에게 절반 피해.' },
    description: '보일러 탱크를 등에 진 해결사. 가까운 적을 한 방에 날려 버린다.',
  },
  // 와해꾼 — 높은 기동력과 장치로 방해·교란
  disruptor: {
    name: '핀치', role: '와해꾼', symbol: '와', hp: 11,
    weapon: '태엽 폭죽과 갈고리 장치', strike: 'spark',
    move: { name: '갈고리 도약', type: 'leap', range: 2, cost: 2, description: '다른 캐릭터를 뛰어넘어 2칸까지 이동한다.' },
    attack: { name: '섬광 폭탄', aim: 'unit', range: [1, 3], damage: 4, stun: true, splash: 0.5, cost: 4 },
    push: { name: '갈고리 걸기', aim: 'line', range: [1, 1], power: 1, friendly: true, cost: 2, description: '옆 칸의 캐릭터를 1칸 밀어낸다. 적은 1 피해를 받고 충전을 잃는다. 아군은 충전을 그대로 유지한다.' },
    skill: { name: '교란탄', kind: 'delay', aim: 'unit', range: [1, 4], power: 3, cooldown: 4, cost: 1, description: '충전 중인 적의 발동을 3턴 늦춘다. 같은 충전에는 한 번만 통한다.' },
    description: '누구보다 먼저 움직이는 골목의 꼬마 기술자. 적이 움직이기 전에 끼어든다.',
  },
  // 수선인 — 현장에서 기계 결함·손상을 수리
  mender: {
    name: '오토 브래스웰', role: '수선인', symbol: '수', hp: 20,
    weapon: '대형 렌치', strike: 'swing',
    move: { name: '현장 출동', type: 'walk', range: 3, landHeal: 2, cost: 1, description: '턴마다 1칸씩 3칸까지 걷고, 도착하면 자신과 주변 아군을 2 수리한다.' },
    attack: { name: '렌치 회오리', aim: 'self', range: [1, 1], damage: 6, cost: 3 },
    skill: { name: '정밀 수리', kind: 'heal', aim: 'unit', range: [1, 1], power: 2, channel: true, cooldown: 0, cost: 1 },
    second: { name: '방열판', kind: 'heal', aim: 'unit', range: [0, 3], power: 0, shield: 6, cooldown: 6, cost: 1, description: '3칸 안의 아군 하나에게 5턴 동안 피해를 6 막는 보호막을 준다.' },
    third: { name: '태엽 가속', kind: 'haste', aim: 'unit', range: [1, 3], power: 3, cooldown: 8, cost: 2 },
    description: '강철 앞치마를 두른 노련한 정비공. 가장 단단해서 앞줄을 버틴다.',
  },
  // 주시자 — 복잡한 장치로 환경과 변수를 파악·통제
  watcher: {
    name: '이졸데 렌즈', role: '주시자', symbol: '주', hp: 10,
    weapon: '망원 조준경이 달린 전기 투사기', strike: 'bolt',
    move: { name: '활공', type: 'leap', range: 3, cost: 3, description: '다른 캐릭터를 뛰어넘어 3칸까지 이동한다.' },
    attack: { name: '전기 불꽃', aim: 'area', range: [2, 5], damage: 4, cost: 3 },
    skill: { name: '관측 렌즈', kind: 'watch', aim: 'area', range: [0, 6], radius: 2, cooldown: 0, cost: 1 },
    second: { name: '전기 폭풍', kind: 'blast', aim: 'area', range: [2, 5], power: 9, splash: 0.7, cooldown: 0, cost: 6, description: '정해 둔 칸에 9 피해, 주변 6칸의 적에게 70% 피해.' },
    description: '겹겹의 렌즈 고글로 전장을 읽는 관측가. 적의 다음 수를 미리 읽고 덫을 놓는다.',
  },

  // ---------- 적: 시계탑 경비대 (태엽 자동인형) ----------

  guard: {
    name: '태엽 경비병', role: '경비', symbol: '경', hp: 15,
    weapon: '톱니 창', strike: 'thrust',
    move: { name: '태엽 돌격', type: 'dash', range: 2, ram: 2, cost: 3, description: '한 방향으로 2번 전진한다. 적이 막으면 부딪힐 때마다 2 피해.' },
    attack: { name: '톱니 창', aim: 'line', range: [1, 2], damage: 5, pierce: true, cost: 3 },
    skill: { name: '방패 강타', kind: 'blast', aim: 'area', range: [1, 1], power: 9, splash: 0, cooldown: 0, cost: 5, description: '옆 칸 하나에 9 피해.' },
    description: '시계탑이 찍어 내는 기본 자동인형.',
  },
  golem: {
    name: '증기 골렘', role: '중장', symbol: '골', hp: 25,
    weapon: '피스톤 주먹', strike: 'punch',
    move: { name: '육중한 돌진', type: 'dash', range: 2, ram: 3, cost: 4, description: '한 방향으로 2번 전진한다. 적이 막으면 부딪힐 때마다 3 피해.' },
    attack: { name: '지면 강타', aim: 'self', range: [1, 1], damage: 7, cost: 4 },
    skill: { name: '증기 폭발', kind: 'blast', aim: 'area', range: [1, 3], power: 12, splash: 0.5, cooldown: 0, cost: 7, description: '정해 둔 칸에 12 피해, 주변 6칸의 적에게 절반 피해.' },
    description: '느리지만 무겁고 단단한 증기 기관 덩어리.',
  },
  sniper: {
    name: '조준 인형', role: '저격', symbol: '조', hp: 8,
    weapon: '공기총', strike: 'shot',
    move: { name: '재배치', type: 'leap', range: 2, cost: 3, description: '2칸까지 이동한다.' },
    attack: { name: '고압탄', aim: 'line', range: [1, 6], damage: 7, cost: 5 },
    skill: null,
    description: '멀리서 쏘아 대는 가느다란 자동인형.',
  },
  hound: {
    name: '태엽 사냥개', role: '추적', symbol: '견', hp: 8,
    weapon: '강철 이빨', strike: 'bite',
    move: { name: '사냥 도약', type: 'leap', range: 3, cost: 2, description: '3칸까지 뛰어든다.' },
    attack: { name: '덮치기', aim: 'unit', range: [1, 3], damage: 4, lunge: true, cost: 3 },
    skill: null,
    description: '빠르게 달려드는 네발 자동인형.',
  },
};
