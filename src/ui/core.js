// 그리기의 바탕: 화면 상태(ui), 색, 숫자 계산, 부드러운 값 변화.
//
// 모두 캔버스에 직접 그립니다. 매 프레임 화면 전체를 다시 그리고, 그리면서 누를 수 있는 영역(ui.hits)을 등록합니다.
// 좌표 단위는 CSS 픽셀이 아니라 화면 크기에 맞춰 늘고 주는 'UI 단위'(1단위 = ui.s CSS 픽셀)입니다.

export const PAL = {
  ink: '#0d0b0a', iron: '#1b1714', iron2: '#2a231d', iron3: '#3a3028', edge: '#57483a',
  brass: '#c9964a', brassHi: '#f3d596', brassLo: '#7a5526', gold: '#ffcf6b',
  text: '#f6ead2', soft: '#d3c3a6', muted: '#a18f76',
  move: '#6ea8ff', attack: '#ff8f5a', device: '#4fe0c8', watch: '#c99cff', charge: '#ffa95c', synergy: '#c9ee6e', none: '#b9a98e',
  warn: '#ff9a86', good: '#62d98b',
};

export const ui = {
  ctx: null, W: 0, H: 0, s: 1, dpr: 1, now: 0,
  safe: { t: 0, r: 0, b: 0, l: 0 },
  hits: [], scrolls: new Map(), clip: null, locked: false,
  frame: 0, // 그린 화면 수
  measuring: false, // 그리지 않고 높이만 재는 중
  animating: false, // 다음 프레임도 그려야 하는지
  reduced: false,
  pointer: null, // 마우스 위치 (터치는 null)
  pressId: null, hoverId: null,
};

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const mixNum = (a, b, t) => a + (b - a) * t;
export const easeOut = (t) => 1 - (1 - t) ** 3;
const eased = new Map();

/** id 의 값을 target 까지 ms 동안 부드럽게 움직인 현재 값. curve: 움직이는 모양 (motion.js 의 notch 등) */
export function ease(id, target, ms = 220, curve = easeOut) {
  let e = eased.get(id);
  if (!e || ui.reduced) {
    e = { from: target, to: target, t0: ui.now };
    eased.set(id, e);
    return target;
  }
  const at = () => mixNum(e.from, e.to, curve(clamp((ui.now - e.t0) / ms, 0, 1)));
  if (e.to !== target) Object.assign(e, { from: at(), to: target, t0: ui.now });
  if (ui.now - e.t0 < ms) ui.animating = true;
  return at();
}

/** 0~1 을 오가는 반짝임. 움직임 줄이기에서는 멈춤 */
export function glow(period = 1200) {
  if (ui.reduced) return 1;
  ui.animating = true;
  return 0.5 + 0.5 * Math.sin((ui.now / period) * Math.PI * 2);
}

/** 색(#rrggbb)의 밝기를 k 배로 */
export const tint = (hex, k) => `rgb(${[1, 3, 5].map((i) => Math.round(clamp(parseInt(hex.slice(i, i + 2), 16) * k, 0, 255))).join(',')})`;
/** 남은 체력 비율에 맞는 색 */
export const hpColor = (ratio) => (ratio > 0.5 ? PAL.good : ratio > 0.25 ? '#f2c14e' : '#ff5a4d');
/** 씨앗이 같으면 늘 같은 0~1 값 (조각의 방향·크기) */
export const speck = (seed, i) => { const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453; return v - Math.floor(v); };
