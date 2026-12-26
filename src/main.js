// 시작점: 캔버스 크기 맞추기, 화면 갱신, 각 부분 이어 주기.
// 화면 요소는 모두 캔버스에 그리므로 HTML 에는 <canvas> 하나만 있습니다.
//
// 폴더 (아래로 갈수록 위의 것을 씀)
//   data/     밸런스·콘텐츠            src/rules/  규칙 (화면을 모름)      src/ui/      그리기 부품 (게임을 모름)
//   src/app/  진행·명령·설정·글        src/board/  전장 그리기             src/screens/ HUD·패널·메뉴·설정 화면
//   src/stage/ 전투 연출 (통째로 바꿀 수 있음: stage/index.js)
//   src/frame.js 그리는 순서           src/input.js 입력

import { GAME_DATA } from '../data/index.js';
import { restoreGame, startGame } from './app/flow.js';
import { loadFx } from './app/fx.js';
import { setLook } from './app/look.js';
import { applyOverrides, loadOverrides } from './app/settings.js';
import { app } from './app/store.js';
import { openMenu } from './app/windows.js';
import { tilePoint } from './board/camera.js';
import { drawFrame, resetFrame } from './frame.js';
import { listen, panning, pointingBoard, updateHover } from './input.js';
import { pickLayout } from './screens/layout.js';
import { stage } from './stage/index.js';
import { clamp, forgetTextSizes, resetScroll, ui } from './ui/index.js';

const canvas = document.getElementById('game');
const MAX_PIXELS = 16e6; // iOS 의 캔버스 크기 한도
let layoutMode = 'wide';
let queued = false;
let lastFrame = 0;
let snapView = true;
ui.ctx = canvas.getContext('2d', { alpha: false });

// ---------- 화면 갱신 ----------

function redraw() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(frame);
}

function frame(now) {
  queued = false;
  // 화면이 멈춰 있다가 다시 그릴 때 한 번에 건너뛰지 않게 간격을 제한
  const dt = clamp(now - lastFrame, 1, 50);
  lastFrame = now;
  const inGame = !app.menu && !!app.state;
  drawFrame(layoutMode, dt, { held: snapView || panning(), pointing: pointingBoard() });
  if (inGame) snapView = false;
  if (updateHover(canvas) || ui.animating) redraw();
}

function resize() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  const { mode, s } = pickLayout(w, h);
  layoutMode = mode;
  const dpr = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(MAX_PIXELS / (w * h)));
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  // 노치와 홈 표시줄 영역: index.html 에서 html 의 여백으로 받아 둔 값
  const pad = getComputedStyle(document.documentElement);
  const inset = (side) => (parseFloat(pad[`padding${side}`]) || 0) / s;
  Object.assign(ui, { W: w / s, H: h / s, s, dpr, safe: { t: inset('Top'), r: inset('Right'), b: inset('Bottom'), l: inset('Left') } });
  snapView = true;
  redraw();
}

// ---------- 이어 주기 ----------

app.onChange = redraw;
app.onEvents = (done) => { stage.play(done); redraw(); };
app.onNewGame = () => {
  resetFrame();
  resetScroll('log');
  window.game = app.state; // 브라우저 콘솔에서 상태 확인용
};
// 화면 요소가 HTML 이 아니므로, 콘솔이나 자동 시험에서 위치를 찾을 때 사용
window.gameUi = { ui, app, tilePoint };

const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
const syncMotion = () => { ui.reduced = app.reduced = motion.matches; redraw(); };
motion.addEventListener?.('change', syncMotion);
syncMotion();

listen(canvas, redraw);
new ResizeObserver(resize).observe(canvas);
window.addEventListener('resize', resize); // 확대 배율(devicePixelRatio)만 바뀐 경우
window.addEventListener('orientationchange', () => setTimeout(resize, 300));
document.fonts?.addEventListener?.('loadingdone', () => { forgetTextSizes(); redraw(); });
resize();

setLook(new URLSearchParams(location.search).get('style') ?? document.querySelector('meta[name=battle-style]')?.content);
loadFx();
applyOverrides(loadOverrides());

// ---------- 시작 ----------

// Claude 미리보기에서 새 버전이 올라와도 진행 중인 게임을 이어가기 위한 처리
const hot = window.claude?.hot;
hot?.snapshot?.(() => {
  if (!app.state) return {};
  const { data: _data, ...rest } = app.state;
  return { game: rest };
});
function boot(saved) {
  const urlMap = new URLSearchParams(location.search).get('map');
  const g = saved?.game;
  const known = (id) => GAME_DATA.maps.some((m) => m.id === id);
  if (g?.units && g.phase === 'plan' && known(g.mapId)) restoreGame(g);
  else if (urlMap && known(urlMap)) startGame(urlMap);
  else openMenu();
}
if (hot?.ready) hot.ready(boot);
else boot(hot?.data);
