// 어깨 너머 시점의 카메라. 화면을 그리지 않고 자리만 계산합니다.
//
// 바닥 좌표: x 오른쪽, z 앞쪽(아군이 0, 적이 GAP). 높이는 발밑이 0 이고 위가 음수인 그림 좌표를 그대로 씀
// 카메라는 아군의 등 뒤 EYE 높이에서 앞을 봄. 구도를 '아군과 적이 화면 어디에 얼마나 크게 보이는지'로 정하면
// (hero·foe 배율, heroX·foeX, 지평선 y) 카메라의 거리와 화각은 그것에서 나오므로 바닥과 건물도 함께 맞게 움직임

import { mix } from './draw.js';

export const EYE = 115; // 카메라 높이 (캐릭터 키는 100 쯤)
export const GAP = 170; // 아군과 적 사이
export const HERO_AT = -48; // 아군이 옆으로 비켜 선 거리. 적은 0

/**
 * 구도 { hero, foe, heroX, foeX, y }
 *   aim false: 평소. 아군의 온몸이 왼쪽에, 적은 앞쪽 멀리
 *   aim true : 견착. 어깨 뒤로 다가가 적이 1.5배로 커지고, 아군은 어깨 위만 왼쪽 끝에 걸침
 * top·bottom: 계기에 가리지 않는 세로 범위
 */
export function framing(aim, { W, H, top, bottom }) {
  const wide = W > H;
  const room = bottom - top;
  const near = Math.min(W * 0.0085, room / 132); // 네 부위의 고리가 모두 들어가는 크기
  if (aim) return { hero: near * (wide ? 2.4 : 1.6), foe: near, heroX: W * (wide ? 0.27 : 0), foeX: W * (wide ? 0.54 : 0.47), y: top + Math.max(0, room - 132 * near) / 2 + 4 * near };
  const foe = near / 1.5;
  return { hero: foe * (wide ? 2 : 1.5), foe, heroX: W * (wide ? 0.34 : 0.29), foeX: W * (wide ? 0.56 : 0.66), y: top + room * (wide ? 0.12 : 0.27) };
}

export const blend = (a, b, k) => Object.fromEntries(Object.keys(b).map((n) => [n, mix(a[n], b[n], k)]));

/** 구도에서 카메라를 구한다. at(x, z, h): 그 점의 화면 위치와 배율 { x, y, s } */
export function lens(frame) {
  const back = (GAP * frame.foe) / (frame.hero - frame.foe); // 아군까지의 거리
  const zoom = frame.hero * back;
  const side = (frame.foeX - frame.heroX + HERO_AT * frame.hero) / (frame.hero - frame.foe); // 카메라의 좌우 위치
  const middle = frame.foeX + side * frame.foe; // 앞으로 곧게 뻗은 길이 모이는 곳
  return {
    ...frame, back, middle,
    at(x, z, h = 0) {
      const s = zoom / Math.max(12, back + z);
      return { x: middle + (x - side) * s, y: frame.y + (EYE + h) * s, s };
    },
  };
}
