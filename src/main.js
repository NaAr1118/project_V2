// 화면 표시와 입력 처리. 규칙은 game.js, 데이터는 data/ 폴더에 있습니다.
//
// 명령 흐름 (계획 단계)
//   캐릭터 클릭 → 확대 + 좌측 정보 / 우측 행동 패널
//   → 행동 버튼 → 확대 해제, 범위 표시 (이전 행동은 취소됨)
//   → 범위 안 클릭 = 행동 확정(대기 상태) / 범위 밖 클릭·우클릭·Esc = 취소
// 전투 중 감시 구역의 적이 아군을 노리면 멈추고, 노려진 아군만 같은 방법으로 대응 행동을 고름
// 전투 시작을 눌렀을 때 '감지'가 발동하면 그 적의 행동을 보여주고 계획 단계로 돌아와 다시 고름

import { GAME_DATA } from '../data/index.js';
import {
  createGame, key, aliveUnits, unitAt, unitById, stats, sideName, maxSpeed,
  planOf, planMove, planAttack, clearPlan, setTiming, reachableTiles, attackableTiles,
  computeDamage, runNextTick,
  deviceOf, deviceReady, deviceTiles, planDevice, chargeOf, chargeBonus, speedOf, WATCH_ACTS, watchPenalty,
  isSurveil, zoneOf, isMarked, confirmPlans, canPlan, editPlanOf, canStillAct,
  heavyOf, pushOf, planDeviceOf, pushDest, skillOf, attackAim, skillAim, planAim, planLine, aimCell, canCharge,
  planCharge, stageOf, maxStage, canChargeUp, chargeBlocked, attackBoost,
} from './game.js';
import { hexCenter, hexCorners, hexNeighbors, hexDistance } from './hex.js';
import { planSide } from './ai.js';

const HEX = 34;
const ZOOM = 1.5;
const SVGNS = 'http://www.w3.org/2000/svg';
const SETTINGS_KEY = 'tbs-character-overrides';
const ORIGINAL_CHARACTERS = JSON.parse(JSON.stringify(GAME_DATA.characters));
const ORIGINAL_AI_SPECIALS = GAME_DATA.rules.aiSpecials;
const ORIGINAL_TURN_MODE = GAME_DATA.rules.turnMode;
const ORIGINAL_AIM_MODE = GAME_DATA.rules.aimMode;
const $ = (id) => document.getElementById(id);
const human = () => GAME_DATA.rules.humanSide;
const aiSide = () => Object.keys(GAME_DATA.rules.sides).find((s) => s !== human());
const sideColor = (side) => GAME_DATA.rules.sides[side]?.color ?? '#888';
const ACTION_NAME = { move: '이동', attack: '공격', device: '장치', charge: '충전', none: '없음' };
const DEVICE_COLOR = '#4fe0c8';
const WATCH_COLOR = '#c99cff';
const WINDUP_COLOR = '#ff9d4d';
const TURN_MODES = {
  stage: ['충전 행동', '한 턴 구조예요. 충전은 이동·공격·장치와 같은 행동 하나이고, 쌓은 단계만큼 다음 기술 1회가 강해져요. 와해꾼이 적을 밀 수 있어요.'],
  classic: ['기존 구조', '모든 행동이 한 턴 안에 끝나고, 공격은 시기를 늦출수록 강해져요.'],
  push: ['기존 구조 + 밀치기', '기존 구조에 와해꾼의 밀치기만 더했어요.'],
  windup: ['턴 충전', '큰 기술은 준비 1턴과 발사 1턴으로 나뉘고 목표 칸은 준비 때 고정돼요. 와해꾼이 적을 밀 수 있고, 시기를 늦춰도 공격이 강해지지 않아요.'],
};
const AIM_MODES = {
  typed: ['세 유형 (범위·대상·방향)', '범위는 칸을, 대상은 캐릭터를, 방향은 6방향 중 하나를 골라요. 실행할 때 범위와 대상은 사거리를 벗어나면 취소되고, 방향은 사용자를 따라가요.'],
  tile: ['이전 방식 (칸만 지정)', '모든 행동이 칸을 골라요. 밀려나도 정한 칸에 그대로 나가요.'],
};
const AIM_NAME = { area: '범위 지정', unit: '대상 지정', line: '방향 지정' };
const AIM_TIP = {
  area: '칸을 지정. 실행할 때 그 칸이 사거리 밖이면 취소',
  unit: '캐릭터를 지정. 움직여도 따라가고, 실행할 때 사거리 밖이면 취소',
  line: '6방향 중 하나. 내가 움직이면 함께 움직이고 취소되지 않음. 처음 만나는 상대편에게 막힘',
};
const aimTag = (aim) => (AIM_NAME[aim] ? `<span class="aim-tag ${aim}">${AIM_NAME[aim]}</span>` : '');
const aimTip = (aim) => (AIM_TIP[aim] ? `${AIM_TIP[aim]}. ` : '');
const WATCH_ACT_NAME = { move: '진입', attack: '공격', device: '장치' };
const PENALTY_NAME = { stop: '이동 정지', reflect: '피해 반사', expose: '노출', counter: '반격' };
const WATCH_MODE_NAME = { respond: '감시 · 대응 행동', basic: '감시 · 기본 행동만', detect: '감시 · 감지 (전원 재선택)', detectMove: '감시 · 감지 (추가 이동)', detectAct: '감시 · 감지 (추가 행동)', zone: '예측 · 구역형', timing: '예측 · 시기형', target: '예측 · 표적형' };
const isWatchDev = (dev) => dev?.kind === 'watch';
/** 충전 1단계마다 붙는 효과 (공격은 캐릭터의 charge, 장치·밀치기는 각각의 charge) */
const boostText = (c, kind) => (c?.radius ? `감시 반경 +${c.radius}` : c?.power ? `${{ heal: '수리', delay: '지연' }[kind] ?? '피해'} +${c.power}` : c?.damage ? `피해 +${c.damage}` : '');
/** 행동 버튼에 붙이는 충전 안내 */
function chargeNote(u, c, kind) {
  if (state.turnMode !== 'stage' || !c) return '';
  const n = stageOf(state, u);
  if (!n) return `<small class="boost">충전 단계당 ${boostText(c, kind)}</small>`;
  const now = Object.fromEntries(Object.entries(c).map(([f, v]) => [f, v * n]));
  return `<small class="boost on">⚡ ${n}단계 적용: ${boostText(now, kind)}</small>`;
}

let state = null;
let focusId = null; // 확대해서 보고 있는 캐릭터
let targeting = null; // { unitId, action, watchAct, skill } — 범위를 표시하고 대상을 기다리는 중
let timer = null;
let tlOpen = false;
// 화면 드래그 이동량: 평소 화면용(pan)과 확대 화면용(zoomPan, 캐릭터를 고를 때마다 0으로)
const pan = { x: 0, y: 0 };
const zoomPan = { x: 0, y: 0 };

// ---------- 설정 (캐릭터 값 덮어쓰기) ----------

const SETTINGS_VERSION = 3;
/** 충전 행동·감시 대응이 생기기 전(v3 이전)에 저장된 전투 구조와 주시자 효과는 버리고 새 기본값으로 시작 */
function migrateOverrides(o) {
  if (o.version === SETTINGS_VERSION) return o;
  const { turnMode, ...rest } = o;
  for (const c of Object.values(rest)) if (c?.device) delete c.device.mode;
  return { ...rest, version: SETTINGS_VERSION };
}
function loadOverrides() {
  try { return migrateOverrides(JSON.parse(localStorage.getItem(SETTINGS_KEY)) ?? {}); } catch { return migrateOverrides({}); }
}
function saveOverrides(o) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(o)); } catch { /* 저장 불가 환경 */ }
}
function applyOverrides(o) {
  GAME_DATA.characters = JSON.parse(JSON.stringify(ORIGINAL_CHARACTERS));
  for (const [id, vals] of Object.entries(o)) {
    const c = GAME_DATA.characters[id];
    if (!c) continue;
    const { device, ...rest } = vals;
    Object.assign(c, rest);
    // 장치는 설정 창에서 바꿀 수 있는 값만 덮어씀
    if (!device || !c.device) continue;
    if (device.windup?.power != null && c.device.windup) c.device.windup.power = device.windup.power;
    for (const f of ['power', 'cooldown']) if (device[f] != null) c.device[f] = device[f];
    if (device.charge?.power != null && c.device.charge) c.device.charge.power = device.charge.power;
    if (device.mode) c.device.mode = device.mode;
  }
  GAME_DATA.rules.aiSpecials = o.aiSpecials ?? ORIGINAL_AI_SPECIALS;
  GAME_DATA.rules.turnMode = TURN_MODES[o.turnMode] ? o.turnMode : ORIGINAL_TURN_MODE;
  GAME_DATA.rules.aimMode = AIM_MODES[o.aimMode] ? o.aimMode : ORIGINAL_AIM_MODE;
}

// ---------- 게임 진행 ----------

