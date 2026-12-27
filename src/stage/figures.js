// 캐릭터 전신 그림 (클로즈업용). 그림 파일 없이 관절 인형처럼 그리고, 자세(pose) 사이를 이어 움직입니다.
// 원화가 생기면 drawFigure 안에서 그 캐릭터만 그림으로 바꾸면 됩니다. 자세의 이름과 시간은 closeup.js 가 정함.
//
// 좌표: 발밑이 (0, 0), 위가 -, 키는 약 100. 늘 오른쪽을 보고 그린 뒤 dir 로 뒤집음

import { clamp, gearPath, mixNum, PAL } from '../ui/index.js';

// 자세: lean 몸 기울기, crouch 낮추기(0~1), x 앞으로 나감, hand 앞손·off 뒷손 위치(어깨 기준), aim 무기 각도, step 발 벌림, head 고개
const POSES = {
  idle: { lean: 0.04, crouch: 0.06, x: 0, hand: [15, 21], off: [9, 22], aim: 0.25, step: 9, head: 0 },
  hurt: { lean: -0.42, crouch: 0.2, x: -9, hand: [12, -6], off: [-16, 4], aim: -0.9, step: 14, head: -0.3 },
  down: { lean: -0.75, crouch: 0.85, x: -14, hand: [8, 22], off: [-14, 20], aim: 0.9, step: 18, head: -0.45 },
};
// 공격 모양별 [준비, 때리는 순간]
const STRIKES = {
  shell: [{ lean: 0.2, crouch: 0.3, x: -2, hand: [16, 15], off: [25, 13], aim: -0.02, step: 17, head: 0.08 }, { lean: -0.24, crouch: 0.2, x: -9, hand: [12, 11], off: [21, 7], aim: -0.26, step: 19, head: -0.08 }],
  bolt: [{ lean: 0.1, crouch: 0.12, x: 0, hand: [13, 3], off: [25, 1], aim: -0.03, step: 14, head: 0.12 }, { lean: -0.1, crouch: 0.1, x: -5, hand: [9, 1], off: [21, -2], aim: -0.13, step: 15, head: 0.02 }],
  spark: [{ lean: -0.3, crouch: 0.28, x: -6, hand: [-19, -12], off: [18, 2], aim: -1.6, step: 15, head: 0.1 }, { lean: 0.4, crouch: 0.2, x: 9, hand: [25, -8], off: [-14, 13], aim: 0.2, step: 21, head: -0.05 }],
  swing: [{ lean: -0.26, crouch: 0.25, x: -6, hand: [-13, -17], off: [-3, -11], aim: -2.3, step: 16, head: 0.1 }, { lean: 0.42, crouch: 0.32, x: 10, hand: [23, 12], off: [16, 14], aim: 0.45, step: 24, head: 0 }],
  thrust: [{ lean: -0.12, crouch: 0.32, x: -8, hand: [-7, 13], off: [15, 9], aim: -0.05, step: 18, head: 0.08 }, { lean: 0.36, crouch: 0.34, x: 12, hand: [27, 3], off: [10, 9], aim: -0.02, step: 27, head: 0 }],
  punch: [{ lean: -0.3, crouch: 0.3, x: -8, hand: [-20, 2], off: [18, 8], aim: 0, step: 17, head: 0.1 }, { lean: 0.42, crouch: 0.26, x: 12, hand: [31, 1], off: [-10, 14], aim: 0, step: 26, head: 0 }],
  raise: [{ lean: 0.12, crouch: 0.35, x: 0, hand: [13, 19], off: [16, 16], aim: 0.5, step: 14, head: 0.2 }, { lean: -0.08, crouch: 0, x: 2, hand: [12, -24], off: [17, -8], aim: -1.35, step: 12, head: -0.18 }],
};
STRIKES.shot = STRIKES.bolt;
STRIKES.bite = STRIKES.punch;

/** 공격·기술의 모양(style) → 이 캐릭터의 자세 이름 */
export function strikePose(character, style) {
  if (style === 'heal' || style === 'watch' || style === 'mark') return 'raise';
  if (style === 'push') return ['disruptor', 'mender', 'breaker'].includes(character) ? 'swing' : 'thrust';
  if (style === 'blast') return ['sweeper', 'riveter'].includes(character) ? 'shell' : 'raise';
  if (style === 'delay') return 'spark';
  return STRIKES[style] ? style : 'punch';
}
const blend = (a, b, t) => Object.fromEntries(Object.keys(a).map((k) => [k, Array.isArray(a[k]) ? a[k].map((v, i) => mixNum(v, b[k][i], t)) : mixNum(a[k], b[k], t)]));
/** 평소 → 준비(wind 0~1) → 때림(hit 0~1) → 평소로(rest 0~1) */
export function actPose(name, wind, hit, rest) {
  const [ready, blow] = STRIKES[name];
  return blend(blend(blend(POSES.idle, ready, wind), blow, hit), POSES.idle, rest);
}
export const hurtPose = (amount, dead) => blend(POSES.idle, dead ? POSES.down : POSES.hurt, amount);

// ---------- 캐릭터별 생김새 ----------

