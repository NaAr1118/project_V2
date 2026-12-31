// 캐릭터별 생김새: 옷, 무기, 등에 진 것, 머리. V1.5 에 더한 캐릭터는 wardrobe.js 에 있음

import { clamp, PAL } from '../ui/index.js';
import { at, box, cog, disc, drawEye, drawFace, drawLens, ink, limb, pen, poly, rod, shine } from './puppet.js';
import { pickWardrobe, WARDROBE } from './wardrobe.js';

// tall 키 배율, torso 몸통 [어깨 너비, 허리 너비, 길이], leg 다리 길이, limb 팔다리 굵기, arm 팔 길이, bulk 목이 앞으로 나온 거구
export const LOOKS = {
  ...pickWardrobe('look'),
  sweeper: { tall: 1, torso: [25, 18, 30], leg: 41, limb: 7.5, arm: 34, cloth: '#7d3b2c', dark: '#3a211c', trim: '#d8a552', skin: '#dba887', leg2: '#2d2730', hair: '#a64a2a' },
  disruptor: { tall: 0.8, torso: [19, 15, 25], leg: 38, limb: 6, arm: 31, cloth: '#7a4a9c', dark: '#3a2550', trim: '#ff8fd0', skin: '#e6b896', leg2: '#3d3144', hair: '#e0a040' },
  mender: { tall: 1.03, torso: [34, 29, 33], leg: 37, limb: 10, arm: 34, cloth: '#51684f', dark: '#2a362c', trim: '#c9964a', skin: '#c98f6c', leg2: '#37322c', hair: '#c9c6bd', glove: '#6b2f22' },
  watcher: { tall: 1.06, torso: [21, 14, 31], leg: 46, limb: 6, arm: 35, cloth: '#2f5f73', dark: '#17323f', trim: '#c99cff', skin: '#ecc9ae', leg2: '#20242e', hair: '#2a2338' },
  guard: { tall: 0.96, torso: [25, 17, 29], leg: 40, limb: 6, arm: 33, cloth: '#a8573f', dark: '#4e2a22', trim: '#e2b765', skin: '#c9964a', leg2: '#6b4a2b', doll: true },
  golem: { tall: 1.16, torso: [48, 40, 40], leg: 28, limb: 14, arm: 38, cloth: '#6b6258', dark: '#393029', trim: '#b9793a', skin: '#6b6258', leg2: '#4a4139', doll: true, bulk: true },
  sniper: { tall: 1.08, torso: [17, 11, 29], leg: 50, limb: 4.4, arm: 36, cloth: '#8a7a5e', dark: '#453b2d', trim: '#e2b765', skin: '#c9964a', leg2: '#6b4a2b', doll: true },
  hound: { tall: 1, cloth: '#8b5a3c', dark: '#46291d', trim: '#e2b765', beast: true },
};

/** 무기: 손이 (0, 0), 앞쪽이 +x */
export const WEAPONS = {
  ...pickWardrobe('weapon'),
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
/** 무기 끝의 위치 (무기 좌표) */
export const TIPS = { ...pickWardrobe('tip'), sweeper: 44, disruptor: 8, mender: 40, watcher: 46, guard: 57, golem: 12, sniper: 55 };

export function backpack(key, L, t) {
  const [w, , h] = L.torso;
  const own = WARDROBE[key]?.back;
  if (own) return own(L, t);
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

export function torso(key, L, t) {
  const [w, waist, h] = L.torso;
  if (WARDROBE[key]?.body) return WARDROBE[key].body(L, t);
  poly([[-w / 2, -h], [-w / 2 + 4, -h - 4], [w / 2 - 3, -h - 4], [w / 2, -h + 1], [waist / 2, 1], [-waist / 2, 1]], L.cloth);
  const own = WARDROBE[key]?.torso;
  if (own) return own(L, t);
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
export function head(key, L, t, hurt) {
  const own = WARDROBE[key]?.head;
  if (own) return own(L, t, hurt);
  const { ctx } = pen;
  const eye = (x, y) => drawEye(x, y, hurt);
  const face = () => drawFace(L);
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
    drawLens(1, -23.5, 4, '#ff9ad6');
    drawLens(8.4, -22.5, 3.6, '#ff9ad6');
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
    drawLens(7.4, -12.6, 5.6, '#c99cff');
    disc(12.4, -12.6, 3.6, PAL.brass, 1.1);
    disc(13.2, -12.6, 2.3, '#efe0ff', 0.6);
    if (!hurt) shine(13.5, -12.6, 7, '#d9b8ff99');
  } else if (L.bulk) {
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
export function beast(L, p, t, hurt) {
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
