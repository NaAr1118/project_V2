// 임시 그림: 거리, 아군의 뒷모습, 적의 정면. 캐릭터는 발밑이 (0, 0), 키 100 쯤인 좌표로 그립니다.
// 원화가 생기면 drawHero 와 drawEnemy 를 바꾸면 됩니다. 부위를 옮기면 PART_AT 도 함께 고칠 것.

import { box, clamp, disc, gear, mix, poly, stick, view } from './draw.js';

/** 적의 부위가 있는 곳 (적의 발밑 기준). 아군이 왼쪽을 가리므로 팔과 다리는 오른쪽 */
export const PART_AT = { leg: { x: 13, y: -17 }, arm: { x: 32, y: -52 }, body: { x: 0, y: -53 }, head: { x: 0, y: -92 } };

const STREET = 118; // 길 가운데에서 건물까지
const FAR = 1500; // 시계탑까지
/** 왼쪽과 오른쪽 건물: [z 시작, 길이, 높이, 색] */
const HOUSES = [
  [-1, [[-150, 250, 250, '#4d2430'], [110, 210, 330, '#5d2b34'], [330, 230, 230, '#6d3238'], [570, 300, 350, '#7d3b3b'], [880, 400, 270, '#8f473e']]],
  [1, [[-150, 220, 300, '#4d2430'], [80, 200, 220, '#5d2b34'], [290, 260, 340, '#6d3238'], [560, 260, 240, '#7d3b3b'], [830, 420, 330, '#8f473e']]],
];

/** 길게 뻗은 거리. cam: camera.js 의 lens */
export function drawStreet(cam, t) {
  const { ctx, W, H } = view;
  const p = (x, z, h = 0) => { const q = cam.at(x, z, h); return [q.x, q.y]; };
  const sky = ctx.createLinearGradient(0, cam.y - H * 0.5, 0, cam.y + 30);
  sky.addColorStop(0, '#2a1620');
  sky.addColorStop(0.5, '#7a2f35');
  sky.addColorStop(1, '#f09a4e');
  ctx.fillStyle = sky;
  ctx.fillRect(-20, -20, W + 40, H + 40);
  // 길 끝의 시계탑
  const c = cam.at(0, FAR, -330);
  const r = 128 * c.s;
  disc(c.x, c.y, r * 1.7, 'rgba(255,205,130,.16)');
  poly([p(-150, FAR), p(-150, FAR, -470), p(0, FAR, -610), p(150, FAR, -470), p(150, FAR)], '#a8553f');
  disc(c.x, c.y, r, '#f3b765');
  disc(c.x, c.y, r * 0.88, '#ffe0a0');
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    stick(c.x + Math.cos(a) * r * 0.7, c.y + Math.sin(a) * r * 0.7, c.x + Math.cos(a) * r * 0.8, c.y + Math.sin(a) * r * 0.8, r * (i % 3 ? 0.03 : 0.07), '#a85a2e');
  }
  stick(c.x, c.y, c.x, c.y - r * 0.6, r * 0.05, '#7a3f28');
  stick(c.x, c.y, c.x + Math.cos(t / 9000) * r * 0.45, c.y + Math.sin(t / 9000) * r * 0.45, r * 0.06, '#7a3f28');
  // 바닥
  const ground = ctx.createLinearGradient(0, cam.y, 0, H);
  ground.addColorStop(0, '#d9834a');
  ground.addColorStop(0.16, '#8a4438');
  ground.addColorStop(0.55, '#4f272c');
  ground.addColorStop(1, '#2f161d');
  ctx.fillStyle = ground;
  ctx.fillRect(-20, cam.y, W + 40, H - cam.y + 40);
  const near = -cam.back + 45;
  for (let x = -STREET; x <= STREET; x += STREET / 4) stick(...p(x, near), ...p(x, FAR), 1.3, 'rgba(27,15,23,.3)');
  for (let z = Math.ceil(near / 60) * 60; z < 900; z += 60) stick(...p(-STREET, z), ...p(STREET, z), clamp(cam.at(0, z).s * 0.8, 0.5, 3), 'rgba(27,15,23,.3)');
  // 양옆의 건물: 먼 것부터
  for (const [side, list] of HOUSES) {
    const x = side * STREET;
    for (const [z0, long, high, color] of list.toReversed()) {
      const a = Math.max(z0, near);
      const b = z0 + long;
      if (b <= a) continue;
      poly([p(x, a), p(x, a, -high), p(x, b, -high), p(x, b)], color);
      poly([p(x, b), p(x, b, -high), p(x + side * 90, b, -high), p(x + side * 90, b)], '#8f473e');
      poly([p(x, a), p(x, a, -12), p(x, b, -12), p(x, b)], 'rgba(27,15,23,.35)');
      const n = Math.floor(long / 60);
      for (let i = 0; i < n; i++) {
        const w0 = z0 + (i + 0.3) * (long / n);
        if (w0 < near) continue;
        for (let h = 60; h < high - 40; h += 62) {
          const lit = (i * 7 + h + long) % 5 < 2;
          poly([p(x, w0, -h), p(x, w0, -h - 34), p(x, w0 + 22, -h - 34), p(x, w0 + 22, -h)], lit ? '#ffb95e' : 'rgba(27,15,23,.35)');
        }
      }
    }
    // 가로등
    for (let z = 660; z > near; z -= 220) {
      const lx = side * (STREET - 16);
      const s = cam.at(lx, z).s;
      stick(...p(lx, z), ...p(lx, z, -118), 3 * s, '#2b1520');
      stick(...p(lx, z, -118), ...p(lx - side * 12, z, -122), 2.4 * s, '#2b1520');
      const [gx, gy] = p(lx - side * 14, z, -116);
      disc(gx, gy, 15 * s, 'rgba(255,214,130,.2)');
      disc(gx, gy, 5 * s, '#ffe6a8');
    }
  }
}