// tall 키 배율, torso 몸통 [어깨 너비, 허리 너비, 길이], leg 다리 길이, limb 팔다리 굵기, arm 팔 길이, bulk 목이 앞으로 나온 거구
const LOOKS = {
  sweeper: { tall: 1, torso: [25, 18, 30], leg: 41, limb: 7.5, arm: 34, cloth: '#7d3b2c', dark: '#3a211c', trim: '#d8a552', skin: '#dba887', leg2: '#2d2730', hair: '#a64a2a' },
  disruptor: { tall: 0.8, torso: [19, 15, 25], leg: 38, limb: 6, arm: 31, cloth: '#7a4a9c', dark: '#3a2550', trim: '#ff8fd0', skin: '#e6b896', leg2: '#3d3144', hair: '#e0a040' },
  mender: { tall: 1.03, torso: [34, 29, 33], leg: 37, limb: 10, arm: 34, cloth: '#51684f', dark: '#2a362c', trim: '#c9964a', skin: '#c98f6c', leg2: '#37322c', hair: '#c9c6bd' },
  watcher: { tall: 1.06, torso: [21, 14, 31], leg: 46, limb: 6, arm: 35, cloth: '#2f5f73', dark: '#17323f', trim: '#c99cff', skin: '#ecc9ae', leg2: '#20242e', hair: '#2a2338' },
  riveter: { tall: 0.98, torso: [28, 21, 30], leg: 40, limb: 8, arm: 34, cloth: '#8a6a2f', dark: '#40321a', trim: '#e2b765', skin: '#b97c58', leg2: '#33393f', hair: '#2b2320' },
  breaker: { tall: 0.97, torso: [23, 17, 29], leg: 42, limb: 7, arm: 35, cloth: '#3f4a52', dark: '#1f262b', trim: '#d24b3e', skin: '#e0b08d', leg2: '#2a2a30', hair: '#57483f' },
  medic: { tall: 0.94, torso: [22, 19, 29], leg: 39, limb: 6.4, arm: 33, cloth: '#d9d0bb', dark: '#6f8a78', trim: '#5fc48f', skin: '#e8c3a4', leg2: '#4a5a52', hair: '#8c3f2b' },
  oracle: { tall: 1.02, torso: [19, 14, 30], leg: 44, limb: 5.6, arm: 34, cloth: '#5a4a8c', dark: '#2c2350', trim: '#ffe27a', skin: '#c99a78', leg2: '#241f38', hair: '#e8e2f4' },
  guard: { tall: 0.96, torso: [25, 17, 29], leg: 40, limb: 6, arm: 33, cloth: '#a8573f', dark: '#4e2a22', trim: '#e2b765', skin: '#c9964a', leg2: '#6b4a2b', doll: true },
  golem: { tall: 1.16, torso: [48, 40, 40], leg: 28, limb: 14, arm: 38, cloth: '#6b6258', dark: '#393029', trim: '#b9793a', skin: '#6b6258', leg2: '#4a4139', doll: true, bulk: true },
  colossus: { tall: 1.34, torso: [54, 44, 42], leg: 30, limb: 16, arm: 41, cloth: '#5a3a34', dark: '#2a1a18', trim: '#e2b765', skin: '#5a3a34', leg2: '#3a2a28', doll: true, bulk: true },
  duelist: { tall: 1.14, torso: [21, 12, 31], leg: 49, limb: 5, arm: 37, cloth: '#7a1f2b', dark: '#31101a', trim: '#f3d596', skin: '#d8c7a6', leg2: '#2b2024', doll: true },
  sniper: { tall: 1.08, torso: [17, 11, 29], leg: 50, limb: 4.4, arm: 36, cloth: '#8a7a5e', dark: '#453b2d', trim: '#e2b765', skin: '#c9964a', leg2: '#6b4a2b', doll: true },
  hound: { tall: 1, cloth: '#8b5a3c', dark: '#46291d', trim: '#e2b765', beast: true },
};

