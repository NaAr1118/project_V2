// 화면 표시와 입력 처리. 규칙은 game.js, 데이터는 data/ 폴더에 있습니다.

import { GAME_DATA } from '../data/index.js';
import {
  createGame, key, aliveUnits, unitAt, unitById, stats, sideName, maxSpeed,
  planOf, planMove, planAttack, clearPlan, setTiming, reachableTiles, attackableTiles,
  inAttackRange, computeDamage, startBattle, runNextTick,
} from './game.js';
import { hexCenter, hexCorners } from './hex.js';
import { planSide } from './ai.js';

const HEX = 34;
const SVGNS = 'http://www.w3.org/2000/svg';
const SETTINGS_KEY = 'tbs-character-overrides';
const ORIGINAL_CHARACTERS = JSON.parse(JSON.stringify(GAME_DATA.characters));
const $ = (id) => document.getElementById(id);
const human = () => GAME_DATA.rules.humanSide;
const aiSide = () => Object.keys(GAME_DATA.rules.sides).find((s) => s !== human());
const sideColor = (side) => GAME_DATA.rules.sides[side]?.color ?? '#888';
const ACTION_NAME = { move: '이동', attack: '공격', none: '대기' };

let state = null;
let selectedId = null; // 행동을 정하는 중인 내 캐릭터
let viewId = null; // 카드에 보여줄 캐릭터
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
  window.game = state; // 브라우저 콘솔에서 상태 확인용
  selectedId = null;
  viewId = null;
  $('menu').hidden = true;
  $('result').hidden = true;
  buildBoard();
  render();
  showBanner('1턴');
}

const selected = () => (selectedId == null ? null : unitById(state, selectedId));
const planning = () => state.phase === 'plan' && !state.winner;

function select(u) {
  if (u?.id !== selectedId) mode = 'move';
  selectedId = u && u.side === human() && u.hp > 0 && planning() ? u.id : null;
  viewId = u ? u.id : null;
}

function onHexClick(x, y) {
  const clicked = unitAt(state, x, y);
  const sel = planning() ? selected() : null;

  if (!sel || (clicked && clicked.side === human() && clicked !== sel)) {
    select(clicked);
    return render();
  }
  if (mode === 'move' && reachableTiles(state, sel).has(key(x, y))) {
    planMove(state, sel, x, y);
  } else if (mode === 'attack' && inAttackRange(state, sel, x, y)) {
    planAttack(state, sel, x, y);
  } else if (clicked && clicked.side !== human() && inAttackRange(state, sel, x, y)) {
    planAttack(state, sel, x, y);
  } else {
    select(clicked);
  }
  render();
}

function setMode(m) {
  mode = m;
  render();
}

function onStart() {
  if (!planning()) return;
  planSide(state, aiSide());
  startBattle(state);
  selectedId = null;
  render();
  showBanner('전투 개시');
  const step = () => {
    runNextTick(state);
    playEvents();
    render();
    if (state.phase === 'execute') {
      timer = setTimeout(step, GAME_DATA.rules.tickDelayMs);
    } else if (state.winner) {
      timer = setTimeout(showResult, 900);
    } else {
      showBanner(`${state.turn}턴`);
    }
  };
  timer = setTimeout(step, 900);
}

function showResult() {
  const w = state.winner;
  $('result-title').textContent = w === 'draw' ? '무승부' : w === human() ? '승리' : '패배';
  $('result-sub').textContent = w === 'draw' ? `${state.turn - 1}턴 동안 승부가 나지 않았습니다` : `${sideName(state, w)}이(가) ${state.turn}턴에 전장을 차지했습니다`;
  $('result').hidden = false;
}

function showBanner(text) {
  const b = $('banner');
  b.textContent = text;
  b.classList.remove('show');
  void b.offsetWidth; // 애니메이션 다시 시작
  b.classList.add('show');
}

// ---------- 전장 그리기 ----------

