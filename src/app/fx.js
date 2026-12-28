// 연출 설정 (바꾸면 바로 적용. 캐릭터 설정과 따로 저장)

import { setSound } from '../sound.js';
import { app } from './store.js';

const FX_KEY = 'tbs-battle-fx';
export const FX_SPEEDS = { 1: '보통', 1.5: '빠르게', 2.5: '아주 빠르게' };
export const FX_CLOSEUPS = { all: '혼자 행동 + 2단계 기술', big: '2단계 기술만', off: '끔' };
export const FX_PIECES = { crest: '문양 장기말', sd: '문양 + SD 캐릭터' };

/** piece: 말의 모습, speed: 배속, closeup: 클로즈업을 보여줄 때, strong: 흔들림·번쩍임·순간 정지·확대, sound: 효과음, auto: 작은 턴 전투에서 명령을 마치면 바로 시간이 흐름, focus: 명령할 캐릭터를 바로 크게 보여줌 */
export const fx = { speed: 1, closeup: 'all', piece: 'crest', strong: true, sound: true, auto: true, focus: true };

export function loadFx() {
  try {
    const o = JSON.parse(localStorage.getItem(FX_KEY)) ?? {};
    if (FX_SPEEDS[o.speed]) fx.speed = o.speed;
    if (FX_CLOSEUPS[o.closeup]) fx.closeup = o.closeup;
    if (FX_PIECES[o.piece]) fx.piece = o.piece;
    for (const f of ['strong', 'sound', 'auto', 'focus']) if (typeof o[f] === 'boolean') fx[f] = o[f];
  } catch { /* 저장 불가 환경 */ }
  setSound(fx.sound);
}

export function setFx(name, value) {
  fx[name] = value;
  setSound(fx.sound);
  try { localStorage.setItem(FX_KEY, JSON.stringify(fx)); } catch { /* 저장 불가 환경 */ }
  app.onChange();
}

/** 전투 중 배속 버튼: 누를 때마다 다음 배속으로 */
export function nextSpeed() {
  const all = Object.keys(FX_SPEEDS).map(Number).sort((a, b) => a - b);
  setFx('speed', all[(all.indexOf(fx.speed) + 1) % all.length]);
}

export function nextCloseup() {
  const all = Object.keys(FX_CLOSEUPS);
  setFx('closeup', all[(all.indexOf(fx.closeup) + 1) % all.length]);
}
