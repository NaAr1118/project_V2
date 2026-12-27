// 임시 그림: 배경과 두 캐릭터. 발밑이 (0, 0), 키는 100 쯤인 전장 좌표로 그립니다.
// 원화가 생기면 drawHero 와 drawEnemy 를 바꾸면 됩니다. 부위를 옮기면 PART_AT 도 함께 고칠 것.

import { box, clamp, disc, gear, mix, poly, stick, view } from './draw.js';

/** 적의 부위가 있는 곳 (적의 발밑 기준) */
export const PART_AT = { leg: { x: -13, y: -17 }, arm: { x: -31, y: -55 }, body: { x: 3, y: -52 }, head: { x: -3, y: -91 } };

export function drawBack(cam, t) {
  const { ctx, W, H } = view;
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#2a1620');
  sky.addColorStop(0.45, '#7a2f35');
  sky.addColorStop(0.72, '#d9743c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  cam();
  // 시계탑의 문자판: 적 뒤의 빛
  disc(46, -92, 92, 'rgba(255,196,110,.16)');
  disc(46, -92, 78, '#f3b765');
  disc(46, -92, 70, '#ffd894');
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    stick(46 + Math.cos(a) * 58, -92 + Math.sin(a) * 58, 46 + Math.cos(a) * 65, -92 + Math.sin(a) * 65, i % 3 ? 1.6 : 3.4, '#a85a2e');
  }
  stick(46, -92, 46 + Math.cos(t / 9000) * 50, -92 + Math.sin(t / 9000) * 50, 2, '#a85a2e');
  // 도시의 그림자
  for (const [x, w, h] of [[-190, 44, 70], [-140, 30, 104], [-106, 40, 62], [-62, 22, 88], [-36, 30, 50], [122, 34, 84], [160, 46, 118], [212, 40, 70]]) {
    ctx.fillStyle = '#5a2731';
    ctx.fillRect(x, -h, w, h + 10);
    ctx.fillRect(x + w * 0.3, -h - 14, 5, 16);
    ctx.fillStyle = '#f0a350';
    for (let i = 0; i < 4; i++) ctx.fillRect(x + 6 + (i % 2) * (w * 0.45), -h + 12 + Math.floor(i / 2) * 18, 4, 7);
  }
  gear(-92, -8, 34, 14, t / 6000, '#4a1f2a');
  gear(150, -6, 42, 16, -t / 7500, '#4a1f2a');
  // 바닥
  ctx.fillStyle = '#38191f';
  ctx.fillRect(-900, -5, 1800, 900);
  ctx.fillStyle = '#4c242a';
  ctx.fillRect(-900, -5, 1800, 9);
  for (let i = -14; i < 15; i++) stick(i * 26, 5, i * 60, 90, 0.9, '#2a1218');
  ctx.restore();
}

const shadow = (w) => { const { ctx } = view; ctx.save(); ctx.scale(1, 0.18); disc(0, 6, w, 'rgba(20,6,12,.5)'); ctx.restore(); };

/**
 * 까마귀 검사 (오른쪽을 봄). aim: 칼끝이 향하는 각도, lean: 앞으로 숙인 정도 0~1, down: 쓰러진 정도 0~1, white: 맞아서 번쩍임
 */
