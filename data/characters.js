// 캐릭터 정의 — 숫자를 바꾸면 바로 반영됩니다. (게임 화면의 "캐릭터 설정"에서도 바꿔 볼 수 있음)
//
// 세계관: 증기와 톱니바퀴로 돌아가는 스팀펑크 도시.
// 매 턴 캐릭터는 [이동] 또는 [공격] 중 하나를 고릅니다.
//
// name     : 이름          role : 역할군        symbol : 맵에 표시될 글자
// hp       : 최대 체력
// speed    : 속도. 클수록 먼저 행동. 행동 시기는 1 ~ speed 사이에서 고를 수 있음
// range    : 공격 사거리 [최소, 최대] (헥스 칸 수, 1 = 바로 옆 칸)
// damage   : 공격 피해량
// defense  : 받는 피해에서 빼는 값 (없으면 0)
// weapon   : 공격 수단 (설명용)

export const CHARACTERS = {
  // ---------- 플레이어: 놋쇠 까마귀단 ----------

  // 청소부 — 강한 화력으로 적을 제거
  sweeper: {
    name: '브론웬 크레인', role: '청소부', symbol: '청',
    hp: 11, speed: 4, range: [1, 2], damage: 7, defense: 1,
    weapon: '증기압 산탄포',
    description: '보일러 탱크를 등에 진 해결사. 가까운 적을 한 방에 날려 버린다.',
  },
  // 와해꾼 — 높은 기동력과 장치로 방해·교란
  disruptor: {
    name: '핀치', role: '와해꾼', symbol: '와',
    hp: 8, speed: 7, range: [1, 2], damage: 3, defense: 0,
    weapon: '태엽 폭죽과 갈고리 장치',
    description: '누구보다 먼저 움직이는 골목의 꼬마 기술자. 적이 움직이기 전에 끼어든다.',
  },
  // 수선인 — 현장에서 기계 결함·손상을 수리
  mender: {
    name: '오토 브래스웰', role: '수선인', symbol: '수',
    hp: 14, speed: 3, range: [1, 1], damage: 3, defense: 3,
    weapon: '대형 렌치',
    description: '강철 앞치마를 두른 노련한 정비공. 가장 단단해서 앞줄을 버틴다.',
  },
  // 주시자 — 복잡한 장치로 환경과 변수를 파악·통제
  watcher: {
    name: '이졸데 렌즈', role: '주시자', symbol: '주',
    hp: 8, speed: 5, range: [2, 4], damage: 4, defense: 0,
    weapon: '망원 조준경이 달린 전기 투사기',
    description: '겹겹의 렌즈 고글로 전장을 읽는 관측가. 멀리서 정확히 노린다.',
  },

  // ---------- 적: 시계탑 경비대 (태엽 자동인형) ----------

  guard: {
    name: '태엽 경비병', role: '경비', symbol: '경',
    hp: 10, speed: 3, range: [1, 1], damage: 4, defense: 1,
    weapon: '톱니 창',
    description: '시계탑이 찍어 내는 기본 자동인형.',
  },
  golem: {
    name: '증기 골렘', role: '중장', symbol: '골',
    hp: 16, speed: 2, range: [1, 1], damage: 6, defense: 2,
    weapon: '피스톤 주먹',
    description: '느리지만 무겁고 단단한 증기 기관 덩어리.',
  },
  sniper: {
    name: '조준 인형', role: '저격', symbol: '조',
    hp: 7, speed: 4, range: [2, 3], damage: 4, defense: 0,
    weapon: '공기총',
    description: '멀리서 쏘아 대는 가느다란 자동인형.',
  },
  hound: {
    name: '태엽 사냥개', role: '추적', symbol: '견',
    hp: 7, speed: 6, range: [1, 1], damage: 3, defense: 0,
    weapon: '강철 이빨',
    description: '빠르게 달려드는 네발 자동인형.',
  },
};
