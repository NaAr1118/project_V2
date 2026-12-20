// 화면 표시와 입력 처리. 규칙은 game.js, 데이터는 data/ 폴더에 있습니다.

import { GAME_DATA } from '../data/index.js';
import {
  createGame, key, aliveUnits, unitAt, unitById, stats, terrainAt, sideName, unitLabel, maxSpeed,
  planOf, planMove, planAttack, clearPlan, setTiming, reachableTiles, attackableTiles,
  inAttackRange, computeDamage, startBattle, runNextTick,
} from './game.js';
import { hexCenter, hexCorners } from './hex.js';
import { planSide } from './ai.js';

const HEX = 30;
const SETTINGS_KEY = 'tbs-character-overrides';
const ORIGINAL_CHARACTERS = JSON.parse(JSON.stringify(GAME_DATA.characters));
const $ = (id) => document.getElementById(id);
const human = () => GAME_DATA.rules.humanSide;

let state;
let selectedId = null;
let mode = 'move';
let timer = null;

// ---------- 설정 (캐릭터 값 덮어쓰기) ----------

function loadOverrides() {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) ?? {}; } catch { return {}; }
}
function saveOverrides(o) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(o)); } catch { /* 저장 불가 환경 */ }
}
function applyOverrides(o) {
  GAME_DATA.characters = JSON.parse(JSON.stringify(ORIGINAL_CHARACTERS));
  for (const [id, vals] of Object.entries(o)) {
    if (GAME_DATA.characters[id]) Object.assign(GAME_DATA.characters[id], vals);
  }
}

// ---------- 게임 진행 ----------

function start(mapId) {
  clearTimeout(timer);
  state = createGame(GAME_DATA, mapId);
  selectedId = null;
  window.game = state; // 브라우저 콘솔에서 상태 확인용
  render();
}

const selected = () => (selectedId == null ? null : unitById(state, selectedId));
const planning = () => state.phase === 'plan' && !state.winner;

function onHexClick(x, y) {
  const clicked = unitAt(state, x, y);
  if (!planning()) return showInfo(clicked);
  const sel = selected();

  if (clicked && clicked.side === human() && clicked !== sel) {
    selectedId = clicked.id;
    return render();
  }
  if (!sel) {
    showInfo(clicked);
    return;
  }
  if (mode === 'move' && reachableTiles(state, sel).has(key(x, y))) {
    planMove(state, sel, x, y);
  } else if (inAttackRange(state, sel, x, y)) {
    planAttack(state, sel, x, y);
  } else if (clicked === sel) {
    clearPlan(state, sel);
  }
  render();
  showInfo(clicked && clicked !== sel ? clicked : sel);
}

function setMode(m) {
  mode = m;
  render();
}

function onStart() {
  if (!planning()) return;
  planSide(state, sideOf('enemy'));
  startBattle(state);
  selectedId = null;
  render();
  const step = () => {
    runNextTick(state);
    render();
    if (state.phase === 'execute') timer = setTimeout(step, GAME_DATA.rules.tickDelayMs);
  };
  timer = setTimeout(step, 300);
}

// 사람이 조종하지 않는 진영 (현재는 하나)
function sideOf(fallback) {
  return Object.keys(GAME_DATA.rules.sides).find((s) => s !== human()) ?? fallback;
}

// ---------- 맵 그리기 ----------

function render() {
  renderBoard();
  renderTimeline();
  renderStatus();
  const log = $('log');
  log.innerHTML = state.log.map((l) => `<li>${l}</li>`).join('');
  log.scrollTop = log.scrollHeight;
}

