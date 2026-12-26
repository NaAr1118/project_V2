// 화면 흔들림. 연출 시계가 아니라 실제 시간을 따라, 순간 정지 중에도 흔들립니다.

import { ui } from '../ui/index.js';

const SHAKE_MS = 280;
let shake = null; // { t0, amp }
export const startShake = (amp) => { shake = { t0: ui.now, amp }; };
export const stopShake = () => { shake = null; };

/** 지금 흔들린 거리 { x, y }. 흔들리지 않으면 null */
export function shakeOffset() {
  if (!shake) return null;
  ui.animating = true;
  const t = (ui.now - shake.t0) / SHAKE_MS;
  if (t >= 1) {
    shake = null;
    return null;
  }
  const a = shake.amp * (1 - t) ** 2;
  return { x: a * Math.sin(ui.now / 11), y: a * Math.cos(ui.now / 14) };
}