function start(mapId) {
  clearTimeout(timer);
  revealing = false;
  state = createGame(GAME_DATA, mapId);
  window.game = state; // 브라우저 콘솔에서 상태 확인용
  focusId = null;
  targeting = null;
  pan.x = pan.y = 0;
  $('menu').hidden = true;
  $('result').hidden = true;
  buildBoard();
  render();
  showBanner('1턴');
}

let revealing = false; // 확정 ~ 감지 공개 연출 중 (조작 불가)
/** 전투 중 감시 대응을 고르는 중인지 */
const responding = () => !!state.response;
const planning = () => (state.phase === 'plan' || responding()) && !state.winner && !revealing;
/** 감지로 상대 행동을 보고 다시 고르는 중인지 */
const reselecting = () => state.phase === 'plan' && !!state.reselect?.sides.includes(human());
/** 감지로 노려진 아군의 추가 행동을 고르는 중인지 */
const choosingBonus = () => state.phase === 'plan' && !!state.bonus;
/** 고른 추가 행동(있으면). 추가 이동 때문에 원래 행동이 취소될지도 알려줌 */
function bonusOf(u) {
  const p = state.bonus?.plans[u.id];
  if (!p || p.action === 'none') return null;
  const main = planOf(state, u);
  const breaks = p.action === 'move' ? !canStillAct(state, u, p.path.at(-1))
    : main.skill === 'fire' ? true // 발사 전에 다른 행동을 하면 충전이 풀림
    : p.action === 'device' && !p.skill && main.action === 'device' && !main.skill && (deviceOf(state, u).cooldown ?? 0) > 0;
  return { ...p, breaks };
}
/** 충전의 목표 칸을 화면에 보여도 되는지: 적의 것은 감지로 공개됐을 때만 */
const windupVisible = (u) => u.side === human() || !!u.windup?.seen || state.revealed.includes(u.id);
/** 전투 중에도 고를 것이 남아 있을 수 있는지 (감시 대응) */
const canRespondLater = () => state.units.some((u) => u.side === human() && deviceOf(state, u)?.mode === 'respond');
/** 계획을 화면에 보여도 되는지: 적은 전투가 시작되거나 감지됐을 때만. 감시 대응이 있으면 전투 중에도 차례가 온 적만 */
function planVisible(u) {
  if (u.side === human() || state.revealed.includes(u.id)) return true;
  if (state.phase === 'plan') return false;
  if (state.winner || !canRespondLater()) return true;
  const t = planOf(state, u)?.timing;
  if (responding()) return t > state.currentTick || state.response.threats.some((x) => x.enemyId === u.id);
  return state.currentTick != null && t >= state.currentTick;
}

// ---------- 선택 · 명령 ----------

function focusUnit(u) {
  targeting = null;
  focusId = u && u.hp > 0 ? u.id : null;
  zoomPan.x = 0;
  zoomPan.y = 0;
  render();
}

function closeFocus() {
  focusId = null;
  render();
}

/** 우측 패널의 행동 버튼: 이전 행동을 취소하고 범위 선택 상태로 */
function chooseAction(action, watchAct, skill) {
  const u = unitById(state, focusId);
  if (!u || !planning()) return;
  clearPlan(state, u);
  focusId = null;
  if (action === 'charge') {
    planCharge(state, u);
    targeting = null;
    return render();
  }
  targeting = action === 'none' ? null : { unitId: u.id, action, watchAct, skill };
  // 발사는 준비 때 고정한 칸으로 — 바로 확정
  if (skill === 'fire') {
    planDevice(state, u, u.windup.x, u.windup.y, { skill });
    targeting = null;
  }
  // 시기형 예측은 고를 칸이 없음 — 바로 확정 (예측 시기는 행동 시기 노브로)
  const dev = deviceOf(state, u);
  if (action === 'device' && isWatchDev(dev) && dev.mode === 'timing') {
    planDevice(state, u, u.x, u.y);
    targeting = null;
  }
  render();
}

function cancelTargeting() {
  targeting = null;
  render();
}

function targetTiles() {
  if (!targeting) return new Set();
  const u = unitById(state, targeting.unitId);
  if (targeting.action === 'move') {
    return new Set([...reachableTiles(state, u).keys()].filter((k) => k !== key(u.x, u.y)));
  }
  const tiles = targeting.action === 'device' ? deviceTiles(state, u, targeting.skill) : attackableTiles(state, u);
  return new Set(tiles.map((t) => key(t.x, t.y)));
}

/** 대상 지정을 고를 때 옅게 보여줄 사거리 칸 */
function rangeTiles(u) {
  const attack = targeting.action === 'attack';
  const dev = targeting.action === 'device' && skillOf(state, u, targeting.skill);
  if ((attack ? attackAim(state, u) : dev && skillAim(state, dev)) !== 'unit') return [];
  const [lo, hi] = attack ? stats(state, u).range : dev.range;
  const out = [];
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const d = hexDistance(u, { x, y });
      if (d >= lo && d <= hi) out.push({ x, y });
    }
  }
  return out;
}

function onHexClick(x, y) {
  const clicked = unitAt(state, x, y);
  if (targeting) {
    const u = unitById(state, targeting.unitId);
    if (targetTiles().has(key(x, y))) {
      if (targeting.action === 'move') planMove(state, u, x, y);
      else if (targeting.action === 'device') planDevice(state, u, x, y, { watchAct: targeting.watchAct, skill: targeting.skill });
      else planAttack(state, u, x, y);
    }
    targeting = null; // 범위 안 = 확정, 범위 밖 = 취소
    return render();
  }
  if (focusId != null) {
    if (clicked && clicked.id !== focusId) return focusUnit(clicked);
    return closeFocus();
  }
  if (clicked) focusUnit(clicked);
}

function onStart() {
  if (!planning()) return;
  focusId = null;
  targeting = null;
  setTimeline(false);
  if (responding()) return battleStep();
  if (!state.detected) planSide(state, aiSide()); // 감지된 뒤에도 적의 선택은 그대로
  proceed();
}

/** 확정 → (감지 공개) → (추가 행동 처리) → 전투 */
function proceed() {
  const result = confirmPlans(state);
  if (result === 'detected') return showDetection();
  if (result === 'bonus') {
    revealing = true;
    playEvents();
    render();
    showBanner('추가 행동');
    timer = setTimeout(() => {
      revealing = false;
      if (state.winner) showResult();
      else proceed();
    }, 1300);
    return;
  }
  render();
  showBanner('전투 개시');
  timer = setTimeout(battleStep, 900);
}

/** 감지 연출: 행동 확정 → 위험 감지 → 공개된 행동을 보며 재선택 또는 추가 행동 (노려진 아군이 없으면 바로 전투) */
function showDetection() {
  revealing = true;
  const shown = state.revealed;
  state.revealed = [];
  render();
  showBanner('행동 확정');
  timer = setTimeout(() => {
    state.revealed = shown;
    render();
    showBanner('위험 감지!', 'danger');
    timer = setTimeout(() => {
      revealing = false;
      if (reselecting() || choosingBonus()) render();
      else proceed();
    }, 1200);
  }, 1100);
}

function battleStep() {
  runNextTick(state);
  playEvents();
  render();
  if (state.response && Object.keys(state.response.plans).some((id) => unitById(state, Number(id)).side === human())) {
    showBanner('적 행동 감지!', 'danger'); // 대응을 고르고 확정하면 onStart 에서 이어짐
  } else if (state.phase === 'execute') {
    timer = setTimeout(battleStep, GAME_DATA.rules.tickDelayMs);
  } else if (state.winner) {
    timer = setTimeout(showResult, 900);
  } else {
    showBanner(`${state.turn}턴`);
  }
}

function showResult() {
  const w = state.winner;
  setTimeline(false);
  $('result-title').textContent = w === 'draw' ? '무승부' : w === human() ? '승리' : '패배';
  $('result-sub').textContent = w === 'draw' ? '승부가 나지 않았습니다' : `${sideName(state, w)}이(가) ${state.turn}턴에 전장을 차지했습니다`;
  $('result').hidden = false;
}