let pen = null; // 그리는 중인 캔버스와 번쩍임·눈 감음 { ctx, white, blink }
const ink = (fill, width = 1.7) => {
  const { ctx, white } = pen;
  ctx.fillStyle = white ? '#fff6e4' : fill;
  ctx.fill();
  if (width) { ctx.strokeStyle = PAL.ink; ctx.lineWidth = width; ctx.stroke(); }
};
const poly = (pts, fill, width) => {
  const { ctx } = pen;
  ctx.beginPath();
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.closePath();
  ink(fill, width);
};
const disc = (x, y, r, fill, width) => { pen.ctx.beginPath(); pen.ctx.arc(x, y, r, 0, 7); ink(fill, width); };
const cog = (x, y, r, teeth, rot, fill, width = 1.3) => { gearPath(pen.ctx, x, y, r, teeth, rot, 0.22); ink(fill, width); };
const box = (x, y, w, h, fill, width) => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], fill, width);
/** 굵기가 변하는 막대 */
const rod = ([ax, ay], [bx, by], wa, wb, fill) => {
  const d = Math.hypot(bx - ax, by - ay) || 1;
  const nx = -(by - ay) / d;
  const ny = (bx - ax) / d;
  const { ctx } = pen;
  const a = Math.atan2(ny, nx);
  ctx.beginPath();
  ctx.arc(ax, ay, wa / 2, a, a + Math.PI);
  ctx.arc(bx, by, wb / 2, a + Math.PI, a + Math.PI * 2);
  ctx.closePath();
  ink(fill);
};
/** 두 마디로 된 팔다리가 꺾이는 곳 */
function joint([ax, ay], [bx, by], length, bend) {
  const dx = bx - ax;
  const dy = by - ay;
  const d = Math.max(0.1, Math.hypot(dx, dy));
  const h = Math.sqrt(Math.max(0, (length / 2) ** 2 - (Math.min(d, length) / 2) ** 2)) * bend;
  return [ax + dx / 2 - (dy / d) * h, ay + dy / 2 + (dx / d) * h];
}
const limb = (a, b, length, bend, w, upper, lower) => {
  const m = joint(a, b, length, bend);
  rod(a, m, w * 1.15, w, upper);
  rod(m, b, w, w * 0.85, lower);
};
const at = (x, y, rot, draw) => { const { ctx } = pen; ctx.save(); ctx.translate(x, y); ctx.rotate(rot); draw(); ctx.restore(); };
const shine = (x, y, r, color) => {
  const { ctx } = pen;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, `${color.slice(0, 7)}00`);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  ctx.fillStyle = g;
  ctx.fill();
};

/** 무기: 손이 (0, 0), 앞쪽이 +x */
const WEAPONS = {
  sweeper() {
    box(-13, -4.5, 17, 9, '#4a2c1c');
    box(2, -6, 30, 12, '#5a5450');
    for (const x of [6, 17, 27]) box(x, -7, 3.4, 14, PAL.brass, 1.2);
    poly([[32, -6], [43, -10], [43, 10], [32, 6]], PAL.brass);
    disc(10, -9, 3.6, PAL.brassHi, 1.2);
  },
  disruptor(t, tossed) {
    if (tossed) return;
    rod([0, 0], [9, 0], 6.5, 6.5, '#d8395a');
    box(2, -3.3, 2.6, 6.6, PAL.brassHi, 0.8);
    shine(15, -2, 7 + 2 * Math.sin(t / 45), '#ffd76bdd');
  },
  mender() {
    rod([-14, 0], [30, 0], 5.6, 6.4, '#8d8f93');
    poly([[27, -5], [35, -13], [45, -12], [38, -4], [38, 4], [45, 12], [35, 13], [27, 5]], '#a9acb0');
    box(-15, -3.6, 12, 7.2, '#6b2f22', 1.2);
  },
  watcher(t) {
    box(-15, -3, 15, 8, '#3b2a22');
    rod([-2, 0], [42, 0], 5.4, 4, '#4d5b66');
    rod([1, -8], [18, -8], 6, 7.4, PAL.brass);
    disc(20.5, -8, 3.4, '#a8f0ff', 1);
    for (const x of [27, 33, 39]) disc(x, 0, 4.4, '#c77b42', 1);
    shine(45, 0, 8 + 2 * Math.sin(t / 40), '#8fe4ffcc');
  },
  guard(t) {
    rod([-26, 0], [38, 0], 3.6, 3.6, '#5b3a25');
    cog(35, 0, 7, 9, t / 500, PAL.brass);
    poly([[39, -4.4], [58, 0], [39, 4.4]], '#c9ccd1');
  },
  sniper() {
    poly([[-18, -3], [0, -4], [0, 4], [-18, 8]], '#5b3a25');
    rod([-1, 0], [54, 0], 4.2, 2.8, '#59524a');
    rod([4, 6], [21, 6], 6, 6, PAL.brass);
    rod([4, -6.5], [16, -6.5], 3.6, 4.4, '#2b2622');
  },
};
Object.assign(WEAPONS, {
  riveter() {
    box(-14, -3.5, 15, 9, '#4a2c1c');
    box(0, -6.5, 24, 12, '#4d5b66');
    rod([24, -1], [44, -1], 5, 4.4, '#8d8f93');
    disc(10, 9, 6.5, PAL.brass, 1.3);
    for (const x of [6, 13, 20]) disc(x, -7, 1.8, PAL.brassHi, 0.7);
  },
  breaker() {
    rod([-22, 0], [38, 0], 4.6, 4.6, '#6d7479');
    rod([38, 0], [46, -8], 5, 3.6, '#6d7479');
    box(-8, -3.2, 14, 6.4, '#b3382e', 1.1);
  },
  medic(t) {
    rod([-12, 0], [28, 0], 5, 4, PAL.brass);
    rod([28, 0], [38, -6], 4, 2.8, '#8d8f93');
    disc(2, 5, 4.4, '#5fc48f', 1.1);
    shine(39, -7, 7 + 2 * Math.sin(t / 60), '#9dffd0dd');
  },
  oracle(t) {
    rod([-26, 0], [32, 0], 3.4, 3, '#4a3b2a');
    poly([[30, -9], [46, 0], [30, 9]], '#cfe9ff', 1.3);
    shine(38, 0, 13 + 2 * Math.sin(t / 200), '#ffe27aaa');
  },
  duelist() {
    rod([-8, 0], [4, 0], 4, 4, '#31101a');
    poly([[4, -8], [8, -8], [8, 8], [4, 8]], PAL.brassHi, 1.1);
    poly([[8, -3], [58, -1.2], [66, 0], [58, 1.2], [8, 3]], '#e6e9ee', 1.3);
  },
});
/** 무기 끝의 위치 (무기 좌표) */
const TIPS = { sweeper: 44, disruptor: 8, mender: 40, watcher: 46, guard: 57, golem: 12, sniper: 55, riveter: 45, breaker: 46, medic: 39, oracle: 44, colossus: 14, duelist: 66 };