function renderBoard() {
  const svg = $('board');
  const w = Math.sqrt(3) * HEX * (state.width + 0.5);
  const h = HEX * 1.5 * (state.height - 1) + HEX * 2;
  svg.setAttribute('viewBox', `0 0 ${w.toFixed(0)} ${h.toFixed(0)}`);
  svg.setAttribute('width', w.toFixed(0));

  const sel = planning() ? selected() : null;
  const reach = sel && mode === 'move' ? reachableTiles(state, sel) : new Map();
  const atk = new Set(sel && mode === 'attack' ? attackableTiles(state, sel).map((t) => key(t.x, t.y)) : []);
  const parts = [];

  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const t = terrainAt(state, x, y);
      const { cx, cy } = hexCenter(x, y, HEX);
      parts.push(`<polygon data-x="${x}" data-y="${y}" points="${hexCorners(cx, cy, HEX - 0.5)}" fill="${t.color}"><title>${t.name}</title></polygon>`);
      if (t.char !== '.') parts.push(`<text class="tname" x="${cx}" y="${cy - HEX * 0.55}">${t.name}</text>`);
      const k = key(x, y);
      if (reach.has(k)) parts.push(`<polygon class="hl-move" points="${hexCorners(cx, cy, HEX - 3)}"/>`);
      if (atk.has(k)) parts.push(`<polygon class="hl-attack" points="${hexCorners(cx, cy, HEX - 3)}"/>`);
    }
  }

  // 계획 표시 (내 캐릭터는 항상, 적은 전투 단계에서만)
  for (const u of aliveUnits(state)) {
    const p = planOf(state, u);
    if (!p || (u.side !== human() && state.phase === 'plan')) continue;
    const color = GAME_DATA.rules.sides[u.side].color;
    const from = hexCenter(u.x, u.y, HEX);
    if (state.currentTick != null && p.timing > state.currentTick) continue; // 이미 실행된 행동
    const faded = state.currentTick === p.timing ? 1 : 0.8;
    if (p.action === 'move' && p.path.length) {
      const pts = [{ x: u.x, y: u.y }, ...p.path].map((c) => hexCenter(c.x, c.y, HEX)).map((c) => `${c.cx},${c.cy}`).join(' ');
      const end = hexCenter(p.path.at(-1).x, p.path.at(-1).y, HEX);
      parts.push(`<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="${faded}" pointer-events="none"/>`);
      parts.push(`<circle cx="${end.cx}" cy="${end.cy}" r="9" fill="none" stroke="${color}" stroke-width="3" stroke-dasharray="4 3" opacity="${faded}" pointer-events="none"/>`);
    }
    if (p.action === 'attack') {
      const t = hexCenter(p.target.x, p.target.y, HEX);
      parts.push(`<line x1="${from.cx}" y1="${from.cy}" x2="${t.cx}" y2="${t.cy}" stroke="#ff5050" stroke-width="3" stroke-dasharray="6 4" opacity="${faded}" pointer-events="none"/>`);
      parts.push(`<polygon points="${hexCorners(t.cx, t.cy, HEX - 5)}" fill="none" stroke="#ff5050" stroke-width="3" opacity="${faded}" pointer-events="none"/>`);
    }
  }

  // 캐릭터
  for (const u of aliveUnits(state)) {
    const { cx, cy } = hexCenter(u.x, u.y, HEX);
    const s = stats(state, u);
    const color = GAME_DATA.rules.sides[u.side].color;
    const p = planOf(state, u);
    const acting = state.currentTick != null && p?.timing === state.currentTick;
    parts.push(`<g class="unit" pointer-events="none">
      <circle cx="${cx}" cy="${cy}" r="${HEX * 0.62}" fill="${color}" stroke="${acting ? '#ffd54a' : '#fff'}" stroke-width="${acting ? 4 : 2}"/>
      <text x="${cx}" y="${cy - 1}">${s.symbol}</text>
      <rect x="${cx + 6}" y="${cy + 8}" width="22" height="13" rx="6" fill="#000b"/>
      <text class="hp" x="${cx + 17}" y="${cy + 15}">${u.hp}</text>
    </g>`);
  }
  if (sel) {
    const { cx, cy } = hexCenter(sel.x, sel.y, HEX);
    parts.push(`<polygon class="hl-sel" points="${hexCorners(cx, cy, HEX - 2)}"/>`);
  }
  svg.innerHTML = parts.join('');
}

// ---------- 타임라인 (노브) ----------

function renderTimeline() {
  const units = state.units
    .slice()
    .sort((a, b) => (a.side === human() ? 0 : 1) - (b.side === human() ? 0 : 1));
  const top = maxSpeed(state);
  const box = $('timeline');
  const grid = document.createElement('div');
  grid.className = 'tl';
  grid.style.gridTemplateColumns = `28px repeat(${units.length}, 50px)`;

  grid.appendChild(Object.assign(document.createElement('div'), { className: 'rl', textContent: '속도' }));
  for (const u of units) {
    const s = stats(state, u);
    const hd = document.createElement('div');
    hd.className = 'hd' + (u.id === selectedId ? ' sel' : '') + (u.hp <= 0 ? ' dead' : '');
    hd.innerHTML = `<b style="background:${GAME_DATA.rules.sides[u.side].color}">${s.symbol}</b>${s.name}<br>속 ${s.speed}`;
    hd.title = `${unitLabel(state, u)} — HP ${u.hp}/${s.hp}`;
    hd.addEventListener('click', () => {
      if (u.side === human() && u.hp > 0 && planning()) { selectedId = u.id; render(); }
      showInfo(u);
    });
    grid.appendChild(hd);
  }

  for (let sp = top; sp >= 1; sp--) {
    const now = state.currentTick === sp;
    grid.appendChild(Object.assign(document.createElement('div'), { className: 'rl' + (now ? ' now' : ''), textContent: sp }));
    for (const u of units) {
      const s = stats(state, u);
      const c = document.createElement('div');
      c.className = 'c ' + (sp <= s.speed && u.hp > 0 ? 'ok' : 'na') + (now ? ' now' : '')
        + (state.phase === 'execute' && state.currentTick != null && sp > state.currentTick ? ' done' : '');
      c.dataset.unit = u.id;
      c.dataset.speed = sp;
      const p = planOf(state, u);
      if (p && u.hp > 0 && p.timing === sp) c.appendChild(makeKnob(u, p));
      if (u.side === human() && sp <= s.speed) {
        c.addEventListener('click', () => {
          if (setTiming(state, u, sp)) { selectedId = u.id; render(); }
        });
      }
      grid.appendChild(c);
    }
  }
  box.replaceChildren(grid);
}