function showBanner(text, cls = '') {
  const b = $('banner');
  b.textContent = text;
  b.className = cls;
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
      <rect class="hp" x="${-r}" y="${r + 3}" width="${r * 2}" height="5" rx="2.5" fill="#5bd986"/>
      <g class="ready" style="display:none"><circle cx="${r * 0.8}" cy="${-r * 0.8}" r="8" fill="#f2c14e" stroke="#000" stroke-width="1.5"/>
      <text x="${r * 0.8}" y="${-r * 0.8}" style="font-size:11px;fill:#000">✓</text></g>
      <g class="charging" style="display:none"><circle cx="${r * 0.8}" cy="${r * 0.55}" r="9"/>
      <text x="${r * 0.8}" y="${r * 0.55}">⚡</text></g>
      <g class="stun" style="display:none"><rect x="-19" y="${-r - 15}" width="38" height="17" rx="8.5"/>
      <text y="${-r - 6}">기절</text></g>
      <g class="mark" style="display:none"><circle cx="${-r * 0.8}" cy="${-r * 0.8}" r="9"/>
      <text x="${-r * 0.8}" y="${-r * 0.8}">◉</text></g>`;
    units.appendChild(g);
  }
  svg.replaceChildren(tiles, svgEl('g', { class: 'ovl' }), units, svgEl('g', { class: 'fx' }));
}

function render() {
  if (!state) return;
  if (!planning()) { focusId = null; targeting = null; }
  renderOverlay();
  renderUnits();
  renderZoom();
  renderPanels();
  renderTimeline();
  renderHud();
  renderReselect();
  const log = $('log');
  log.innerHTML = state.log.map((l) => `<li>${l}</li>`).join('');
  log.parentElement.scrollTop = log.parentElement.scrollHeight;
}

/** 선택한 캐릭터를 화면 가운데에 두고 150% 확대 */
function renderZoom() {
  const svg = $('board');
  const u = focusId == null ? null : unitById(state, focusId);
  if (!u) {
    svg.style.transform = `translate(${pan.x}px, ${pan.y}px)`;
    return;
  }
  // 변환 전 레이아웃 기준으로 계산 (viewBox → 요소 픽셀, preserveAspectRatio: meet + 가운데 정렬)
  const field = $('field');
  const fs = getComputedStyle(field);
  const padL = parseFloat(fs.paddingLeft);
  const padT = parseFloat(fs.paddingTop);
  const vb = svg.viewBox.baseVal;
  const cw = svg.clientWidth;
  const ch = svg.clientHeight;
  const k = Math.min(cw / vb.width, ch / vb.height);
  const ox = (cw - vb.width * k) / 2 - vb.x * k;
  const oy = (ch - vb.height * k) / 2 - vb.y * k;
  const { cx, cy } = hexCenter(u.x, u.y, HEX);
  const px = cx * k + ox;
  const py = cy * k + oy;
  const tx = field.clientWidth / 2 - padL - px * ZOOM;
  const ty = field.clientHeight / 2 - padT - py * ZOOM;
  svg.style.transform = `translate(${tx + zoomPan.x}px, ${ty + zoomPan.y}px) scale(${ZOOM})`;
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
    g.querySelector('.acting').style.display = state.currentTick != null && p?.timing === state.currentTick && u.hp > 0 && planVisible(u) ? '' : 'none';
    g.querySelector('.ready').style.display = planning() && u.side === human() && isReady(u) ? '' : 'none';
    g.querySelector('.mark').style.display = u.hp > 0 && (isMarked(state, u) || state.revealed.includes(u.id)) ? '' : 'none';
    g.querySelector('.stun').style.display = u.hp > 0 && u.stunned ? '' : 'none';
    const stage = stageOf(state, u);
    g.querySelector('.charging text').textContent = stage ? `⚡${stage}` : '⚡';
    g.querySelector('.charging').classList.toggle('staged', stage > 0);
    g.querySelector('.charging').style.display = u.hp > 0 && (stage || u.windup || (p?.skill === 'windup' && p.action === 'device' && planVisible(u))) ? '' : 'none';
    g.classList.toggle('can-bonus', planning() && !!(state.bonus ?? state.response)?.plans[u.id]);
    g.classList.toggle('detected', (state.phase === 'plan' && state.revealed.includes(u.id)) || !!state.response?.threats.some((t) => t.enemyId === u.id));
  }
}

/** 행동을 정했는지. 감시 구역이 있는 주시자는 대기해도 감시를 유지하므로 정한 것으로 봄 */
const isReady = (u) => !!planOf(state, u) && (planOf(state, u).action !== 'none' || !!zoneOf(state, u));

function renderOverlay() {
  const svg = $('board');
  const ovl = svg.querySelector('.ovl');
  svg.classList.toggle('targeting', !!targeting);
  const parts = [];
  const cls = { move: 'hl-move', attack: 'hl-attack', device: 'hl-device' }[targeting?.action];

  // 증기 장막
  for (const b of state.barriers ?? []) {
    const { cx, cy } = hexCenter(b.x, b.y, HEX);
    parts.push(`<polygon class="barrier" points="${hexCorners(cx, cy, HEX - 3)}"/>`);
    parts.push(`<text class="barrier-t" x="${cx}" y="${cy + HEX * 0.62}">장막</text>`);
  }
  // 감시 구역 (턴이 지나도 유지)
  for (const z of state.zones) {
    const p = planOf(state, unitById(state, z.watcherId));
    const ending = p && !['none', 'charge'].includes(p.action) && (state.currentTick == null || p.timing < state.currentTick);
    parts.push(...zoneParts(z, z.radius, true, ending && z.side === human() ? `◉ 감시 ~${p.timing + 1}까지` : `◉ 감시 중${z.aura === 'noCharge' && state.turnMode === 'stage' ? ' · 충전 불가' : ''}`));
  }
  // 충전의 목표 칸 (준비 중이거나 충전을 끝낸 캐릭터. 발사 계획은 아래에서 따로 그림)
  for (const u of aliveUnits(state)) {
    if (!windupVisible(u)) continue;
    const p = planOf(state, u);
    const preparing = p?.action === 'device' && p.skill === 'windup';
    if (preparing) parts.push(...windupParts(p.target, '⚡ 준비 · 턴 끝'));
    else if (u.windup && !(p?.action === 'device' && p.skill === 'fire' && planVisible(u))) parts.push(...windupParts(u.windup, '⚡ 목표 칸'));
  }
  if (targeting) {
    for (const c of rangeTiles(unitById(state, targeting.unitId))) {
      const { cx, cy } = hexCenter(c.x, c.y, HEX);
      parts.push(`<polygon class="hl-range" points="${hexCorners(cx, cy, HEX - 4)}"/>`);
    }
  }
  for (const k of targetTiles()) {
    const [x, y] = k.split(',').map(Number);
    const { cx, cy } = hexCenter(x, y, HEX);
    parts.push(`<polygon class="${cls}" points="${hexCorners(cx, cy, HEX - 4)}"/>`);
  }
  const hi = targeting ? unitById(state, targeting.unitId) : focusId != null ? unitById(state, focusId) : null;
  if (hi) {
    const { cx, cy } = hexCenter(hi.x, hi.y, HEX);
    parts.push(`<polygon class="hl-sel" points="${hexCorners(cx, cy, HEX - 2)}"/>`);
  }

  // 계획 표시 (내 캐릭터는 항상, 적은 전투 단계에서만). 이미 실행된 행동은 숨김
  const shown = aliveUnits(state).flatMap((u) => {
    const res = state.response?.plans[u.id];
    if (res && res.action !== 'none') return [[u, res]]; // 대응을 고르면 원래 행동은 하지 않음
    const bonus = bonusOf(u);
    return bonus ? [...(bonus.breaks ? [] : [[u, planOf(state, u)]]), [u, bonus]] : [[u, planOf(state, u)]];
  });
  for (const [u, p] of shown) {
    if (!p || !planVisible(u)) continue;
    const when = p.bonus ? '추가' : p.response ? '대응' : p.timing;
    // 대응을 고르는 동안에는 지금 시기의 행동이 아직 실행 전
    if (!p.response && state.currentTick != null && (p.timing > state.currentTick || (p.timing === state.currentTick && !responding()))) continue;
    const color = sideColor(u.side);
    const from = hexCenter(u.x, u.y, HEX);
    if (p.action === 'move' && p.path.length) {
      const pts = [{ x: u.x, y: u.y }, ...p.path].map((c) => hexCenter(c.x, c.y, HEX)).map((c) => `${c.cx},${c.cy}`).join(' ');
      const end = hexCenter(p.path.at(-1).x, p.path.at(-1).y, HEX);
      parts.push(`<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>`);
      parts.push(`<circle cx="${end.cx}" cy="${end.cy}" r="${HEX * 0.45}" fill="${color}33" stroke="${color}" stroke-width="2.5" stroke-dasharray="5 4"/>`);
      parts.push(`<text x="${end.cx}" y="${end.cy + 5}" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">${when}</text>`);
    }
    if (p.action === 'charge') {
      parts.push(`<text class="plan-label" x="${from.cx}" y="${from.cy - HEX * 0.72}" fill="${WINDUP_COLOR}">⚡ 충전 · ${when}</text>`);
      continue;
    }
    const acts = ['attack', 'device'].includes(p.action);
    const prep = p.skill === 'windup'; // 준비는 실행할 때 거리를 따지지 않음
    const aim = acts ? planAim(state, u, p) : null;
    // 지금 위치 기준의 목표 칸. 사거리를 벗어나 있으면 계획한 곳에 '취소 예정'으로 표시
    const now = acts && !prep ? aimCell(state, u, p) : null;
    const lost = acts && !prep && !now;
    const followed = lost && aim === 'unit' ? unitById(state, p.targetId) : null;
    const cell = now ?? followed ?? p.target;
    if (aim === 'line') {
      for (const n of planLine(state, u, p)) {
        const c = hexCenter(n.x, n.y, HEX);
        parts.push(`<polygon class="line-path" points="${hexCorners(c.cx, c.cy, HEX - 8)}" stroke="${p.action === 'attack' ? '#ffae2b' : DEVICE_COLOR}"/>`);
      }
    }
    const lostText = lost ? ' · 사거리 밖' : '';
    if (p.action === 'attack') {
      const t = hexCenter(cell.x, cell.y, HEX);
      parts.push(`<line x1="${from.cx}" y1="${from.cy}" x2="${t.cx}" y2="${t.cy}" stroke="#ffae2b" stroke-width="3" stroke-dasharray="7 5" opacity="0.9"/>`);
      parts.push(`<polygon points="${hexCorners(t.cx, t.cy, HEX - 6)}" fill="#ffae2b22" stroke="#ffae2b" stroke-width="3"/>`);
      const ch = p.bonus ? 0 : chargeOf(state, u);
      parts.push(`<text x="${t.cx}" y="${t.cy - HEX * 0.45}" text-anchor="middle" font-size="13" font-weight="800" fill="#ffd48a">${when}${ch ? ` ⚡${ch}` : ''}${lostText}</text>`);
    }
    if (p.action === 'device' && isWatchDev(deviceOf(state, u))) {
      parts.push(...watchPlanParts(u, p));
      continue;
    }
    if (p.action === 'device' && p.skill === 'windup') continue; // 위에서 그림
    if (p.action === 'device') {
      const dev = planDeviceOf(state, u, p);
      const col = p.skill === 'fire' ? WINDUP_COLOR : DEVICE_COLOR;
      const label = { fire: '⚡ 발사', push: '밀치기' }[p.skill] ?? dev.name;
      const t = hexCenter(cell.x, cell.y, HEX);
      if (cell.x !== u.x || cell.y !== u.y) {
        parts.push(`<line x1="${from.cx}" y1="${from.cy}" x2="${t.cx}" y2="${t.cy}" stroke="${col}" stroke-width="3" stroke-dasharray="3 5" stroke-linecap="round" opacity="0.9"/>`);
      }
      parts.push(`<polygon points="${hexCorners(t.cx, t.cy, HEX - 6)}" fill="${col}22" stroke="${col}" stroke-width="3"/>`);
      const to = dev.kind === 'push' && (cell.x !== u.x || cell.y !== u.y) && pushDest(state, u, cell);
      if (to) {
        const c = hexCenter(to.x, to.y, HEX);
        parts.push(`<line x1="${t.cx}" y1="${t.cy}" x2="${c.cx}" y2="${c.cy}" stroke="${DEVICE_COLOR}" stroke-width="5" stroke-linecap="round"/>`);
        parts.push(`<circle cx="${c.cx}" cy="${c.cy}" r="${HEX * 0.35}" fill="${DEVICE_COLOR}33" stroke="${DEVICE_COLOR}" stroke-width="2.5" stroke-dasharray="4 3"/>`);
      }
      if (dev.kind === 'blast') {
        for (const n of hexNeighbors(p.target.x, p.target.y)) {
          if (n.x < 0 || n.y < 0 || n.x >= state.width || n.y >= state.height) continue;
          const c = hexCenter(n.x, n.y, HEX);
          parts.push(`<polygon points="${hexCorners(c.cx, c.cy, HEX - 8)}" fill="${col}14" stroke="${col}88" stroke-width="1.5" stroke-dasharray="3 3"/>`);
        }
      }
      const self = cell.x === u.x && cell.y === u.y;
      parts.push(`<text class="plan-label" x="${t.cx}" y="${t.cy + (self ? HEX * 1.05 : -HEX * 0.42)}" fill="${col}">${label} · ${when}${lostText}</text>`);
    }
  }
  // 전투 중 켜져 있는 예측 (주시자의 시기가 지난 뒤에도 턴 끝까지 유지)
  for (const w of state.watches ?? []) {
    const u = unitById(state, w.watcherId);
    if (u) parts.push(...watchPlanParts(u, { target: { x: w.x, y: w.y }, timing: w.timing, watchAct: w.act, allyId: w.allyId }, true));
  }
  ovl.innerHTML = parts.join('');
}

