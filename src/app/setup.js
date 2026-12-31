// 전투 준비: 전장을 보며 데려갈 캐릭터를 고르고 배치한다. 규칙은 rules/deploy.js, 화면은 screens/setup-screen.js
//
//   목록에서 고름 → 빈 배치 칸에 저절로 놓임 → 다른 배치 칸을 누르면 그 자리로 옮김 → 전투 시작 (flow.js 의 startFight)
//   적이나 아군을 전장에서 눌러도 고를 수 있고, 적을 누르면 정보가 바로 열림
// 마지막으로 시작한 구성과 자리는 전투마다 저장해 두었다가 다시 준비할 때 놓아 줌

import { canDeploy, crewFull, crewOf, deployUnit, freeCells, unitAt, withdrawUnit } from '../rules/index.js';
import { app, human } from './store.js';
import { showToast } from './windows.js';

const CREW_KEY = 'tbs-crews';
const remembered = {}; // 전투 id → [{ character, x, y }]

export const inSetup = () => app.state?.phase === 'setup';
export const isPlaced = (character) => crewOf(app.state).some((u) => u.character === character);

function readCrews() {
  try { return JSON.parse(localStorage.getItem(CREW_KEY)) ?? {}; } catch { return {}; }
}
export const lastCrew = (mapId) => remembered[mapId] ?? readCrews()[mapId] ?? [];
export function rememberCrew() {
  const { state } = app;
  remembered[state.mapId] = crewOf(state).map(({ character, x, y }) => ({ character, x, y }));
  try { localStorage.setItem(CREW_KEY, JSON.stringify({ ...readCrews(), ...remembered })); } catch { /* 저장 불가 환경 */ }
}

/** 고른 캐릭터를 바꾼다. open: 자세한 정보를 펼칠지 */
function pick(character, open = app.setup.open) {
  app.setup = { pick: character, open };
  app.onChange();
}
const fullNote = () => showToast(`${app.state.crew}명까지 데려갈 수 있어요. 먼저 한 명을 빼 주세요`);

/** 목록의 캐릭터를 누름: 아직 놓지 않았으면 빈 칸에 놓는다 */
export function pickCrew(character) {
  const { state } = app;
  if (!isPlaced(character) && !app.setup.open) {
    if (crewFull(state)) fullNote();
    else deployUnit(state, character, freeCells(state)[0]);
  }
  pick(character);
}

/** 고른 캐릭터를 데려가거나 뺀다 */
export function toggleCrew() {
  const { state, setup } = app;
  if (isPlaced(setup.pick)) withdrawUnit(state, setup.pick);
  else if (crewFull(state)) return fullNote();
  else deployUnit(state, setup.pick, freeCells(state)[0]);
  app.onChange();
}

export function showDetail(open) {
  // 적의 정보를 닫으면 고른 것도 풀림
  pick(open || app.state.data.roster.includes(app.setup.pick) ? app.setup.pick : null, open);
}

/** 전장의 칸을 눌렀을 때 (맵 밖이면 null) */
export function tapSetup(cell) {
  const { state, setup } = app;
  const u = cell && unitAt(state, cell.x, cell.y);
  if (u) return pick(u.character, u.side !== human());
  if (setup.open) return showDetail(false);
  if (!cell || !app.state.data.roster.includes(setup.pick)) return;
  if (!canDeploy(state, cell)) return showToast('표시된 칸에만 배치할 수 있어요');
  if (!deployUnit(state, setup.pick, cell)) return fullNote();
  app.onChange();
}
