// 전투 준비(phase 'setup'): 데려갈 아군을 정해진 칸에 배치하고 전투를 시작한다.

import { hexDistance } from '../hex.js';
import { addLog, defaultPlan, newUnit, sideName, stats, unitAt } from './state.js';

const crewSide = (state) => state.data.rules.humanSide;
/** 배치한 아군 */
export const crewOf = (state) => state.units.filter((u) => u.side === crewSide(state));
export const canDeploy = (state, { x, y }) => state.zone.some((c) => c.x === x && c.y === y);
/** 아직 비어 있는 배치 칸. 가운데에 가까운 것부터 */
export function freeCells(state) {
  const mid = state.zone[Math.floor(state.zone.length / 2)];
  return state.zone.filter((c) => !unitAt(state, c.x, c.y)).sort((a, b) => hexDistance(a, mid) - hexDistance(b, mid));
}
export const crewFull = (state) => crewOf(state).length >= state.crew;

/** 아군을 그 칸에 놓는다. 이미 놓은 캐릭터면 자리를 옮김. 놓을 수 없으면 false */
export function deployUnit(state, character, cell) {
  if (state.phase !== 'setup' || !state.data.roster.includes(character) || !canDeploy(state, cell) || unitAt(state, cell.x, cell.y)) return false;
  const placed = crewOf(state).find((u) => u.character === character);
  if (placed) {
    Object.assign(placed, { x: cell.x, y: cell.y });
    return true;
  }
  if (crewFull(state)) return false;
  const u = newUnit(state.data, state.data.roster.indexOf(character), character, crewSide(state), cell);
  state.units = [...crewOf(state), u, ...state.units.filter((v) => v.side !== crewSide(state))];
  state.plans[u.id] = defaultPlan();
  return true;
}

/** 놓은 아군을 뺀다 */
export function withdrawUnit(state, character) {
  if (state.phase !== 'setup') return;
  state.units = state.units.filter((u) => u.side !== crewSide(state) || u.character !== character);
}

/** 적을 한마디로: 보스면 이름, 아니면 몇 기인지 */
function foeText(state) {
  const foe = state.units.at(-1);
  return foe.body ? stats(state, foe).body : `${sideName(state, foe.side)} ${state.units.length - crewOf(state).length}기`;
}

/** 배치를 마치고 전투를 시작한다. 한 명도 없으면 시작하지 않음 */
export function beginBattle(state) {
  if (state.phase !== 'setup' || !crewOf(state).length) return false;
  state.phase = 'plan';
  addLog(state, `${state.mapName} 시작: ${crewOf(state).map((u) => state.data.characters[u.character].name).join(', ')} 대 ${foeText(state)}`);
  return true;
}
