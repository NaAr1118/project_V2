// 게임 진행: 전투 준비(setup.js) → 시작 → 명령할 캐릭터가 생기면 멈춤 → 한 턴씩 흐름 → 결과.
//
// 규칙이 한 턴을 끝까지 계산한 뒤, 일어난 일(state.events)을 연출에 넘기고(app.onEvents) 다 보여주면 다음으로 갑니다.

import { GAME_DATA } from '../../data/index.js';
import { beginBattle, createGame, deployUnit, planSide, runNextTurn, startBattle } from '../rules/index.js';
import { playSound } from '../sound.js';
import { fx } from './fx.js';
import { idleCrew, planning } from './phase.js';
import { lastCrew, rememberCrew } from './setup.js';
import { aiSide, app, human } from './store.js';
import { changed, showBanner } from './windows.js';

const TURN_MS = 430; // 한 턴이 지나가는 간격. 그동안 화면 가운데에 넘어간 턴을 글자로 보여줌 (app.turnMark)

let timer = null; // 다음 턴이나 결과로 넘어가는 예약

/** 전투 준비 화면을 연다. crew: 미리 놓아 둘 아군 [{ character, x, y }] (없으면 지난번에 시작한 구성) */
export function openSetup(mapId, crew = lastCrew(mapId)) {
  clearTimeout(timer);
  app.showing = app.turnMark = null;
  app.state = createGame(GAME_DATA, mapId);
  for (const c of crew) deployUnit(app.state, c.character, c);
  app.setup = { pick: null, open: false };
  app.focusId = null;
  app.targeting = null;
  app.pan.x = app.pan.y = 0;
  app.zoom = 1;
  app.menu = app.result = app.settings = false;
  app.onNewGame();
  changed();
}

/** 배치를 마치고 전투를 시작한다 */
export function startFight() {
  if (!beginBattle(app.state)) return;
  rememberCrew();
  app.pan.x = app.pan.y = 0;
  app.zoom = 1;
  changed();
  showBanner('전투 시작');
}

/** 확인 버튼(Space)이 하는 일 */
export function goAhead() {
  if (app.state.phase === 'setup') startFight();
  else confirmTurn();
}

/** 저장해 둔 진행 상태로 이어서 시작 */
export function restoreGame(saved) {
  app.state = { ...saved, data: GAME_DATA };
  app.setup = { pick: null, open: false };
  app.menu = false;
  app.showing = app.turnMark = null;
  app.onNewGame();
  changed();
}

/** 확인: 고른 명령대로 시간을 흐르게 한다. 명령을 모두 내려도 이것을 부르기 전에는 흐르지 않음 */
export function confirmTurn() {
  if (!planning()) return;
  app.focusId = null;
  app.targeting = null;
  app.banner = null; // 턴 글자와 겹치지 않게
  flowOn();
}

/** 적도 다음 행동을 정하고 시간을 흐르게 한다 */
function flowOn() {
  planSide(app.state, aiSide());
  startBattle(app.state);
  changed();
  nextTurn();
}

/** 화면 가운데에 턴이 넘어간 것을 글자로 보여준다. 이어서 넘어가면 닫지 않고 숫자만 바뀜(joined) */
function markTurn(turn) {
  const now = performance.now();
  const last = app.turnMark;
  app.turnMark = { turn, t0: now, ms: TURN_MS / fx.speed, joined: !!last && now - last.t0 < last.ms + 150 };
}

function nextTurn() {
  const { state } = app;
  const { turn } = state;
  runNextTurn(state);
  if (state.turn !== turn) playSound('clock');
  // 방금 일어난 일을 연출로 보여주고, 끝나면 이어감
  app.showing = { turn };
  app.onEvents(() => {
    app.showing = null;
    if (state.turn !== turn && !state.winner) markTurn(state.turn);
    changed();
    if (state.phase === 'execute') timer = setTimeout(nextTurn, TURN_MS / fx.speed);
    else if (state.winner) timer = setTimeout(showResult, 500);
    else if (!idleCrew().length) timer = setTimeout(flowOn, TURN_MS / fx.speed); // 적만 다음 행동을 정하면 되니 멈추지 않음
  });
  changed();
}

function showResult() {
  app.result = true;
  playSound(app.state.winner === human() ? 'win' : 'lose');
  app.onChange();
}