function backpack(key, L, t) {
  const [w, , h] = L.torso;
  if (key === 'sweeper') {
    rod([-w * 0.72, -h - 2], [-w * 0.72, 0], 17, 17, '#8f5a34');
    for (const y of [-h * 0.8, -h * 0.25]) box(-w * 0.72 - 9, y, 18, 3.2, PAL.brassHi, 1);
    rod([-w * 0.95, -h - 10], [-w * 0.95, -h - 23], 5, 6.5, '#4c443e');
    for (let i = 0; i < 3; i++) {
      const k = ((t / 900 + i / 3) % 1);
      disc(-w * 0.95 - 13 * k, -h - 27 - 22 * k, 3 + 6 * k, `rgba(226,218,204,${(0.5 * (1 - k)).toFixed(2)})`, 0);
    }
  } else if (key === 'mender') {
    rod([-w * 0.45, -h * 0.9], [-w * 0.6, h * 0.1], 13, 15, '#6b4a2b');
    cog(-w * 0.62, -h * 0.35, 8, 10, t / 1500, PAL.brass);
  } else if (key === 'riveter') {
    box(-w * 0.95, -h * 0.95, 13, 22, '#6b4a2b');
    for (const y of [-h * 0.75, -h * 0.45]) disc(-w * 0.72, y, 2, PAL.brassHi, 0.8);
  } else if (key === 'medic') {
    rod([-w * 0.75, -h], [-w * 0.75, 0], 13, 13, '#6f8a78');
    box(-w * 0.75 - 7, -h * 0.6, 14, 3, PAL.brassHi, 0.9);
  } else if (L.bulk) {
    for (const [x, y] of [[-20, -h - 19], [-9, -h - 25]]) rod([x, -h + 4], [x, y], 8, 9.5, '#4c443e');
    for (let i = 0; i < 4; i++) {
      const k = ((t / 1100 + i / 4) % 1);
      disc(-15 - 16 * k + (i % 2) * 8, -h - 27 - 24 * k, 4 + 8 * k, `rgba(226,218,204,${(0.45 * (1 - k)).toFixed(2)})`, 0);
    }
  } else if (L.doll) {
    // 등에 꽂힌 태엽
    at(-w * 0.55, -h * 0.55, 0, () => {
      rod([0, 0], [-10, 0], 3, 3, PAL.brassLo);
      const s = Math.cos(t / 260);
      for (const y of [-1, 1]) { pen.ctx.beginPath(); pen.ctx.ellipse(-13, y * 5 * s, 3.6, Math.abs(5 * s) + 0.6, 0, 0, 7); ink(PAL.brass, 1.3); }
    });
  }
}