/** 충전의 목표 칸과 주변 6칸 */
function windupParts(target, label) {
  const out = [];
  const cells = [target, ...hexNeighbors(target.x, target.y)].filter((n) => n.x >= 0 && n.y >= 0 && n.x < state.width && n.y < state.height);
  cells.forEach((n, i) => {
    const c = hexCenter(n.x, n.y, HEX);
    out.push(`<polygon class="windup-zone${i ? '' : ' center'}" points="${hexCorners(c.cx, c.cy, HEX - (i ? 8 : 5))}"/>`);
  });
  const t = hexCenter(target.x, target.y, HEX);
  out.push(`<text class="plan-label" x="${t.cx}" y="${t.cy - HEX * 0.72}" fill="${WINDUP_COLOR}">${label}</text>`);
  return out;
}

/** 구역 칸들과 가운데 칸 아래쪽의 이름표 */
function zoneParts(center, radius, armed, label) {
  const out = [];
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      if (hexDistance(center, { x, y }) > radius) continue;
      const c = hexCenter(x, y, HEX);
      out.push(`<polygon class="watch-zone${armed ? ' armed' : ''}" points="${hexCorners(c.cx, c.cy, HEX - 5)}"/>`);
    }
  }
  const t = hexCenter(center.x, center.y, HEX);
  out.push(`<text class="plan-label" x="${t.cx}" y="${t.cy - HEX * 0.72}" fill="${WATCH_COLOR}">${label}</text>`);
  return out;
}

/** 주시자의 예측 계획 표시: 구역형은 구역, 표적형은 지킬 아군, 시기형은 시기 */
function watchPlanParts(u, p, armed = false) {
  const dev = armed ? deviceOf(state, u) : skillOf(state, u);
  const out = [];
  const cls = `watch-zone${armed ? ' armed' : ''}`;
  if (isSurveil(dev)) {
    out.push(...zoneParts(p.target, dev.radius ?? 1, false, p.bonus ? '◉ 감시 · 추가' : p.response ? '◉ 감시 · 대응' : `◉ 감시 ${p.timing}부터`));
  } else if (dev.mode === 'zone') {
    out.push(...zoneParts(p.target, dev.radius ?? 1, armed, `⌖ ${WATCH_ACT_NAME[p.watchAct]} · ${p.timing}~`));
  } else if (dev.mode === 'target') {
    const ally = unitById(state, p.allyId);
    if (ally && ally.hp > 0) {
      const c = hexCenter(ally.x, ally.y, HEX);
      out.push(`<polygon class="${cls}" points="${hexCorners(c.cx, c.cy, HEX - 3)}"/>`);
      out.push(`<text class="plan-label" x="${c.cx}" y="${c.cy - HEX * 0.78}" fill="${WATCH_COLOR}">⌖ 엄호 · ${p.timing}~</text>`);
    }
  } else {
    const c = hexCenter(u.x, u.y, HEX);
    out.push(`<text class="plan-label" x="${c.cx}" y="${c.cy + HEX * 1.05}" fill="${WATCH_COLOR}">⌖ 시기 ${p.timing} 주시</text>`);
  }
  return out;
}

/** 이번 시기의 공격·장치 결과를 화면 효과로 보여준다. */
function playEvents() {
  const fx = $('board').querySelector('.fx');
  const pop = (x, y, cls, text) => {
    const { cx, cy } = hexCenter(x, y, HEX);
    const t = svgEl('text', { class: cls, x: cx, y: cy - HEX * 0.6 });
    t.textContent = text;
    fx.append(t);
    setTimeout(() => t.remove(), 1100);
  };
  const strike = (a, x, y, color) => {
    const from = hexCenter(a.x, a.y, HEX);
    const to = hexCenter(x, y, HEX);
    const line = svgEl('line', { class: 'strike', x1: from.cx, y1: from.cy, x2: to.cx, y2: to.cy, stroke: color, 'stroke-width': 3, 'stroke-linecap': 'round' });
    fx.append(line);
    setTimeout(() => line.remove(), 700);
  };
  for (const e of state.events ?? []) {
    if (e.type === 'hit') {
      const v = unitById(state, e.victimId);
      strike(unitById(state, e.attackerId), v.x, v.y, '#ffd24d');
      pop(v.x, v.y, 'dmg', `-${e.damage}`);
    } else if (e.type === 'miss') {
      strike(unitById(state, e.attackerId), e.x, e.y, '#8894a8');
      pop(e.x, e.y, 'miss', '빗나감');
    } else if (e.type === 'device') {
      strike(unitById(state, e.attackerId), e.x, e.y, DEVICE_COLOR);
      const { cx, cy } = hexCenter(e.x, e.y, HEX);
      const ring = svgEl('polygon', { class: 'pulse', points: hexCorners(cx, cy, HEX - 2) });
      fx.append(ring);
      setTimeout(() => ring.remove(), 800);
    } else if (e.type === 'heal') {
      const u = unitById(state, e.unitId);
      pop(u.x, u.y, 'healfx', `+${e.amount}`);
    } else if (e.type === 'status') {
      const u = unitById(state, e.unitId);
      pop(u.x, u.y, 'statusfx', e.text);
    }
  }
}

// ---------- 양옆 패널 ----------

