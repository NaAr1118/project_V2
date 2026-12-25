// 캐릭터 정의 — 숫자를 바꾸면 바로 반영됩니다. (게임 화면의 "캐릭터 설정"에서도 바꿔 볼 수 있음)
//
// 세계관: 증기와 톱니바퀴로 돌아가는 스팀펑크 도시.
// 매 턴 캐릭터는 [이동]·[공격]·[장치] 중 하나를 고릅니다.
//
// name     : 이름          role : 역할군        symbol : 맵에 표시될 글자
// hp       : 최대 체력
// speed    : 속도 (1~9). 클수록 먼저 행동. 행동 시기는 1 ~ speed 사이에서 고를 수 있음
//            [공격]은 속도보다 낮은 시기를 고를수록 충전되어 강해짐 (data/rules.js 의 charge)
// range    : 공격 사거리 [최소, 최대] (헥스 칸 수, 1 = 바로 옆 칸)
// damage   : 공격 피해량
// defense  : 받는 피해에서 빼는 값 (없으면 0)
// aim      : 지정 방식 (공격은 캐릭터에, 장치·밀치기·큰 기술은 각각에 적음. rules.aimMode 가 typed 일 때 사용)
//            area(범위 지정: 칸을 고름. 실행할 때 그 칸이 사거리 밖이면 취소)
//            unit(대상 지정: 캐릭터를 고름. 움직여도 따라가고, 실행할 때 사거리 밖이면 취소. 턴 내 충전 없음)
//            line(방향 지정: 6방향 중 하나. 사용자를 따라 움직이고 취소되지 않음. 길이 = 최대 사거리, 최소 사거리는 무시)
// weapon   : 공격 수단 (설명용)
// charge   : 충전 1단계마다 [공격]에 더해지는 값 { damage } (rules.turnMode 가 stage 일 때)
//            장치와 밀치기에는 각각의 charge { power 또는 radius } 로 적음
// push     : 밀치기 { name, range, description } — rules.turnMode 가 push·stage·windup 일 때만 사용
// device   : 역할군 고유 장치 (행동 [장치]로 사용)
//   name     : 장치 이름
//   kind     : blast(범위 피해) / delay(적 행동 시기 늦추기) / heal(아군 수리) / barrier(증기 장막)
//              watch(주시자의 예측 — 조건에 걸린 적 전원이 대가를 치름)
//   range    : 사용 거리 [최소, 최대]  (0 = 자기 자신의 칸)
//   power    : 위력 — blast·heal 은 피해/회복량, delay 는 늦추는 시기 수
//   splash   : (blast) 주변 칸에 주는 피해 비율
//   duration : (barrier) 장막이 남아 있는 추가 턴 수
//   cooldown : 사용 후 쉬어야 하는 턴 수 (0 = 매 턴 사용 가능)
//   aura     : (watch respond) 구역 안의 적에게 늘 적용되는 고유 효과. noCharge(충전 행동 불가)
//   mode     : (watch) respond(감시 구역: 구역 안의 적이 아군을 노리는 순간, 아직 행동하지 않은 그 아군이 행동을 즉시 수행으로 바꿀 수 있음 + aura)
//                      basic(감시 구역: 구역 안의 적은 충전 보너스와 장치 부가 효과가 빠짐)
//                      detect(감시 구역: 턴 끝에 구역 안의 적에게 표식 → 다음 턴 행동 확정 뒤 그 적의 행동 공개 + 재선택)
//                      detectMove·detectAct(공개까지 같고, 노려진 아군만 전투 전 추가 이동 / 추가 행동)
//                      zone(구역형: 지정 구역에서 지정 행동을 한 적)
//                      timing(시기형: 주시자와 같은 시기에 행동한 적 — 주시자의 행동 시기가 곧 예측 시기)
//                      target(표적형: 지정한 아군을 노린 적)
//   radius   : (watch 감시·zone) 구역 반지름 (1 = 목표 칸과 주변 6칸)
//   windup   : 턴 충전 구조(rules.turnMode 'windup')에서 이 장치를 대신하는 큰 기술 { name, range, power, splash, description }
//              준비 턴에 목표 칸을 고정하고 다음 턴부터 발사
//   penalty  : (watch) 행동별 대가를 바꿀 때만. 기본값은 data/rules.js 의 watch.penalties

