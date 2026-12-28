// 게임 진행: 시작 → 확정 → (감지) → 전투를 한 시기씩 → 결과.
//
// 규칙이 한 단계를 끝까지 계산한 뒤, 일어난 일(state.events)을 연출에 넘기고(app.onEvents) 다 보여주면 다음 단계로 갑니다.
// 전투 중 감시 구역의 적이 아군을 노리면 멈추고, 노려진 아군만 같은 방법으로 대응 행동을 고름
// 전투 시작을 눌렀을 때 '감지'가 발동하면 그 적의 행동을 보여주고 계획 단계로 돌아와 다시 고름

import { GAME_DATA } from '../../data/index.js';
import { aliveUnits, battleData, confirmPlans, createGame, isBeat, planOf, planSide, runNextTick, startBattle, unitById } from '../rules/index.js';
import { playSound } from '../sound.js';
import { focusUnit } from './commands.js';
import { fx } from './fx.js';
import { choosingBonus, idleCrew, planning, planVisible, reselecting, responding, unordered } from './phase.js';
import { aiSide, app, human } from './store.js';
import { changed, setTimeline, showBanner } from './windows.js';

const AUTO_MS = 700; // 명령을 마친 뒤 저절로 진행할 때까지
const TURN_MS = 430; // 작은 턴 전투에서 한 턴이 지나가는 간격. 시간표가 한 칸 밀리는 것이 보일 만큼
const FOCUS_MS = 480; // 명령할 캐릭터를 전장에서 알아본 뒤 크게 보여줄 때까지
const FIRST_MS = 1700; // 새 게임은 전장이 자리를 잡은 뒤

let timer = null;

export function startGame(mapId) {
  clearTimeout(timer);
  app.revealing = false;
  app.showing = null;
  app.state = createGame(GAME_DATA, mapId);
  app.focusId = null;
  app.targeting = null;
  app.passed = [];
  app.pan.x = app.pan.y = 0;
  app.zoom = 1;
  app.menu = app.result = app.settings = false;
  app.tl = { open: false, anim: null, t0: 0 };
  app.onNewGame();
  changed();
  if (isBeat(app.state)) showBanner('전투 시작', false, 420);
  else showBanner('1턴', false, 420); // 전장이 올라와 자리를 잡은 뒤
}

/** 저장해 둔 진행 상태로 이어서 시작 */
export function restoreGame(saved) {
  app.state = { turnMode: 'classic', aimMode: 'tile', zones: [], detected: false, reselect: null, bonus: null, response: null, resume: false, revealed: [], rivalries: [], scores: {}, fired: [], ...saved, data: battleData(GAME_DATA, saved.mapId) };
  app.menu = false;
  app.showing = null;
  app.onNewGame();
  changed();
}

export function confirmTurn() {
  if (!planning()) return;
  app.focusId = null;
  app.targeting = null;
  setTimeline(false);
  if (responding()) return battleStep();
  if (isBeat(app.state)) return flowOn();
  if (!app.state.detected) planSide(app.state, aiSide()); // 감지된 뒤에도 적의 선택은 그대로
  proceed();
}

/** 확정 → (감지 공개) → (추가 행동 처리) → 전투 */
function proceed() {
  const result = confirmPlans(app.state);
  if (result === 'detected') return showDetection();
  if (result === 'bonus') {
    app.revealing = true;
    showBanner('추가 행동');
    timer = setTimeout(() => play({ turn: app.state.turn, tick: null, order: [] }, () => {
      app.revealing = false;
      if (app.state.winner) showResult();
      else proceed();
    }), 700);
    return;
  }
  changed();
  if (!app.state.rivalries.length) {
    showBanner('전투 개시');
    timer = setTimeout(battleStep, 900);
    return;
  }
  // 시너지로 바뀐 시기와 피해는 배너가 지나간 뒤에 보여줌
  showBanner(`${GAME_DATA.synergies.rivalry.name}!`);
  timer = setTimeout(() => play({ turn: app.state.turn, tick: null, order: null }, () => { timer = setTimeout(battleStep, 400 / fx.speed); }), 1000);
}

