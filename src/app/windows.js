// 화면에 띄우고 닫는 것: 배너, 알림, 메뉴, 행동 시기 패널.

import { planning } from './phase.js';
import { app } from './store.js';

export function changed() {
  if (app.state && !planning()) { app.focusId = null; app.targeting = null; }
  app.onChange();
}

/** wait: 나오기 전에 기다리는 시간 (다른 장치가 움직이는 동안) */
export function showBanner(text, danger = false, wait = 0) {
  app.banner = { text, danger, t0: performance.now() + (app.reduced ? 0 : wait) };
  app.onChange();
}

export function showToast(text) {
  app.toast = { text, t0: performance.now() };
  app.onChange();
}

export function openMenu() {
  app.result = false;
  app.menu = true;
  app.onChange();
}

export const TL_OPEN_MS = 550;
export const TL_CLOSE_MS = 250;

/** 행동 시기 패널 열고 닫기. 애니메이션 중에는 바꿀 수 없음 */
export function setTimeline(open) {
  const { tl } = app;
  if (open === tl.open || timelineBusy()) return;
  app.tl = { open, anim: app.reduced ? null : open ? 'opening' : 'closing', t0: performance.now() };
  app.onChange();
}

export function timelineBusy() {
  const { tl } = app;
  if (tl.anim && performance.now() - tl.t0 >= (tl.anim === 'opening' ? TL_OPEN_MS : TL_CLOSE_MS)) tl.anim = null;
  return !!tl.anim;
}