const svgEl = (tag, attrs = {}) => {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

/** 타일과 캐릭터 토큰을 새로 만든다 (게임 시작 때 한 번). */
function buildBoard() {
  const svg = $('board');
  const w = Math.sqrt(3) * HEX * (state.width + 0.5);
  const h = HEX * 1.5 * (state.height - 1) + HEX * 2;
  svg.setAttribute('viewBox', `-6 -6 ${(w + 12).toFixed(0)} ${(h + 12).toFixed(0)}`);

  const tiles = svgEl('g', { class: 'tiles' });
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const { cx, cy } = hexCenter(x, y, HEX);
      const color = GAME_DATA.terrain[state.grid[y][x]].color;
      tiles.appendChild(svgEl('polygon', { class: 'tile', 'data-x': x, 'data-y': y, points: hexCorners(cx, cy, HEX - 1), style: `fill:${color}` }));
    }
  }
  const units = svgEl('g', { class: 'units' });
  for (const u of state.units) {
    const g = svgEl('g', { class: 'u', id: `u-${u.id}` });
    const r = HEX * 0.64;
    g.innerHTML = `
      <ellipse cx="0" cy="${r * 0.85}" rx="${r * 0.9}" ry="${r * 0.3}" fill="#0007"/>
      <circle r="${r}" fill="${sideColor(u.side)}" stroke="#fff" stroke-width="2.5"/>
      <circle r="${r - 4}" fill="none" stroke="#ffffff40" stroke-width="1.5"/>
      <circle class="acting" r="${r + 5}" style="display:none"/>
      <text y="-1">${stats(state, u).symbol}</text>
      <rect x="${-r}" y="${r + 3}" width="${r * 2}" height="5" rx="2.5" fill="#000c"/>
      <rect class="hp" x="${-r}" y="${r + 3}" width="${r * 2}" height="5" rx="2.5" fill="#5bd986"/>`;
    units.appendChild(g);
  }
  svg.replaceChildren(tiles, svgEl('g', { class: 'ovl' }), units, svgEl('g', { class: 'fx' }));
}

function render() {
  if (!state) return;
  renderOverlay();
  renderUnits();
  renderTimeline();
  renderHud();
  renderCard();
  const log = $('log');
  log.innerHTML = state.log.map((l) => `<li>${l}</li>`).join('');
  log.parentElement.scrollTop = log.parentElement.scrollHeight;
}

function renderUnits() {
  for (const u of state.units) {
    const g = $(`u-${u.id}`);
    if (!g) continue;
    const { cx, cy } = hexCenter(u.x, u.y, HEX);
    g.style.transform = `translate(${cx}px, ${cy}px)`;
    g.classList.toggle('dead', u.hp <= 0);
    const r = HEX * 0.64;
    const max = stats(state, u).hp;
    const bar = g.querySelector('.hp');
    bar.setAttribute('width', Math.max(0, (r * 2 * u.hp) / max));
    bar.setAttribute('fill', u.hp / max > 0.5 ? '#5bd986' : u.hp / max > 0.25 ? '#f2c14e' : '#ff5a4d');
    const p = planOf(state, u);
    g.querySelector('.acting').style.display = state.currentTick != null && p?.timing === state.currentTick && u.hp > 0 ? '' : 'none';
  }
}

