// 화면 표시와 입력 처리. 규칙은 game.js, 데이터는 data/ 폴더에 있습니다.

import { GAME_DATA } from '../data/index.js';
import {
  createGame, reachableTiles, targetsFrom, unitAt, moveUnit, undoMove, waitUnit,
  attack, endTurn, previewAttack, stats, terrainAt, key, sideName, aliveUnits,
} from './game.js';
import { aiStep } from './ai.js';

const HUMAN_SIDE = 'player';
const $ = (id) => document.getElementById(id);

let state;
let selected = null; // 선택한 유닛
let aiRunning = false;
let aiTimer = null;

function start(mapId) {
  clearTimeout(aiTimer);
  aiRunning = false;
  state = createGame(GAME_DATA, mapId);
  selected = null;
  window.game = state; // 브라우저 콘솔에서 상태를 확인할 수 있도록
  render();
  maybeRunAi();
}

// ---------- 입력 ----------

function onTileClick(x, y) {
  if (state.winner || aiRunning || state.currentSide !== HUMAN_SIDE) return showInfo(x, y);
  const clicked = unitAt(state, x, y);

  if (selected) {
    // 공격
    if (clicked && clicked.side !== selected.side && !selected.acted &&
        targetsFrom(state, selected).includes(clicked)) {
      attack(state, selected, clicked);
      selected = null;
      return render();
    }
    // 이동
    if (!selected.moved && !clicked && reachableTiles(state, selected).has(key(x, y))) {
      // 이동 후에도 선택 유지: 공격하거나, 대기하거나, 취소할 수 있음
      moveUnit(state, selected, x, y);
      return render();
    }
    // 이동한 유닛 자신을 다시 클릭 = 대기
    if (clicked === selected && selected.moved) {
      waitUnit(state, selected);
      selected = null;
      return render();
    }
    if (clicked === selected) {
      selected = null;
      return render();
    }
    // 이동만 하고 행동 전이면 다른 곳 클릭은 무시 (취소 버튼/우클릭으로 되돌림)
    if (selected.moved) return showInfo(x, y);
  }

  if (clicked && clicked.side === HUMAN_SIDE && !clicked.acted) {
    selected = clicked;
    render();
  } else {
    selected = null;
    render();
  }
  showInfo(x, y);
}

function cancel() {
  if (!selected) return;
  if (selected.moved && !selected.acted) undoMove(state, selected);
  else selected = null;
  render();
}

function onWait() {
  if (!selected) return;
  waitUnit(state, selected);
  selected = null;
  render();
}

function onEndTurn() {
  if (state.winner || aiRunning || state.currentSide !== HUMAN_SIDE) return;
  if (selected?.moved && !selected.acted) waitUnit(state, selected);
  selected = null;
  endTurn(state);
  render();
  maybeRunAi();
}

function maybeRunAi() {
  if (state.winner || state.currentSide === HUMAN_SIDE) return;
  aiRunning = true;
  render();
  const step = () => {
    if (aiStep(state)) {
      render();
      aiTimer = setTimeout(step, state.data.rules.aiStepDelayMs);
    } else {
      aiRunning = false;
      if (!state.winner) endTurn(state);
      render();
      maybeRunAi(); // 진영이 3개 이상일 때 대비
    }
  };
  aiTimer = setTimeout(step, state.data.rules.aiStepDelayMs);
}

// ---------- 표시 ----------

