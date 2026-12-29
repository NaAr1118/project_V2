// 게임 진행: 시작 → 명령할 캐릭터가 생기면 멈춤 → 한 턴씩 흐름 → 결과.
//
// 규칙이 한 턴을 끝까지 계산한 뒤, 일어난 일(state.events)을 연출에 넘기고(app.onEvents) 다 보여주면 다음으로 갑니다.
// 감시 구역의 적이 아군을 노리면 멈추고, 노려진 아군이 피할지 고름

import { GAME_DATA } from '../../data/index.js';
import { createGame, planSide, runNextTurn, startBattle, unitById } from '../rules/index.js';
import { playSound } from '../sound.js';
import { focusUnit } from './commands.js';
import { fx } from './fx.js';
import { idleCrew, planning, responding, unordered } from './phase.js';
import { aiSide, app, human } from './store.js';
import { changed, showBanner } from './windows.js';

const TURN_MS = 430; // 한 턴이 지나가는 간격. 그동안 화면 가운데에 넘어간 턴을 글자로 보여줌 (app.turnMark)
const FOCUS_MS = 480; // 명령할 캐릭터를 전장에서 알아본 뒤 크게 보여줄 때까지
const FIRST_MS = 1700; // 새 게임은 전장이 자리를 잡은 뒤

let timer = null; // 다음 턴이나 결과로 넘어가는 예약
let autoTimer = null; // 저절로 할 일의 예약

export function startGame(mapId) {
  clearTimeout(timer);
  app.showing = app.turnMark = null;
  app.state = createGame(GAME_DATA, mapId);
  app.focusId = null;
  app.targeting = null;
  app.passed = [];
  app.pan.x = app.pan.y = 0;
  app.zoom = 1;
  app.menu = app.result = app.settings = false;
  app.onNewGame();
  changed();
  showBanner('전투 시작', false, 420); // 전장이 올라와 자리를 잡은 뒤
}

/** 저장해 둔 진행 상태로 이어서 시작 */
export function restoreGame(saved) {
  app.state = { ...saved, data: GAME_DATA };
  app.menu = false;
  app.showing = app.turnMark = null;
  app.onNewGame();
  changed();
}

/** 확인: 고른 명령(또는 감시 대응)대로 시간을 흐르게 한다. 명령을 모두 내려도 이것을 부르기 전에는 흐르지 않음 */
export function confirmTurn() {
  if (!planning()) return;
  app.focusId = null;
  app.targeting = null;
  app.banner = null; // 턴 글자와 겹치지 않게
  if (responding()) nextTurn();
  else flowOn();
}

/** 적도 다음 행동을 정하고 시간을 흐르게 한다 */
function flowOn() {
  app.passed = [];
  planSide(app.state, aiSide());
  startBattle(app.state);
  changed();
  nextTurn();
}

/**
 * 명령할 캐릭터가 남았으면 잠시 뒤 시간표 순서대로 크게 보여준다 (화면이 바뀔 때마다 불러 다시 셈)
 */
export function autoFlow() {
  clearTimeout(autoTimer);
  const { state } = app;
  if (!state || app.menu || app.settings || app.logOpen || !planning() || responding()) return;
  if (app.targeting || app.focusId != null) return;
  const todo = unordered();
  const next = todo.find((u) => !app.passed.includes(u.id));
  if (next && fx.focus) autoTimer = setTimeout(() => focusUnit(next), (state.turn === 1 && todo.length === idleCrew().length ? FIRST_MS : FOCUS_MS) / fx.speed);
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
    if (state.response && Object.keys(state.response.plans).some((id) => unitById(state, Number(id)).side === human())) {
      showBanner('적 행동 감지!', true); // 피할지 고르고 확정하면 confirmTurn 에서 이어짐
    } else if (state.phase === 'execute') timer = setTimeout(nextTurn, TURN_MS / fx.speed);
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