function renderOverlay() {
  const ovl = $('board').querySelector('.ovl');
  const sel = planning() ? selected() : null;
  const parts = [];
  if (sel) {
    if (mode === 'move') {
      for (const k of reachableTiles(state, sel).keys()) {
        const [x, y] = k.split(',').map(Number);
        if (x === sel.x && y === sel.y) continue;
        const { cx, cy } = hexCenter(x, y, HEX);
        parts.push(`<polygon class="hl-move" points="${hexCorners(cx, cy, HEX - 4)}"/>`);
      }
    } else {
      for (const t of attackableTiles(state, sel)) {
        const { cx, cy } = hexCenter(t.x, t.y, HEX);
        parts.push(`<polygon class="hl-attack" points="${hexCorners(cx, cy, HEX - 4)}"/>`);
      }
    }
    const { cx, cy } = hexCenter(sel.x, sel.y, HEX);
    parts.push(`<polygon class="hl-sel" points="${hexCorners(cx, cy, HEX - 2)}"/>`);
  }

  // 계획 표시 (내 캐릭터는 항상, 적은 전투 단계에서만). 이미 실행된 행동은 숨김
  for (const u of aliveUnits(state)) {
    const p = planOf(state, u);
    if (!p || (u.side !== human() && state.phase === 'plan')) continue;
    if (state.currentTick != null && p.timing >= state.currentTick) continue;
    const color = sideColor(u.side);
    const from = hexCenter(u.x, u.y, HEX);
    if (p.action === 'move' && p.path.length) {
      const pts = [{ x: u.x, y: u.y }, ...p.path].map((c) => hexCenter(c.x, c.y, HEX)).map((c) => `${c.cx},${c.cy}`).join(' ');
      const end = hexCenter(p.path.at(-1).x, p.path.at(-1).y, HEX);
      parts.push(`<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>`);
      parts.push(`<circle cx="${end.cx}" cy="${end.cy}" r="${HEX * 0.45}" fill="${color}33" stroke="${color}" stroke-width="2.5" stroke-dasharray="5 4"/>`);
      parts.push(`<text x="${end.cx}" y="${end.cy + 5}" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">${p.timing}</text>`);
    }
    if (p.action === 'attack') {
      const t = hexCenter(p.target.x, p.target.y, HEX);
      parts.push(`<line x1="${from.cx}" y1="${from.cy}" x2="${t.cx}" y2="${t.cy}" stroke="#ffae2b" stroke-width="3" stroke-dasharray="7 5" opacity="0.9"/>`);
      parts.push(`<polygon points="${hexCorners(t.cx, t.cy, HEX - 6)}" fill="#ffae2b22" stroke="#ffae2b" stroke-width="3"/>`);
      parts.push(`<text x="${t.cx}" y="${t.cy - HEX * 0.45}" text-anchor="middle" font-size="13" font-weight="800" fill="#ffd48a">${p.timing}</text>`);
    }
  }
  ovl.innerHTML = parts.join('');
}

/** 이번 시기의 공격 결과를 화면 효과로 보여준다. */
function playEvents() {
  const fx = $('board').querySelector('.fx');
  for (const e of state.events ?? []) {
    const a = unitById(state, e.attackerId);
    const from = hexCenter(a.x, a.y, HEX);
    const tgt = e.type === 'hit' ? unitById(state, e.victimId) : e;
    const to = hexCenter(tgt.x, tgt.y, HEX);
    const line = svgEl('line', { class: 'strike', x1: from.cx, y1: from.cy, x2: to.cx, y2: to.cy, stroke: e.type === 'hit' ? '#ffd24d' : '#8894a8', 'stroke-width': 3, 'stroke-linecap': 'round' });
    const txt = svgEl('text', { class: e.type === 'hit' ? 'dmg' : 'miss', x: to.cx, y: to.cy - HEX * 0.6 });
    txt.textContent = e.type === 'hit' ? `-${e.damage}` : '빗나감';
    fx.append(line, txt);
    setTimeout(() => { line.remove(); txt.remove(); }, 1000);
  }
}

// ---------- 타임라인 (노브) ----------

function renderTimeline() {
  const units = state.units.slice().sort((a, b) => (a.side === human() ? 0 : 1) - (b.side === human() ? 0 : 1));
  const top = maxSpeed(state);
  const grid = document.createElement('div');
  grid.className = 'tl';
  grid.style.gridTemplateColumns = `24px repeat(${units.length}, 46px)`;

  grid.appendChild(Object.assign(document.createElement('div'), { className: 'rl' }));
  for (const u of units) {
    const s = stats(state, u);
    const p = planOf(state, u);
    const hd = document.createElement('div');
    hd.className = 'hd' + (u.id === viewId ? ' sel' : '') + (u.hp <= 0 ? ' dead' : '')
      + (u.side === human() && planning() && p?.action === 'none' ? ' todo' : '');
    hd.innerHTML = `<b style="background:${sideColor(u.side)}">${s.symbol}</b>${s.name}`;
    hd.addEventListener('click', () => { select(u); render(); });
    grid.appendChild(hd);
  }

  for (let sp = top; sp >= 1; sp--) {
    const now = state.currentTick === sp;
    grid.appendChild(Object.assign(document.createElement('div'), { className: 'rl' + (now ? ' now' : ''), textContent: sp }));
    for (const u of units) {
      const s = stats(state, u);
      const c = document.createElement('div');
      c.className = 'c ' + (sp <= s.speed && u.hp > 0 ? 'ok' : 'na') + (now ? ' now' : '')
        + (state.currentTick != null && sp > state.currentTick ? ' done' : '');
      c.dataset.unit = u.id;
      c.dataset.speed = sp;
      const p = planOf(state, u);
      if (p && u.hp > 0 && p.timing === sp) c.appendChild(makeKnob(u, p));
      if (u.side === human() && sp <= s.speed) {
        c.addEventListener('click', () => {
          if (setTiming(state, u, sp)) { select(u); render(); }
        });
      }
      grid.appendChild(c);
    }
  }
  $('timeline').replaceChildren(grid);
}

