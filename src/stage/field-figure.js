// 전장 위에 서 있는 캐릭터의 동작: 가만히 서 있기, 걷기, 준비와 공격, 맞음, 쓰러짐. 그리기는 units.js.
// 말의 위치는 pose.js 가 정하고, 여기서는 몸의 자세와 보는 방향만 정함

import { human } from '../app/store.js';
import { tilePoint } from '../board/camera.js';
import { clamp, easeOut, ui } from '../ui/index.js';
import { time } from './clock.js';
import { actPose, hurtPose, strikePose } from './figures.js';
import { isMelee } from './styles.js';

/** 캐릭터 id → { act, hurtAt, walk, fallAt, dir } */
const motions = new Map();
const motionOf = (id) => {
  if (!motions.has(id)) motions.set(id, {});
  return motions.get(id);
};
export const resetMotions = () => motions.clear();
const part = (from, ms) => clamp((time.clock - from) / ms, 0, 1);
const smoothly = (t) => t * t * (3 - 2 * t);

/** 화면에서 to 쪽을 보게 함. 위아래로만 있으면 그대로 */
function faceTo(id, from, to) {
  const dx = tilePoint(to.x, to.y).x - tilePoint(from.x, from.y).x;
  if (Math.abs(dx) > 4) motionOf(id).dir = Math.sign(dx);
}
/** 준비 자세를 wind 동안 잡고 ms 동안 공격. 이미 준비 중이면 그대로 이어감 */
export function motionAct(id, style, from, to, wind, ms) {
  const m = motionOf(id);
  if (m.act && time.clock < m.act.t0 + m.act.wind + m.act.ms) return;
  faceTo(id, from, to);
  m.act = { t0: time.clock, style, wind, ms };
}
export function motionHurt(id, from, at) {
  faceTo(id, at, from);
  motionOf(id).hurtAt = time.clock;
}
export function motionWalk(id, cells, ms) {
  faceTo(id, cells[0], cells.at(-1));
  motionOf(id).walk = { t0: time.clock, ms };
}
export const motionFall = (id, ms) => { motionOf(id).fall = { t0: time.clock, ms }; };

/** 지금의 자세 { pose, dir, tossed, hurt } */
export function motionPose(u) {
  const m = motions.get(u.id) ?? {};
  const dir = m.dir ?? (u.side === human() ? 1 : -1);
  if (m.fall) return { pose: hurtPose(easeOut(part(m.fall.t0, m.fall.ms * 0.6)), true), dir, hurt: true };
  const hurt = m.hurtAt == null ? 1 : part(m.hurtAt, 420);
  if (hurt < 1) return { pose: hurtPose(hurt < 0.15 ? hurt / 0.15 : 1 - smoothly((hurt - 0.15) / 0.85), false), dir, hurt: hurt < 0.8 };
  const { act, walk } = m;
  if (act && time.clock < act.t0 + act.wind + act.ms + 620) {
    const blow = part(act.t0 + act.wind, act.ms);
    const swing = isMelee(act.style) ? blow ** 3 : blow > 0 ? easeOut(Math.min(1, blow / 0.35)) : 0;
    const settle = smoothly(part(act.t0 + act.wind + act.ms + 260, 340));
    const name = strikePose(u.character, act.style);
    return { pose: actPose(name, smoothly(part(act.t0, act.wind)), swing, settle), dir, tossed: name === 'spark' && blow > 0.25 && settle < 0.6 };
  }
  const pose = hurtPose(0, false);
  if (walk && time.clock < walk.t0 + walk.ms) {
    pose.step = 3 + 17 * Math.abs(Math.sin((time.clock - walk.t0) / 62));
    pose.lean = 0.2;
  } else if (!ui.reduced) pose.lean += 0.025 * Math.sin(ui.now / 700 + u.id);
  return { pose, dir };
}