const shadow = (w) => { const { ctx } = view; ctx.save(); ctx.scale(1, 0.16); disc(0, 6, w, 'rgba(20,6,12,.55)'); ctx.restore(); };

/** 총구의 위치 (아군의 발밑 기준). aim: 견착한 정도 0~1, angle: 노리는 화면 방향 */
export function muzzleAt(aim, angle) {
  return { x: mix(33, 15 + Math.cos(angle) * 15, aim), y: mix(-42, -80 + Math.sin(angle) * 15, aim) };
}

/**
 * 까마귀 사수의 뒷모습. aim: 견착한 정도, angle: 노리는 화면 방향, kick: 반동 0~1, down: 쓰러진 정도, white: 맞아서 번쩍임
 */
export function drawHero({ t = 0, aim = 0, angle = -0.2, kick = 0, down = 0, white = false }) {
  const { ctx } = view;
  const c = (col) => (white ? '#fff' : col);
  shadow(27);
  ctx.save();
  ctx.translate(-kick * 1.6, kick * 1.2);
  ctx.rotate(-1.35 * down);
  const bob = Math.sin(t / 520) * 0.6 * (1 - down);
  // 다리와 장화
  stick(-7, -34, -9, -7, 10, c('#1d1a2b'));
  stick(7, -34, 10, -7, 10, c('#1d1a2b'));
  box(-15, -12, 12, 12, 3, c('#120f1b'));
  box(4, -12, 12, 12, 3, c('#120f1b'));
  ctx.translate(0, bob);
  const wave = Math.sin(t / 210) * 2.4;
  // 증기 소총: 견착하면 총열이 적 쪽으로 뻗어 짧아 보임
  const muzzle = muzzleAt(aim, angle);
  const butt = { x: mix(4, 16, aim), y: mix(-60, -76, aim) + kick * 2 };
  const along = Math.atan2(muzzle.y - butt.y, muzzle.x - butt.x);
  const rifle = (d, side) => [mix(butt.x, muzzle.x, d) - Math.sin(along) * side, mix(butt.y, muzzle.y, d) + Math.cos(along) * side];
  const gun = () => {
    const fat = mix(2.6, 4.4, aim);
    poly([rifle(-0.1, -fat), rifle(0.45, -fat * 0.9), rifle(0.45, fat * 0.9), rifle(-0.1, fat)], c('#7a4526'));
    poly([rifle(0.35, -fat * 0.8), rifle(1, -fat * 0.45), rifle(1, fat * 0.45), rifle(0.35, fat * 0.8)], c('#c9a15c'));
    disc(muzzle.x, muzzle.y, fat * 0.55, c('#2b1716'));
    const [gx, gy] = rifle(0.5, -fat * 1.3);
    disc(gx, gy, 2.3, c('#e0ac52'));
  };
  if (aim > 0.5) gun();
  // 외투: 어깨에서 넓게 퍼지는 뒷자락
  poly([[-17, -78], [17, -78], [19, -52], [24, -20 + wave], [9, -15], [0, -20 - wave * 0.5], [-10, -14], [-24, -21 - wave], [-19, -52]], c('#2c3a5c'));
  poly([[0, -78], [17, -78], [19, -52], [24, -20 + wave], [9, -15], [1, -20 - wave * 0.5]], c('#364770'));
  stick(0, -44, 0, -20, 1, c('#1d2742'));
  // 등에 멘 증기통과 띠
  stick(-16, -76, 15, -46, 3.4, c('#8a5a2c'));
  box(-8, -72, 15, 23, 6, c('#a86f38'), c('#4a2d25'), 1);
  box(-9, -67, 17, 3, 1, c('#e0ac52'));
  box(-9, -56, 17, 3, 1, c('#e0ac52'));
  disc(-0.5, -61, 2.6, c('#ffe0a0'));
  box(-19, -46, 38, 5, 1, c('#8a5a2c'));
  // 팔
  const elbow = { x: mix(24, 27, aim), y: mix(-58, -64, aim) };
  const hand = { x: mix(butt.x, muzzle.x, 0.42), y: mix(butt.y, muzzle.y, 0.42) };
  stick(-16, -73, mix(-24, -23, aim), mix(-56, -62, aim), 9.5, c('#2c3a5c'));
  stick(mix(-24, -23, aim), mix(-56, -62, aim), mix(-10, -8, aim), mix(-48, -70, aim), 8, c('#2c3a5c'));
  if (aim <= 0.5) gun();
  stick(16, -73, elbow.x, elbow.y, 9.5, c('#3f5280'));
  stick(elbow.x, elbow.y, hand.x, hand.y, 8, c('#3f5280'));
  disc(hand.x, hand.y, 4.2, c('#5b3420'));
  // 어깨 깃털
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) poly([[s * (7 + i * 3), -80], [s * (14 + i * 3), -76 + i * 1.5], [s * (9 + i * 3), -68 + i * 1.5]], c(i % 2 ? '#1d1a2b' : '#29253b'));
  // 목도리: 묶은 뒷모습과 흩날리는 자락
  poly([[-4, -78], [-20, -66 + wave], [-34, -62 - wave], [-31, -54 - wave], [-15, -59 + wave], [3, -72]], c('#b9242f'));
  poly([[-10, -84], [10, -84], [12, -75], [-12, -75]], c('#d8323c'));
  // 뒤통수와 챙 모자
  disc(0, -89, 8.6, c('#3a2430'));
  ctx.save();
  ctx.translate(0, -93);
  ctx.scale(1, 0.32);
  disc(0, 0, 19, c('#17131f'));
  ctx.restore();
  poly([[-10, -94], [-8, -107], [8, -107], [10, -94]], c('#241d30'));
  poly([[-10, -94], [-9.3, -98], [9.3, -98], [10, -94]], c('#b9242f'));
  poly([[8, -96], [15, -110], [12, -95]], c('#29253b'));
  ctx.restore();
}