function makeKnob(u, p) {
  const k = document.createElement('div');
  const hidden = u.side !== human() && state.phase === 'plan';
  k.className = 'knob' + (hidden ? ' hidden' : '');
  k.style.background = sideColor(u.side);
  k.textContent = hidden ? '?' : ACTION_NAME[p.action];
  k.title = hidden ? '적의 행동 시기는 전투 시작 후 공개' : `시기 ${p.timing} — 끌어서 변경`;
  if (u.side === human() && planning()) k.addEventListener('pointerdown', (e) => dragKnob(e, u, k));
  return k;
}

/** 노브를 끌어 같은 열(캐릭터) 안에서 행을 옮긴다. */
function dragKnob(e, u, knob) {
  e.preventDefault();
  e.stopPropagation();
  select(u);
  knob.classList.add('drag');
  const cells = [...document.querySelectorAll(`.tl .c[data-unit="${u.id}"].ok`)];
  const move = (ev) => {
    // 포인터 높이(y)와 가장 가까운 행을 찾음 — 옆 열로 벗어나도 괜찮음
    const target = cells.reduce((best, c) => {
      const r = c.getBoundingClientRect();
      const d = Math.abs(ev.clientY - (r.top + r.height / 2));
      return !best || d < best.d ? { c, d } : best;
    }, null)?.c;
    if (target && target !== knob.parentElement) {
      target.appendChild(knob);
      setTiming(state, u, Number(target.dataset.speed));
      renderOverlay();
    }
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    render();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}

// ---------- HUD · 카드 ----------

function renderHud() {
  $('turn-num').textContent = state.turn;
  const ph = $('phase');
  if (state.winner) ph.textContent = '전투 종료';
  else if (state.phase === 'execute') ph.innerHTML = `전투 진행 중 <span class="tick">· 시기 ${state.currentTick ?? '…'}</span>`;
  else {
    const mine = aliveUnits(state).filter((u) => u.side === human());
    const ready = mine.filter((u) => planOf(state, u).action !== 'none').length;
    ph.innerHTML = `작전 단계 <span class="tick">· ${ready}/${mine.length}</span>`;
  }
  $('start-btn').disabled = !planning();
}

function renderCard() {
  const card = $('card');
  const u = viewId == null ? null : unitById(state, viewId);
  if (!u) {
    card.innerHTML = '<div class="empty">캐릭터를 선택하세요.<br><small>맵이나 아래 표의 얼굴을 클릭</small></div>';
    return;
  }
  const s = stats(state, u);
  const p = planOf(state, u);
  const mine = u.side === human();
  let plan = '';
  if (p && u.hp > 0 && (mine || state.phase !== 'plan')) {
    plan = `계획: <b>${ACTION_NAME[p.action]}</b> · 시기 ${p.timing}`;
    if (p.action === 'attack') {
      const v = unitAt(state, p.target.x, p.target.y);
      plan += v && v.side !== u.side ? ` · 지금 그 칸의 ${stats(state, v).name}에게 ${computeDamage(state, u, v)} 피해` : ' · 지금은 빈 칸';
    }
  } else if (!mine && u.hp > 0) {
    plan = `행동 시기는 1~${s.speed} 중 하나 (전투 시작 후 공개)`;
  }
  const canAct = mine && planning() && u.hp > 0;
  card.innerHTML = `
    <div class="who">
      <div class="portrait" style="background:${sideColor(u.side)}">${s.symbol}</div>
      <div><div class="name">${s.name}</div><div class="side">${sideName(state, u.side)} · ${s.description ?? ''}</div></div>
    </div>
    <div class="hpbar"><i style="width:${(100 * u.hp) / s.hp}%"></i></div>
    <div class="chips">
      <span>HP <b>${u.hp}/${s.hp}</b></span><span>속도 <b>${s.speed}</b></span><span>이동 <b>${s.move}</b></span>
      <span>사거리 <b>${s.range[0]}~${s.range[1]}</b></span><span>피해 <b>${s.damage}</b></span><span>방어 <b>${s.defense ?? 0}</b></span>
    </div>
    ${canAct ? `<div class="acts">
      <button data-act="move" class="${mode === 'move' ? 'on' : ''}">이동 <small>1</small></button>
      <button data-act="attack" class="${mode === 'attack' ? 'on' : ''}">공격 <small>2</small></button>
      <button data-act="none">대기</button></div>` : ''}
    <div class="plan">${plan}</div>`;
  card.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.act === 'none') { clearPlan(state, u); render(); } else setMode(b.dataset.act);
  }));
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
  start(state?.mapId ?? GAME_DATA.maps[0].id);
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
  try { await navigator.clipboard.writeText(out.value); } catch { /* 직접 복사 */ }
});

