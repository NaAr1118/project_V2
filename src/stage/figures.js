// 캐릭터 전신 그림 (클로즈업용). 그림 파일 없이 관절 인형처럼 그리고, 자세(pose) 사이를 이어 움직입니다.
// 부품은 puppet.js, 캐릭터별 생김새는 costumes.js 와 wardrobe.js.
// 원화가 생기면 drawFigure 안에서 그 캐릭터만 그림으로 바꾸면 됩니다. 자세의 이름과 시간은 closeup.js 가 정함.
//
// 좌표: 발밑이 (0, 0), 위가 -, 키는 약 100. 늘 오른쪽을 보고 그린 뒤 dir 로 뒤집음

import { mixNum, PAL } from '../ui/index.js';
import { backpack, beast, head, LOOKS, TIPS, torso, WEAPONS } from './costumes.js';
import { drawColossus, isColossus, partSpot } from './colossus.js';
import { at, box, disc, limb, poly, usePen } from './puppet.js';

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
  if (['heal', 'watch', 'haste', 'cover', 'swap'].includes(style)) return 'raise';
  if (character === 'bossTorso' || (character === 'bossLegs' && style === 'punch')) return 'raise';
  if (character === 'bossRight') return 'swing';
  if (character === 'bossLeft') return 'shell';
  if (style === 'push') return ['disruptor', 'mender'].includes(character) ? 'swing' : 'thrust';
  if (style === 'blast') return character === 'sweeper' ? 'shell' : 'raise';
  if (style === 'delay' || style === 'mine') return 'spark';
  if (style === 'pull') return 'thrust';
  return STRIKES[style] ? style : 'punch';
}
const blend = (a, b, t) => Object.fromEntries(Object.keys(a).map((k) => [k, Array.isArray(a[k]) ? a[k].map((v, i) => mixNum(v, b[k][i], t)) : mixNum(a[k], b[k], t)]));
/** 평소 → 준비(wind 0~1) → 때림(hit 0~1) → 평소로(rest 0~1) */
export function actPose(name, wind, hit, rest) {
  const [ready, blow] = STRIKES[name];
  return blend(blend(blend(POSES.idle, ready, wind), blow, hit), POSES.idle, rest);
}
export const hurtPose = (amount, dead) => blend(POSES.idle, dead ? POSES.down : POSES.hurt, amount);

/**
 * 캐릭터 한 명을 (x, y)를 발밑으로 그린다. size: 키 100 이 차지할 길이, dir: 1 오른쪽·-1 왼쪽을 봄
 * big: 머리를 키우는 배율 (SD), blink: 눈 감음
 * tossed: 던지는 무기가 손을 떠났는지, hurt: 다친 표정, white: 번쩍임
 * 반환값: 무기 끝의 위치 (화면 좌표)
 */
export function drawFigure(ctx, character, { x, y, size, dir = 1, pose = POSES.idle, t = 0, tossed = false, hurt = false, white = false, big = 1, blink = false, lit }) {
  if (isColossus(character)) return drawColossus(ctx, character, { x, y, size, dir, pose, t, white, lit });
  const key = LOOKS[character] ? character : 'guard';
  const L = LOOKS[key];
  const k = (size / 100) * L.tall;
  usePen({ ctx, white, blink });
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
    } else disc(hand[0], hand[1], L.limb * 0.62, L.doll ? PAL.brassLo : L.glove ?? L.skin);
    if (L.doll) disc(front[0], front[1], L.limb * 0.72, PAL.brass, 1.2);
    const reach = TIPS[key] ?? 10;
    tip = { x: hand[0] + Math.cos(p.aim) * reach, y: hand[1] + Math.sin(p.aim) * reach };
  }
  ctx.restore();
  return { x: x + (p.x * size) / 100 * dir + tip.x * k * dir, y: y + tip.y * k };
}
/** 가슴 높이 (화면 길이) */
export const chestOf = (character, size) => (isColossus(character) ? size * 0.72 : size * (character === 'hound' ? 0.38 : 0.58 * (LOOKS[character]?.tall ?? 1)));
/** 맞는 곳: 발에서 앞으로 x, 위로 y (화면 길이). 보스는 부위마다 다름 */
export const hitSpotOf = (character, size) => (isColossus(character) ? partSpot(character, size) : { x: 0, y: chestOf(character, size) });
/** 서 있을 때 머리 가운데의 위치: 발에서 앞으로 x, 위로 y (화면 길이) */
export function headOf(character, size) {
  if (character === 'hound') return { x: size * 0.34, y: size * 0.5 };
  const L = LOOKS[character] ?? LOOKS.guard;
  return { x: size * (L.bulk ? 0.09 : 0.04), y: ((L.leg + L.torso[2] + (L.bulk ? 8 : 15)) * L.tall * size) / 100 };
}