/**
 * 태엽 문지기의 정면. raise: 도끼창을 든 정도 0~1, blow: 내려친 정도, hurt: 밀린 정도, down: 부서진 정도, mark: 밝게 할 부위, white: 번쩍일 부위
 */
export function drawEnemy({ t = 0, raise = 0, blow = 0, hurt = 0, down = 0, mark = null, white = null, rage = 0 }) {
  const { ctx } = view;
  const LIT = '#f08a3c';
  const tone = (part, col) => (!part ? col : white === part ? '#fff' : mark === part ? LIT : col);
  const dark = '#2b1716';
  shadow(38);
  ctx.save();
  const bob = Math.sin(t / 520) * 0.7 * (1 - down);
  ctx.translate(0, -hurt * 2);
  ctx.scale(1 - hurt * 0.04, 1 - hurt * 0.04);
  // 다리: 굵은 피스톤
  for (const s of [-1, 1]) {
    const part = s > 0 ? 'leg' : null;
    box(s * 13 - 7, -38, 14, 34, 3, tone(part, '#6a4a3a'), dark, 1.2);
    box(s * 13 - 9, -26, 18, 6, 2, tone(part, '#c98f45'));
    box(s * 14 - 11, -9, 22, 10, 3, tone(part, '#53352a'), dark, 1.2);
  }
  ctx.translate(0, bob + down * 22);
  ctx.rotate(down * 0.22);
  // 등 뒤의 태엽과 굴뚝
  gear(-21, -80, 13, 10, t / 900, '#8f5d2c');
  box(15, -98, 9, 26, 2, '#43291f', dark, 1);
  for (let i = 0; i < 4; i++) {
    const k = (t / (1500 - rage * 700) + i / 4) % 1;
    disc(19.5 + k * 14, -100 - k * 30, 3 + k * 7, `rgba(255,236,214,${(0.34 * (1 - k)).toFixed(3)})`);
  }
  // 오른쪽에 보이는 팔: 큰 주먹
  const swing = Math.sin(t / 520 + 1) * 1.2;
  stick(25, -68, 33, -54, 14, dark);
  stick(25, -68, 33, -54, 11.5, tone('arm', '#8a5a36'));
  stick(33, -54, 32, -39 + swing, 14, dark);
  stick(33, -54, 32, -39 + swing, 11.5, tone('arm', '#a06a3a'));
  box(24, -39 + swing, 16, 12, 4, tone('arm', '#c98f45'), dark, 1.2);
  disc(33, -54, 4, tone('arm', '#e0ac52'));
  // 몸통: 보일러
  const body = ctx.createLinearGradient(-24, 0, 24, 0);
  body.addColorStop(0, tone('body', '#6b4129'));
  body.addColorStop(0.5, tone('body', '#a06a3a'));
  body.addColorStop(1, tone('body', '#5a3626'));
  box(-23, -76, 46, 43, 10, body, dark, 1.6);
  box(-25, -72, 50, 5, 2, tone('body', '#c98f45'));
  box(-25, -41, 50, 5, 2, tone('body', '#c98f45'));
  disc(0, -54, 12, dark);
  const heat = 0.75 + Math.sin(t / 260) * 0.25;
  disc(0, -54, 9.4, white === 'body' ? '#fff' : `rgb(255,${Math.round(110 + 60 * heat)},${Math.round(40 + 30 * heat)})`);
  for (const d of [-5, 0, 5]) stick(d, -62, d, -46, 1.7, dark);
  // 어깨
  for (const s of [-1, 1]) { disc(s * 25, -69, 9.5, dark); disc(s * 25, -69, 8, tone(s > 0 ? 'arm' : null, '#c98f45')); disc(s * 25, -69, 3, '#43291f'); }
  // 머리: 투구와 두 눈
  ctx.save();
  ctx.translate(down * 9, down * 7);
  ctx.rotate(down * 0.5);
  box(-8, -81, 16, 8, 2, tone('head', '#43291f'));
  poly([[-3, -101], [-2, -116], [4, -116], [4, -101]], tone('head', '#b0312f'));
  poly([[-15, -79], [-16, -93], [-9, -104], [9, -104], [16, -93], [15, -79]], dark);
  poly([[-13, -80.6], [-14, -92.6], [-8, -102], [8, -102], [14, -92.6], [13, -80.6]], tone('head', '#8a5a36'));
  box(-12, -96, 24, 8, 3, '#1b0f17');
  for (const s of [-1, 1]) disc(s * 5.5, -92, 2.7, down > 0.4 ? '#5b4a52' : white === 'head' ? '#fff' : '#ff5a4d');
  for (const d of [-5, 0, 5]) stick(d, -86, d, -82.5, 1.4, dark);
  ctx.restore();
  // 왼쪽에 보이는 팔과 도끼창
  ctx.save();
  ctx.translate(-25, -68);
  ctx.rotate(mix(mix(0, 0.9, raise), -0.9, blow) - down * 0.7);
  ctx.scale(1, mix(1, 1.15, raise));
  stick(0, 0, -7, 24, 14, dark);
  stick(0, 0, -7, 24, 11.5, '#8a5a36');
  stick(-9, 62, -9, -40, 3.6, '#43291f');
  poly([[-9, -36], [-27, -44], [-32, -28], [-27, -13], [-9, -19]], '#c9c0c4');
  poly([[-27, -44], [-32, -28], [-27, -13], [-24, -28]], '#fbeedd');
  poly([[-12, -38], [-9, -55], [-6, -38]], '#e4dadd');
  disc(-9, 26, 6.6, '#c98f45');
  ctx.restore();
  ctx.restore();
}