function torso(key, L, t) {
  const [w, waist, h] = L.torso;
  poly([[-w / 2, -h], [-w / 2 + 4, -h - 4], [w / 2 - 3, -h - 4], [w / 2, -h + 1], [waist / 2, 1], [-waist / 2, 1]], L.cloth);
  if (key === 'sweeper') {
    poly([[-waist / 2 - 1, -2], [waist / 2 + 1, -2], [waist / 2 + 5, 21], [3, 17], [-waist / 2 - 11, 24 + Math.sin(t / 260) * 1.5]], L.cloth);
    poly([[1, -h - 3], [w / 2 - 2, -h - 2], [waist / 2 - 2, -3], [4, -3]], '#d9c7a5', 1.2);
    rod([-w / 2 + 2, -h], [waist / 2, -4], 4, 4, L.dark);
  } else if (key === 'disruptor') {
    box(-waist / 2 - 1, -5, waist + 2, 5, L.dark, 1.2);
    for (const x of [-4, 1, 6]) rod([x, -7], [x, -1], 3.6, 3.6, '#d8395a');
    const f = Math.sin(t / 190) * 4;
    poly([[-4, -h - 5], [-15, -h - 1 + f * 0.4], [-29, -h + 4 + f], [-25, -h + 10 + f], [-12, -h + 5]], L.trim);
    rod([-6, -h - 2], [7, -h - 2], 6.5, 6.5, L.trim);
  } else if (key === 'mender') {
    poly([[-3, -h + 2], [w / 2 - 1, -h + 3], [waist / 2 + 4, 14], [1, 22], [-7, 15]], '#8b9298');
    for (const [x, y] of [[2, -h + 7], [w / 2 - 5, -h + 7], [5, 8], [waist / 2 - 1, 8]]) disc(x, y, 1.5, PAL.brassHi, 0.6);
    box(-waist / 2 - 1, -6, waist + 3, 5.5, L.dark, 1.2);
  } else if (key === 'watcher') {
    poly([[-waist / 2 - 1, -3], [waist / 2 + 2, -3], [waist / 2 + 5, 33], [5, 27], [-waist / 2 - 11, 35 + Math.sin(t / 300) * 2]], L.cloth);
    rod([1, -h], [1, -4], 1.6, 1.6, L.trim);
    for (const y of [-h + 7, -h + 14, -h + 21]) disc(5, y, 1.6, PAL.brassHi, 0.6);
    box(-waist / 2 - 1, -5, waist + 3, 4.4, L.dark, 1.2);
  } else if (key === 'riveter') {
    poly([[-2, -h - 2], [w / 2 - 2, -h - 1], [waist / 2 + 2, 12], [-2, 14]], '#5b3a25');
    rod([-w / 2 + 3, -h], [waist / 2, -5], 4, 4, L.dark);
    for (const y of [-h + 8, -h + 15]) disc(5, y, 1.7, PAL.brassHi, 0.7);
    box(-waist / 2 - 1, -5, waist + 3, 5, L.dark, 1.2);
  } else if (key === 'breaker') {
    poly([[-waist / 2, -4], [waist / 2, -4], [waist / 2 + 2, 10], [-waist / 2 - 9, 16 + Math.sin(t / 240) * 2]], L.cloth);
    rod([-w / 2 + 2, -h + 1], [w / 2 - 2, -h + 1], 7, 7, L.trim);
    rod([w / 2 - 3, -h + 2], [-waist / 2, -5], 3, 3, L.dark);
  } else if (key === 'medic') {
    poly([[-waist / 2 - 1, -3], [waist / 2 + 2, -3], [waist / 2 + 6, 25], [-waist / 2 - 8, 27 + Math.sin(t / 280) * 1.5]], L.cloth);
    box(1, -h + 9, 9, 3, L.trim, 0.6);
    box(4, -h + 6, 3, 9, L.trim, 0.6);
    box(-waist / 2 - 1, -5, waist + 3, 5, L.dark, 1.2);
  } else if (key === 'oracle') {
    poly([[-w / 2 - 1, -h - 3], [w / 2 + 1, -h - 3], [waist / 2 + 9, 36], [-waist / 2 - 13, 38 + Math.sin(t / 320) * 2]], L.cloth);
    for (const y of [-h + 8, -h + 18]) rod([-w / 2 + 2, y], [w / 2 - 1, y - 1], 1.6, 1.6, L.trim);
    poly([[2, -h + 1], [7, -h + 8], [2, -h + 15], [-3, -h + 8]], '#cfe9ff', 0.9);
  } else if (key === 'duelist') {
    poly([[-waist / 2 - 2, -3], [waist / 2, -3], [-2, 30], [-waist / 2 - 18, 36 + Math.sin(t / 200) * 3]], L.dark);
    disc(2, -h * 0.55, 8, '#f6ead2', 1.3);
    const a = t / 500;
    rod([2, -h * 0.55], [2 + Math.cos(a) * 6, -h * 0.55 + Math.sin(a) * 6], 1.6, 1, PAL.ink);
    box(-waist / 2 - 1, -5, waist + 2, 4, L.trim, 1.1);
  } else if (L.bulk) {
    disc(6, -h * 0.46, 13.5, L.dark);
    disc(6, -h * 0.46, 9.5, '#ff8a2e', 1.2);
    shine(6, -h * 0.46, 23 + 3 * Math.sin(t / 130), '#ffb34d99');
    for (const x of [1, 6, 11]) box(x - 1, -h * 0.46 - 9.5, 2, 19, L.dark, 0);
    for (const [x, y] of [[-18, -h + 5], [18, -h + 5], [-15, -5], [15, -5]]) disc(x, y, 2, PAL.brassHi, 0.8);
  } else {
    cog(3, -h * 0.55, Math.min(8, w * 0.32), 9, t / 700, PAL.brass);
    disc(3, -h * 0.55, 2.4, L.dark, 0.8);
    box(-waist / 2 - 1, -5, waist + 2, 4.5, L.dark, 1.2);
  }
}

