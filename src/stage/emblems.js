// 캐릭터별 문양 (워 게임형). 가운데가 (0, 0), 크기가 ±1 인 좌표로 그림. 새 캐릭터는 여기에 문양을 더하면 됩니다.

import { gearPath } from '../ui/index.js';

const dotAt = (c, x, y, r) => { c.moveTo(x + r, y); c.arc(x, y, r, 0, Math.PI * 2); };
const lines = (c, w, ...paths) => {
  c.lineWidth = w;
  c.beginPath();
  for (const [[x, y], ...rest] of paths) { c.moveTo(x, y); for (const [a, b] of rest) c.lineTo(a, b); }
  c.stroke();
};
const shape = (c, ...pts) => { c.beginPath(); for (const [x, y] of pts) c.lineTo(x, y); c.closePath(); c.fill(); };

const letter = (c, text) => { c.font = '800 1.7px "Noto Sans KR", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 0, 0.08); };

/** hole: 뚫린 곳을 채울 바탕색 */
const EMBLEMS = {
  // 산탄포와 불꽃
  sweeper(c) {
    shape(c, [-0.95, -0.2], [-0.05, -0.24], [0.2, -0.5], [0.2, 0.5], [-0.05, 0.24], [-0.95, 0.2]);
    lines(c, 0.17, [[0.42, 0], [0.95, 0]], [[0.38, -0.3], [0.8, -0.62]], [[0.38, 0.3], [0.8, 0.62]]);
  },
  // 터지는 폭죽
  disruptor(c, hole) {
    c.beginPath();
    for (let i = 0; i < 16; i++) { const r = i % 2 ? 0.36 : i % 4 ? 0.62 : 0.98; const a = (i / 16) * Math.PI * 2; c.lineTo(Math.sin(a) * r, -Math.cos(a) * r); }
    c.closePath();
    c.fill();
    c.fillStyle = hole;
    c.beginPath(); dotAt(c, 0, 0, 0.17); c.fill();
  },
  // 렌치
  mender(c) {
    c.rotate(Math.PI / 4);
    lines(c, 0.32, [[0, -0.3], [0, 0.85]]);
    shape(c, [-0.5, -0.95], [-0.2, -0.95], [-0.2, -0.6], [0.2, -0.6], [0.2, -0.95], [0.5, -0.95], [0.5, -0.4], [0.2, -0.12], [-0.2, -0.12], [-0.5, -0.4]);
  },
  // 지켜보는 눈
  watcher(c, hole) {
    c.beginPath();
    c.moveTo(-1, 0.05); c.quadraticCurveTo(0, -0.95, 1, 0.05); c.quadraticCurveTo(0, 1, -1, 0.05);
    c.fill();
    c.fillStyle = hole;
    c.beginPath(); dotAt(c, 0, 0.03, 0.4); c.fill();
    c.fillStyle = c.strokeStyle;
    c.beginPath(); dotAt(c, 0, 0.03, 0.2); c.fill();
    lines(c, 0.13, [[0, -0.68], [0, -0.98]], [[-0.45, -0.55], [-0.62, -0.82]], [[0.45, -0.55], [0.62, -0.82]]);
  },
  // 방패와 톱니
  guard(c, hole) {
    c.beginPath();
    c.moveTo(0, -0.95); c.lineTo(0.8, -0.65); c.lineTo(0.72, 0.15); c.quadraticCurveTo(0.5, 0.7, 0, 0.98); c.quadraticCurveTo(-0.5, 0.7, -0.72, 0.15); c.lineTo(-0.8, -0.65);
    c.closePath(); c.fill();
    c.fillStyle = hole;
    gearPath(c, 0, -0.08, 0.44, 8, 0, 0.28); c.fill();
  },
  // 화로와 굴뚝
  golem(c, hole) {
    shape(c, [-0.85, -0.3], [0.85, -0.3], [0.7, 0.9], [-0.7, 0.9]);
    c.fillRect(-0.68, -0.95, 0.34, 0.55); c.fillRect(0.34, -0.95, 0.34, 0.55);
    c.fillStyle = hole;
    c.beginPath(); dotAt(c, 0, 0.3, 0.4); c.fill();
    lines(c, 0.13, [[-0.2, -0.06], [-0.2, 0.66]], [[0, -0.1], [0, 0.7]], [[0.2, -0.06], [0.2, 0.66]]);
  },
  // 조준선
  sniper(c) {
    c.lineWidth = 0.18;
    c.beginPath(); dotAt(c, 0, 0, 0.62); c.stroke();
    lines(c, 0.18, [[0, -0.98], [0, -0.3]], [[0, 0.98], [0, 0.3]], [[-0.98, 0], [-0.3, 0]], [[0.98, 0], [0.3, 0]]);
    c.beginPath(); dotAt(c, 0, 0, 0.12); c.fill();
  },
  // 긴 총과 탄환
  gunner(c) {
    c.rotate(-Math.PI / 5);
    lines(c, 0.2, [[-0.55, 0.12], [1, 0.12]]);
    lines(c, 0.16, [[-0.2, -0.24], [0.35, -0.24]]);
    shape(c, [-1, 0.1], [-0.4, 0], [-0.4, 0.3], [-0.95, 0.62]);
    lines(c, 0.13, [[0.05, -0.2], [0.05, 0.1]]);
  },
  // 갈고리
  chainer(c) {
    c.lineWidth = 0.24;
    c.beginPath(); c.arc(0, 0.3, 0.5, -0.1, Math.PI * 1.02); c.stroke();
    lines(c, 0.24, [[0.5, 0.25], [0.12, -0.35]]);
    shape(c, [-0.78, 0.36], [-0.5, -0.16], [-0.24, 0.36]);
    c.lineWidth = 0.17;
    c.beginPath(); dotAt(c, 0, -0.68, 0.24); c.stroke();
  },
  // 방패와 십자
  warden(c, hole) {
    c.beginPath();
    c.moveTo(-0.75, -0.8); c.lineTo(0.75, -0.8); c.lineTo(0.75, 0.2); c.quadraticCurveTo(0.6, 0.75, 0, 0.98); c.quadraticCurveTo(-0.6, 0.75, -0.75, 0.2);
    c.closePath(); c.fill();
    c.fillStyle = hole;
    c.fillRect(-0.15, -0.52, 0.3, 1); c.fillRect(-0.48, -0.19, 0.96, 0.3);
  },
  // 이빨 달린 덫
  trapper(c, hole) {
    gearPath(c, 0, 0, 0.95, 10, 0, 0.3); c.fill();
    c.fillStyle = hole;
    c.beginPath(); dotAt(c, 0, 0, 0.46); c.fill();
    c.fillStyle = c.strokeStyle;
    c.beginPath(); dotAt(c, 0, 0, 0.22); c.fill();
  },
  // 박격포와 포탄
  mortar(c) {
    c.save(); c.rotate(0.6); c.fillRect(-0.26, -0.5, 0.52, 1.15); c.fillRect(-0.36, -0.62, 0.72, 0.22); c.restore();
    lines(c, 0.17, [[-0.85, 0.85], [0.6, 0.85]], [[0.1, 0.3], [0.5, 0.85]]);
    c.beginPath(); dotAt(c, 0.72, -0.75, 0.2); c.fill();
  },
  // 십자 모양 부품
  tinker(c) {
    c.fillRect(-0.26, -0.9, 0.52, 1.8); c.fillRect(-0.9, -0.26, 1.8, 0.52);
  },
  // 불붙은 폭탄
  bomber(c) {
    c.beginPath(); dotAt(c, -0.12, 0.25, 0.68); c.fill();
    lines(c, 0.16, [[0.3, -0.3], [0.52, -0.6]]);
    lines(c, 0.12, [[0.62, -0.92], [0.62, -0.8]], [[0.95, -0.62], [0.82, -0.62]], [[0.9, -0.9], [0.78, -0.78]]);
  },
  // 왕관을 쓴 시계
  warlord(c, hole) {
    shape(c, [-0.7, -0.28], [-0.85, -0.95], [-0.35, -0.62], [0, -1], [0.35, -0.62], [0.85, -0.95], [0.7, -0.28]);
    c.beginPath(); dotAt(c, 0, 0.3, 0.68); c.fill();
    c.strokeStyle = hole;
    lines(c, 0.14, [[0, -0.12], [0, 0.32], [0.3, 0.5]]);
  },
  // 보스의 부위: 그림 없이 글자 (그레이박스)
  bossRight(c) { letter(c, '오'); },
  bossLeft(c) { letter(c, '왼'); },
  bossLegs(c) { letter(c, '다'); },
  bossTorso(c) { letter(c, '몸'); },
  // 발톱 자국이 난 발바닥
  hound(c) {
    c.beginPath();
    c.ellipse(0, 0.42, 0.52, 0.42, 0, 0, Math.PI * 2);
    c.fill();
    for (const [x, y, a] of [[-0.68, -0.12, -0.4], [-0.25, -0.5, -0.12], [0.25, -0.5, 0.12], [0.68, -0.12, 0.4]]) {
      c.beginPath(); c.ellipse(x, y, 0.19, 0.29, a, 0, Math.PI * 2); c.fill();
      shape(c, [x - 0.08, y - 0.28], [x + a * 0.3, y - 0.52], [x + 0.08, y - 0.28]);
    }
  },
};

/** 문양을 (x, y)에 그린다. r: 반지름 */
export function drawEmblem(ctx, character, x, y, r, color, hole) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r, r);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.fillStyle = ctx.strokeStyle = color;
  (EMBLEMS[character] ?? EMBLEMS.guard)(ctx, hole);
  ctx.restore();
}