function renderPanels() {
  const L = $('panel-left');
  const R = $('panel-right');
  const u = focusId == null ? null : unitById(state, focusId);
  L.classList.toggle('open', !!u);
  const canAct = !!u && u.side === human() && planning() && canPlan(state, u);
  R.classList.toggle('open', canAct);
  if (!u) return;

  const s = stats(state, u);
  const p = planOf(state, u);
  let plan = '';
  if (p && planVisible(u)) {
    plan = p.action === 'none' ? (zoneOf(state, u) ? '대기 · 감시 유지' : u.side === human() && state.phase === 'plan' ? '아직 행동을 정하지 않음' : `대기 · 시기 ${p.timing}`) : `${ACTION_NAME[p.action]} · 시기 ${p.timing}`;
    if (p.action === 'device') plan = deviceLabel(u, p);
    if (p.action === 'charge') plan = `충전 (${stageOf(state, u) + 1}단계로) · 시기 ${p.timing}${chargeBlocked(state, u) ? '<br><b class="warn">지금은 감시 구역 안이라 충전에 실패해요</b>' : ''}`;
    if (p.responded) plan = '감시 대응으로 이미 행동함';
    if (p.action === 'none' && u.windup) plan = '대기 · 충전 유지';
    if (p.action === 'device' && isWatchDev(deviceOf(state, u))) plan += `<br>${watchSummary(u, p)}`;
    if (p.action === 'attack') {
      const ch = chargeOf(state, u);
      if (ch) plan += ` · 충전 ${ch}단계 (+${chargeBonus(state, ch)})`;
      const at = aimCell(state, u, p);
      const v = at && unitAt(state, at.x, at.y);
      plan += !at ? '<br>지금은 대상이 사거리 밖' : attackAim(state, u) === 'line' && !(v && v.side !== u.side) ? '<br>지금은 그 방향에 적이 없음' : v && v.side !== u.side ? `<br>지금 그 칸의 ${stats(state, v).name}에게 ${computeDamage(state, u, v)} 피해` : '<br>지금은 빈 칸';
    }
  } else {
    plan = `행동 시기는 1~${speedOf(state, u)} 중 하나 (전투 시작 후 공개)`;
  }
  const bonus = bonusOf(u);
  if (state.bonus?.plans[u.id]) {
    const what = !bonus ? '아직 고르지 않음' : bonus.action === 'device' ? `[${planDeviceOf(state, u, bonus).name}]` : ACTION_NAME[bonus.action];
    plan = `<b>추가 행동:</b> ${what}<br><b>원래 행동:</b> ${plan}${bonus?.breaks && p.action !== 'none' ? '<br><b class="warn">추가 행동을 하면 원래 행동이 취소돼요</b>' : ''}`;
  }
  const res = state.response?.plans[u.id];
  if (res) {
    const what = res.action === 'none' ? '바꾸지 않음' : res.action === 'device' ? `[${planDeviceOf(state, u, res).name}]` : ACTION_NAME[res.action];
    plan = `<b>대응 행동:</b> ${what}<br><b>원래 행동:</b> ${plan}${res.action === 'none' ? '' : '<br><b class="warn">원래 행동 대신 대응 행동을 바로 해요</b>'}`;
  }
  L.innerHTML = `
    <h3>캐릭터 정보</h3>
    <div class="portrait" style="background:${sideColor(u.side)}">${s.symbol}</div>
    <div class="name">${s.name}</div>
    <div class="side"><b class="role">${s.role ?? ''}</b> · ${sideName(state, u.side)}</div>
    <div class="desc">${s.description ?? ''}${s.weapon ? `<br><small>무기: ${s.weapon}</small>${aimTag(attackAim(state, u))}` : ''}</div>
    <div class="hpbar"><i style="width:${(100 * u.hp) / s.hp}%"></i></div>
    <div class="stats">
      <div>HP<b>${u.hp} / ${s.hp}</b></div><div>속도<b>${speedOf(state, u)}</b></div>
      <div>사거리<b>${attackAim(state, u) === 'line' ? s.range[1] : `${s.range[0]}~${s.range[1]}`}</b></div><div>피해<b>${s.damage}${attackBoost(state, u) ? ` <em>+${attackBoost(state, u)}</em>` : ''}</b></div>
      <div>방어<b>${s.defense ?? 0}</b></div><div>이동<b>${GAME_DATA.rules.moveRange}칸</b></div>
    </div>
    ${heavyOf(state, u) ? `<div class="dev-line"><b>큰 기술 · ${heavyOf(state, u).name}</b>${aimTag(skillAim(state, heavyOf(state, u)))}<br>준비 1턴 뒤 발사. ${heavyOf(state, u).description}</div>` : s.device ? `<div class="dev-line"><b>장치 · ${s.device.name}${isWatchDev(s.device) ? ` (${WATCH_MODE_NAME[s.device.mode]})` : ''}</b>${aimTag(skillAim(state, s.device))} ${deviceDesc(s.device)}
      <small>${u.cooldown > 0 ? `재충전 중 (${u.cooldown}턴)` : '사용 가능'}</small></div>` : ''}
    ${pushOf(state, u) ? `<div class="dev-line"><b>밀치기 · ${pushOf(state, u).name}</b>${aimTag(skillAim(state, pushOf(state, u)))} ${pushText(u)}</div>` : ''}
    ${stageOf(state, u) ? `<div class="windup-line">⚡ 충전 ${stageOf(state, u)}단계: 다음 기술 1회가 강해져요. 이동이나 대기로는 사라지지 않아요.</div>` : ''}
    ${chargeBlocked(state, u) ? '<div class="mark-line">◉ 감시 구역 안: 충전할 수 없음</div>' : ''}
    ${u.windup ? `<div class="windup-line">⚡ 충전 중: ${u.side === human() ? '발사할 수 있어요. 이동이나 공격을 하면 풀려요.' : windupVisible(u) ? '이번 턴부터 발사할 수 있고, 목표 칸이 드러났어요.' : '이번 턴부터 발사할 수 있어요. 목표 칸은 알 수 없어요.'}</div>` : ''}
    ${isMarked(state, u) ? '<div class="mark-line">◉ 감시 표식: 이번 턴 행동을 확정하면 이 캐릭터의 행동이 공개됨</div>' : ''}
    <div class="plan-line">${plan}</div>`;

  if (!canAct) return;
  const ep = editPlanOf(state, u);
  const extra = choosingBonus();
  const swap = responding();
  const dev = deviceOf(state, u);
  const ready = deviceReady(state, u);
  const maxCh = !canCharge(state, u) ? 0 : Math.min(GAME_DATA.rules.charge?.maxStage ?? 0, speedOf(state, u) - 1);
  const chargeTip = extra ? ' · 충전 없음' : maxCh > 0 ? ` · 시기를 낮출수록 충전 (최대 +${chargeBonus(state, maxCh)})` : '';
  const holding = zoneOf(state, u);
  const noTarget = dev && skillAim(state, dev) === 'unit' && !deviceTiles(state, u, null).length;
  let devBtns = '';
  if (isSurveil(dev)) {
    devBtns = `<button class="act-btn watch${ep.action === 'device' ? ' cur' : ''}" data-act="device" ${ready ? '' : 'disabled'}>
      <b>${holding ? '감시 구역 옮기기' : '감시 구역 정하기'}</b><small>${ready ? deviceDesc(dev) : `재충전 중 · ${u.cooldown}턴 뒤 사용 가능`}</small>${chargeNote(u, dev.charge, dev.kind)}</button>`;
  } else if (dev && isWatchDev(dev) && dev.mode === 'zone') {
    devBtns = WATCH_ACTS.map((a) => `<button class="act-btn watch${ep.action === 'device' && ep.watchAct === a ? ' cur' : ''}" data-act="device" data-watch="${a}" ${ready ? '' : 'disabled'}>
      <b>예측: 구역 ${WATCH_ACT_NAME[a]}</b><small>${ready ? `구역에서 ${WATCH_ACT_NAME[a]}한 적 → ${PENALTY_NAME[watchPenalty(state, dev, a)] ?? '효과 없음'}` : `재충전 중 · ${u.cooldown}턴 뒤 사용 가능`}</small></button>`).join('');
  } else if (heavyOf(state, u)) {
    const h = heavyOf(state, u);
    const cur = (sk) => (ep.action === 'device' && ep.skill === sk ? ' cur' : '');
    if (u.windup) devBtns += `<button class="act-btn windup${cur('fire')}" data-act="device" data-skill="fire" ${deviceReady(state, u, 'fire') ? '' : 'disabled'}><b>발사: ${h.name}${aimTag(skillAim(state, h))}</b><small>${deviceReady(state, u, 'fire') ? '고정한 칸으로 발사. 시기는 행동 시기 패널에서 정함' : '고정한 칸이 사거리 밖이라 발사할 수 없음'}</small></button>`;
    if (!extra) devBtns += `<button class="act-btn windup${cur('windup')}" data-act="device" data-skill="windup"><b>${u.windup ? '다시 준비' : '준비'}: ${h.name}${u.windup ? '' : aimTag(skillAim(state, h))}</b><small>${u.windup ? '지금 충전을 버리고 새 칸에 조준 (1턴)' : `이번 턴은 충전, 다음 턴부터 발사. 목표 칸은 바꿀 수 없음. ${h.description}`}</small></button>`;
  } else if (dev) {
    devBtns = `<button class="act-btn ${isWatchDev(dev) ? 'watch' : 'device'}${ep.action === 'device' && !ep.skill ? ' cur' : ''}" data-act="device" ${ready && !noTarget ? '' : 'disabled'}>
      <b>${isWatchDev(dev) ? '예측' : '장치'}: ${dev.name}${aimTag(skillAim(state, dev))}</b><small>${ready && !noTarget ? deviceDesc(dev) : ready ? `사거리 안에 ${dev.kind === 'heal' ? '아군' : '적'}이 없음` : `재충전 중 · ${u.cooldown}턴 뒤 사용 가능`}</small>${chargeNote(u, dev.charge, dev.kind)}</button>`;
  }
  const push = pushOf(state, u);
  if (push) devBtns += `<button class="act-btn device${ep.action === 'device' && ep.skill === 'push' ? ' cur' : ''}" data-act="device" data-skill="push"><b>밀치기: ${push.name}${aimTag(skillAim(state, push))}</b><small>${pushText(u)}</small>${chargeNote(u, push.charge, 'push')}</button>`;
  const atkAim = attackAim(state, u);
  const canReach = attackableTiles(state, u).length > 0;
  const attackBtn = `<button class="act-btn attack${ep.action === 'attack' ? ' cur' : ''}" data-act="attack" ${canReach ? '' : 'disabled'}><b>공격${aimTag(atkAim)}</b><small>${canReach ? `${aimTip(atkAim)}${atkAim === 'line' ? `길이 ${s.range[1]}칸` : `사거리 ${s.range[0]}~${s.range[1]}`} · 피해 ${s.damage}${chargeTip}` : '사거리 안에 적이 없음'}</small>${chargeNote(u, s.charge, 'attack')}</button>`;
  const n = stageOf(state, u);
  const chargeBtn = state.turnMode !== 'stage' || extra ? '' : `<button class="act-btn windup${ep.action === 'charge' ? ' cur' : ''}" data-act="charge" ${canChargeUp(state, u) ? '' : 'disabled'}><b>충전 ${n}/${maxStage(state)}</b><small>${!canChargeUp(state, u) ? '이미 최대 단계예요' : `이번 턴의 행동으로 1단계 충전. 기술을 쓸 때까지 남아요${chargeBlocked(state, u) ? '. 지금은 감시 구역 안이라 실패해요' : ''}`}</small></button>`;
  R.innerHTML = `
    <h3>${swap ? '대응 행동 · 바로 수행' : extra ? '추가 행동 · 전투 시작 전' : reselecting() ? '행동 다시 선택' : '행동 선택'}</h3>
    ${u.windup ? '<p class="hold-note">이동이나 공격을 하면 그 시기에 충전이 풀려요.</p>' : ''}
    ${holding ? '<p class="hold-note">이동이나 공격을 하면 그 시기에 감시가 끝나요.</p>' : ''}
    <button class="act-btn move${ep.action === 'move' ? ' cur' : ''}" data-act="move"><b>이동</b><small>인접한 칸으로 ${GAME_DATA.rules.moveRange}칸</small></button>
    ${extra && state.bonus.moveOnly ? '' : attackBtn + devBtns + chargeBtn}
    <button class="act-btn${ep.action === 'none' ? ' cur' : ''}" data-act="none"><b>${swap ? '바꾸지 않기' : extra ? '추가 행동 안 함' : '대기'}</b><small>${swap ? '원래 정한 행동을 그 시기에 그대로 함' : extra ? '원래 행동만 그대로 함' : holding ? '지금 감시 구역을 그대로 유지' : u.windup ? '충전을 그대로 유지' : '이번 턴은 아무것도 하지 않음'}</small></button>
    <button class="close ghost" data-act="close">닫기 (Esc)</button>`;
  R.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.act === 'close') closeFocus();
    else chooseAction(b.dataset.act, b.dataset.watch, b.dataset.skill);
  }));
}