/** 머리: 목이 (0, 0) */
function head(key, L, t, hurt) {
  const { ctx } = pen;
  const eye = (x, y) => {
    if (hurt || pen.blink) { rod([x - 1.6, y - 1.2], [x + 1.6, y + 0.8], 1.2, 1.2, PAL.ink); return; }
    ctx.beginPath();
    ctx.ellipse(x, y, 1.3, 2.3, 0, 0, 7);
    ctx.fillStyle = PAL.ink;
    ctx.fill();
  };
  const face = () => {
    rod([0, 1], [0.5, -4], 6, 6, L.skin);
    poly([[-8, -20], [6, -21], [9.4, -14], [10.6, -10], [8.4, -8.6], [7.4, -4], [2.5, -2], [-5, -5], [-8.5, -12]], L.skin);
  };
  const lens = (x, y, r, color) => { disc(x, y, r, PAL.brass, 1.2); disc(x, y, r * 0.66, color, 0.7); disc(x - r * 0.2, y - r * 0.25, r * 0.18, '#fff', 0); };
  if (key === 'sweeper') {
    poly([[-9, -21], [-12, -12], [-13, -1 + Math.sin(t / 280)], [-6, -3], [-3, -12]], L.hair);
    face();
    poly([[-9, -21], [7, -21], [5, -16], [-3, -14], [-6, -9], [-9.5, -11]], L.hair);
    eye(5.6, -12);
    poly([[-12, -19], [16, -20.5], [16, -18], [-12, -16.6]], L.dark);
    poly([[-8.5, -19], [-7, -31], [7, -32], [9, -20]], L.dark);
    box(-8, -23, 16.6, 3.6, L.trim, 1);
    cog(6, -22, 4, 8, t / 900, PAL.brassHi, 1);
  } else if (key === 'disruptor') {
    poly([[-8, -22], [-14, -15], [-10, -13], [-14, -6], [-7, -6], [-3, -14]], L.hair);
    face();
    poly([[8, -21], [10.5, -15.5], [6, -17.5], [4, -13.5], [0, -17], [-5, -12], [-9.5, -16], [-7, -22]], L.hair);
    eye(6, -10.6);
    if (!hurt) { ctx.beginPath(); ctx.arc(6.6, -6.6, 2.4, 0.1, 2.4); ctx.strokeStyle = PAL.ink; ctx.lineWidth = 1.1; ctx.stroke(); }
    poly([[-10, -19], [-8, -28], [2, -30], [9, -25], [10, -19], [16, -17.5], [15, -16], [8, -17.4]], '#5a3c2a');
    lens(1, -23.5, 4, '#ff9ad6');
    lens(8.4, -22.5, 3.6, '#ff9ad6');
  } else if (key === 'mender') {
    face();
    poly([[-9, -21], [5, -23], [4, -17], [-4, -15], [-6, -8], [-9.5, -10]], L.hair);
    disc(-9, -18, 5, L.hair);
    eye(5.8, -12);
    rod([3.6, -15], [8, -14.8], 1.6, 1.3, L.hair);
    rod([-9, -20], [7, -22], 3, 3, L.dark);
    poly([[1, -22], [13, -25], [15, -34], [4, -36], [-2, -30]], '#6f767c');
    box(5.4, -31.5, 7, 4.4, '#2f4a3a', 1);
  } else if (key === 'watcher') {
    poly([[-7, -23], [-12, -16], [-12, -3], [-5, -1], [-2, -12]], L.hair);
    face();
    poly([[-9, -20], [-4, -25], [5, -24.5], [9.5, -18.5], [3, -17.6], [-1, -12], [-3, -5], [-10, -6]], L.hair);
    rod([-9, -13.4], [5, -13.4], 2.6, 2.6, L.dark);
    lens(7.4, -12.6, 5.6, '#c99cff');
    disc(12.4, -12.6, 3.6, PAL.brass, 1.1);
    disc(13.2, -12.6, 2.3, '#efe0ff', 0.6);
    if (!hurt) shine(13.5, -12.6, 7, '#d9b8ff99');
  } else if (key === 'riveter') {
    face();
    poly([[-9, -7], [9, -8], [7, -1], [1, 1], [-6, -2]], L.hair);
    eye(5.8, -12.4);
    poly([[-10, -16], [-8, -26], [4, -28], [10, -21], [17, -18.5], [16, -16.5]], '#5b3a25');
    lens(4, -20, 4, '#ffd98a');
  } else if (key === 'breaker') {
    face();
    eye(5.8, -12);
    poly([[-10, -15], [-9, -24], [3, -26], [10, -20], [9.5, -16], [0, -17.5], [-5, -11]], L.hair);
    poly([[-9.5, -8], [9.5, -8.5], [7, -2], [0, 0], [-7, -2]], L.trim);
  } else if (key === 'medic') {
    disc(-10, -17, 6, L.hair);
    face();
    poly([[-9, -19], [-3, -25], [6, -24], [9.6, -17], [2, -17], [-3, -13], [-9, -10]], L.hair);
    eye(5.8, -11.6);
    rod([-9, -18], [9, -20], 3.4, 3.4, '#f2ead8');
    box(1, -23, 6, 6, L.trim, 0.9);
  } else if (key === 'oracle') {
    poly([[-8, -22], [-14, -12], [-13, 8], [-4, 4], [-2, -12]], L.hair);
    face();
    poly([[-9, -20], [-3, -25], [6, -24], [9.6, -17], [3, -18], [-2, -12], [-9, -8]], L.hair);
    eye(6, -11);
    poly([[-13, -14], [-9, -28], [3, -31], [11, -22], [4, -24], [-5, -21]], L.cloth);
    disc(7, -18.5, 2.4, L.trim, 0.8);
  } else if (key === 'duelist') {
    rod([0, 3], [0, -4], 4, 4, '#59524a');
    poly([[-8, -4], [-9, -18], [0, -24], [9, -18], [11, -9], [4, -2]], L.skin);
    box(0, -14, 11, 2.8, PAL.ink, 0);
    if (!hurt) shine(8, -12.6, 7, '#ff5a4dff');
    poly([[-3, -23], [-16, -34 + Math.sin(t / 220) * 2], [-22, -22], [-9, -17]], L.cloth);
    poly([[-9, -17], [0, -25], [9, -18], [9, -16], [0, -20], [-9, -14]], L.trim, 1);
  } else if (L.bulk) {
    if (key === 'colossus') for (const x of [-9, -1, 7]) box(x, -22, 5, 7, L.trim, 1.1);
    poly([[-11, 3], [-10, -11], [-3, -16], [8, -15], [13, -8], [13, 3]], '#7a7066');
    box(3, -8.4, 10, 4.4, L.dark, 1);
    shine(9, -6.2, hurt ? 4 : 8, '#ffb34dff');
    for (const x of [-7, 0]) disc(x, -1, 1.5, PAL.brassHi, 0.7);
  } else if (key === 'sniper') {
    rod([0, 3], [0, -4], 3.4, 3.4, '#59524a');
    poly([[-8, -5], [-9, -17], [-2, -21], [6, -18], [6, -5]], L.skin);
    rod([3, -12], [13, -12], 9, 10, '#59524a');
    disc(14, -12, 4.2, hurt ? '#5b2a22' : '#ff5a4d', 1);
    if (!hurt) shine(15, -12, 9, '#ff7a5caa');
    rod([-5, -19], [-8, -31], 1.6, 1, '#59524a');
    disc(-8, -31, 2, PAL.brassHi, 0.8);
  } else {
    rod([0, 3], [0, -4], 4.4, 4.4, '#59524a');
    disc(0, -12, 10.5, L.skin);
    poly([[-11.5, -13], [-9, -23], [0, -27], [9, -23], [13, -13]], L.cloth);
    poly([[-2.4, -26], [0, -38], [2.4, -26]], PAL.brassHi, 1.2);
    box(1, -12, 10, 3.6, PAL.ink, 0);
    if (!hurt) shine(8, -10.2, 6, '#ffd76bff');
  }
}

