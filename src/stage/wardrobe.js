// V1.5 에 더한 캐릭터의 생김새. 좌표는 costumes.js 와 같음 (몸통은 허리가, 머리는 목이, 무기는 손이 (0, 0), 앞쪽이 +x)
//   look: 체형과 색, weapon: 무기, tip: 무기 끝까지의 길이, back: 등에 진 것, torso: 옷 위의 장식 (body 는 몸통 전체), head: 머리

import { PAL } from '../ui/index.js';
import { at, box, cog, disc, drawEye, drawFace, drawLens, ink, pen, poly, rod, shine } from './puppet.js';

const belt = (L) => box(-L.torso[1] / 2 - 1, -5, L.torso[1] + 3, 4.6, L.dark, 1.2);
/** 이어진 사슬 */
function chain(from, to, n, color = '#a9acb0') {
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    disc(from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k + Math.sin(Math.PI * k) * 5, 2.3, i % 2 ? color : '#6f767c', 0.9);
  }
}
/** 등에 꽂힌 태엽 */
const windKey = (x, y, t) => at(x, y, 0, () => {
  rod([0, 0], [-9, 0], 3, 3, PAL.brassLo);
  const s = Math.cos(t / 260);
  for (const side of [-1, 1]) { pen.ctx.beginPath(); pen.ctx.ellipse(-12, side * 5 * s, 3.4, Math.abs(5 * s) + 0.6, 0, 0, 7); ink(PAL.brass, 1.2); }
});

