// 캐릭터 정의 — 숫자를 바꾸면 바로 반영됩니다. (게임 화면의 "캐릭터 설정"에서도 바꿔 볼 수 있음)
//
// 세계관: 증기와 톱니바퀴로 돌아가는 스팀펑크 도시.
// 매 턴 캐릭터는 이동·공격·고유 기술·충전 중 하나를 고릅니다.
//
// name     : 이름          role : 역할군        symbol : 맵에 표시될 글자
// hp       : 최대 체력
// speed    : 속도 (1~9). 클수록 먼저 행동. 행동 시기는 1 ~ speed 사이에서 고를 수 있음
//            [공격]은 속도보다 낮은 시기를 고를수록 충전되어 강해짐 (data/rules.js 의 charge)
// range    : 공격 사거리 [최소, 최대] (헥스 칸 수, 1 = 바로 옆 칸)
// damage   : 공격 피해량
// aim      : 지정 방식 (공격은 캐릭터에, 기술·밀치기·큰 기술은 각각에 적음. rules.aimMode 가 typed 일 때 사용)
//            area(범위 지정: 칸을 고름. 실행할 때 그 칸이 사거리 밖이면 취소)
//            unit(대상 지정: 캐릭터를 고름. 움직여도 따라가고, 실행할 때 사거리 밖이면 취소. 턴 내 충전 없음)
//            line(방향 지정: 6방향 중 하나. 사용자를 따라 움직이고 취소되지 않음. 길이 = 최대 사거리, 최소 사거리는 무시)
//              투사체형 — 길에서 처음 만나는 캐릭터 하나만 맞음 (아군도 막고 맞음). 기본
//              범위형   — 길 위의 모든 캐릭터가 맞음 (아군도 맞음). pierce: true 를 적음
// grade    : 메이저('major' — 자기 역할만, 대신 강함) / 마이너('minor' — 자기 역할이 주, 다른 역할도 조금). 화면 표시용
// second   : 둘째 기술 { role: 그 기술의 역할군, 나머지는 skill 과 같음 }. 맵에 grades 가 켜진 전투에서만 씀 (data/maps.js)
//            메이저는 자기 역할의 기술, 마이너는 다른 역할의 약한 기술. 재사용 대기는 고유 기술과 따로 셈
// noAttack : true 면 [공격]이 없음 (자기 역할만 하는 메이저)
// elite    : true 면 엘리트 (말이 크게 나옴)
// again    : 한 턴에 두 번 행동하는 캐릭터의 두 번째 행동 시기 (src/rules/again.js)
// weapon   : 공격 수단 (설명용)
// strike   : 공격 연출의 모양 (src/stage/styles.js). 멀리서: shell(산탄)·spark(폭죽)·bolt(전기)·shot(탄환),
//            다가가서: swing(휘두르기)·thrust(찌르기)·punch(주먹)·bite(물기). 규칙에는 영향 없음
// moveForms, attackForms, skill.forms, push.forms : 충전 단계별로 바뀌는 기술 [1단계, 2단계]
//   그 단계로 쓰면 원래 기술에 적힌 값을 덮어씀 (rules.turnMode 가 stage 일 때)
//   공통    : name, description, plus(피해·수리에 더하는 값), range, aim(원래와 같거나 self 만 — 본보기로 실행 중에 단계가 오를 수 있음)
//             aim 'self' 는 칸을 고르지 않고 자기 주변 6칸에 적용
//   이동    : type(유형), range(칸 수), ram(돌진형이 부딪힐 때마다 주는 피해)
//               walk 일반형 — 한 칸씩 경로를 고르고 시기마다 1칸씩 걸음. 앞이 막히면 멈춤, 시기 1 뒤에 남은 칸은 버림
//               leap 도약형 — 고른 칸으로 한 번에. 사이를 뛰어넘고, 그 칸에 누가 있으면 그 앞에 떨어짐
//               dash 돌진형 — 방향을 골라 range 번 전진을 시도. 적이 막으면 ram 피해를 주고, 쓰러지면 그 칸으로 들어감
//             landDelay(주변 적의 시기를 늦춤), landHeal(주변 아군과 자신을 수리), keepZone(이동해도 감시 유지)
//   공격    : pierce(방향 지정의 범위형: 길 위의 모두), chain(2칸 안의 다른 적에게 이어지는 수), splash(주변 6칸 피해 비율), lunge(대상 옆으로 뛰어듦)
//   공격·기술: knock(맞은 적을 1칸 밀어냄, 막히면 충돌해 기절), stun(기절), expose(이번 턴 노출)
//   기술    : splashRadius(범위 피해·지연이 퍼지는 반경), shield(수리와 함께 주는 보호막), radius·exposes(감시 반경, 구역 안의 적이 노출)
// push     : 밀치기 { name, power(피해), range, description } — rules.turnMode 가 push·stage·windup 일 때만 사용
// skill    : 고유 기술
//   name     : 기술 이름
//   kind     : blast(범위 피해) / delay(적 행동 시기 늦추기) / heal(아군 수리) / barrier(증기 장막) / push(밀치기, power 는 피해) / mark(이번 턴 노출)
//              watch(주시자의 예측 — 조건에 걸린 적 전원이 대가를 치름)
//   range    : 사용 거리 [최소, 최대]  (0 = 자기 자신의 칸)
//   power    : 위력 — blast·heal 은 피해/회복량, delay 는 늦추는 시기 수
//   splash   : (blast) 주변 칸에 주는 피해 비율
//   duration : (barrier) 장막이 남아 있는 추가 턴 수
//   cooldown : 사용 후 쉬어야 하는 턴 수 (0 = 매 턴 사용 가능)
//   steady   : (watch) true 면 이동이나 다른 기술을 써도 감시가 유지됨
//   aura     : (watch respond) 구역 안의 적에게 늘 적용되는 고유 효과. noCharge(충전 행동 불가)
//   mode     : (watch) respond(감시 구역: 구역 안의 적이 아군을 노리는 순간, 아직 행동하지 않은 그 아군이 행동을 즉시 수행으로 바꿀 수 있음 + aura)
//                      basic(감시 구역: 구역 안의 적은 충전 보너스와 기술 부가 효과가 빠짐)
//                      detect(감시 구역: 턴 끝에 구역 안의 적에게 표식 → 다음 턴 행동 확정 뒤 그 적의 행동 공개 + 재선택)
//                      detectMove·detectAct(공개까지 같고, 노려진 아군만 전투 전 추가 이동 / 추가 행동)
//                      zone(구역형: 지정 구역에서 지정 행동을 한 적)
//                      timing(시기형: 주시자와 같은 시기에 행동한 적 — 주시자의 행동 시기가 곧 예측 시기)
//                      target(표적형: 지정한 아군을 노린 적)
//   radius   : (watch 감시·zone) 구역 반지름 (1 = 목표 칸과 주변 6칸)
//   windup   : 턴 충전 구조(rules.turnMode 'windup')에서 이 기술을 대신하는 큰 기술 { name, range, power, splash, description }
//              준비 턴에 목표 칸을 고정하고 다음 턴부터 발사
//   penalty  : (watch) 행동별 대가를 바꿀 때만. 기본값은 data/rules.js 의 watch.penalties