export function drawHero({ t = 0, aim = -0.5, lean = 0, down = 0, white = false }) {
  const { ctx } = view;
  const c = (col) => (white ? '#fff' : col);
  shadow(24);
  ctx.save();
  ctx.rotate(-1.45 * down);
  const bob = Math.sin(t / 420) * 0.8 * (1 - down);
  const step = 7 * lean;
  // 다리
  stick(-3, -38, -9 - step, -3, 8.5, c('#1d1a2b'));
  stick(3, -38, 9 + step, -3, 8.5, c('#29253b'));
  box(-15 - step, -5, 13, 6, 2, c('#120f1b'));
  box(4 + step, -5, 14, 6, 2, c('#120f1b'));
  ctx.translate(0, bob + 5 * lean);
  ctx.rotate(0.24 * lean);
  // 목도리 자락
  const wave = Math.sin(t / 170) * 3;
  poly([[-2, -76], [-22, -74 + wave], [-42 - 8 * lean, -66 - wave], [-38, -58 - wave], [-20, -64 + wave], [0, -68]], c('#b9242f'));
  // 외투
  poly([[-12, -73], [11, -73], [13, -44], [18, -24], [4, -28], [-8, -20 + wave * 0.4], [-20, -26], [-14, -46]], c('#2c3a5c'));
  poly([[2, -73], [11, -73], [13, -44], [16, -30], [6, -40]], c('#3f5280'));
  box(-14, -48, 27, 5, 1, c('#8a5a2c'));
  box(3, -49.5, 7, 8, 1, c('#e0ac52'));
  // 머리: 챙 모자와 까마귀 부리 가면
  disc(2, -83, 9, c('#e9c6a6'));
  poly([[3, -88], [22, -80], [6, -76]], c('#4b4250'));
  disc(6, -85, 3.4, c('#ffd166'));
  poly([[-14, -88], [18, -91], [18, -88.5], [-14, -84]], c('#17131f'));
  poly([[-8, -88], [-6, -101], [8, -102], [11, -90]], c('#241d30'));
  poly([[-8, -89], [11, -92], [11.4, -89.6], [-8, -86.5]], c('#b9242f'));
  poly([[-10, -76], [10, -76], [12, -69], [-10, -68]], c('#d8323c'));
  // 칼을 쥔 팔
  const hx = 4 + Math.cos(aim) * 19;
  const hy = -65 + Math.sin(aim) * 19;
  const at = (d, side = 0) => [hx + Math.cos(aim) * d - Math.sin(aim) * side, hy + Math.sin(aim) * d + Math.cos(aim) * side];
  poly([at(-9, -1.5), at(3, -1.6), at(44, -1.4), at(52, 1), at(3, 2.4), at(-9, 1.5)], c('#dfe9f2'));
  poly([at(3, 0.6), at(52, 1), at(3, 2.4)], c('#93a9bd'));
  stick(...at(2, -5), ...at(2, 5), 3, c('#e0ac52'));
  stick(4, -66, hx, hy, 7.5, c('#3f5280'));
  disc(hx, hy, 4.4, c('#5b3420'));
  ctx.restore();
}

/**
 * 태엽 문지기 (왼쪽을 봄). raise: 도끼를 든 정도 0~1, blow: 내려친 정도 0~1, hurt: 뒤로 밀린 정도, down: 부서진 정도, mark: 밝게 할 부위, white: 번쩍일 부위
 */