/** 네발 자동인형 */
function beast(L, p, t, hurt) {
  const down = p.crouch * 10;
  const run = p.step - 9;
  const hip = [-23, -36 + down];
  const chest = [17, -39 + down * 0.7 - p.lean * 12];
  const legs = (dx, shade) => {
    limb(hip, [hip[0] - 6 - run * 0.6 + dx, 0], 41, 1, 7, shade, '#59524a');
    limb(chest, [chest[0] + 3 + run * 0.7 + dx, p.lean > 0.3 ? -7 : 0], 43, -0.8, 6.4, shade, '#59524a');
  };
  legs(6, L.dark);
  const wag = Math.sin(t / 150) * 5;
  rod(hip, [hip[0] - 13, hip[1] - 10 + wag * 0.4], 4, 3, '#59524a');
  rod([hip[0] - 13, hip[1] - 10 + wag * 0.4], [hip[0] - 19, hip[1] - 22 + wag], 3, 1.6, '#59524a');
  rod(hip, chest, 19, 25, L.cloth);
  cog(-3, (hip[1] + chest[1]) / 2, 8.5, 10, t / 400, PAL.brass);
  at(-9, hip[1] - 9, 0, () => { rod([0, 0], [0, -9], 3, 3, PAL.brassLo); const s = Math.cos(t / 200); for (const x of [-1, 1]) { pen.ctx.beginPath(); pen.ctx.ellipse(x * 5 * s, -12, Math.abs(5 * s) + 0.6, 3.6, 0, 0, 7); ink(PAL.brass, 1.2); } });
  legs(0, L.cloth);
  at(chest[0] + 7, chest[1] - 9, p.head - p.lean * 0.4, () => {
    rod([-6, 8], [5, -3], 14, 11, L.dark);
    const jaw = clamp((p.hand[0] - 15) / 16, 0, 1) + clamp(-p.hand[0] / 20, 0, 1) + (hurt ? 0.5 : 0.1);
    at(9, 1, jaw * 0.5, () => { poly([[-4, -1], [17, 0], [16, 4], [-2, 6]], '#59524a'); for (const x of [4, 9, 14]) poly([[x - 2, 0], [x, -4.6], [x + 2, 0]], '#f0e6d2', 0.7); });
    at(4, -4, -jaw * 0.25, () => {
      poly([[-7, -8], [5, -10], [23, -2], [23, 3], [4, 5], [-7, 6]], L.cloth);
      for (const x of [11, 16, 21]) poly([[x - 2, 3], [x, 8], [x + 2, 3]], '#f0e6d2', 0.7);
      poly([[-6, -7], [-9, -21], [2, -9]], L.dark);
      disc(8, -4, 2.8, hurt ? '#5b2a22' : '#ff5a4d', 0.9);
      if (!hurt) shine(8, -4, 8, '#ff7a5cbb');
    });
  });
  return { x: chest[0] + 32, y: chest[1] - 8 };
}

