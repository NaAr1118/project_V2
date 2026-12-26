// 한 프레임 그리기: 무엇을 어떤 순서로 그리는지. 나중에 그린 것이 위에 있고 먼저 눌립니다.

import { tapTile } from './app/commands.js';
import { app } from './app/store.js';
import { drawBoard } from './board/board.js';
import { resetView, tileAt, updateView } from './board/camera.js';
import { resetTokens, updateTokens } from './board/tokens.js';
import { drawAlert } from './screens/alert.js';
import { drawBackdrop } from './screens/backdrop.js';
import { boardFrame } from './screens/board-frame.js';
import { drawBottomSlot, drawHud } from './screens/hud.js';
import { drawMenu, drawResult } from './screens/menu.js';
import { drawBanner, drawLog } from './screens/notices.js';
import { drawSettings } from './screens/settings-screen.js';
import { drawTimeline } from './screens/timeline.js';
import { drawUnitPanels } from './screens/unit-panel.js';
import { stage } from './stage/index.js';
import { hit, ui } from './ui/index.js';

/** 새 게임을 시작할 때 화면 쪽에 남은 것을 비운다 */
export function resetFrame() {
  resetView();
  resetTokens();
  stage.reset();
}

/**
 * mode: 배치 (screens/layout.js), dt: 지난 시간(ms)
 * held: 시점을 부드럽게 움직이지 않고 바로 맞춤, pointing: 마우스가 전장의 칸을 가리키는 중
 */
export function drawFrame(mode, dt, { held = false, pointing = false } = {}) {
  Object.assign(ui, { now: performance.now(), hits: [], clip: null, locked: false, animating: false });
  ui.ctx.setTransform(ui.dpr * ui.s, 0, 0, ui.dpr * ui.s, 0, 0);
  if (app.menu || !app.state) drawMenu(mode);
  else drawGame(mode, dt, held, pointing);
  drawSettings(mode);
  drawBanner();
}

function drawGame(mode, dt, held, pointing) {
  drawBackdrop();
  stage.step(dt);
  const look = stage.boardLook();
  const { rect, focus, area } = boardFrame(mode);
  updateView(rect, focus, mode === 'tall', held, dt, look.zoomTo);
  updateTokens(dt, look.pose);
  hit('board', 0, 0, ui.W, ui.H, { pan: true, cursor: 'grab', onTap: (p) => tapTile(stage.pick(p)) });
  drawBoard(pointing ? tileAt(ui.pointer) : null, look);
  stage.drawBehind(area);
  drawHud(mode);
  drawBottomSlot(mode);
  drawAlert(mode);
  drawLog(mode);
  drawUnitPanels(mode);
  drawTimeline(mode);
  stage.drawFront();
  drawResult(mode);
}