export const WARDROBE = {
  // 저격수: 긴 외투, 납작모자, 긴 총
  gunner: {
    look: { tall: 1.05, torso: [21, 15, 30], leg: 45, limb: 6, arm: 35, cloth: '#4a5e46', dark: '#263126', trim: '#c94f3d', skin: '#b98a68', leg2: '#2c2a28', hair: '#d8d5cf' },
    tip: 62,
    weapon() {
      poly([[-19, -2], [0, -4], [0, 4], [-19, 9]], '#5b3a25');
      rod([-1, 0], [61, 0], 4.6, 3, '#4d5157');
      rod([5, -8], [23, -8], 5, 6.6, PAL.brass);
      disc(24, -8, 2.6, '#a8f0ff', 0.8);
      cog(4, 5, 4.6, 8, 0.2, PAL.brassHi, 1);
      box(30, -3.6, 4, 7.2, PAL.brass, 1);
    },
    back() { rod([-13, -30], [-17, -2], 7, 8, '#5b3a25'); for (const y of [-26, -18, -10]) box(-20, y, 8, 3, PAL.brass, 0.8); },
    torso(L, t) {
      poly([[-9, -3], [10, -3], [13, 36], [4, 30], [-3, 38], [-17, 35 + Math.sin(t / 290) * 2]], L.cloth);
      rod([3, -28], [2, 18], 1.6, 1.6, L.dark);
      belt(L);
      const f = Math.sin(t / 210) * 3;
      poly([[-3, -34], [-14, -31 + f * 0.4], [-25, -26 + f], [-20, -21 + f], [-10, -27]], L.trim);
      rod([-7, -32], [7, -32], 7, 7, L.trim);
    },
    head(L, t, hurt) {
      drawFace(L);
      poly([[-9, -20], [-3, -21], [-4, -12], [-7, -6], [-10, -9]], L.hair);
      drawEye(5.8, -11.5, hurt);
      rod([3.4, -14.6], [8.4, -15], 1.4, 1.2, L.hair);
      poly([[-11, -18], [-10, -25], [0, -28], [9, -25], [11, -19]], L.dark);
      poly([[7, -20], [17, -18.6], [16, -16.8], [6, -17.4]], L.dark);
      drawLens(-1, -22, 3.6, '#ffe9a8');
    },
  },
  // 사슬꾼: 민소매, 두건, 등에 진 감개
  chainer: {
    look: { tall: 1.06, torso: [30, 20, 32], leg: 42, limb: 8.6, arm: 36, cloth: '#b5803a', dark: '#4b3018', trim: '#5fc7b3', skin: '#8f5f43', leg2: '#33405a', hair: '#1f1a1c', glove: '#4b3018' },
    tip: 40,
    weapon(t) {
      chain([2, 0], [28, 2 + Math.sin(t / 240) * 2], 7);
      pen.ctx.beginPath();
      pen.ctx.arc(34, 0, 8, -2.2, 1.9);
      pen.ctx.strokeStyle = PAL.ink; pen.ctx.lineWidth = 6.4; pen.ctx.stroke();
      pen.ctx.strokeStyle = pen.white ? '#fff6e4' : '#c9ccd1'; pen.ctx.lineWidth = 3.6; pen.ctx.stroke();
      disc(28, 1, 3, PAL.brass, 1);
    },
    back(L, t) {
      cog(-17, -18, 15, 12, t / 1600, '#6b4a2b');
      disc(-17, -18, 10, '#8d8f93');
      for (const r of [7.5, 5]) disc(-17, -18, r, r > 6 ? '#6f767c' : '#a9acb0', 0.8);
      disc(-17, -18, 2.6, PAL.brass, 0.8);
    },
    torso(L) {
      poly([[-6, -36], [6, -36], [9, -26], [-2, -25]], L.skin, 1);
      rod([-13, -32], [9, -3], 5, 5, L.dark);
      belt(L);
      disc(6, -2.6, 3.8, PAL.brassHi, 1);
      chain([-8, -2], [4, 7], 4);
    },
    head(L, t, hurt) {
      const f = Math.sin(t / 230) * 2;
      poly([[-9, -14], [-15, -8 + f], [-17, 8 + f], [-12, 14 + f], [-9, 4], [-6, -8]], L.hair);
      drawFace(L);
      drawEye(5.8, -11.4, hurt);
      rod([3, -15], [8.6, -14.2], 1.8, 1.4, L.hair);
      poly([[-10, -13], [-10, -21], [-3, -25], [6, -24], [10, -17], [0, -16]], L.trim);
      poly([[-9, -17], [-18, -14 + f], [-16, -20 + f]], L.trim);
      disc(-7, -8, 2.2, PAL.brassHi, 0.8);
    },
  },
  // 정비반장: 넓은 체격, 올려 쓴 용접면, 문짝 방패
  warden: {
    look: { tall: 1.02, torso: [35, 31, 33], leg: 36, limb: 10, arm: 33, cloth: '#56688c', dark: '#29324a', trim: '#ffb35c', skin: '#e0ab8a', leg2: '#333846', hair: '#c4552e', glove: '#8a5a34' },
    tip: 13,
    weapon() {
      poly([[1, -25], [7, -29], [13, -25], [15, 0], [13, 26], [7, 30], [1, 26]], '#8b5c36');
      poly([[4, -21], [11, -21], [12, 0], [11, 22], [4, 22]], '#a9713f', 1);
      disc(8, -9, 5.4, PAL.brass, 1.2);
      disc(8, -9, 3.4, '#ffb34d', 0.8);
      for (const y of [-24, 6, 16, 24]) disc(7, y, 1.5, PAL.brassHi, 0.6);
    },
    back() { rod([-20, -27], [-20, 0], 13, 13, '#7c868c'); for (const y of [-22, -8]) box(-27, y, 14, 3, PAL.brass, 0.9); disc(-20, -33, 3.4, '#c9382d', 1); },
    torso(L) {
      poly([[-2, -29], [15, -29], [18, 13], [3, 21], [-8, 14]], '#7d5a38');
      for (const y of [-20, -10]) rod([2, y], [13, y], 2.4, 2.4, PAL.brass);
      belt(L);
      box(8, -4, 7, 8, L.trim, 1);
    },
    head(L, t, hurt) {
      disc(-10, -19, 6, L.hair);
      drawFace(L);
      poly([[-9, -20], [5, -22], [8, -16], [0, -16.6], [-5, -8], [-9.6, -9]], L.hair);
      drawEye(5.8, -11.2, hurt);
      if (!hurt) { pen.ctx.beginPath(); pen.ctx.arc(6.6, -7.4, 2.2, 0.2, 2.3); pen.ctx.strokeStyle = PAL.ink; pen.ctx.lineWidth = 1.1; pen.ctx.stroke(); }
      rod([-9, -20], [8, -21], 3, 3, L.dark);
      poly([[2, -22], [14, -24], [17, -36], [5, -38], [-1, -31]], '#6b7178');
      box(7, -34, 7.6, 4, '#ffb35c', 1);
    },
  },
  // 은둔 기술자: 두건과 외눈 렌즈, 등에 멘 지뢰
  trapper: {
    look: { tall: 0.92, torso: [22, 18, 27], leg: 38, limb: 6.2, arm: 32, cloth: '#6d5a3a', dark: '#322a1d', trim: '#a5d65f', skin: '#cfa27e', leg2: '#3a3a30', hair: '#6d5a3a' },
    tip: 20,
    weapon() {
      box(-8, -4, 20, 7, '#4a2c1c');
      pen.ctx.beginPath();
      pen.ctx.arc(4, -1, 13, -1.25, 1.25);
      pen.ctx.strokeStyle = PAL.ink; pen.ctx.lineWidth = 4.4; pen.ctx.stroke();
      pen.ctx.strokeStyle = pen.white ? '#fff6e4' : PAL.brass; pen.ctx.lineWidth = 2.4; pen.ctx.stroke();
      rod([-4, -1], [21, -1], 1.8, 1.8, '#c9ccd1');
    },
    back(L, t) {
      box(-23, -27, 15, 25, '#4a2c1c');
      for (const [y, d] of [[-23, 1], [-13, -1], [-4, 1]]) { cog(-20, y, 6.6, 9, (t / 1500) * d, '#8d8f93', 1); disc(-20, y, 2.2, L.trim, 0.7); }
    },
    torso(L, t) {
      poly([[-10, -4], [10, -4], [14, 14], [4, 11], [-3, 16], [-14, 13 + Math.sin(t / 270) * 1.5]], L.cloth);
      rod([-9, -26], [8, -5], 4, 4, L.dark);
      belt(L);
      for (const x of [-6, 5]) cog(x, -1.5, 3.8, 8, 0, PAL.brassLo, 0.9);
    },
    head(L, t, hurt) {
      drawFace(L);
      poly([[-11, 2], [-14, -12], [-9, -25], [3, -28], [11, -22], [7, -19], [0, -20], [-3, -11], [-2, 1]], L.cloth);
      poly([[-2, -7], [9, -8], [9, -2], [1, 1]], L.dark);
      drawLens(6, -13, 5.4, hurt ? '#5a6b38' : L.trim);
      if (!hurt) shine(7, -13, 8, '#c9ff7a88');
    },
  },

  // ---------- 적 ----------

  // 박격포: 낮은 몸에 큰 포신
  mortar: {
    look: { tall: 0.98, torso: [33, 28, 26], leg: 26, limb: 8.4, arm: 27, cloth: '#7b7f57', dark: '#393b28', trim: '#e2b765', skin: '#c9964a', leg2: '#4a4139', doll: true },
    tip: 10,
    weapon() { disc(8, 0, 8.4, '#2b2622'); rod([8, -8], [10, -12], 3, 2.4, PAL.brass); shine(11, -13, 7, '#ffb34daa'); },
    back(L, t) {
      rod([-8, -10], [12, -56], 19, 23, '#55504a');
      for (const [x, y] of [[-3, -22], [8, -47]]) at(x, y, 0.41, () => box(-12.5, -2, 25, 4.6, PAL.brass, 1));
      at(12, -56, 0.41, () => { pen.ctx.beginPath(); pen.ctx.ellipse(0, 0, 9, 3.4, 0, 0, 7); ink('#15100c', 1); });
      const k = (t / 1300) % 1;
      disc(15 + 8 * k, -64 - 18 * k, 3 + 6 * k, `rgba(226,218,204,${(0.45 * (1 - k)).toFixed(2)})`, 0);
    },
    torso(L, t) { cog(7, -13, 8.6, 10, t / 700, PAL.brass); disc(7, -13, 3, L.dark, 0.8); belt(L); },
    head(L, t, hurt) {
      poly([[-9, 1], [-10, -10], [-2, -15], [8, -13], [11, -5], [9, 1]], L.cloth);
      box(1, -10, 12, 4, PAL.ink, 0);
      if (!hurt) shine(9, -8, 7, '#ffd76bff');
    },
  },
  // 정비병: 전구 머리와 기름통
  tinker: {
    look: { tall: 0.84, torso: [22, 18, 27], leg: 40, limb: 5, arm: 36, cloth: '#4f8a83', dark: '#24413e', trim: '#8dffb8', skin: '#c9964a', leg2: '#6b4a2b', doll: true },
    tip: 26,
    weapon(t) {
      rod([-6, 0], [14, 0], 5, 5, '#59524a');
      const g = 3 + 2 * Math.sin(t / 220);
      for (const d of [-1, 1]) poly([[13, d * 1], [19, d * (4 + g)], [28, d * g], [22, d * (g * 0.4)]], '#c9ccd1', 1.2);
      disc(13, 0, 3.4, PAL.brass, 1);
    },
    back(L, t) { rod([-15, -23], [-15, -3], 13, 13, '#3f6e58'); rod([-15, -29], [-8, -36], 3, 3, PAL.brass); disc(-15, -13, 3.4, L.trim, 0.8); windKey(-20, -14, t); },
    torso(L, t) { cog(4, -14, 7, 9, t / 600, PAL.brass); poly([[1, -19], [6, -19], [6, -16], [9, -16], [9, -11], [6, -11], [6, -8], [1, -8], [1, -11], [-2, -11], [-2, -16], [1, -16]], L.trim, 0.8); belt(L); },
    head(L, t, hurt) {
      rod([0, 3], [0, -4], 5, 5, '#59524a');
      box(-7, -8, 14, 5, PAL.brass, 1.2);
      disc(1, -17, 10.5, hurt ? '#6b6250' : '#ffe9a8');
      if (!hurt) shine(1, -17, 19, '#ffe58a77');
      for (const x of [-1, 6]) disc(x, -16, 1.8, PAL.ink, 0);
      rod([-3, -24], [4, -24], 2, 2, '#fff');
    },
  },
  // 폭탄: 몸통이 통째로 폭탄
  bomber: {
    look: { tall: 0.82, torso: [32, 30, 32], leg: 24, limb: 5, arm: 22, cloth: '#3a3638', dark: '#1d1a1c', trim: '#ff7a3c', skin: '#c9964a', leg2: '#6b4a2b', doll: true },
    tip: 8,
    weapon() {},
    back(L, t) { windKey(-20, -14, t); },
    body(L, t) {
      disc(1, -17, 23, L.cloth);
      disc(-6, -25, 5.5, '#6e686b', 0);
      disc(7, -14, 10, PAL.brass, 1.2);
      disc(7, -14, 7.6, '#f0e6d2', 0.8);
      const a = t / 400;
      rod([7, -14], [7 + Math.cos(a) * 5.6, -14 + Math.sin(a) * 5.6], 1.6, 1, '#c9382d');
    },
    head(L, t, hurt) {
      box(-5, -5, 11, 7, PAL.brassLo, 1.2);
      for (const x of [-1, 5]) disc(x, -1.5, 1.5, hurt ? '#5b2a22' : '#ffd76b', 0.6);
      rod([0, -5], [-3, -14], 2.4, 2, '#d9c7a5');
      rod([-3, -14], [4, -20], 2, 1.6, '#d9c7a5');
      shine(4, -21, 9 + 3 * Math.sin(t / 50), '#ffb34dee');
      disc(4, -21, 2, '#fff4dc', 0);
    },
  },
  // 수문장: 시계 가슴, 시계탑 투구, 시곗바늘 대검
  warlord: {
    look: { tall: 1.3, torso: [46, 30, 42], leg: 36, limb: 11, arm: 40, cloth: '#5a3f52', dark: '#2b1d28', trim: '#ffcf6b', skin: '#b9793a', leg2: '#45333f', doll: true },
    tip: 66,
    weapon() {
      rod([-18, 0], [10, 0], 5, 5, '#4a2c1c');
      disc(-19, 0, 4.6, PAL.brass, 1.2);
      box(8, -9, 5, 18, PAL.brass, 1.3);
      poly([[13, -4], [40, -6], [48, -11], [68, 0], [48, 11], [40, 6], [13, 4]], '#2f3138');
      poly([[17, -1.4], [44, -2], [60, 0], [44, 2], [17, 1.4]], PAL.brassHi, 0.8);
    },
    back(L, t) {
      for (const [x, y] of [[-24, -54], [-13, -60]]) { rod([x + 3, -34], [x, y], 7, 8.6, '#4c443e'); const k = (t / 1000 + x / 7 + 9) % 1; disc(x - 12 * k, y - 4 - 20 * k, 3 + 7 * k, `rgba(226,218,204,${(0.45 * (1 - k)).toFixed(2)})`, 0); }
      const f = Math.sin(t / 340) * 3;
      poly([[-20, -44], [4, -44], [-6, 26], [-22, 34 + f], [-38, 28 + f]], '#7a2c33');
    },
    torso(L, t) {
      disc(5, -22, 15.5, PAL.brass);
      disc(5, -22, 12.6, '#f0e6d2', 1);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; disc(5 + Math.cos(a) * 10.4, -22 + Math.sin(a) * 10.4, i % 3 ? 0.7 : 1.3, PAL.ink, 0); }
      for (const [len, speed, w] of [[6, 5200, 2.2], [9, 900, 1.5]]) { const a = t / speed; rod([5, -22], [5 + Math.cos(a) * len, -22 + Math.sin(a) * len], w, w * 0.6, PAL.ink); }
      for (const x of [-17, 19]) disc(x, -38, 8.4, L.dark, 1.5);
      for (const x of [-17, 19]) disc(x, -38, 4, L.trim, 1);
      belt(L);
    },
    head(L, t, hurt) {
      rod([0, 3], [0, -4], 7, 7, '#59524a');
      poly([[-10, -2], [-11, -20], [11, -20], [12, -8], [8, -2]], '#6d5a4c');
      box(1, -14, 11, 4, PAL.ink, 0);
      if (!hurt) shine(8, -12, 9, '#ff7a5cee');
      poly([[-14, -20], [14, -20], [9, -31], [-9, -31]], L.cloth);
      poly([[-6, -31], [0, -47], [6, -31]], L.trim);
      for (const x of [-11, 11]) poly([[x - 2.6, -20], [x, -31], [x + 2.6, -20]], L.trim, 1.1);
    },
  },
};

/** 캐릭터마다 그 부분만 모은 것 */
export const pickWardrobe = (part) => Object.fromEntries(Object.entries(WARDROBE).map(([id, w]) => [id, w[part]]));