/** 감지 연출: 행동 확정 → 위험 감지 → 공개된 행동을 보며 재선택 또는 추가 행동 (노려진 아군이 없으면 바로 전투) */
function showDetection() {
  const { state } = app;
  app.revealing = true;
  const shown = state.revealed;
  state.revealed = [];
  changed();
  showBanner('행동 확정');
  timer = setTimeout(() => {
    state.revealed = shown;
    changed();
    showBanner('위험 감지!', true);
    timer = setTimeout(() => {
      app.revealing = false;
      if (reselecting() || choosingBonus()) changed();
      else proceed();
    }, 1200);
  }, 1100);
}

/** 작은 턴 전투: 적도 다음 행동을 정하고 시간을 흐르게 한다 */
function flowOn() {
  app.passed = [];
  planSide(app.state, aiSide());
  startBattle(app.state);
  changed();
  battleStep();
}

let autoTimer = null;
/**
 * 작은 턴 전투에서 잠시 뒤 저절로 할 일 (화면이 바뀔 때마다 불러 다시 셈):
 * 명령할 캐릭터가 남았으면 시간표 순서대로 크게 보여주고, 모두 내렸으면 시간을 흐르게 한다
 */
export function autoFlow() {
  clearTimeout(autoTimer);
  const { state } = app;
  if (!state || !isBeat(state) || app.menu || app.settings || app.logOpen || !planning() || responding()) return;
  if (app.targeting || app.focusId != null) return;
  const todo = unordered();
  const next = todo.find((u) => !app.passed.includes(u.id));
  if (next && fx.focus) autoTimer = setTimeout(() => focusUnit(next), (state.turn === 1 && todo.length === idleCrew().length ? FIRST_MS : FOCUS_MS) / fx.speed);
  else if (!todo.length && fx.auto) autoTimer = setTimeout(confirmTurn, AUTO_MS);
}

function battleStep() {
  const { state } = app;
  const tick = state.response || state.resume ? state.currentTick : state.ticks[0] ?? null;
  const { turn } = state;
  // 이번 시기에 행동하는 적은 이제 드러남. 대응을 고르려고 멈추면 아직 보여주지 않음
  const order = aliveUnits(state).filter((u) => planOf(state, u).action !== 'none' && (planVisible(u) || planOf(state, u).timing === tick))
    .map((unit) => ({ timing: planOf(state, unit).timing, unit }));
  runNextTick(state);
  if (state.turn !== turn && isBeat(state)) playSound('clock');
  play({ turn, tick, order: state.response ? null : order }, () => {
    changed();
    if (state.response && Object.keys(state.response.plans).some((id) => unitById(state, Number(id)).side === human())) {
      showBanner('적 행동 감지!', true); // 대응을 고르고 확정하면 confirmTurn 에서 이어짐
    } else if (state.phase === 'execute') {
      timer = setTimeout(battleStep, (isBeat(state) ? TURN_MS : GAME_DATA.rules.tickDelayMs) / fx.speed);
    } else if (state.winner) {
      timer = setTimeout(showResult, 500);
    } else if (isBeat(state)) {
      if (!idleCrew().length) timer = setTimeout(flowOn, TURN_MS / fx.speed); // 적만 다음 행동을 정하면 되니 멈추지 않음
    } else {
      showBanner(`${state.turn}턴`);
    }
  });
}

/** 방금 일어난 일을 연출로 보여주고, 끝나면 next */
function play(info, next) {
  app.showing = info;
  app.onEvents(() => {
    app.showing = null;
    next();
  });
  changed();
}

function showResult() {
  setTimeline(false);
  app.result = true;
  playSound(app.state.winner === human() ? 'win' : 'lose');
  app.onChange();
}