/** 부위에서 튀는 톱니와 불꽃. k: 지난 정도 0~1 */
export function drawBurst(x, y, k, power, seed = 1) {
  if (k <= 0 || k >= 1) return;
  const { ctx } = view;
  const rnd = (i) => { const v = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return v - Math.floor(v); };
  ctx.save();
  ctx.globalAlpha *= 1 - k * k;
  const n = 7 + Math.round(power * 0.9);
  for (let i = 0; i < n; i++) {
    const a = rnd(i) * Math.PI * 2;
    const d = (10 + rnd(i + 50) * (18 + power * 2)) * (1 - (1 - k) ** 3);
    const px = x + Math.cos(a) * d;
    const py = y + Math.sin(a) * d + 26 * k * k;
    if (i % 3) stick(px, py, px - Math.cos(a) * 6 * (1 - k), py - Math.sin(a) * 6 * (1 - k), 1.3, i % 2 ? '#ffd166' : '#fff4dc');
    else gear(px, py, 2.2 + rnd(i + 9) * 2.4, 7, a + k * 7, '#c98f45');
  }
  const f = clamp(1 - k * 4);
  if (f > 0) star(x, y, (15 + power * 0.8) * (0.4 + 0.6 * f), seed);
  ctx.restore();
}

/** 번쩍임. 총구의 불꽃에도 씀 */
export function star(x, y, r, turn = 0) {
  const { ctx } = view;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + turn;
    const q = i % 2 ? r * 0.4 : r;
    ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  ctx.fillStyle = '#fff4dc';
  ctx.fill();
}
