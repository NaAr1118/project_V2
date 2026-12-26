// 연출의 창구. 게임이 연출을 부르는 곳은 frame.js 와 main.js 뿐이고, 이 객체의 함수만 씁니다.
// 연출을 통째로 바꾸려면 같은 함수를 가진 객체를 만들어 여기서 내보내면 됩니다. 규칙·진행·전장·화면은 고치지 않아도 됩니다.
//
// 지금 연출의 흐름
//   state.events (규칙이 적은 사건) → scene.js 순서표 → player.js 재생 → cues.js 하나씩 보여줌
//     → pose.js 말의 움직임 · effects.js 전장 위 효과 · shake.js 흔들림 · closeup.js/figures.js 클로즈업 · cutin.js 이름 장면
// 연출만 고칠 때: 순서와 시간은 scene.js, 보여주는 모습은 cues.js 와 그 아래 파일

import { onField } from '../app/look.js';
import { markArt } from '../ui/index.js';
import { drawCloseup } from './closeup.js';
import { clearCutin, drawCutin } from './cutin.js';
import { drawDuet } from './duet.js';
import { drawCaption } from './field-caption.js';
import { resetMotions } from './field-figure.js';
import { drawPortrait } from './portrait.js';
import { clearEffects, drawEffects } from './effects.js';
import { sceneCast, closeSpot, playEvents, scenePlaying, spotlight, stepScene, stopScene } from './player.js';
import { poseToken, resetPoses } from './pose.js';
import { shakeOffset, stopShake } from './shake.js';
import { drawMark, drawUnit, pickTile, unitDepth } from './units.js';

markArt.draw = drawMark; // 패널과 행동 시기 표의 글자 대신 문양·얼굴

export const stage = {
  /** 방금 일어난 일(app.state.events)을 보여주기 시작한다. 다 보여주면 done 을 한 번 부름 */
  play: playEvents,
  /** 화면을 그리기 전에 부른다. dt: 지난 시간(ms) */
  step: stepScene,
  /** 새 게임을 시작할 때 */
  reset() {
    stopScene();
    clearEffects();
    resetMotions();
    resetPoses();
    stopShake();
    clearCutin();
  },
  /** 전장을 그릴 때 더할 것. 연출 중이 아니면 spot·zoomTo·pose 는 null */
  boardLook: () => ({
    spot: spotlight(), // 지금 행동하는 캐릭터 id 들
    zoomTo: closeSpot(), // 다가가서 보여줄 칸 { x, y, zoom }
    pose: scenePlaying() ? poseToken : null, // 말의 자세를 정하는 함수
    shake: shakeOffset(), // 흔들린 거리 { x, y }
    drawEffects, // 전장 위 효과
    drawUnit: (u, spot) => drawUnit(u, spot, sceneCast()), // 말 또는 서 있는 캐릭터
    depth: (u) => unitDepth(u, spotlight()),
    veil: onField() && sceneCast() ? 0.42 : 0,
  }),
  /** 누른 곳의 칸 */
  pick: pickTile,
  /** 전장 위, 패널 아래에 그리는 것. area: 패널에 가리지 않는 자리 */
  drawBehind: drawPortrait,
  /** 전장과 조작 화면 위에 그리는 것 */
  drawFront() {
    if (onField()) return drawCaption();
    drawCloseup();
    drawDuet();
    drawCutin();
  },
};