export const CHARACTERS = {
  // ---------- 플레이어: 놋쇠 까마귀단 ----------

  // 청소부 — 강한 화력으로 적을 제거
  sweeper: {
    name: '브론웬 크레인', role: '청소부', symbol: '청',
    hp: 11, speed: 4, range: [1, 2], damage: 7, defense: 1, charge: { damage: 5 }, aim: 'line',
    weapon: '증기압 산탄포',
    device: {
      name: '과열 사격', kind: 'blast', charge: { power: 4 }, aim: 'area', range: [1, 2], power: 6, splash: 0.5, cooldown: 1,
      description: '보일러를 과열시켜 목표 칸에 큰 피해, 주변 6칸의 적에게 절반 피해.',
      windup: {
        name: '과열 포격', aim: 'area', range: [1, 2], power: 16, splash: 0.5,
        description: '목표 칸에 16 피해, 주변 6칸의 적에게 절반 피해.',
      },
    },
    description: '보일러 탱크를 등에 진 해결사. 가까운 적을 한 방에 날려 버린다.',
  },
  // 와해꾼 — 높은 기동력과 장치로 방해·교란
  disruptor: {
    name: '핀치', role: '와해꾼', symbol: '와',
    hp: 8, speed: 7, range: [1, 2], damage: 3, defense: 0, charge: { damage: 2 }, aim: 'unit',
    weapon: '태엽 폭죽과 갈고리 장치',
    push: {
      name: '갈고리 밀치기', aim: 'line', charge: { power: 3 }, range: [1, 1],
      description: '인접한 칸의 적을 반대쪽으로 1칸 밀어낸다. 피해는 없고, 뒤가 막혀 있으면 밀리지 않는다.',
    },
    device: {
      name: '교란탄', kind: 'delay', charge: { power: 2 }, aim: 'unit', range: [1, 3], power: 4, cooldown: 1,
      description: '목표한 적이 아직 행동 전이면 행동 시기를 4 늦춘다. 1보다 아래로 밀리면 행동이 취소된다.',
    },
    description: '누구보다 먼저 움직이는 골목의 꼬마 기술자. 적이 움직이기 전에 끼어든다.',
  },
  // 수선인 — 현장에서 기계 결함·손상을 수리
  mender: {
    name: '오토 브래스웰', role: '수선인', symbol: '수',
    hp: 14, speed: 3, range: [1, 1], damage: 3, defense: 3, charge: { damage: 3 }, aim: 'unit',
    weapon: '대형 렌치',
    device: {
      name: '현장 수리', kind: 'heal', charge: { power: 4 }, aim: 'unit', range: [0, 1], power: 5, cooldown: 1,
      description: '자신 또는 인접한 아군의 체력을 5 수리한다.',
    },
    description: '강철 앞치마를 두른 노련한 정비공. 가장 단단해서 앞줄을 버틴다.',
  },
  // 주시자 — 복잡한 장치로 환경과 변수를 파악·통제
  watcher: {
    name: '이졸데 렌즈', role: '주시자', symbol: '주',
    hp: 8, speed: 5, range: [2, 4], damage: 4, defense: 0, charge: { damage: 3 }, aim: 'area',
    weapon: '망원 조준경이 달린 전기 투사기',
    device: {
      name: '관측 렌즈', kind: 'watch', mode: 'respond', aura: 'noCharge', charge: { radius: 1 }, aim: 'area', range: [0, 4], radius: 1, cooldown: 0,
      description: '감시 구역(목표 칸과 주변 6칸)을 정한다. 주시자가 다른 행동을 할 때까지 턴이 지나도 유지된다.',
    },
    description: '겹겹의 렌즈 고글로 전장을 읽는 관측가. 적의 다음 수를 미리 읽고 덫을 놓는다.',
  },

  // ---------- 적: 시계탑 경비대 (태엽 자동인형) ----------

  guard: {
    name: '태엽 경비병', role: '경비', symbol: '경',
    hp: 10, speed: 3, range: [1, 1], damage: 4, defense: 1, charge: { damage: 3 }, aim: 'unit',
    weapon: '톱니 창',
    device: {
      name: '태엽 감기', kind: 'heal', charge: { power: 3 }, aim: 'unit', range: [0, 1], power: 4, cooldown: 2,
      description: '자신 또는 인접한 아군의 체력을 4 수리한다.',
    },
    description: '시계탑이 찍어 내는 기본 자동인형.',
  },
  golem: {
    name: '증기 골렘', role: '중장', symbol: '골',
    hp: 16, speed: 2, range: [1, 1], damage: 6, defense: 2, charge: { damage: 4 }, aim: 'line',
    weapon: '피스톤 주먹',
    device: {
      name: '증기 분출', kind: 'blast', charge: { power: 4 }, aim: 'area', range: [1, 1], power: 6, splash: 0.5, cooldown: 1,
      description: '목표 칸에 피해, 주변 6칸의 적에게 절반 피해.',
      windup: {
        name: '증기 폭발', aim: 'area', range: [1, 2], power: 12, splash: 0.5,
        description: '목표 칸에 12 피해, 주변 6칸의 적에게 절반 피해.',
      },
    },
    description: '느리지만 무겁고 단단한 증기 기관 덩어리.',
  },
  sniper: {
    name: '조준 인형', role: '저격', symbol: '조',
    hp: 7, speed: 4, range: [2, 3], damage: 4, defense: 0, charge: { damage: 3 }, aim: 'line',
    weapon: '공기총',
    description: '멀리서 쏘아 대는 가느다란 자동인형.',
  },
  hound: {
    name: '태엽 사냥개', role: '추적', symbol: '견',
    hp: 7, speed: 6, range: [1, 1], damage: 3, defense: 0, charge: { damage: 2 }, aim: 'unit',
    weapon: '강철 이빨',
    description: '빠르게 달려드는 네발 자동인형.',
  },
};