function makeKnob(u, p) {
  const k = document.createElement('div');
  const hidden = u.side !== human() && state.phase === 'plan';
  k.className = 'knob' + (hidden ? ' hidden' : '');
  k.style.background = GAME_DATA.rules.sides[u.side].color;
  k.textContent = hidden ? '?' : { move: '이동', attack: '공격', none: '대기' }[p.action];
  k.title = hidden ? '적의 행동 시기는 전투 시작 후 공개' : `${p.timing}에 행동 — 끌어서 시기 변경`;
  if (u.side === human() && planning()) k.addEventListener('pointerdown', (e) => dragKnob(e, u, k));
  return k;
}

/** 노브를 끌어 같은 열(캐릭터) 안에서 행을 옮긴다. */
function dragKnob(e, u, knob) {
  e.preventDefault();
  e.stopPropagation();
  selectedId = u.id;
  knob.classList.add('drag');
  const move = (ev) => {
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    const cells = [...document.querySelectorAll(`.tl .c[data-unit="${u.id}"].ok`)];
    // 포인터가 다른 열에 있어도 높이(y)로 가장 가까운 행을 찾음
    let target = cells.find((c) => c === el);
    if (!target) {
      target = cells.reduce((best, c) => {
        const r = c.getBoundingClientRect();
        const d = Math.abs(ev.clientY - (r.top + r.height / 2));
        return !best || d < best.d ? { c, d } : best;
      }, null)?.c;
    }
    if (target && target !== knob.parentElement) {
      target.appendChild(knob);
      setTiming(state, u, Number(target.dataset.speed));
    }
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    render();
    showInfo(u);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}

// ---------- 상태·정보 ----------

function renderStatus() {
  const st = $('status');
  if (state.winner) {
    st.innerHTML = `<div class="banner">${state.winner === 'draw' ? '무승부' : `🏆 ${sideName(state, state.winner)} 승리!`} — "다시 시작"을 눌러 새 게임</div>`;
  } else if (state.phase === 'execute') {
    st.textContent = `${state.turn}턴 · 전투 중 — 시기 ${state.currentTick ?? '…'}`;
  } else {
    const mine = aliveUnits(state).filter((u) => u.side === human());
    const ready = mine.filter((u) => planOf(state, u).action !== 'none').length;
    st.textContent = `${state.turn}턴 · 계획 단계 — 행동 정한 캐릭터 ${ready}/${mine.length}`;
  }
  const plan = planning();
  const sel = plan ? selected() : null;
  $('start-btn').disabled = !plan;
  $('mode-move').disabled = !sel;
  $('mode-attack').disabled = !sel;
  $('clear-btn').disabled = !sel;
  $('mode-move').classList.toggle('on', !!sel && mode === 'move');
  $('mode-attack').classList.toggle('on', !!sel && mode === 'attack');
  if (sel) showInfo(sel);
}

function showInfo(u) {
  if (!u) return;
  const s = stats(state, u);
  const t = terrainAt(state, u.x, u.y);
  let html = `<b style="color:${GAME_DATA.rules.sides[u.side].color}">${unitLabel(state, u)}</b> — ${s.description ?? ''}<br>` +
    `HP ${u.hp}/${s.hp} · 속도 ${s.speed} · 이동 ${s.move} · 사거리 ${s.range[0]}~${s.range[1]} · 피해 ${s.damage} · 방어 ${s.defense ?? 0}` +
    `<br><small>${t.name} (방어 +${t.defense}${t.heal ? `, 턴 끝에 ${t.heal} 회복` : ''})</small>`;
  const p = planOf(state, u);
  if (p && (u.side === human() || state.phase !== 'plan')) {
    let what = '대기';
    if (p.action === 'move') what = `이동 (${p.path.length}칸)`;
    if (p.action === 'attack') {
      const v = unitAt(state, p.target.x, p.target.y);
      what = v && v.side !== u.side
        ? `공격 → 지금 그 칸의 ${stats(state, v).name}에게 예상 ${computeDamage(state, u, v)} 피해`
        : '공격 → 지금은 빈 칸 (그 시기에 적이 들어오면 맞음)';
    }
    html += `<br>계획: <b>${what}</b> · 시기 ${p.timing}`;
  }
  $('info').innerHTML = html;
}

// ---------- 캐릭터 설정 창 ----------

const FIELDS = [
  ['hp', 'HP'], ['speed', '속도'], ['move', '이동'], ['range0', '최소 사거리'], ['range1', '최대 사거리'],
  ['damage', '피해'], ['defense', '방어'],
];

function openSettings() {
  const rows = Object.entries(GAME_DATA.characters).map(([id, c]) => {
    const val = (f) => (f === 'range0' ? c.range[0] : f === 'range1' ? c.range[1] : c[f] ?? 0);
    return `<tr><th>${c.name}</th>${FIELDS.map(([f]) =>
      `<td><input type="number" min="0" id="set-${id}-${f}" value="${val(f)}"></td>`).join('')}</tr>`;
  }).join('');
  $('settings-table').innerHTML = `<tr><th></th>${FIELDS.map(([, l]) => `<th>${l}</th>`).join('')}</tr>${rows}`;
  $('settings-out').hidden = true;
  $('settings').hidden = false;
}

function readSettings() {
  const o = {};
  for (const id of Object.keys(GAME_DATA.characters)) {
    const v = (f) => Math.max(0, Number($(`set-${id}-${f}`).value) || 0);
    const r0 = Math.max(1, v('range0'));
    o[id] = {
      hp: Math.max(1, v('hp')), speed: Math.max(1, v('speed')), move: v('move'),
      range: [r0, Math.max(r0, v('range1'))], damage: v('damage'), defense: v('defense'),
    };
  }
  return o;
}

$('settings-btn').addEventListener('click', openSettings);
$('settings-close').addEventListener('click', () => { $('settings').hidden = true; });
$('settings-apply').addEventListener('click', () => {
  const o = readSettings();
  saveOverrides(o);
  applyOverrides(o);
  $('settings').hidden = true;
  start($('map-select').value);
});
$('settings-reset').addEventListener('click', () => {
  saveOverrides({});
  applyOverrides({});
  openSettings();
});
$('settings-export').addEventListener('click', async () => {
  const out = $('settings-out');
  out.value = JSON.stringify(readSettings(), null, 2);
  out.hidden = false;
  out.select();
  try { await navigator.clipboard.writeText(out.value); out.title = '복사됨'; } catch { /* 직접 복사 */ }
});

// ---------- 초기화 ----------

const mapSelect = $('map-select');
for (const m of GAME_DATA.maps) {
  mapSelect.appendChild(Object.assign(document.createElement('option'), { value: m.id, textContent: m.name }));
}
const urlMap = new URLSearchParams(location.search).get('map');
if (urlMap) mapSelect.value = urlMap;
mapSelect.addEventListener('change', () => start(mapSelect.value));
$('restart-btn').addEventListener('click', () => start(mapSelect.value));
$('start-btn').addEventListener('click', onStart);
$('mode-move').addEventListener('click', () => setMode('move'));
$('mode-attack').addEventListener('click', () => setMode('attack'));
$('clear-btn').addEventListener('click', () => { const s = selected(); if (s) { clearPlan(state, s); render(); } });
$('board').addEventListener('click', (e) => {
  const poly = e.target.closest('polygon[data-x]');
  if (poly) onHexClick(Number(poly.dataset.x), Number(poly.dataset.y));
});
$('board').addEventListener('contextmenu', (e) => { e.preventDefault(); selectedId = null; render(); });
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === '1') setMode('move');
  if (e.key === '2') setMode('attack');
  if (e.key === 'Escape') { selectedId = null; render(); }
});

applyOverrides(loadOverrides());

// Claude 미리보기에서 새 버전이 올라와도 진행 중인 게임을 이어가기 위한 처리
const hot = window.claude?.hot;
hot?.snapshot?.(() => {
  const { data, ...rest } = state;
  return { game: rest };
});
function boot(saved) {
  const g = saved?.game;
  if (g?.units && g.phase === 'plan' && GAME_DATA.maps.some((m) => m.id === g.mapId)) {
    mapSelect.value = g.mapId;
    state = { ...g, data: GAME_DATA };
    window.game = state;
    render();
  } else {
    start(mapSelect.value);
  }
}
if (hot?.ready) hot.ready(boot);
else boot(hot?.data);