// ---------- 메뉴 · 입력 ----------

function openMenu() {
  $('resume-btn').hidden = !state || !!state.winner;
  $('menu').hidden = false;
}

$('map-list').innerHTML = GAME_DATA.maps.map((m) =>
  `<button data-map="${m.id}"><b>${m.name}</b><small>${m.description ?? ''}</small></button>`).join('');
$('map-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-map]');
  if (b) start(b.dataset.map);
});
$('resume-btn').addEventListener('click', () => { $('menu').hidden = true; });
$('menu-btn').addEventListener('click', openMenu);
$('again-btn').addEventListener('click', () => start(state.mapId));
$('to-menu-btn').addEventListener('click', () => { $('result').hidden = true; openMenu(); });
$('log-btn').addEventListener('click', () => { $('log-panel').hidden = !$('log-panel').hidden; });
$('start-btn').addEventListener('click', onStart);
$('board').addEventListener('click', (e) => {
  const poly = e.target.closest('polygon[data-x]');
  if (poly && state) onHexClick(Number(poly.dataset.x), Number(poly.dataset.y));
});
$('board').addEventListener('contextmenu', (e) => { e.preventDefault(); select(null); render(); });
document.addEventListener('keydown', (e) => {
  if (!state || e.target.tagName === 'INPUT') return;
  if (e.key === '1') setMode('move');
  if (e.key === '2') setMode('attack');
  if (e.key === 'Escape') { select(null); render(); }
  if (e.key === 'Enter' && $('menu').hidden && $('settings').hidden) onStart();
});

applyOverrides(loadOverrides());

// Claude 미리보기에서 새 버전이 올라와도 진행 중인 게임을 이어가기 위한 처리
const hot = window.claude?.hot;
hot?.snapshot?.(() => {
  if (!state) return {};
  const { data, ...rest } = state;
  return { game: rest };
});
function boot(saved) {
  const urlMap = new URLSearchParams(location.search).get('map');
  const g = saved?.game;
  if (g?.units && g.phase === 'plan' && GAME_DATA.maps.some((m) => m.id === g.mapId)) {
    state = { ...g, data: GAME_DATA };
    window.game = state;
    $('menu').hidden = true;
    buildBoard();
    render();
  } else if (urlMap && GAME_DATA.maps.some((m) => m.id === urlMap)) {
    start(urlMap);
  } else {
    openMenu();
  }
}
if (hot?.ready) hot.ready(boot);
else boot(hot?.data);