/** 밀치기 설명. 세 유형에서는 충돌 규칙이 더해짐 */
const pushText = (u) => (state.aimMode === 'typed'
  ? '고른 방향의 옆 칸 적을 1칸 밀어낸다. 밀려날 칸에 다른 캐릭터가 있으면 밀리지 않고 충돌해 기절하고, 그 적의 예정 행동이 취소된다. 피해는 없다.'
  : pushOf(state, u).description);

/** 장치 행동의 이름과 시기 (충전 준비는 시기가 없음) */
function deviceLabel(u, p) {
  const name = planDeviceOf(state, u, p).name;
  if (p.skill === 'windup') return `충전 준비 [${name}] · 턴 끝에 완료`;
  return `${{ fire: '발사', push: '밀치기' }[p.skill] ?? '장치'} [${name}] · 시기 ${p.timing}`;
}

/** 장치 설명. 예측은 방식(mode)에 따라 설명을 만들어 씀 (설정에서 방식을 바꿀 수 있으므로) */
function deviceDesc(dev) {
  if (!isWatchDev(dev)) return dev.description ?? '';
  if (isSurveil(dev)) {
    const effect = dev.mode === 'respond'
      ? `구역 안의 적이 아군을 노리는 순간, 아직 행동하지 않은 그 아군이 행동을 바꿔 바로 수행할 수 있다.${dev.aura === 'noCharge' ? ' 구역 안의 적은 충전할 수 없다.' : ''}`
      : dev.mode === 'basic'
      ? '구역 안의 적은 충전 보너스와 장치의 부가 효과가 빠진다.'
      : `턴이 끝날 때 구역 안의 적에게 표식. 다음 턴에 양쪽이 행동을 확정하면 표식 붙은 적의 행동이 공개되고, ${{
        detect: '행동 선택 단계로 돌아가 다시 고를 수 있다.',
        detectMove: '그 행동에 노려진 아군은 전투 전에 1칸 추가로 이동할 수 있다. 원래 행동의 범위를 벗어나면 그 행동은 취소된다.',
        detectAct: '그 행동에 노려진 아군은 전투 전에 이동·공격·장치 중 하나를 추가로 할 수 있다. 원래 행동을 할 수 없게 되면 취소된다.',
      }[dev.mode]}`;
    return `목표 칸과 주변 ${dev.radius ?? 1}칸을 감시한다. 이동이나 공격을 할 때까지 턴이 지나도 유지. ${effect}`;
  }
  const pens = WATCH_ACTS.map((a) => [a, watchPenalty(state ?? { data: GAME_DATA }, dev, a)]).filter(([, v]) => v)
    .map(([a, v]) => `${WATCH_ACT_NAME[a]} → ${PENALTY_NAME[v]}`).join(', ');
  const head = {
    zone: `구역(목표 칸과 주변 ${dev.radius ?? 1}칸)과 행동 하나를 지목.`,
    timing: '주시자 자신의 행동 시기를 예측 시기로 삼아, 그 시기에 행동한 적을 노림.',
    target: '아군 하나를 지목해, 그 아군을 노린 적을 노림.',
  }[dev.mode] ?? '';
  return `${head} 주시자의 시기부터 이번 턴 끝까지, 걸린 적 전원이 대가를 치른다 (${pens}).`;
}

function watchSummary(u, p) {
  const dev = deviceOf(state, u);
  if (isSurveil(dev)) return `시기 ${p.timing}부터 새 구역 감시`;
  if (dev.mode === 'zone') return `${WATCH_MODE_NAME.zone}: 구역 ${WATCH_ACT_NAME[p.watchAct]} 주시`;
  if (dev.mode === 'target') return `${WATCH_MODE_NAME.target}: ${stats(state, unitById(state, p.allyId)).name} 엄호`;
  return `${WATCH_MODE_NAME.timing}: 시기 ${p.timing}에 행동하는 적 주시`;
}

// ---------- 행동 시기 패널 ----------

function setTimeline(open) {
  const panel = $('tl-panel');
  if (open === tlOpen || panel.classList.contains('opening') || panel.classList.contains('closing')) return;
  tlOpen = open;
  panel.classList.remove('opening', 'closing');
  if (open) {
    panel.hidden = false;
    $('tl-toggle').hidden = true;
    panel.classList.add('opening'); // 애니메이션 중에는 조작 불가 (pointer-events: none)
    panel.addEventListener('animationend', () => panel.classList.remove('opening'), { once: true });
    renderTimeline();
  } else {
    panel.classList.add('closing');
    panel.addEventListener('animationend', () => {
      panel.classList.remove('closing');
      panel.hidden = true;
      $('tl-toggle').hidden = false;
    }, { once: true });
  }
}