export const CHARACTERS = {
  // ---------- 플레이어: 놋쇠 까마귀단 ----------

  // 청소부 — 강한 화력으로 적을 제거
  sweeper: {
    name: '브론웬 크레인', role: '청소부', grade: 'major', symbol: '청',
    hp: 11, speed: 4, range: [1, 2], damage: 7, aim: 'line',
    weapon: '증기압 산탄포', strike: 'shell',
    moveForms: [
      { name: '증기 돌진', type: 'dash', range: 2, ram: 3, description: '한 방향으로 2번 전진한다. 적이 막으면 부딪힐 때마다 3 피해.' },
      { name: '보일러 돌파', type: 'dash', range: 3, ram: 4, description: '한 방향으로 3번 전진한다. 적이 막으면 부딪힐 때마다 4 피해.' },
    ],
    attackForms: [
      { name: '관통 산탄', range: [1, 3], plus: 3, pierce: true, description: '3칸까지 뻗어 길 위의 캐릭터를 모두 맞힌다. 아군도 맞는다.' },
      { name: '폭풍 산탄', range: [1, 3], plus: 6, pierce: true, knock: true, description: '3칸까지 길 위의 캐릭터를 모두 맞히고 1칸 밀어낸다. 아군도 맞는다.' },
    ],
    skill: {
      name: '과열 사격', kind: 'blast', aim: 'area', range: [1, 2], power: 6, splash: 0.5, cooldown: 1,
      description: '보일러를 과열시켜 목표 칸에 큰 피해, 주변 6칸의 적에게 절반 피해.',
      forms: [
        { name: '압력 폭발', plus: 2, knock: true, description: '목표 칸과 주변 6칸에 피해를 주고, 주변의 적을 바깥으로 1칸 밀어낸다.' },
        { name: '보일러 폭발', plus: 4, knock: true, splashRadius: 2, description: '폭발이 2칸까지 퍼지고, 휘말린 적을 바깥으로 1칸 밀어낸다.' },
      ],
      windup: {
        name: '과열 포격', aim: 'area', range: [1, 2], power: 16, splash: 0.5,
        description: '목표 칸에 16 피해, 주변 6칸의 적에게 절반 피해.',
      },
    },
    description: '보일러 탱크를 등에 진 해결사. 가까운 적을 한 방에 날려 버린다.',
  },
  // 와해꾼 — 높은 기동력과 장치로 방해·교란
  disruptor: {
    name: '핀치', role: '와해꾼', grade: 'major', symbol: '와',
    hp: 8, speed: 7, range: [1, 2], damage: 3, aim: 'unit',
    weapon: '태엽 폭죽과 갈고리 장치', strike: 'spark',
    moveForms: [
      { name: '갈고리 질주', type: 'leap', range: 3, description: '다른 캐릭터를 뛰어넘어 한 번에 3칸까지 이동한다.' },
      { name: '연막 도약', type: 'leap', range: 3, landDelay: 2, description: '다른 캐릭터를 뛰어넘어 3칸까지 이동하고, 도착한 곳 주변 적의 시기를 2 늦춘다.' },
    ],
    attackForms: [
      { name: '연쇄 폭죽', plus: 1, chain: 1, description: '대상에게서 2칸 안의 다른 적 1명에게도 튄다.' },
      { name: '섬광 폭죽', plus: 2, chain: 2, stun: true, description: '다른 적 2명에게까지 튀고, 대상은 기절해 예정 행동이 취소된다.' },
    ],
    push: {
      name: '갈고리 밀치기', aim: 'line', range: [1, 1],
      description: '인접한 칸의 적을 반대쪽으로 1칸 밀어낸다. 피해는 없고, 뒤가 막혀 있으면 밀리지 않는다.',
      power: 0,
      forms: [
        { name: '회전 갈고리', aim: 'self', plus: 2, description: '주변 6칸의 적을 모두 바깥으로 1칸 밀어내고 피해를 준다.' },
        { name: '갈고리 폭풍', aim: 'self', plus: 3, stun: true, description: '주변 6칸의 적을 모두 밀어내고, 부딪히지 않아도 기절시킨다.' },
      ],
    },
    skill: {
      name: '교란탄', kind: 'delay', aim: 'unit', range: [1, 3], power: 4, cooldown: 1,
      description: '목표한 적이 아직 행동 전이면 행동 시기를 4 늦춘다. 1보다 아래로 밀리면 행동이 취소된다.',
      forms: [
        { name: '연막 교란탄', splashRadius: 1, description: '대상과 그 주변 6칸에 있는 적의 시기를 모두 4 늦춘다.' },
        { name: '전면 교란', splashRadius: 2, description: '대상에게서 2칸 안에 있는 적의 시기를 모두 4 늦춘다.' },
      ],
    },
    description: '누구보다 먼저 움직이는 골목의 꼬마 기술자. 적이 움직이기 전에 끼어든다.',
  },
  // 수선인 — 현장에서 기계 결함·손상을 수리
  mender: {
    name: '오토 브래스웰', role: '수선인', grade: 'minor', symbol: '수',
    hp: 20, speed: 3, range: [1, 1], damage: 3, aim: 'unit',
    weapon: '대형 렌치', strike: 'swing',
    moveForms: [
      { name: '현장 출동', type: 'walk', range: 2, landHeal: 3, description: '시기마다 1칸씩 2칸까지 걷고, 도착하면 자신과 주변 아군을 3 수리한다.' },
      { name: '긴급 출동', type: 'leap', range: 3, landHeal: 5, description: '다른 캐릭터를 뛰어넘어 3칸까지 이동하고, 도착하면 자신과 주변 아군을 5 수리한다.' },
    ],
    attackForms: [
      { name: '렌치 휘두르기', aim: 'self', plus: 2, description: '주변 6칸의 적을 모두 때린다.' },
      { name: '강철 회오리', aim: 'self', plus: 4, knock: true, description: '주변 6칸의 적을 모두 때리고 1칸 밀어낸다.' },
    ],
    skill: {
      name: '현장 수리', kind: 'heal', aim: 'unit', range: [0, 1], power: 5, cooldown: 1,
      description: '자신 또는 인접한 아군의 체력을 5 수리한다.',
      forms: [
        { name: '광역 정비', aim: 'self', description: '자신과 주변 6칸의 아군을 모두 수리한다.' },
        { name: '증기 보호막', aim: 'self', shield: 4, description: '자신과 주변 6칸의 아군을 모두 수리하고, 다음 턴 끝까지 피해를 4 막는 보호막을 준다.' },
      ],
    },
    second: {
      role: '와해꾼', name: '렌치로 밀기', kind: 'push', aim: 'line', range: [1, 1], power: 1, cooldown: 1,
      description: '옆 칸의 적에게 1 피해를 주고 1칸 밀어낸다. 뒤가 막혀 있으면 부딪혀 기절한다.',
    },
    description: '강철 앞치마를 두른 노련한 정비공. 가장 단단해서 앞줄을 버틴다.',
  },
  // 주시자 — 복잡한 장치로 환경과 변수를 파악·통제
  watcher: {
    name: '이졸데 렌즈', role: '주시자', grade: 'minor', symbol: '주',
    hp: 8, speed: 5, range: [2, 4], damage: 4, aim: 'area',
    weapon: '망원 조준경이 달린 전기 투사기', strike: 'bolt',
    moveForms: [
      { name: '이동 관측', type: 'walk', range: 2, keepZone: true, description: '감시를 유지한 채 시기마다 1칸씩 2칸까지 걷는다.' },
      { name: '활공 관측', type: 'leap', range: 3, keepZone: true, description: '감시를 유지한 채 다른 캐릭터를 뛰어넘어 3칸까지 이동한다.' },
    ],
    attackForms: [
      { name: '약점 조준', plus: 2, expose: true, description: '맞은 적은 이번 턴 동안 노출되어 받는 피해가 늘어난다.' },
      { name: '전기 폭풍', plus: 3, expose: true, splash: 0.5, description: '주변 6칸의 적에게도 절반 피해를 주고, 맞은 적은 모두 이번 턴 동안 노출된다.' },
    ],
    skill: {
      name: '관측 렌즈', kind: 'watch', mode: 'respond', aura: 'noCharge', aim: 'area', range: [0, 4], radius: 1, cooldown: 0,
      description: '감시 구역(목표 칸과 주변 6칸)을 정한다. 주시자가 다른 행동을 할 때까지 턴이 지나도 유지된다.',
      forms: [
        { name: '광각 렌즈', radius: 2, description: '감시 구역이 2칸까지 넓어진다.' },
        { name: '분석 렌즈', radius: 2, exposes: true, description: '감시 구역이 2칸까지 넓어지고, 구역 안의 적은 늘 노출되어 받는 피해가 늘어난다.' },
      ],
    },
    second: {
      role: '와해꾼', name: '섬광 신호', kind: 'delay', aim: 'unit', range: [1, 4], power: 2, cooldown: 1,
      description: '목표한 적이 아직 행동 전이면 행동 시기를 2 늦춘다. 쓰면 감시가 끝난다.',
    },
    description: '겹겹의 렌즈 고글로 전장을 읽는 관측가. 적의 다음 수를 미리 읽고 덫을 놓는다.',
  },

  // ---------- 8 대 5 시험판에서 더해진 까마귀단 (이름과 수치는 Claude 제안) ----------

  // 청소부 마이너 — 화력이 주, 응급 수리도 조금
  riveter: {
    name: '카시안 리벳', role: '청소부', grade: 'minor', symbol: '못',
    hp: 12, speed: 5, range: [1, 3], damage: 5, aim: 'line',
    weapon: '연발 리벳총', strike: 'shot',
    moveForms: [
      { name: '반동 달리기', type: 'walk', range: 2, description: '시기마다 1칸씩 2칸까지 걷는다.' },
      { name: '반동 도약', type: 'leap', range: 3, description: '다른 캐릭터를 뛰어넘어 3칸까지 이동한다.' },
    ],
    attackForms: [
      { name: '긴 리벳', range: [1, 4], plus: 2, pierce: true, description: '4칸까지 뻗어 길 위의 캐릭터를 모두 맞힌다. 아군도 맞는다.' },
      { name: '말뚝 리벳', range: [1, 5], plus: 4, pierce: true, description: '5칸까지 뻗어 길 위의 캐릭터를 모두 맞힌다. 아군도 맞는다.' },
    ],
    skill: {
      name: '리벳 세례', kind: 'blast', aim: 'area', range: [1, 3], power: 4, splash: 0.5, cooldown: 1,
      description: '목표 칸에 4 피해, 주변 6칸의 적에게 절반 피해.',
      forms: [
        { name: '달군 리벳 세례', plus: 2, description: '달군 리벳을 쏟아 목표 칸과 주변 6칸에 더 큰 피해를 준다.' },
        { name: '리벳 폭풍', plus: 4, splashRadius: 2, description: '리벳이 2칸까지 쏟아진다.' },
      ],
    },
    second: {
      role: '수선인', name: '응급 용접', kind: 'heal', aim: 'unit', range: [0, 1], power: 3, cooldown: 1,
      description: '자신 또는 인접한 아군의 체력을 3 수리한다.',
    },
    description: '조선소에서 배를 꿰매던 리벳공. 쏘는 것도 때우는 것도 할 줄 안다.',
  },
  // 와해꾼 마이너 — 밀치기가 주, 폭약도 조금
  breaker: {
    name: '로완 크로우', role: '와해꾼', grade: 'minor', symbol: '쇠',
    hp: 13, speed: 6, range: [1, 1], damage: 4, aim: 'unit',
    weapon: '긴 쇠지레', strike: 'swing',
    moveForms: [
      { name: '지붕 타기', type: 'leap', range: 2, description: '다른 캐릭터를 뛰어넘어 2칸까지 이동한다.' },
      { name: '굴뚝 넘기', type: 'leap', range: 3, landDelay: 2, description: '다른 캐릭터를 뛰어넘어 3칸까지 이동하고, 도착한 곳 주변 적의 시기를 2 늦춘다.' },
    ],
    attackForms: [
      { name: '다리 걸기', plus: 2, knock: true, description: '맞은 적을 1칸 밀어낸다.' },
      { name: '태엽 부수기', plus: 3, stun: true, description: '맞은 적은 기절해 예정 행동이 취소된다.' },
    ],
    skill: {
      name: '지렛대 밀치기', kind: 'push', aim: 'line', range: [1, 1], power: 2, cooldown: 0,
      description: '옆 칸의 적에게 2 피해를 주고 1칸 밀어낸다. 뒤가 막혀 있으면 부딪혀 기절하고 예정 행동이 취소된다.',
      forms: [
        { name: '크게 휘젓기', aim: 'self', plus: 1, description: '주변 6칸의 적을 모두 때리고 바깥으로 1칸 밀어낸다.' },
        { name: '지렛대 폭풍', aim: 'self', plus: 2, stun: true, description: '주변 6칸의 적을 모두 밀어내고, 부딪히지 않아도 기절시킨다.' },
      ],
    },
    second: {
      role: '청소부', name: '화약통', kind: 'blast', aim: 'area', range: [1, 2], power: 4, splash: 0.5, cooldown: 2,
      description: '목표 칸에 4 피해, 주변 6칸의 적에게 절반 피해.',
    },
    description: '잠긴 문도 닫힌 대열도 쇠지레 하나로 여는 도둑.',
  },
  // 수선인 메이저 — 수리만 한다 (공격 없음)
  medic: {
    name: '마리온 코일', role: '수선인', grade: 'major', symbol: '코',
    hp: 10, speed: 4, range: [1, 1], damage: 1, aim: 'unit', noAttack: true,
    strike: 'swing',
    moveForms: [
      { name: '정비 순회', type: 'walk', range: 2, landHeal: 4, description: '시기마다 1칸씩 2칸까지 걷고, 도착하면 자신과 주변 아군을 4 수리한다.' },
      { name: '긴급 투입', type: 'leap', range: 3, landHeal: 6, description: '다른 캐릭터를 뛰어넘어 3칸까지 이동하고, 도착하면 자신과 주변 아군을 6 수리한다.' },
    ],
    skill: {
      name: '원격 수리', kind: 'heal', aim: 'unit', range: [0, 3], power: 6, cooldown: 0,
      description: '3칸 안의 아군 하나를 6 수리한다. 매 턴 쓸 수 있다.',
      forms: [
        { name: '연결 수리', splashRadius: 1, description: '3칸 안의 아군과 그 주변 6칸의 아군을 모두 수리한다.' },
        { name: '대정비', plus: 2, splashRadius: 1, shield: 4, description: '3칸 안의 아군과 그 주변 6칸의 아군을 모두 수리하고, 다음 턴 끝까지 피해를 4 막는 보호막을 준다.' },
      ],
    },
    second: {
      role: '수선인', name: '증기 방벽', kind: 'heal', aim: 'unit', range: [0, 3], power: 0, shield: 6, cooldown: 1,
      description: '3칸 안의 아군 하나에게 다음 턴 끝까지 피해를 6 막는 보호막을 준다.',
      forms: [
        { name: '이중 방벽', splashRadius: 1, description: '3칸 안의 아군과 그 주변 6칸의 아군 모두에게 보호막을 준다.' },
        { name: '강철 방벽', splashRadius: 1, shield: 9, description: '3칸 안의 아군과 그 주변 6칸의 아군 모두에게 피해를 9 막는 보호막을 준다.' },
      ],
    },
    description: '무기를 들지 않는 정비사. 긴 용접관으로 멀리서도 동료를 고친다.',
  },
  // 주시자 메이저 — 감시와 약점 노출만 한다 (공격 없음)
  oracle: {
    name: '에스텔 프리즘', role: '주시자', grade: 'major', symbol: '경',
    hp: 9, speed: 8, range: [1, 1], damage: 1, aim: 'unit', noAttack: true,
    strike: 'bolt',
    moveForms: [
      { name: '관측 이동', type: 'walk', range: 2, description: '시기마다 1칸씩 2칸까지 걷는다.' },
      { name: '기구 활공', type: 'leap', range: 3, description: '다른 캐릭터를 뛰어넘어 3칸까지 이동한다.' },
    ],
    skill: {
      name: '대형 렌즈', kind: 'watch', mode: 'respond', aura: 'noCharge', aim: 'area', range: [0, 5], radius: 2, steady: true, cooldown: 0,
      description: '목표 칸과 2칸 안을 감시한다. 이동이나 다른 기술을 써도 감시가 유지된다.',
      forms: [
        { name: '전장 렌즈', radius: 3, description: '감시 구역이 3칸까지 넓어진다.' },
        { name: '분광 렌즈', radius: 3, exposes: true, description: '감시 구역이 3칸까지 넓어지고, 구역 안의 적은 늘 노출되어 받는 피해가 늘어난다.' },
      ],
    },
    second: {
      role: '주시자', name: '약점 조명', kind: 'mark', aim: 'unit', range: [1, 5], splashRadius: 1, cooldown: 0,
      description: '적 하나와 그 주변 6칸의 적을 이번 턴 동안 노출시켜 받는 피해를 2 늘린다. 더 늦은 시기의 공격부터 적용된다.',
      forms: [
        { name: '넓은 조명', range: [1, 6], splashRadius: 2, description: '6칸 안의 대상과 거기서 2칸 안의 적을 모두 이번 턴 동안 노출시킨다.' },
        { name: '전장 조명', range: [1, 7], splashRadius: 3, description: '7칸 안의 대상과 거기서 3칸 안의 적을 모두 이번 턴 동안 노출시킨다.' },
      ],
    },
    description: '프리즘 등불로 적의 약점을 비추는 관측사. 직접 싸우지 않고 모두의 눈이 된다.',
  },

  // ---------- 적: 시계탑 경비대 (태엽 자동인형) ----------

  guard: {
    name: '태엽 경비병', role: '경비', symbol: '경',
    hp: 12, speed: 3, range: [1, 1], damage: 4, aim: 'unit',
    weapon: '톱니 창', strike: 'thrust',
    moveForms: [
      { name: '태엽 행군', type: 'walk', range: 2, description: '시기마다 1칸씩 2칸까지 걷는다.' },
      { name: '태엽 강행군', type: 'walk', range: 3, description: '시기마다 1칸씩 3칸까지 걷는다.' },
    ],
    attackForms: [
      { name: '밀어 찌르기', plus: 2, knock: true, description: '맞은 적을 1칸 밀어낸다.' },
      { name: '톱니 회전창', aim: 'self', plus: 3, knock: true, description: '주변 6칸의 적을 모두 때리고 1칸 밀어낸다.' },
    ],
    skill: {
      name: '태엽 감기', kind: 'heal', aim: 'unit', range: [0, 1], power: 4, cooldown: 2,
      description: '자신 또는 인접한 아군의 체력을 4 수리한다.',
      forms: [
        { name: '동시 감기', aim: 'self', description: '자신과 주변 6칸의 아군을 모두 수리한다.' },
        { name: '강철 태엽', aim: 'self', shield: 3, description: '자신과 주변 6칸의 아군을 모두 수리하고, 다음 턴 끝까지 피해를 3 막는 보호막을 준다.' },
      ],
    },
    description: '시계탑이 찍어 내는 기본 자동인형.',
  },
  golem: {
    name: '증기 골렘', role: '중장', symbol: '골',
    hp: 20, speed: 2, range: [1, 1], damage: 6, aim: 'line',
    weapon: '피스톤 주먹', strike: 'punch',
    moveForms: [
      { name: '육중한 돌진', type: 'dash', range: 2, ram: 3, description: '한 방향으로 2번 전진한다. 적이 막으면 부딪힐 때마다 3 피해.' },
      { name: '지축 돌진', type: 'dash', range: 2, ram: 5, description: '한 방향으로 2번 전진한다. 적이 막으면 부딪힐 때마다 5 피해.' },
    ],
    attackForms: [
      { name: '지면 강타', aim: 'self', plus: 1, description: '주변 6칸의 적을 모두 때린다.' },
      { name: '지진 강타', aim: 'self', plus: 3, knock: true, description: '주변 6칸의 적을 모두 때리고 1칸 밀어낸다.' },
    ],
    skill: {
      name: '증기 분출', kind: 'blast', aim: 'area', range: [1, 1], power: 6, splash: 0.5, cooldown: 1,
      description: '목표 칸에 피해, 주변 6칸의 적에게 절반 피해.',
      forms: [
        { name: '압력 분출', plus: 2, knock: true, description: '목표 칸과 주변 6칸에 피해를 주고, 주변의 적을 바깥으로 1칸 밀어낸다.' },
        { name: '과압 폭발', plus: 3, knock: true, splashRadius: 2, description: '폭발이 2칸까지 퍼지고, 휘말린 적을 바깥으로 1칸 밀어낸다.' },
      ],
      windup: {
        name: '증기 폭발', aim: 'area', range: [1, 2], power: 12, splash: 0.5,
        description: '목표 칸에 12 피해, 주변 6칸의 적에게 절반 피해.',
      },
    },
    description: '느리지만 무겁고 단단한 증기 기관 덩어리.',
  },
  sniper: {
    name: '조준 인형', role: '저격', symbol: '조',
    hp: 7, speed: 4, range: [2, 3], damage: 4, aim: 'line',
    weapon: '공기총', strike: 'shot',
    moveForms: [
      { name: '재배치', type: 'walk', range: 2, description: '시기마다 1칸씩 2칸까지 걷는다.' },
      { name: '신속 재배치', type: 'walk', range: 3, description: '시기마다 1칸씩 3칸까지 걷는다.' },
    ],
    attackForms: [
      { name: '관통탄', plus: 2, pierce: true, description: '길 위의 캐릭터를 모두 맞힌다. 같은 편도 맞는다.' },
      { name: '고압 관통탄', range: [2, 6], plus: 3, pierce: true, knock: true, description: '6칸까지 길 위의 캐릭터를 모두 맞히고 1칸 밀어낸다. 같은 편도 맞는다.' },
    ],
    description: '멀리서 쏘아 대는 가느다란 자동인형.',
  },
  hound: {
    name: '태엽 사냥개', role: '추적', symbol: '견',
    hp: 7, speed: 6, range: [1, 1], damage: 3, aim: 'unit',
    weapon: '강철 이빨', strike: 'bite',
    moveForms: [
      { name: '전력 질주', type: 'walk', range: 3, description: '시기마다 1칸씩 3칸까지 걷는다.' },
      { name: '사냥 도약', type: 'leap', range: 3, description: '다른 캐릭터를 뛰어넘어 3칸까지 이동한다.' },
    ],
    attackForms: [
      { name: '도약 물기', range: [1, 3], plus: 1, lunge: true, description: '3칸 안의 대상 옆으로 뛰어들어 문다.' },
      { name: '덮치기', range: [1, 3], plus: 3, lunge: true, knock: true, description: '3칸 안의 대상 옆으로 뛰어들어 물고 1칸 밀어낸다.' },
    ],
    description: '빠르게 달려드는 네발 자동인형.',
  },

  // 엘리트 — 한 턴에 두 번 행동한다 (이름과 수치는 Claude 제안)
  colossus: {
    name: '강철 거상', role: '엘리트 중장', elite: true, symbol: '거',
    hp: 36, speed: 4, again: 1, range: [1, 2], damage: 5, aim: 'line', pierce: true,
    weapon: '증기 망치 팔', strike: 'punch',
    moveForms: [
      { name: '거상 돌진', type: 'dash', range: 2, ram: 4, description: '한 방향으로 2번 전진한다. 적이 막으면 부딪힐 때마다 4 피해.' },
      { name: '성문 부수기', type: 'dash', range: 3, ram: 5, description: '한 방향으로 3번 전진한다. 적이 막으면 부딪힐 때마다 5 피해.' },
    ],
    attackForms: [
      { name: '대지 강타', aim: 'self', plus: 3, knock: true, description: '주변 6칸의 적을 모두 때리고 1칸 밀어낸다.' },
      { name: '거상의 분노', aim: 'self', plus: 5, knock: true, description: '주변 6칸의 적을 모두 크게 때리고 1칸 밀어낸다.' },
    ],
    skill: {
      name: '증기 대분출', kind: 'blast', aim: 'area', range: [1, 2], power: 6, splash: 0.5, cooldown: 1,
      description: '목표 칸에 6 피해, 주변 6칸의 적에게 절반 피해.',
      forms: [
        { name: '압력 대분출', plus: 2, knock: true, description: '목표 칸과 주변 6칸에 피해를 주고, 주변의 적을 바깥으로 1칸 밀어낸다.' },
        { name: '화로 개방', plus: 4, knock: true, splashRadius: 2, description: '폭발이 2칸까지 퍼지고, 휘말린 적을 바깥으로 1칸 밀어낸다.' },
      ],
    },
    description: '시계탑의 문을 지키던 거대한 자동인형. 충전을 마치면 다음 턴에 주변을 통째로 내려친다.',
  },
  duelist: {
    name: '시곗바늘 기사', role: '엘리트 추격', elite: true, symbol: '침',
    hp: 22, speed: 7, again: 3, range: [1, 2], damage: 3, aim: 'unit', lunge: true,
    weapon: '초침 장검', strike: 'thrust',
    moveForms: [
      { name: '초침 걸음', type: 'leap', range: 2, description: '다른 캐릭터를 뛰어넘어 2칸까지 이동한다.' },
      { name: '분침 걸음', type: 'leap', range: 3, description: '다른 캐릭터를 뛰어넘어 3칸까지 이동한다.' },
    ],
    attackForms: [
      { name: '정각 찌르기', range: [1, 3], plus: 1, chain: 1, description: '3칸 안의 대상 옆으로 뛰어들어 찌르고, 2칸 안의 다른 적 1명도 벤다.' },
      { name: '자정의 춤', range: [1, 4], plus: 3, chain: 2, description: '4칸 안의 대상 옆으로 뛰어들어 찌르고, 다른 적 2명까지 벤다.' },
    ],
    description: '초침처럼 빠른 검사 자동인형. 체력이 낮은 상대부터 노리고 뛰어든다.',
  },
};
