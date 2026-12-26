// 화면 배치.
//   wide  : 데스크톱·태블릿 가로 — 위 HUD, 양옆 패널
//   tall  : 세로 화면 — 위 HUD, 아래에서 올라오는 패널, 맵을 돌려 아군이 아래
//   short : 휴대폰 가로 — HUD를 양옆 기둥으로 보내고 전장이 높이를 모두 씀

import { clamp } from '../ui/index.js';

export const HUD_H = 58;
export const SLOT_H = 66; // 아래 버튼 자리
export const SIDE_W = 88; // short 배치의 양옆 기둥

/** 화면 크기에 맞는 배치와 UI 배율 */
export function pickLayout(cssW, cssH) {
  const mode = cssH > cssW * 1.05 ? 'tall' : cssH < 520 ? 'short' : 'wide';
  const [bw, bh] = { tall: [390, 700], short: [740, 350], wide: [1180, 700] }[mode];
  const base = Math.min(cssW / bw, cssH / bh);
  const [lo, hi] = { tall: [0.8, 1.7], short: [0.8, 1.35], wide: [0.8, 2] }[mode];
  return { mode, s: clamp(base < 1 ? base : 1 + (base - 1) * 0.6, lo, hi) };
}