function renderTimeline() {
  if (!tlOpen) return;
  const mine = state.units.filter((u) => u.side === human());
  const foes = state.units.filter((u) => u.side !== human());
  const top = maxSpeed(state);
  const speeds = Array.from({ length: top }, (_, i) => top - i); // 왼쪽이 높은 숫자 (먼저 실행)
  const grid = document.createElement('div');
  grid.className = 'tl';
  grid.style.gridTemplateColumns = `170px repeat(${top}, 52px)`;
  const add = (cls, html = '') => {
    const d = document.createElement('div');
    d.className = cls;
    d.innerHTML = html;
    grid.appendChild(d);
    return d;
  };

  add('ch', '');
  for (const sp of speeds) add('ch' + (state.currentTick === sp ? ' now' : ''), sp);

  const cellCls = (sp) => (state.currentTick === sp ? ' now' : '') + (state.currentTick != null && sp > state.currentTick ? ' done' : '');

  for (const u of mine) {
    const s = stats(state, u);
    const p = planOf(state, u);
    const rh = add('rh' + (u.id === focusId ? ' sel' : '') + (u.hp <= 0 ? ' dead' : '') + (planning() && !isReady(u) && u.hp > 0 ? ' todo' : ''),
      `<b style="background:${sideColor(u.side)}">${s.symbol}</b>${s.name}<small class="rrole">${s.role ?? ''}</small>`);
    rh.addEventListener('click', () => focusUnit(u));
    if (u.hp > 0 && p?.action === 'device' && p.skill === 'windup') {
      // 충전 준비 중에는 고를 시기가 없음
      add('c windup-row', '⚡ 충전 준비 중 · 이번 턴은 시기를 정하지 않아요').style.gridColumn = `span ${top}`;
      continue;
    }
    for (const sp of speeds) {
      const c = add('c ' + (sp <= speedOf(state, u) && u.hp > 0 ? 'ok' : 'na') + cellCls(sp));
      c.dataset.unit = u.id;
      c.dataset.speed = sp;
      if (p && u.hp > 0 && p.timing === sp) c.appendChild(makeKnob(u, p));
      if (sp <= speedOf(state, u) && u.hp > 0) {
        c.addEventListener('click', () => { if (setTiming(state, u, sp)) render(); });
      }
    }
  }

  // 적은 한 행에 모아서 표시
  add('rh enemy', `${sideName(state, aiSide())}`);
  for (const sp of speeds) {
    const c = add('c en' + cellCls(sp));
    for (const u of foes) {
      if (u.hp <= 0) continue;
      const s = stats(state, u);
      const hidden = !planVisible(u);
      const at = hidden ? speedOf(state, u) : planOf(state, u)?.timing;
      if (at !== sp) continue;
      const chip = document.createElement('span');
      chip.className = 'chip' + (hidden ? ' hidden' : '');
      chip.style.background = sideColor(u.side);
      chip.textContent = s.symbol;
      chip.title = hidden ? `${s.name}: 최대 시기 ${speedOf(state, u)} (실제 시기는 전투 시작 후 공개)` : `${s.name}: 시기 ${sp}`;
      c.appendChild(chip);
    }
  }
  $('timeline').replaceChildren(grid);
  $('start-btn').disabled = !planning();
  $('start-btn').textContent = responding() ? '대응 확정 ▶' : choosingBonus() ? '추가 행동 확정 ▶' : reselecting() ? '다시 확정 ▶' : '전투 시작 ▶';
}

function makeKnob(u, p) {
  const k = document.createElement('div');
  k.className = 'knob';
  k.style.background = sideColor(u.side);
  const ch = chargeOf(state, u);
  const dev = deviceOf(state, u);
  const skillName = p.action === 'device' && { fire: '발사⚡', push: '밀치기' }[p.skill];
  k.textContent = p.responded ? '대응함' : skillName ? skillName : p.action === 'none' ? (zoneOf(state, u) || u.windup ? '유지' : '대기') : p.action === 'device' && isWatchDev(dev) ? (isSurveil(dev) ? '감시' : '예측') : ACTION_NAME[p.action] + (ch ? `⚡${ch}` : '');
  k.title = `시기 ${p.timing}${ch ? ` · 충전 ${ch}단계` : ''} — 좌우로 끌어서 변경`;
  if (planning() && canPlan(state, u) && !state.bonus && !state.response) k.addEventListener('pointerdown', (e) => dragKnob(e, u, k));
  return k;
}

