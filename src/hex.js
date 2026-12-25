// 헥스 좌표 계산 (뾰족한 위쪽, 홀수 행이 오른쪽으로 반 칸 밀린 "odd-r" 배치)

export function toCube(x, y) {
  const q = x - (y - (y & 1)) / 2;
  return { q, r: y, s: -q - y };
}

export function hexDistance(a, b) {
  const p = toCube(a.x, a.y);
  const o = toCube(b.x, b.y);
  return Math.max(Math.abs(p.q - o.q), Math.abs(p.r - o.r), Math.abs(p.s - o.s));
}

const EVEN_ROW = [[1, 0], [-1, 0], [0, -1], [-1, -1], [0, 1], [-1, 1]];
const ODD_ROW = [[1, 0], [-1, 0], [1, -1], [0, -1], [1, 1], [0, 1]];

export function hexNeighbors(x, y) {
  return (y & 1 ? ODD_ROW : EVEN_ROW).map(([dx, dy]) => ({ x: x + dx, y: y + dy }));
}

/** 방향 dir(0~5, 어느 행에서나 같은 방향)으로 한 칸 옆 */
export const hexStep = (from, dir) => hexNeighbors(from.x, from.y)[dir];

/** a 에서 인접한 칸 b 로 가는 방향으로 b 다음 칸 */
export function hexBeyond(a, b) {
  const p = toCube(a.x, a.y);
  const o = toCube(b.x, b.y);
  const y = 2 * o.r - p.r;
  return { x: 2 * o.q - p.q + (y - (y & 1)) / 2, y };
}

/** 화면 좌표 (헥스 중심). size = 꼭짓점까지 반지름 */
export function hexCenter(x, y, size) {
  const w = Math.sqrt(3) * size;
  return { cx: w * (x + 0.5 * (y & 1)) + w / 2, cy: size * 1.5 * y + size };
}

export function hexCorners(cx, cy, size) {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i - 30);
    return `${(cx + size * Math.cos(a)).toFixed(1)},${(cy + size * Math.sin(a)).toFixed(1)}`;
  }).join(' ');
}
