// 순서표의 일 하나하나를 화면과 소리로 보여주는 방법. 일의 종류와 값은 scene.js 의 설명 참고.
// 보이는 값(위치·체력·단계)은 말(board/tokens.js)에 바로 적고, 움직임은 pose.js, 전장 위 효과는 effects.js 에 맡깁니다.

import { fx } from '../app/fx.js';
import { onField } from '../app/look.js';
import { app, sideColor } from '../app/store.js';
import { tokenOf } from '../board/tokens.js';
import { unitById } from '../rules/index.js';
import { playSound } from '../sound.js';
import { PAL, ui } from '../ui/index.js';
import { time } from './clock.js';
import { showCutin } from './cutin.js';
import { effect, popText, tintOf } from './effects.js';
import { motionAct, motionFall, motionHurt, motionWalk } from './field-figure.js';
import { addMove, cellGap, fallToken, flashToken, toward } from './pose.js';
import { startShake } from './shake.js';
import { isMelee, STYLE_SOUND } from './styles.js';

/** 흔들림·번쩍임·순간 정지·확대를 쓰지 않음 */
export const calm = () => ui.reduced || !fx.strong;

/** c: 순서표의 일, playing: 재생 중인 연출 (player.js) */
export function fireCue(c, playing) {
  const tk = tokenOf(c.unitId);
  if (c.unitId != null && !tk) return;
  CUES[c.type]?.(c, tk, playing);
}

/** 움직임 줄이기에서는 나오지 않는 효과 */
const flourish = (ms, kind, rest) => { if (!ui.reduced) effect(ms, kind, rest); };

const sameCell = (a, b) => a.x === b.x && a.y === b.y;

const CUES = {
  // ---------- 누구를 보여줄지 ----------
  spot(c, tk, playing) { playing.spot = c.ids; },
  finale(c, tk, playing) { playing.finale = { x: c.x, y: c.y, zoom: 1.3 }; },
  close(c, tk, playing) {
    playing.shot = { ...c, t0: time.clock };
    playSound(c.big ? 'whistle' : 'leap');
  },

  duet(c, tk, playing) {
    playing.duet = { ...c, t0: time.clock };
    playSound('whistle');
  },
  // 림버스 컴퍼니형: 전장 안의 장면
  look(c, tk, playing) { playing.look = c.cells ? c : null; },
  call(c, tk, playing) {
    playing.call = { ...c, t0: time.clock, sum: 0, hits: 0 };
    playSound(c.big ? 'whistle' : 'leap');
  },
  ready(c, tk) { motionAct(c.unitId, c.style, tk, c.to, c.wind, c.ms); },

  // ---------- 알림 ----------
  pop(c, tk) {
    popText(tk.x, tk.y, c.kind, c.text);
    if (c.kind === 'synergy') playSound('note');
  },
  stage(c, tk) { tk.stage = c.stage; },
  pulse(c) {
    effect(700, 'ring', { x: c.x, y: c.y, radius: c.radius, color: c.kind === 'watch' ? PAL.watch : PAL.device });
    playSound('note');
  },
  glow(c) {
    flourish(c.ms, 'gather', { unitId: c.unitId, seed: time.clock });
    playSound('charge');
  },
  cutin(c, tk) {
    if (calm()) popText(tk.x, tk.y, 'skill', c.name);
    else showCutin(c.unitId, c.name, c.ms / fx.speed);
    playSound('whistle');
  },

  // ---------- 움직임 ----------
  path(c, tk) {
    if (!c.slide) motionWalk(c.unitId, c.cells, c.ms);
    const end = c.cells.at(-1);
    Object.assign(tk, { x: end.x, y: end.y });
    addMove(tk, { kind: 'path', ms: c.ms, cells: c.cells, leap: c.leap });
    if (c.leap) playSound('leap');
    else if (!c.slide) playSound('step');
  },
  act(c, tk) {
    const melee = isMelee(c.style) || c.style === 'push';
    const [to] = c.to;
    const inPlace = c.self || sameCell(to, c.from);
    motionAct(c.unitId, c.style, c.from, to, 60, c.ms);
    if (onField()) {
      // 다가가서 때리는 캐릭터는 상대 앞까지 달려갔다 돌아옴
      if (melee && !inPlace) addMove(tk, { kind: 'rush', ms: c.ms, back: 560, dist: Math.max(0.35, cellGap(c.from, to) - 1.05), ...toward(c.from, to) });
    } else if (inPlace) addMove(tk, { kind: 'spin', ms: c.ms + 180 });
    else addMove(tk, { kind: melee ? 'lunge' : 'recoil', ms: c.ms, back: 220, ...toward(c.from, to) });
    if (!melee && !inPlace) for (const p of c.to) effect(c.ms, 'flight', { style: c.style, from: c.from, x: p.x, y: p.y });
    playSound(STYLE_SOUND[c.style] ?? 'swing');
  },

  // ---------- 결과 ----------
  impact(c) {
    const color = tintOf(c.style);
    flourish(420, 'burst', { x: c.x, y: c.y, color, n: c.missed ? 5 : 11, seed: time.clock + c.x * 7 + c.y, small: c.missed });
    if (c.radius > 0) effect(520, 'ring', { x: c.x, y: c.y, radius: c.radius, color, fill: c.style === 'blast' });
    if (c.style === 'blast' || c.style === 'landing') playSound('boom');
    if (calm()) return;
    if (c.stop) time.hold = c.stop;
    if (c.shake) startShake(c.shake);
  },
  hit(c, tk, playing) {
    motionHurt(c.unitId, c.from, tk);
    if (playing.call) { playing.call.sum += c.damage; playing.call.hits++; }
    tk.hp = Math.max(0, tk.hp - c.damage);
    if (!calm()) flashToken(tk);
    if (!sameCell(c.from, tk)) addMove(tk, { kind: 'jolt', ms: 260, ...toward(c.from, tk) });
    popText(tk.x, tk.y, 'dmg', `-${c.damage}`);
    playSound('hit', c.damage);
  },
  miss(c) {
    popText(c.x, c.y, 'miss', '빗나감');
    playSound('miss');
  },
  heal(c, tk) {
    tk.hp += c.amount;
    popText(tk.x, tk.y, 'heal', `+${c.amount}`);
    flourish(700, 'mend', { unitId: c.unitId, seed: time.clock });
    playSound('heal');
  },
  crash(c, tk) {
    addMove(tk, { kind: 'bump', ms: 240, ...toward(tk, c) });
    flourish(420, 'burst', { x: (tk.x + c.x) / 2, y: (tk.y + c.y) / 2, mid: [{ x: tk.x, y: tk.y }, { x: c.x, y: c.y }], color: '#fff3b0', n: 9, seed: time.clock });
    playSound('clang');
    if (calm()) return;
    time.hold = Math.max(time.hold, c.stop);
    startShake(c.shake);
  },
  fall(c, tk) {
    motionFall(c.unitId, c.ms);
    fallToken(tk, c.ms);
    flourish(800, 'wreck', { x: tk.x, y: tk.y, color: sideColor(unitById(app.state, c.unitId).side), seed: time.clock + c.unitId });
    playSound('fall');
  },
};