function render() {
  const board = $('board');
  board.style.gridTemplateColumns = `repeat(${state.width}, var(--tile))`;
  board.innerHTML = '';

  const reach = selected && !selected.moved ? reachableTiles(state, selected) : new Map();
  const targets = selected && !selected.acted ? targetsFrom(state, selected) : [];

  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const t = terrainAt(state, x, y);
      const tile = document.createElement('div');
      tile.className = 'tile';
      tile.style.background = t.color;
      tile.title = t.name;
      if (t.char !== '.') tile.innerHTML = `<span class="mark">${t.name}</span>`;

      const u = unitAt(state, x, y);
      if (reach.has(key(x, y)) && (!u || u === selected)) tile.classList.add('reach');
      if (u && targets.includes(u)) tile.classList.add('target');
      if (u && u === selected) tile.classList.add('selected');

      if (u) {
        const s = stats(state, u);
        const el = document.createElement('div');
        el.className = 'unit' + (u.acted ? ' done' : '');
        el.style.background = state.data.rules.sides[u.side]?.color ?? '#666';
        el.innerHTML = `${s.symbol}<span class="hp">${u.hp}</span>`;
        tile.appendChild(el);
        if (u.side !== HUMAN_SIDE) tile.addEventListener('mouseenter', () => showInfo(x, y));
      }
      tile.addEventListener('click', () => onTileClick(x, y));
      tile.addEventListener('contextmenu', (e) => { e.preventDefault(); cancel(); });
      board.appendChild(tile);
    }
  }

  // 상태 표시
  const status = $('status');
  if (state.winner) {
    status.innerHTML = `<div class="banner">${state.winner === 'draw' ? '무승부' : `🏆 ${sideName(state, state.winner)} 승리!`} — "다시 시작"을 눌러 새 게임</div>`;
  } else {
    const color = state.data.rules.sides[state.currentSide]?.color;
    const left = aliveUnits(state).filter((u) => u.side === state.currentSide && !u.acted).length;
    status.innerHTML = `${state.turn}턴 · <span style="color:${color}">${sideName(state, state.currentSide)}</span> 차례` +
      (aiRunning ? ' (생각 중…)' : ` · 행동 가능 유닛 ${left}`);
  }

  const myTurn = !state.winner && !aiRunning && state.currentSide === HUMAN_SIDE;
  $('wait-btn').disabled = !myTurn || !selected;
  $('cancel-btn').disabled = !myTurn || !selected?.moved || selected.acted;
  $('end-turn-btn').disabled = !myTurn;

  const log = $('log');
  log.innerHTML = state.log.map((l) => `<li>${l}</li>`).join('');
  log.scrollTop = log.scrollHeight;

  if (selected) showInfo(selected.x, selected.y);
}

function showInfo(x, y) {
  const t = terrainAt(state, x, y);
  const u = unitAt(state, x, y);
  let html = `<b>${t.name}</b> — 방어 +${t.defense}` + (t.heal ? `, 턴 시작 시 ${t.heal} 회복` : '');
  if (u) {
    const s = stats(state, u);
    html += `<br><b style="color:${state.data.rules.sides[u.side]?.color}">${sideName(state, u.side)} ${s.name}</b>` +
      ` HP ${u.hp}/${s.hp} · 공격 ${s.attack} · 방어 ${s.defense} · 이동 ${s.move} · 사거리 ${s.range[0]}~${s.range[1]}` +
      `<br><small>${s.description ?? ''}</small>`;
    if (selected && u.side !== selected.side && !selected.acted && targetsFrom(state, selected).includes(u)) {
      const p = previewAttack(state, selected, u);
      html += `<div class="preview">예상: ${p.damage} 피해${p.kills ? ' (격파)' : ''} / 반격 ${p.counter}</div>`;
    }
  }
  $('info').innerHTML = html;
}

// ---------- 초기화 ----------

const select = $('map-select');
for (const m of GAME_DATA.maps) {
  const opt = document.createElement('option');
  opt.value = m.id;
  opt.textContent = m.name;
  select.appendChild(opt);
}
const urlMap = new URLSearchParams(location.search).get('map');
if (urlMap) select.value = urlMap;
select.addEventListener('change', () => start(select.value));
$('restart-btn').addEventListener('click', () => start(select.value));
$('wait-btn').addEventListener('click', onWait);
$('cancel-btn').addEventListener('click', cancel);
$('end-turn-btn').addEventListener('click', onEndTurn);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') cancel();
  if (e.key === 'Enter') onEndTurn();
});

// Claude 미리보기에서 새 버전이 올라와도 진행 중인 게임을 이어가기 위한 처리
// (일반 브라우저에서는 window.claude 가 없으므로 그냥 새 게임을 시작)
const hot = window.claude?.hot;
hot?.snapshot?.(() => {
  const { data, ...rest } = state;
  return { game: rest };
});
function boot(saved) {
  const g = saved?.game;
  if (g?.units && GAME_DATA.maps.some((m) => m.id === g.mapId)) {
    select.value = g.mapId;
    state = { ...g, data: GAME_DATA };
    window.game = state;
    render();
    maybeRunAi();
  } else {
    start(select.value);
  }
}
if (hot?.ready) hot.ready(boot);
else boot(hot?.data);