/**
 * 캐릭터 한 명을 (x, y)를 발밑으로 그린다. size: 키 100 이 차지할 길이, dir: 1 오른쪽·-1 왼쪽을 봄
 * big: 머리를 키우는 배율 (SD), blink: 눈 감음
 * tossed: 던지는 무기가 손을 떠났는지, hurt: 다친 표정, white: 번쩍임
 * 반환값: 무기 끝의 위치 (화면 좌표)
 */
export function drawFigure(ctx, character, { x, y, size, dir = 1, pose = POSES.idle, t = 0, tossed = false, hurt = false, white = false, big = 1, blink = false }) {
  const key = LOOKS[character] ? character : 'guard';
  const L = LOOKS[key];
  const k = (size / 100) * L.tall;
  pen = { ctx, white, blink };
  const breath = Math.sin(t / 420) * 0.7;
  const p = pose;
  ctx.save();
  ctx.translate(x + p.x * dir * (size / 100), y);
  ctx.scale(k * dir, k);
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(0, 1, L.beast ? 44 : (L.torso[0] + 26) / 1.6, 5, 0, 0, 7);
  ctx.fillStyle = 'rgba(0,0,0,.45)';
  ctx.fill();
  let tip;
  if (L.beast) tip = beast(L, p, t, hurt);
  else {
    const [w, , h] = L.torso;
    const hip = [0, -L.leg * (1 - 0.34 * p.crouch)];
    const spot = ([sx, sy]) => [hip[0] + sx * Math.cos(p.lean) - sy * Math.sin(p.lean), hip[1] + sx * Math.sin(p.lean) + sy * Math.cos(p.lean)];
    const front = spot([w * 0.2, -h + 2 + breath]);
    const back = spot([-w * 0.16, -h + 2 + breath]);
    const hand = [front[0] + p.hand[0], front[1] + p.hand[1]];
    const off = [front[0] + p.off[0], front[1] + p.off[1]];
    const boots = (bx) => { poly([[bx - 5, -7], [bx + 4, -7], [bx + 9, -2.5], [bx + 9, 0], [bx - 5, 0]].map(([a, b]) => [bx + (a - bx) * (L.limb / 7.5), b]), L.dark); };
    limb(back, off, L.arm, -1, L.limb * 0.92, L.dark, L.doll ? '#59524a' : L.dark);
    disc(off[0], off[1], L.limb * 0.56, L.doll ? PAL.brassLo : L.skin);
    limb([hip[0] - L.torso[1] * 0.2, hip[1]], [-p.step, -4], L.leg, -1, L.limb * 1.1, L.leg2, L.leg2);
    boots(-p.step);
    limb([hip[0] + L.torso[1] * 0.2, hip[1]], [p.step, -4], L.leg, -1, L.limb * 1.15, L.leg2, L.leg2);
    boots(p.step);
    at(hip[0], hip[1] + breath * 0.5, p.lean, () => { backpack(key, L, t); torso(key, L, t); });
    const neck = spot([L.bulk ? 5 : 1, -h - 4 + breath]);
    at(neck[0], neck[1], p.lean * 0.45 + p.head, () => { ctx.scale(big, big); head(key, L, t, hurt); });
    at(hand[0], hand[1], p.aim, () => WEAPONS[key]?.(t, tossed));
    limb(front, hand, L.arm, -1, L.limb, L.cloth, L.doll ? '#59524a' : L.cloth);
    if (L.bulk) {
      at(hand[0], hand[1], Math.atan2(p.hand[1], p.hand[0]), () => { box(-10, -9, 8, 18, PAL.brass, 1.3); box(-3, -11, 19, 22, '#8a8076'); for (const v of [-5, 0, 5]) box(11, v - 2, 6, 4, L.dark, 0.8); });
    } else disc(hand[0], hand[1], L.limb * 0.62, L.doll ? PAL.brassLo : key === 'mender' ? '#6b2f22' : L.skin);
    if (L.doll) disc(front[0], front[1], L.limb * 0.72, PAL.brass, 1.2);
    const reach = TIPS[key] ?? 10;
    tip = { x: hand[0] + Math.cos(p.aim) * reach, y: hand[1] + Math.sin(p.aim) * reach };
  }
  ctx.restore();
  return { x: x + (p.x * size) / 100 * dir + tip.x * k * dir, y: y + tip.y * k };
}
/** 가슴 높이 (화면 길이) */
export const chestOf = (character, size) => size * (character === 'hound' ? 0.38 : 0.58 * (LOOKS[character]?.tall ?? 1));
/** 서 있을 때 머리 가운데의 위치: 발에서 앞으로 x, 위로 y (화면 길이) */
export function headOf(character, size) {
  if (character === 'hound') return { x: size * 0.34, y: size * 0.5 };
  const L = LOOKS[character] ?? LOOKS.guard;
  return { x: size * (L.bulk ? 0.09 : 0.04), y: ((L.leg + L.torso[2] + (L.bulk ? 8 : 15)) * L.tall * size) / 100 };
}