export function drawEnemy({ t = 0, raise = 0, blow = 0, hurt = 0, down = 0, mark = null, white = null, rage = 0 }) {
  const { ctx } = view;
  const tone = (part, col, lit = '#f08a3c') => (white === part ? '#fff' : mark === part ? lit : col);
  shadow(36);
  ctx.save();
  const bob = Math.sin(t / 520) * 0.7 * (1 - down);
  ctx.translate(hurt * 5, 0);
  ctx.rotate(hurt * 0.07);
  // 다리: 굵은 피스톤
  const leg = tone('leg', '#6a4a3a');
  ctx.save();
  ctx.translate(0, down * 6);
  box(6, -36, 13, 32, 3, tone('leg', '#523829', '#e07a34'));
  box(3, -8, 21, 9, 3, tone('leg', '#43291f', '#e07a34'));
  box(-19, -38, 14, 34, 3, leg, '#2b1716', 1.2);
  box(-21, -25, 18, 6, 2, tone('leg', '#c98f45'));
  box(-25, -9, 24, 10, 3, tone('leg', '#53352a'), '#2b1716', 1.2);
  ctx.restore();
  ctx.translate(down * -4, bob + down * 24);
  ctx.rotate(-down * 0.5);
  // 등의 굴뚝과 태엽
  box(16, -92, 8, 24, 2, '#43291f');
  for (let i = 0; i < 4; i++) {
    const k = ((t / (1500 - rage * 700) + i / 4) % 1);
    disc(21 + k * 16, -94 - k * 30, 3 + k * 7, `rgba(255,236,214,${(0.34 * (1 - k)).toFixed(3)})`);
  }
  gear(28, -56, 15, 10, t / 900, '#8f5d2c');
  // 뒤쪽 팔
  stick(17, -66, 25, -42, 9, '#4a3128');
  // 몸통: 보일러
  const body = ctx.createLinearGradient(-22, 0, 26, 0);
  body.addColorStop(0, tone('body', '#a06a3a'));
  body.addColorStop(0.45, tone('body', '#7d4f31'));
  body.addColorStop(1, tone('body', '#4a2d25', '#e07a34'));
  box(-21, -75, 46, 42, 9, body, '#2b1716', 1.6);
  box(-23, -71, 50, 5, 2, tone('body', '#c98f45'));
  box(-23, -41, 50, 5, 2, tone('body', '#c98f45'));
  disc(3, -54, 11, '#2b1716');
  const heat = 0.75 + Math.sin(t / 260) * 0.25;
  disc(3, -54, 8.6, white === 'body' ? '#fff' : `rgb(255,${Math.round(110 + 60 * heat)},${Math.round(40 + 30 * heat)})`);
  for (const d of [-4, 0, 4]) stick(3 + d, -61, 3 + d, -47, 1.5, '#2b1716');
  // 머리: 투구와 외눈
  ctx.save();
  ctx.translate(down * -5, down * 5);
  ctx.rotate(-down * 0.4);
  box(-9, -80, 15, 8, 2, tone('head', '#43291f', '#e07a34'));
  poly([[-17, -79], [-18, -93], [-9, -103], [6, -103], [12, -93], [12, -79]], '#2b1716');
  poly([[-15, -80.5], [-16, -92.5], [-8.4, -101], [5, -101], [10, -92.5], [10, -80.5]], tone('head', '#8a5a36'));
  poly([[-3, -101], [2, -113], [8, -112], [5, -101]], tone('head', '#b0312f'));
  box(-17.5, -94.5, 21, 8, 3, '#1b0f17');
  disc(-10, -90.5, 3.4, down > 0.4 ? '#5b4a52' : white === 'head' ? '#fff' : '#ff5a4d');
  ctx.restore();
  // 앞쪽 팔과 도끼창
  const swing = mix(mix(0, 1.25, raise), -1.0, blow);
  ctx.save();
  ctx.translate(-20, -68);
  ctx.rotate(swing + down * -0.6);
  const arm = tone('arm', '#8a5a36');
  stick(0, 0, -11, 14, 12.5, '#2b1716');
  stick(0, 0, -11, 14, 10, arm);
  stick(-11, 14, -15, 27, 11.5, '#2b1716');
  stick(-11, 14, -15, 27, 9, tone('arm', '#a06a3a'));
  disc(0, 0, 8.5, tone('arm', '#c98f45'));
  disc(0, 0, 3.5, '#43291f');
  stick(-9, 58, -21, -34, 3.4, '#43291f');
  poly([[-20, -30], [-37, -38], [-41, -22], [-36, -8], [-18, -14]], tone('arm', '#c9c0c4'));
  poly([[-37, -38], [-41, -22], [-36, -8], [-33, -22]], '#fbeedd');
  poly([[-23, -34], [-22, -50], [-17, -35]], '#e4dadd');
  disc(-15, 28, 6, arm);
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
  if (f > 0) {
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + seed;
      const r = (i % 2 ? 6 : 15 + power * 0.8) * (0.4 + 0.6 * f);
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.fillStyle = '#fff4dc';
    ctx.fill();
  }
  ctx.restore();
}
