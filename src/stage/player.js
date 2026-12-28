// 연출 재생: 순서표(scene.js)의 일을 시계에 맞춰 차례로 일으킵니다. 하나하나가 무엇을 보여주는지는 cues.js.

import { fx } from '../app/fx.js';
import { app } from '../app/store.js';
import { ensureToken, syncToken, tokenOf } from '../board/tokens.js';
import { isBeat, stats, unitById } from '../rules/index.js';
import { playSound } from '../sound.js';
import { ui } from '../ui/index.js';
import { time } from './clock.js';
import { calm, fireCue } from './cues.js';
import { stopMoves } from './pose.js';
import { buildScene } from './scene.js';
import { resetMotions } from './sd-motion.js';

/** 재생 중인 연출. 없으면 null */
let playing = null;
export const scenePlaying = () => !!playing;
/** 지금 행동하는 캐릭터 id 들. 재생 중이 아니면 null */
export const spotlight = () => playing?.spot ?? null;
/** 전장에서 다가가 보여줄 곳 (승부를 낸 순간). 없으면 null */
export const closeSpot = () => playing?.finale ?? null;

export function stopScene() {
  playing = null;
  time.hold = 0;
}

/** 방금 일어난 일(state.events)을 차례로 보여준다. 다 보여주면 done 을 부름 */
export function playEvents(done) {
  const { state } = app;
  const units = {};
  for (const u of state.units) {
    const { x, y, hp } = ensureToken(u);
    units[u.id] = { x, y, hp };
  }
  const { cues, length } = buildScene(state.events ?? [], units, {
    styleOf: (id) => stats(state, unitById(state, id)).strike, finale: !!state.winner, closeup: ui.reduced ? 'off' : fx.closeup, heavy: isBeat(state) ? state.heavy ?? [] : null,
  });
  // i: 다음에 일으킬 일, shot: 보여주는 클로즈업, rush: 이 시각까지 빨리 감음. spot·finale·shot·duet 은 cues.js 가 채움
  playing = { cues, length, done, i: 0, t0: time.clock, spot: [], finale: null, shot: null, duet: null, rush: 0 };
  if (length && state.phase !== 'plan') playSound('tick');
}

/** 화면을 그리기 전에 시계를 dt(실제 ms)만큼 돌리고, 그 사이의 일을 차례로 일으킨다 */
export function stepScene(dt) {
  if (playing) ui.animating = true;
  let left = dt * fx.speed;
  while (left > 0) {
    const rushing = !!playing && time.clock < playing.rush;
    if (rushing) time.hold = 0;
    if (time.hold > 0) {
      const used = Math.min(time.hold, left);
      time.hold -= used;
      left -= used;
      continue;
    }
    const rate = rushing ? 12 : playing?.finale && !calm() ? 0.5 : 1;
    // 다음 일이 일어나는 때까지만 돌리고 멈춰서 순간 정지를 지킴
    const next = !playing ? Infinity : playing.t0 + (playing.i < playing.cues.length ? playing.cues[playing.i].at : playing.length);
    const run = Math.min(left * rate, Math.max(0, next - time.clock));
    time.clock += run;
    left -= run / rate;
    if (!playing || time.clock < next - 1e-6) break;
    if (playing.i < playing.cues.length) fireCue(playing.cues[playing.i++], playing);
    else finish();
  }
}

/** 말을 실제 값에 맞추고 다음 진행으로 */
function finish() {
  const { done } = playing;
  for (const u of app.state.units) {
    const tk = tokenOf(u.id);
    if (!tk) continue;
    syncToken(tk, u);
    stopMoves(tk);
  }
  playing = null;
  resetMotions();
  done?.();
  if (!playing) time.hold = 0;
}

/** 지금 보여줄 클로즈업 { ...순서표의 close, at: 시작부터의 시간 } (없으면 null) */
export function closeShot() {
  const shot = playing?.shot;
  return shot && time.clock < shot.t0 + shot.ms ? { ...shot, at: time.clock - shot.t0 } : null;
}
/** 클로즈업이 끝난 뒤 지난 시간. 화면을 다시 여는 데 씀 (없으면 null) */
export const sinceShot = () => (playing?.shot && !closeShot() ? time.clock - playing.shot.t0 - playing.shot.ms : null);
const running = (it) => (it && time.clock < it.t0 + it.ms ? { ...it, at: time.clock - it.t0 } : null);
export const duetShot = () => running(playing?.duet);
/** 보고 있는 클로즈업을 빨리 넘김 */
export function skipShot() {
  const shown = closeShot() ?? duetShot();
  if (shown) playing.rush = shown.t0 + shown.ms;
}