/** 노브를 끌어 같은 행(캐릭터) 안에서 열을 옮긴다. */
function dragKnob(e, u, knob) {
  e.preventDefault();
  e.stopPropagation();
  knob.classList.add('drag');
  const cells = [...document.querySelectorAll(`.tl .c[data-unit="${u.id}"].ok`)];
  const move = (ev) => {
    // 포인터의 가로 위치(x)와 가장 가까운 칸 — 위아래로 벗어나도 괜찮음
    const target = cells.reduce((best, c) => {
      const r = c.getBoundingClientRect();
      const d = Math.abs(ev.clientX - (r.left + r.width / 2));
      return !best || d < best.d ? { c, d } : best;
    }, null)?.c;
    if (target && target !== knob.parentElement) {
      target.appendChild(knob);
      setTiming(state, u, Number(target.dataset.speed));
      knob.textContent = makeKnob(u, planOf(state, u)).textContent;
      renderOverlay();
      renderPanels();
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

// ---------- HUD ----------

function renderHud() {
  $('turn-num').textContent = state.turn;
  $('mode-tag').textContent = `${TURN_MODES[state.turnMode]?.[0] ?? ''}${state.aimMode === 'typed' ? ' · 세 유형' : ''}`;
  const ph = $('phase');
  if (state.winner) ph.textContent = '전투 종료';
  else if (responding()) ph.innerHTML = `대응 선택 <span class="tick">· 시기 ${state.currentTick}</span>`;
  else if (state.phase === 'execute') ph.innerHTML = `전투 진행 중 <span class="tick">· 시기 ${state.currentTick ?? '…'}</span>`;
  else {
    const mine = aliveUnits(state).filter((u) => u.side === human());
    const ready = mine.filter(isReady).length;
    ph.innerHTML = `${revealing ? '작전 단계' : choosingBonus() ? '추가 행동 단계' : reselecting() ? '재선택 단계' : '작전 단계'} <span class="tick">· ${ready}/${mine.length}</span>`;
  }
  const g = $('guide');
  if (targeting) {
    const name = stats(state, unitById(state, targeting.unitId)).name;
    const dev = deviceOf(state, unitById(state, targeting.unitId));
    let what = { move: '이동할 칸', attack: '공격할 칸', device: '장치를 쓸 칸' }[targeting.action];
    const tu = unitById(state, targeting.unitId);
    const aim = targeting.action === 'attack' ? attackAim(state, tu) : targeting.action === 'device' ? skillAim(state, skillOf(state, tu, targeting.skill)) : null;
    if (aim === 'unit') what = dev?.kind === 'heal' && targeting.action === 'device' ? '수리할 아군' : targeting.action === 'attack' ? '공격할 적' : '장치를 쓸 적';
    if (aim === 'line') what = targeting.action === 'attack' ? '공격할 방향' : '장치를 쓸 방향';
    if (targeting.skill === 'windup') what = '고정할 목표 칸';
    if (targeting.skill === 'push') what = aim === 'line' ? '밀어낼 방향' : '밀어낼 적이 있는 칸';
    if (targeting.action === 'device' && isWatchDev(dev)) what = isSurveil(dev) ? '감시 구역의 가운데 칸' : dev.mode === 'target' ? '엄호할 아군' : `주시할 구역(${WATCH_ACT_NAME[targeting.watchAct]})의 가운데 칸`;
    g.textContent = `${name}: ${what} 선택 · 범위 밖 클릭/우클릭으로 취소`;
  } else {
    g.textContent = '';
  }
}

/** 재선택 안내: 공개된 적의 행동과 다시 확정 버튼 */
function renderReselect() {
  const extra = choosingBonus();
  const swap = responding();
  const open = extra || swap || reselecting();
  const changed = swap && Object.values(state.response.plans).some((p) => p.action !== 'none');
  $('reselect-help').textContent = swap ? '노려진 아군(금색 테두리)을 눌러 바로 할 행동으로 바꿀 수 있어요. 바꾸면 원래 행동은 하지 않아요.'
    : !extra ? '아군의 행동과 시기를 다시 고를 수 있어요. 적의 선택은 바뀌지 않아요.'
    : `노려진 아군(금색 테두리)은 전투 전에 ${state.bonus.moveOnly ? '한 번 이동할' : '한 번 더 행동할'} 수 있어요. 이동해서 원래 행동의 범위를 벗어나면 그 행동은 취소돼요.`;
  $('reselect-go').textContent = swap ? (changed ? '대응 확정 ▶' : '바꾸지 않고 진행 ▶') : extra ? '추가 행동 확정 ▶' : '다시 확정 ▶';
  $('reselect').hidden = !open || revealing || !!targeting || focusId != null;
  $('reselect-list').innerHTML = !open ? '' : (swap ? state.response.threats.map((t) => t.enemyId) : state.revealed).map((id) => {
    const e = unitById(state, id);
    const p = planOf(state, e);
    const c = p.target && (p.skill === 'windup' ? p.target : aimCell(state, e, p));
    const v = c && unitAt(state, c.x, c.y);
    const aimed = swap ? state.response.threats.find((t) => t.enemyId === id).allyIds.map((a) => stats(state, unitById(state, a)).name).join(', ') : v ? stats(state, v).name : '';
    const what = p.action === 'device' ? deviceLabel(e, p) : `시기 ${p.timing} · ${p.action === 'none' ? '대기' : ACTION_NAME[p.action]}${e.windup ? ' (충전 중, 목표 칸 공개)' : ''}`;
    return `<li><b>${stats(state, e).name}</b> ${what}${stageOf(state, e) ? ` ⚡${stageOf(state, e)}` : ''}${aimed ? ` → ${aimed}` : ''}</li>`;
  }).join('');
}

// ---------- 캐릭터 설정 창 ----------

const FIELDS = [
  ['hp', 'HP'], ['speed', '속도'], ['range0', '최소 사거리'], ['range1', '최대 사거리'],
  ['damage', '피해'], ['defense', '방어'], ['devPower', '장치 위력'], ['devCooldown', '장치 재충전'], ['boostAtk', '충전당 공격'], ['boostDev', '충전당 장치'], ['windPower', '턴 충전 위력'],
];

const watcherDevice = () => Object.values(GAME_DATA.characters).find((c) => isWatchDev(c.device)).device;
function renderModeHint() {
  $('set-watch-hint').textContent = deviceDesc({ ...watcherDevice(), mode: $('set-watch-mode').value });
}

function openSettings() {
  const rows = Object.entries(GAME_DATA.characters).map(([id, c]) => {
    const val = (f) => ({ range0: c.range[0], range1: c.range[1], devPower: c.device?.power, devCooldown: c.device?.cooldown, windPower: c.device?.windup?.power, boostAtk: c.charge?.damage, boostDev: c.device?.charge?.power }[f] ?? c[f] ?? 0);
    const cell = (f) => {
      if ((f.startsWith('dev') && !c.device) || (f === 'windPower' && !c.device?.windup) || (f === 'boostDev' && c.device?.charge?.power == null)) return '<td>-</td>';
      const max = f === 'speed' ? ` max="${GAME_DATA.rules.maxSpeed}"` : '';
      return `<td><input type="number" min="0"${max} id="set-${id}-${f}" value="${val(f)}"></td>`;
    };
    return `<tr><th>${c.name}<br><small>${c.role ?? ''}</small></th>${FIELDS.map(([f]) => cell(f)).join('')}</tr>`;
  }).join('');
  $('settings-table').innerHTML = `<tr><th></th>${FIELDS.map(([, l]) => `<th>${l}</th>`).join('')}</tr>${rows}`;
  $('set-watch-mode').innerHTML = Object.entries(WATCH_MODE_NAME).map(([m, n]) =>
    `<option value="${m}"${watcherDevice().mode === m ? ' selected' : ''}>${n}</option>`).join('');
  renderTurnModes();
  $('set-ai-specials').checked = GAME_DATA.rules.aiSpecials;
  renderModeHint();
  $('settings-out').hidden = true;
  $('settings').hidden = false;
}

function readSettings() {
  const o = { version: SETTINGS_VERSION, turnMode: $('set-turn-mode').value, aimMode: $('set-aim-mode').value, aiSpecials: $('set-ai-specials').checked };
  for (const id of Object.keys(GAME_DATA.characters)) {
    const v = (f) => Math.max(0, Number($(`set-${id}-${f}`).value) || 0);
    const r0 = Math.max(1, v('range0'));
    o[id] = {
      hp: Math.max(1, v('hp')), speed: Math.max(1, Math.min(GAME_DATA.rules.maxSpeed, v('speed'))),
      range: [r0, Math.max(r0, v('range1'))], damage: v('damage'), defense: v('defense'), charge: { damage: v('boostAtk') },
    };
    const dev = ORIGINAL_CHARACTERS[id]?.device;
    if (dev) o[id].device = { ...dev, power: v('devPower'), cooldown: v('devCooldown') };
    if (dev?.charge?.power != null) o[id].device.charge = { power: v('boostDev') };
    if (dev?.windup) o[id].device.windup = { ...dev.windup, power: v('windPower') };
    if (isWatchDev(dev)) o[id].device.mode = $('set-watch-mode').value;
  }
  return o;
}

// ---------- 전투 구조 선택 (메뉴와 설정) ----------

function renderTurnModes() {
  for (const [name, modes, cur] of [['turn-mode', TURN_MODES, GAME_DATA.rules.turnMode], ['aim-mode', AIM_MODES, GAME_DATA.rules.aimMode]]) {
    const opts = Object.entries(modes).map(([m, [n]]) => `<option value="${m}"${m === cur ? ' selected' : ''}>${n}</option>`).join('');
    for (const id of [`set-${name}`, `menu-${name}`]) {
      $(id).innerHTML = opts;
      $(`${id}-hint`).textContent = modes[cur][1];
    }
  }
}
$('set-turn-mode').addEventListener('change', (e) => { $('set-turn-mode-hint').textContent = TURN_MODES[e.target.value][1]; });
$('set-aim-mode').addEventListener('change', (e) => { $('set-aim-mode-hint').textContent = AIM_MODES[e.target.value][1]; });
// 메뉴에서 바꾸면 다음에 시작하는 게임부터 적용 (진행 중인 게임은 시작할 때의 구조를 유지)
$('menu-turn-mode').addEventListener('change', (e) => {
  saveOverrides({ ...loadOverrides(), turnMode: e.target.value });
  GAME_DATA.rules.turnMode = e.target.value;
  renderTurnModes();
});
$('menu-aim-mode').addEventListener('change', (e) => {
  saveOverrides({ ...loadOverrides(), aimMode: e.target.value });
  GAME_DATA.rules.aimMode = e.target.value;
  renderTurnModes();
});

$('settings-btn').addEventListener('click', openSettings);
$('set-watch-mode').addEventListener('change', renderModeHint);
$('reselect-go').addEventListener('click', onStart);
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
  renderTurnModes();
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
$('tl-toggle').addEventListener('click', () => setTimeline(true));
$('tl-close').addEventListener('click', () => setTimeline(false));
// ---------- 화면 드래그 이동 ----------
// 전장을 누른 채 끌면 화면이 움직임. 끌기가 끝난 뒤의 클릭은 무시되므로
// 패널이 닫히거나 캐릭터가 선택되지 않음.
let drag = null;
let swallowClick = false;
$('field').addEventListener('pointerdown', (e) => {
  if (!state || e.button !== 0 || e.target.closest('.side-panel, #log-panel, #reselect')) return;
  const target = focusId != null ? zoomPan : pan;
  drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: target.x, oy: target.y, target, moved: false };
});
window.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.sx;
  const dy = e.clientY - drag.sy;
  if (!drag.moved && Math.hypot(dx, dy) < 6) return;
  if (!drag.moved) {
    drag.moved = true;
    $('field').classList.add('panning');
  }
  const f = $('field');
  const lim = (v, m) => Math.max(-m, Math.min(m, v));
  drag.target.x = lim(drag.ox + dx, f.clientWidth * 0.8);
  drag.target.y = lim(drag.oy + dy, f.clientHeight * 0.8);
  renderZoom();
});
const endDrag = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  if (drag.moved) {
    swallowClick = true;
    setTimeout(() => { swallowClick = false; }, 0); // 클릭이 안 따라오는 경우 대비
  }
  $('field').classList.remove('panning');
  drag = null;
};
window.addEventListener('pointerup', endDrag);
window.addEventListener('pointercancel', endDrag);
document.addEventListener('click', (e) => {
  if (!swallowClick) return;
  swallowClick = false;
  e.preventDefault();
  e.stopImmediatePropagation();
}, true);

// 행동 시기 패널이 열려 있을 때 패널 밖을 클릭하면 닫기만 하고, 그 클릭은 다른 곳에 전달하지 않음
const closeTimelineOutside = (e) => {
  if (!tlOpen || e.target.closest('#tl-panel, #tl-toggle, .overlay')) return;
  e.preventDefault();
  e.stopPropagation();
  setTimeline(false);
};
document.addEventListener('click', closeTimelineOutside, true);
document.addEventListener('contextmenu', closeTimelineOutside, true);
$('board').addEventListener('click', (e) => {
  const poly = e.target.closest('polygon[data-x]');
  if (!state) return;
  if (poly) onHexClick(Number(poly.dataset.x), Number(poly.dataset.y));
  else if (targeting) cancelTargeting();
  else if (focusId != null) closeFocus();
});
$('field').addEventListener('click', (e) => {
  // 맵 바깥 빈 곳 클릭
  if (e.target === $('field') && state) {
    if (targeting) cancelTargeting();
    else if (focusId != null) closeFocus();
  }
});
$('field').addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (!state) return;
  if (targeting) cancelTargeting();
  else closeFocus();
});
window.addEventListener('resize', () => { if (state && focusId != null) renderZoom(); });
const overlayOpen = () => !$('menu').hidden || !$('settings').hidden || !$('result').hidden;
document.addEventListener('keydown', (e) => {
  if (!state || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || overlayOpen()) return;
  if (e.code === 'Space') {
    e.preventDefault();
    setTimeline(!tlOpen);
  }
  if (e.key === 'Escape') {
    if (targeting) cancelTargeting();
    else closeFocus();
  }
  if (e.key === 'Enter' && tlOpen) onStart();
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
    state = { turnMode: 'classic', aimMode: 'tile', zones: [], detected: false, reselect: null, bonus: null, revealed: [], ...g, data: GAME_DATA };
    window.game = state;
    $('menu').hidden = true;
    focusId = null;
    targeting = null;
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
