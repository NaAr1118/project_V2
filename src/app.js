// 게임 진행과 명령, 저장되는 설정, 화면에 띄울 글. 그리기와 입력은 하지 않습니다.
// (그리기: ui.js 부품 · board.js 전장 · screens.js 화면, 입력과 화면 갱신: main.js, 규칙: game.js)
//
// 명령 흐름 (계획 단계)
//   캐릭터 선택 → 확대 + 정보 / 행동 패널
//   → 행동 버튼 → 확대 해제, 범위 표시 (이전 행동은 취소됨)
//   → 범위 안 선택 = 행동 확정(대기 상태) / 범위 밖 선택·우클릭·Esc = 취소
// 전투 중 감시 구역의 적이 아군을 노리면 멈추고, 노려진 아군만 같은 방법으로 대응 행동을 고름
// 전투 시작을 눌렀을 때 '감지'가 발동하면 그 적의 행동을 보여주고 계획 단계로 돌아와 다시 고름

import { GAME_DATA } from '../data/index.js';
import {
  createGame, key, aliveUnits, unitAt, unitById, stats, sideName,
  planOf, planMove, planAttack, clearPlan, reachableTiles, attackableTiles,
  computeDamage, runNextTick,
  deviceOf, deviceReady, deviceTiles, planDevice, chargeOf, chargeBonus, speedOf, WATCH_ACTS, watchPenalty,
  isSurveil, zoneOf, isMarked, confirmPlans, canPlan, editPlanOf, canStillAct,
  heavyOf, pushOf, planDeviceOf, skillOf, attackAim, skillAim, aimCell, canCharge,
  planCharge, stageOf, maxStage, canChargeUp, chargeBlocked, attackBoost, attackOf, moveOf, canBoostMove, keepsZone,
  rivalPairs, rolePairs, rivalScore, sharedTargets, plannedFx, actualTiming, topTiming, actingAt, signed,
} from './game.js';
import { hexDistance } from './hex.js';
import { planSide } from './ai.js';
import { setSound, playSound } from './sound.js';

const SETTINGS_KEY = 'tbs-character-overrides';
const SETTINGS_VERSION = 3;
const ORIGINAL_CHARACTERS = JSON.parse(JSON.stringify(GAME_DATA.characters));
const ORIGINAL_AI_SPECIALS = GAME_DATA.rules.aiSpecials;
const ORIGINAL_TURN_MODE = GAME_DATA.rules.turnMode;
const ORIGINAL_AIM_MODE = GAME_DATA.rules.aimMode;
const ORIGINAL_RELATIONS = GAME_DATA.relations;

export const ACTION_NAME = { move: '이동', attack: '공격', device: '장치', charge: '충전', none: '없음' };
export const TURN_MODES = {
  stage: ['충전 행동', '한 턴 구조예요. 충전은 이동·공격·장치와 같은 행동 하나이고, 쌓은 단계에 따라 이동·공격·장치가 다른 기술로 바뀌어요. 바뀐 기술을 쓰면 충전이 모두 사라져요. 와해꾼이 적을 밀 수 있어요.'],
  classic: ['기존 구조', '모든 행동이 한 턴 안에 끝나고, 공격은 시기를 늦출수록 강해져요.'],
  push: ['기존 구조 + 밀치기', '기존 구조에 와해꾼의 밀치기만 더했어요.'],
  windup: ['턴 충전', '큰 기술은 준비 1턴과 발사 1턴으로 나뉘고 목표 칸은 준비 때 고정돼요. 와해꾼이 적을 밀 수 있고, 시기를 늦춰도 공격이 강해지지 않아요.'],
};
export const AIM_MODES = {
  typed: ['세 유형 (범위·대상·방향)', '범위는 칸을, 대상은 캐릭터를, 방향은 6방향 중 하나를 골라요. 실행할 때 범위와 대상은 사거리를 벗어나면 취소되고, 방향은 사용자를 따라가요.'],
  tile: ['이전 방식 (칸만 지정)', '모든 행동이 칸을 골라요. 밀려나도 정한 칸에 그대로 나가요.'],
};
export const AIM_NAME = { area: '범위', unit: '대상', line: '방향', self: '주변' };
const AIM_TIP = {
  area: '칸을 지정. 실행할 때 그 칸이 사거리 밖이면 취소',
  unit: '캐릭터를 지정. 움직여도 따라가고, 실행할 때 사거리 밖이면 취소',
  line: '6방향 중 하나. 내가 움직이면 함께 움직이고 취소되지 않음. 처음 만나는 상대편에게 막힘',
};
const aimTip = (aim) => (AIM_TIP[aim] ? `${AIM_TIP[aim]}. ` : '');
export const WATCH_ACT_NAME = { move: '진입', attack: '공격', device: '장치' };
const PENALTY_NAME = { stop: '이동 정지', reflect: '피해 반사', expose: '노출', counter: '반격' };
export const WATCH_MODE_NAME = { respond: '감시 · 대응 행동', basic: '감시 · 기본 행동만', detect: '감시 · 감지 (전원 재선택)', detectMove: '감시 · 감지 (추가 이동)', detectAct: '감시 · 감지 (추가 행동)', zone: '예측 · 구역형', timing: '예측 · 시기형', target: '예측 · 표적형' };
export const isWatchDev = (dev) => dev?.kind === 'watch';

/** 화면 전체가 함께 쓰는 상태 */
export const app = {
  state: null,
  focusId: null, // 확대해서 보고 있는 캐릭터
  lastFocusId: null, // 패널이 닫히는 동안 보여줄 캐릭터
  targeting: null, // { unitId, action, watchAct, skill } — 범위를 표시하고 대상을 기다리는 중
  revealing: false, // 확정 ~ 감지 공개 연출 중 (조작 불가)
  menu: false, settings: false, result: false, // 열려 있는 화면
  logOpen: false,
  detailOpen: false, // 휴대폰 패널에서 캐릭터 상세를 펼쳤는지
  tl: { open: false, anim: null, t0: 0 }, // 행동 시기 패널
  // 화면 드래그 이동량: 평소 화면용(pan)과 확대 화면용(zoomPan, 캐릭터를 고를 때마다 0으로)
  pan: { x: 0, y: 0 },
  zoomPan: { x: 0, y: 0 },
  draft: null, draftId: null, // 설정 화면에서 고치는 중인 값과 고른 캐릭터
  banner: null, toast: null,
  reduced: false, // 움직임 줄이기
  // main.js 가 채움
  // onEvents(done): 방금 일어난 일을 보여주고 끝나면 done 을 부름
  scene: null, // 연출을 보여주는 동안의 { turn, tick, order } (규칙은 이미 다음으로 넘어가 있으므로 따로 적어 둠)
  cutin: null, // 2단계 기술의 이름 장면 { unitId, name, t0, ms }
  onChange() {}, onEvents(done) { done(); }, onNewGame() {},
};
let timer = null;

export const human = () => GAME_DATA.rules.humanSide;
export const aiSide = () => Object.keys(GAME_DATA.rules.sides).find((s) => s !== human());
export const sideColor = (side) => GAME_DATA.rules.sides[side]?.color ?? '#888';
export const TL_OPEN_MS = 550;
export const TL_CLOSE_MS = 250;

// ---------- 연출 설정 (바꾸면 바로 적용. 캐릭터 설정과 따로 저장) ----------

const FX_KEY = 'tbs-battle-fx';
export const FX_SPEEDS = { 1: '보통', 1.5: '빠르게', 2.5: '아주 빠르게' };
export const FX_CLOSEUPS = { all: '혼자 행동 + 2단계 기술', big: '2단계 기술만', off: '끔' };
/** speed: 배속, closeup: 클로즈업을 보여줄 때, strong: 흔들림·번쩍임·순간 정지·확대, sound: 효과음 */
export const fx = { speed: 1, closeup: 'all', strong: true, sound: true };
export function loadFx() {
  try {
    const o = JSON.parse(localStorage.getItem(FX_KEY)) ?? {};
    if (FX_SPEEDS[o.speed]) fx.speed = o.speed;
    if (FX_CLOSEUPS[o.closeup]) fx.closeup = o.closeup;
    for (const f of ['strong', 'sound']) if (typeof o[f] === 'boolean') fx[f] = o[f];
  } catch { /* 저장 불가 환경 */ }
  setSound(fx.sound);
}
export function setFx(name, value) {
  fx[name] = value;
  setSound(fx.sound);
  try { localStorage.setItem(FX_KEY, JSON.stringify(fx)); } catch { /* 저장 불가 환경 */ }
  app.onChange();
}
/** 전투 중 배속 버튼: 누를 때마다 다음 배속으로 */
export function nextSpeed() {
  const all = Object.keys(FX_SPEEDS).map(Number).sort((a, b) => a - b);
  setFx('speed', all[(all.indexOf(fx.speed) + 1) % all.length]);
}
export function nextCloseup() {
  const all = Object.keys(FX_CLOSEUPS);
  setFx('closeup', all[(all.indexOf(fx.closeup) + 1) % all.length]);
}
export function showCutin(unitId, name, ms) {
  app.cutin = { unitId, name, ms, t0: performance.now() };
}

// ---------- 저장되는 설정 (캐릭터 값 덮어쓰기) ----------

/** 충전 행동·감시 대응이 생기기 전(v3 이전)에 저장된 전투 구조와 주시자 효과는 버리고 새 기본값으로 시작 */
function migrateOverrides(o) {
  if (o.version === SETTINGS_VERSION) return o;
  const { turnMode, ...rest } = o;
  for (const c of Object.values(rest)) if (c?.device) delete c.device.mode;
  return { ...rest, version: SETTINGS_VERSION };
}
export function loadOverrides() {
  try { return migrateOverrides(JSON.parse(localStorage.getItem(SETTINGS_KEY)) ?? {}); } catch { return migrateOverrides({}); }
}
function saveOverrides(o) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(o)); } catch { /* 저장 불가 환경 */ }
}
export function applyOverrides(o) {
  GAME_DATA.characters = JSON.parse(JSON.stringify(ORIGINAL_CHARACTERS));
  for (const [id, vals] of Object.entries(o)) {
    const c = GAME_DATA.characters[id];
    if (!c) continue;
    const { device, charge, ...rest } = vals; // charge: 이전 버전의 단계당 수치 (지금은 쓰지 않음)
    Object.assign(c, rest);
    // 장치는 설정 창에서 바꿀 수 있는 값만 덮어씀
    if (!device || !c.device) continue;
    if (device.windup?.power != null && c.device.windup) c.device.windup.power = device.windup.power;
    for (const f of ['power', 'cooldown']) if (device[f] != null) c.device[f] = device[f];
    if (device.mode) c.device.mode = device.mode;
  }
  GAME_DATA.relations = ORIGINAL_RELATIONS;
  for (const [type, value] of Object.entries(o.relations ?? {})) if (relationOptions(type)[value]) setRelation(type, value);
  GAME_DATA.rules.aiSpecials = o.aiSpecials ?? ORIGINAL_AI_SPECIALS;
  GAME_DATA.rules.turnMode = TURN_MODES[o.turnMode] ? o.turnMode : ORIGINAL_TURN_MODE;
  GAME_DATA.rules.aimMode = AIM_MODES[o.aimMode] ? o.aimMode : ORIGINAL_AIM_MODE;
}

/** 설정에서 고를 수 있는 관계: { 값: 이름 }. 값은 '캐릭터>캐릭터' 또는 'none' */
export function relationOptions(type) {
  const ids = [...new Set(GAME_DATA.maps.flatMap((m) => m.units.filter((u) => u.side === human()).map((u) => u.character)))];
  const name = (id) => GAME_DATA.characters[id].name.split(' ')[0];
  const out = {};
  ids.forEach((a, i) => ids.forEach((b, j) => {
    if (type === 'rival' && i < j) out[`${a}>${b}`] = `${name(a)} ↔ ${name(b)}`;
    if (type === 'admire' && i !== j) out[`${a}>${b}`] = `${name(a)} → ${name(b)}`;
  }));
  return { ...out, none: '없음' };
}
/** 지금 관계의 설정 값 (종류마다 첫 번째 관계) */
function relationValue(type) {
  const r = GAME_DATA.relations.find((x) => x.type === type);
  if (!r) return 'none';
  const [a, b] = r.members ?? [r.from, r.to];
  const options = relationOptions(type);
  return options[`${a}>${b}`] ? `${a}>${b}` : `${b}>${a}`;
}
function setRelation(type, value) {
  if (value === relationValue(type)) return;
  const [a, b] = value.split('>');
  const others = GAME_DATA.relations.filter((r) => r.type !== type);
  GAME_DATA.relations = value === 'none' ? others : [...others, type === 'rival' ? { type, members: [a, b] } : { type, from: a, to: b }];
}

/** 메뉴에서 바꾸면 다음에 시작하는 게임부터 적용 (진행 중인 게임은 시작할 때의 구조를 유지) */
export function setMenuMode(name, value) {
  saveOverrides({ ...loadOverrides(), [name]: value });
  GAME_DATA.rules[name] = value;
  app.onChange();
}

// ---------- 게임 진행 ----------

export function startGame(mapId) {
  clearTimeout(timer);
  app.revealing = false;
  app.scene = app.cutin = null;
  app.state = createGame(GAME_DATA, mapId);
  app.focusId = null;
  app.targeting = null;
  app.pan.x = app.pan.y = 0;
  app.menu = app.result = app.settings = false;
  app.tl = { open: false, anim: null, t0: 0 };
  app.onNewGame();
  changed();
  showBanner('1턴');
}

/** 저장해 둔 진행 상태로 이어서 시작 */
export function restoreGame(saved) {
  app.state = { turnMode: 'classic', aimMode: 'tile', zones: [], detected: false, reselect: null, bonus: null, response: null, resume: false, revealed: [], rivalries: [], scores: {}, fired: [], ...saved, data: GAME_DATA };
  app.menu = false;
  app.scene = app.cutin = null;
  app.onNewGame();
  changed();
}

function changed() {
  if (app.state && !planning()) { app.focusId = null; app.targeting = null; }
  app.onChange();
}

/** 전투 중 감시 대응을 고르는 중인지 */
export const responding = () => !!app.state.response;
export const planning = () => (app.state.phase === 'plan' || responding()) && !app.state.winner && !app.revealing && !app.scene;
/** 감지로 상대 행동을 보고 다시 고르는 중인지 */
export const reselecting = () => app.state.phase === 'plan' && !!app.state.reselect?.sides.includes(human());
/** 감지로 노려진 아군의 추가 행동을 고르는 중인지 */
export const choosingBonus = () => app.state.phase === 'plan' && !!app.state.bonus;
/** 고른 추가 행동(있으면). 추가 이동 때문에 원래 행동이 취소될지도 알려줌 */
export function bonusOf(u) {
  const { state } = app;
  const p = state.bonus?.plans[u.id];
  if (!p || p.action === 'none') return null;
  const main = planOf(state, u);
  const breaks = p.action === 'move' ? !canStillAct(state, u, p.path.at(-1))
    : main.skill === 'fire' ? true // 발사 전에 다른 행동을 하면 충전이 풀림
    : p.action === 'device' && !p.skill && main.action === 'device' && !main.skill && (deviceOf(state, u).cooldown ?? 0) > 0;
  return { ...p, breaks };
}
/** 충전의 목표 칸을 화면에 보여도 되는지: 적의 것은 감지로 공개됐을 때만 */
export const windupVisible = (u) => u.side === human() || !!u.windup?.seen || app.state.revealed.includes(u.id);
/** 전투 중에도 고를 것이 남아 있을 수 있는지 (감시 대응) */
const canRespondLater = () => app.state.units.some((u) => u.side === human() && deviceOf(app.state, u)?.mode === 'respond');
/** 계획을 화면에 보여도 되는지: 적은 전투가 시작되거나 감지됐을 때만. 감시 대응이 있으면 전투 중에도 차례가 온 적만 */
export function planVisible(u) {
  const { state } = app;
  if (u.side === human() || state.revealed.includes(u.id)) return true;
  if (state.phase === 'plan') return false;
  if (state.winner || !canRespondLater()) return true;
  const t = planOf(state, u)?.timing;
  if (responding()) return t > state.currentTick || state.response.threats.some((x) => x.enemyId === u.id);
  return state.currentTick != null && t >= state.currentTick;
}
/** 행동을 정했는지. 감시 구역이 있는 주시자는 대기해도 감시를 유지하므로 정한 것으로 봄 */
export const isReady = (u) => !!planOf(app.state, u) && (planOf(app.state, u).action !== 'none' || !!zoneOf(app.state, u));
export const canCommand = (u) => u.side === human() && planning() && canPlan(app.state, u);
export const canSetTiming = (u) => planning() && canPlan(app.state, u) && !app.state.bonus && !app.state.response;

// ---------- 선택 · 명령 ----------

export function focusUnit(u) {
  app.targeting = null;
  app.focusId = u && u.hp > 0 ? u.id : null;
  if (app.focusId != null) app.lastFocusId = app.focusId;
  app.detailOpen = false;
  app.zoomPan.x = app.zoomPan.y = 0;
  changed();
}

export function closeFocus() {
  app.focusId = null;
  changed();
}

/** 행동 버튼: 이전 행동을 취소하고 범위 선택 상태로 */
export function chooseAction(action, watchAct, skill, boost = false) {
  const { state } = app;
  const u = unitById(state, app.focusId);
  if (!u || !planning()) return;
  clearPlan(state, u);
  app.focusId = null;
  if (action === 'charge') {
    planCharge(state, u);
    app.targeting = null;
    return changed();
  }
  app.targeting = action === 'none' ? null : { unitId: u.id, action, watchAct, skill, boost };
  // 자기 주변에 쓰는 기술은 고를 칸이 없음 — 바로 확정
  const aim = action === 'attack' ? attackAim(state, u) : action === 'device' ? skillAim(state, skillOf(state, u, skill)) : null;
  if (aim === 'self') {
    if (action === 'attack') planAttack(state, u, u.x, u.y);
    else planDevice(state, u, u.x, u.y, { skill });
    app.targeting = null;
  }
  // 발사는 준비 때 고정한 칸으로 — 바로 확정
  if (skill === 'fire') {
    planDevice(state, u, u.windup.x, u.windup.y, { skill });
    app.targeting = null;
  }
  // 시기형 예측은 고를 칸이 없음 — 바로 확정 (예측 시기는 행동 시기 노브로)
  const dev = deviceOf(state, u);
  if (action === 'device' && isWatchDev(dev) && dev.mode === 'timing') {
    planDevice(state, u, u.x, u.y);
    app.targeting = null;
  }
  changed();
}

/** 한 단계 뒤로: 범위 선택 취소 또는 패널 닫기 */
export function cancelCommand() {
  if (app.targeting) {
    app.targeting = null;
    changed();
  } else if (app.focusId != null) closeFocus();
}

/** 지금 고를 수 있는 칸들의 key */
export function targetTiles() {
  const { state, targeting } = app;
  if (!targeting) return new Set();
  const u = unitById(state, targeting.unitId);
  if (targeting.action === 'move') {
    return new Set([...reachableTiles(state, u, targeting.boost).keys()].filter((k) => k !== key(u.x, u.y)));
  }
  const tiles = targeting.action === 'device' ? deviceTiles(state, u, targeting.skill) : attackableTiles(state, u);
  return new Set(tiles.map((t) => key(t.x, t.y)));
}

/** 대상 지정을 고를 때 옅게 보여줄 사거리 칸 */
export function rangeTiles() {
  const { state, targeting } = app;
  if (!targeting) return [];
  const u = unitById(state, targeting.unitId);
  const attack = targeting.action === 'attack';
  const dev = targeting.action === 'device' && skillOf(state, u, targeting.skill);
  if ((attack ? attackAim(state, u) : dev && skillAim(state, dev)) !== 'unit') return [];
  const [lo, hi] = attack ? attackOf(state, u).range : dev.range;
  const out = [];
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const d = hexDistance(u, { x, y });
      if (d >= lo && d <= hi) out.push({ x, y });
    }
  }
  return out;
}

/** 전장의 칸을 눌렀을 때 (맵 밖이면 null) */
export function tapTile(cell) {
  const { state, targeting } = app;
  if (!cell) return cancelCommand();
  const { x, y } = cell;
  const clicked = unitAt(state, x, y);
  if (targeting) {
    const u = unitById(state, targeting.unitId);
    if (targetTiles().has(key(x, y))) {
      if (targeting.action === 'move') planMove(state, u, x, y, targeting.boost);
      else if (targeting.action === 'device') planDevice(state, u, x, y, { watchAct: targeting.watchAct, skill: targeting.skill });
      else planAttack(state, u, x, y);
    }
    app.targeting = null; // 범위 안 = 확정, 범위 밖 = 취소
    return changed();
  }
  if (app.focusId != null) {
    if (clicked && clicked.id !== app.focusId) return focusUnit(clicked);
    return closeFocus();
  }
  if (clicked) focusUnit(clicked);
}

export function confirmTurn() {
  if (!planning()) return;
  app.focusId = null;
  app.targeting = null;
  setTimeline(false);
  if (responding()) return battleStep();
  if (!app.state.detected) planSide(app.state, aiSide()); // 감지된 뒤에도 적의 선택은 그대로
  proceed();
}

/** 확정 → (감지 공개) → (추가 행동 처리) → 전투 */
function proceed() {
  const result = confirmPlans(app.state);
  if (result === 'detected') return showDetection();
  if (result === 'bonus') {
    app.revealing = true;
    showBanner('추가 행동');
    timer = setTimeout(() => play({ turn: app.state.turn, tick: null, order: [] }, () => {
      app.revealing = false;
      if (app.state.winner) showResult();
      else proceed();
    }), 700);
    return;
  }
  changed();
  if (!app.state.rivalries.length) {
    showBanner('전투 개시');
    timer = setTimeout(battleStep, 900);
    return;
  }
  // 시너지로 바뀐 시기와 피해는 배너가 지나간 뒤에 보여줌
  showBanner(`${GAME_DATA.synergies.rivalry.name}!`);
  timer = setTimeout(() => play({ turn: app.state.turn, tick: null, order: null }, () => { timer = setTimeout(battleStep, 400 / fx.speed); }), 1000);
}

/** 감지 연출: 행동 확정 → 위험 감지 → 공개된 행동을 보며 재선택 또는 추가 행동 (노려진 아군이 없으면 바로 전투) */
function showDetection() {
  const { state } = app;
  app.revealing = true;
  const shown = state.revealed;
  state.revealed = [];
  changed();
  showBanner('행동 확정');
  timer = setTimeout(() => {
    state.revealed = shown;
    changed();
    showBanner('위험 감지!', true);
    timer = setTimeout(() => {
      app.revealing = false;
      if (reselecting() || choosingBonus()) changed();
      else proceed();
    }, 1200);
  }, 1100);
}

/** 방금 일어난 일을 연출로 보여주고, 끝나면 next */
function play(info, next) {
  app.scene = info;
  app.onEvents(() => {
    app.scene = null;
    next();
  });
  changed();
}

/** 전투 중 행동 시기별 캐릭터 (보여도 되는 것만): [{ timing, unit }] */
export function battleOrder() {
  if (app.scene?.order) return app.scene.order;
  const { state } = app;
  return aliveUnits(state).map((unit) => ({ timing: planOf(state, unit)?.timing, unit }))
    .filter(({ timing, unit }) => timing && planOf(state, unit).action !== 'none' && planVisible(unit));
}
/** 전투를 보여주는 중인지 (마지막 시기의 연출 중에는 규칙이 이미 다음 턴으로 넘어가 있음) */
export const battling = () => !!app.scene || app.state.phase === 'execute';

function battleStep() {
  const { state } = app;
  const tick = state.response || state.resume ? state.currentTick : state.ticks[0] ?? null;
  const { turn } = state;
  // 이번 시기에 행동하는 적은 이제 드러남. 대응을 고르려고 멈추면 아직 보여주지 않음
  const order = aliveUnits(state).filter((u) => planOf(state, u).action !== 'none' && (planVisible(u) || planOf(state, u).timing === tick))
    .map((unit) => ({ timing: planOf(state, unit).timing, unit }));
  runNextTick(state);
  play({ turn, tick, order: state.response ? null : order }, () => {
    changed();
    if (state.response && Object.keys(state.response.plans).some((id) => unitById(state, Number(id)).side === human())) {
      showBanner('적 행동 감지!', true); // 대응을 고르고 확정하면 confirmTurn 에서 이어짐
    } else if (state.phase === 'execute') {
      timer = setTimeout(battleStep, GAME_DATA.rules.tickDelayMs / fx.speed);
    } else if (state.winner) {
      timer = setTimeout(showResult, 500);
    } else {
      showBanner(`${state.turn}턴`);
    }
  });
}

function showResult() {
  setTimeline(false);
  app.result = true;
  playSound(app.state.winner === human() ? 'win' : 'lose');
  app.onChange();
}

function showBanner(text, danger = false) {
  app.banner = { text, danger, t0: performance.now() };
  app.onChange();
}
export function showToast(text) {
  app.toast = { text, t0: performance.now() };
  app.onChange();
}

/** 행동 시기 패널 열고 닫기. 애니메이션 중에는 바꿀 수 없음 */
export function setTimeline(open) {
  const { tl } = app;
  if (open === tl.open || timelineBusy()) return;
  app.tl = { open, anim: app.reduced ? null : open ? 'opening' : 'closing', t0: performance.now() };
  app.onChange();
}
export function timelineBusy() {
  const { tl } = app;
  if (tl.anim && performance.now() - tl.t0 >= (tl.anim === 'opening' ? TL_OPEN_MS : TL_CLOSE_MS)) tl.anim = null;
  return !!tl.anim;
}

// ---------- 화면에 띄울 글 ----------

/** 행동 버튼에 붙이는 충전 안내: 지금 몇 단계 기술인지, 충전하면 무엇으로 바뀌는지 */
function formNote(def) {
  if (app.state.turnMode !== 'stage' || !def?.forms) return null;
  if (def.form) return { on: true, text: `⚡ ${def.form}단계 · 충전을 모두 씀` };
  return { on: false, text: `충전하면 ${def.forms.map((f) => f.name).join(' → ')}` };
}

/** 밀치기 설명. 세 유형에서는 충돌 규칙이 더해짐 */
const pushText = (u) => (app.state.aimMode === 'typed'
  ? '고른 방향의 옆 칸 적을 1칸 밀어낸다. 밀려날 칸에 다른 캐릭터가 있으면 밀리지 않고 충돌해 기절하고, 그 적의 예정 행동이 취소된다. 피해는 없다.'
  : pushOf(app.state, u).description);

/** 공격·이동의 이름. 충전으로 바뀐 기술이면 그 이름 */
const attackName = (u) => { const a = attackOf(app.state, u); return a.form ? `공격 [${a.name}]` : ACTION_NAME.attack; };
const moveName = (u, p) => (p.boost ? `강화 이동 [${moveOf(app.state, u, true).name}]` : ACTION_NAME.move);
export const actionName = (u, p) => (p.action === 'attack' ? attackName(u) : p.action === 'move' ? moveName(u, p) : ACTION_NAME[p.action]);

/** 실제로 행동할 시기 (고른 시기가 최대 속도보다 높으면 최대 속도) */
export const whenText = (u, p) => (p === planOf(app.state, u) ? actualTiming(app.state, u) : p.timing);

/** 장치 행동의 이름과 시기 (충전 준비는 시기가 없음) */
function deviceLabel(u, p) {
  const { name } = planDeviceOf(app.state, u, p);
  if (p.skill === 'windup') return `충전 준비 [${name}] · 턴 끝에 완료`;
  return `${{ fire: '발사', push: '밀치기' }[p.skill] ?? '장치'} [${name}] · 시기 ${whenText(u, p)}`;
}

/** 장치 설명. 예측은 방식(mode)에 따라 설명을 만들어 씀 (설정에서 방식을 바꿀 수 있으므로) */
export function deviceDesc(dev) {
  if (!isWatchDev(dev)) return dev.description ?? '';
  if (isSurveil(dev)) {
    const effect = dev.mode === 'respond'
      ? `구역 안의 적이 아군을 노리는 순간, 아직 행동하지 않은 그 아군이 행동을 바꿔 바로 수행할 수 있다.${dev.aura === 'noCharge' ? ' 구역 안의 적은 충전할 수 없다.' : ''}${dev.exposes ? ` 구역 안의 적은 받는 피해 +${GAME_DATA.rules.watch.exposeBonus}.` : ''}`
      : dev.mode === 'basic'
      ? '구역 안의 적은 충전 보너스와 장치의 부가 효과가 빠진다.'
      : `턴이 끝날 때 구역 안의 적에게 표식. 다음 턴에 양쪽이 행동을 확정하면 표식 붙은 적의 행동이 공개되고, ${{
        detect: '행동 선택 단계로 돌아가 다시 고를 수 있다.',
        detectMove: '그 행동에 노려진 아군은 전투 전에 1칸 추가로 이동할 수 있다. 원래 행동의 범위를 벗어나면 그 행동은 취소된다.',
        detectAct: '그 행동에 노려진 아군은 전투 전에 이동·공격·장치 중 하나를 추가로 할 수 있다. 원래 행동을 할 수 없게 되면 취소된다.',
      }[dev.mode]}`;
    return `목표 칸과 주변 ${dev.radius ?? 1}칸을 감시한다. 이동이나 공격을 할 때까지 턴이 지나도 유지. ${effect}`;
  }
  const pens = WATCH_ACTS.map((a) => [a, watchPenalty(app.state ?? { data: GAME_DATA }, dev, a)]).filter(([, v]) => v)
    .map(([a, v]) => `${WATCH_ACT_NAME[a]} → ${PENALTY_NAME[v]}`).join(', ');
  const head = {
    zone: `구역(목표 칸과 주변 ${dev.radius ?? 1}칸)과 행동 하나를 지목.`,
    timing: '주시자 자신의 행동 시기를 예측 시기로 삼아, 그 시기에 행동한 적을 노림.',
    target: '아군 하나를 지목해, 그 아군을 노린 적을 노림.',
  }[dev.mode] ?? '';
  return `${head} 주시자의 시기부터 이번 턴 끝까지, 걸린 적 전원이 대가를 치른다 (${pens}).`;
}

/** 좁은 화면의 행동 버튼에 쓰는 한 줄 설명 */
function deviceBrief(dev) {
  return {
    heal: `${dev.aim === 'self' ? '주변 ' : ''}아군 체력 +${dev.power}${dev.shield ? ` · 보호막 ${dev.shield}` : ''}`,
    blast: `피해 ${dev.power} · 주변 ${Math.round((dev.splash ?? 0) * 100)}%`,
    delay: `${dev.splashRadius ? `${dev.splashRadius}칸 안 ` : ''}적의 시기를 ${dev.power} 늦춤`,
    watch: isSurveil(dev) ? `반경 ${dev.radius ?? 1}칸 감시` : WATCH_MODE_NAME[dev.mode],
    barrier: '증기 장막',
  }[dev.kind] ?? '';
}

function watchSummary(u, p) {
  const dev = deviceOf(app.state, u);
  if (isSurveil(dev)) return `시기 ${whenText(u, p)}부터 새 구역 감시`;
  if (dev.mode === 'zone') return `${WATCH_MODE_NAME.zone}: 구역 ${WATCH_ACT_NAME[p.watchAct]} 주시`;
  if (dev.mode === 'target') return `${WATCH_MODE_NAME.target}: ${stats(app.state, unitById(app.state, p.allyId)).name} 엄호`;
  return `${WATCH_MODE_NAME.timing}: 시기 ${whenText(u, p)}에 행동하는 적 주시`;
}

/** 캐릭터가 하려는 행동: [{ text, warn }] */
export function planLines(u) {
  const { state } = app;
  const p = planOf(state, u);
  const own = [];
  const add = (text, warn = false) => own.push({ text, warn });
  if (p && planVisible(u)) {
    if (p.responded) add('감시 대응으로 이미 행동함');
    else if (p.action === 'device') add(deviceLabel(u, p));
    else if (p.action === 'charge') add(`충전 (${stageOf(state, u) + 1}단계로) · 시기 ${whenText(u, p)}`);
    else if (p.action === 'none') {
      add(u.windup ? '대기 · 충전 유지' : zoneOf(state, u) ? '대기 · 감시 유지'
        : u.side === human() && state.phase === 'plan' ? '아직 행동을 정하지 않음' : `대기 · 시기 ${whenText(u, p)}`);
    } else {
      const ch = chargeOf(state, u);
      add(`${actionName(u, p)} · 시기 ${whenText(u, p)}${ch ? ` · 충전 ${ch}단계 (+${chargeBonus(state, ch)})` : ''}`);
    }
    if (p.action === 'charge' && chargeBlocked(state, u)) add('지금은 감시 구역 안이라 충전에 실패해요', true);
    if (p.action === 'device' && !p.skill && isWatchDev(deviceOf(state, u))) add(watchSummary(u, p));
    if (p.action === 'attack' && attackAim(state, u) === 'self') {
      const near = aliveUnits(state).filter((v) => v.side !== u.side && hexDistance(u, v) === 1);
      add(near.length ? `지금 주변의 적: ${near.map((v) => `${stats(state, v).name} ${computeDamage(state, withPlannedFx(u), v)} 피해`).join(', ')}` : '지금은 주변에 적이 없음');
    } else if (p.action === 'attack') {
      const at = aimCell(state, u, p);
      const v = at && unitAt(state, at.x, at.y);
      const foe = v && v.side !== u.side;
      add(!at ? '지금은 대상이 사거리 밖' : foe ? `지금 그 칸의 ${stats(state, v).name}에게 ${computeDamage(state, withPlannedFx(u), v)} 피해`
        : attackAim(state, u) === 'line' ? '지금은 그 방향에 적이 없음' : '지금은 빈 칸');
    }
  } else {
    add(`행동 시기는 1~${speedOf(state, u)} 중 하나 (전투 시작 후 공개)`);
  }
  const extra = state.bonus?.plans[u.id];
  const res = state.response?.plans[u.id];
  if (!extra && !res) return own;
  const x = extra ?? res;
  const what = x.action === 'none' ? (extra ? '아직 고르지 않음' : '바꾸지 않음') : x.action === 'device' ? `[${planDeviceOf(state, u, x).name}]` : actionName(u, x);
  const out = [{ text: `${extra ? '추가' : '대응'} 행동: ${what}` }, { ...own[0], text: `원래 행동: ${own[0].text}` }, ...own.slice(1)];
  if (extra && bonusOf(u)?.breaks && p.action !== 'none') out.push({ text: '추가 행동을 하면 원래 행동이 취소돼요', warn: true });
  if (res && res.action !== 'none') out.push({ text: '원래 행동 대신 대응 행동을 바로 해요', warn: true });
  return out;
}

/** 계획 단계의 예상 피해에 과열 경쟁 효과를 미리 반영 */
const withPlannedFx = (u) => (app.state.phase === 'plan' ? { ...u, fx: plannedFx(app.state, u) } : u);

/**
 * 관계와 시너지의 지금 상태: [{ name, ids, tone, text, lit }]
 * tone: on(발동 중이거나 발동함) · maybe(적의 행동에 달림) · off / lit: 전장에 표시할 캐릭터
 */
export function synergyCards() {
  const { state } = app;
  const { rivalry, example } = state.data.synergies ?? {};
  const nm = (u) => stats(state, u).name.split(' ')[0];
  const mine = (u) => u.side === human();
  const plan = state.phase === 'plan';
  const cards = [];
  for (const pair of rivalPairs(state)) {
    const [a, b] = pair.units;
    if (!mine(a)) continue;
    const live = state.rivalries.find((r) => r.key === pair.key);
    const targets = plan ? sharedTargets(state, pair) : (live?.targetIds ?? []).map((id) => unitById(state, id));
    const score = `승점 ${nm(a)} ${rivalScore(state, pair, a)} : ${rivalScore(state, pair, b)} ${nm(b)}`;
    const each = (u) => {
      const fx = plannedFx(state, u);
      return `${nm(u)} 최대 속도 ${speedOf(state, u)}→${topTiming(state, u)}, 피해 ${signed(fx.damage)}`;
    };
    const text = !targets.length ? (plan ? '둘이 같은 적을 노리면 발동' : '이번 턴은 발동하지 않음')
      : plan ? `발동: ${targets.map((t) => stats(state, t).name).join(', ')} · ${each(a)} / ${each(b)}`
        : `발동 중: ${targets.map((t) => stats(state, t).name).join(', ')}`;
    cards.push({ name: rivalry.name, ids: [a.id, b.id], tone: targets.length ? 'on' : 'off', text: `${text} · ${score}`, lit: targets });
  }
  for (const { model, admirers } of rolePairs(state)) {
    if (!mine(model)) continue;
    const p = planOf(state, model);
    const t = actualTiming(state, model);
    const who = admirers.map(nm).join(', ');
    // 상대의 행동은 공개된 것만 따져 봄
    const blocker = actingAt(state, t).find((u) => u !== model && planVisible(u));
    let tone = 'off';
    let text;
    if (!plan) {
      if (state.fired.includes(model.id)) tone = 'on';
      text = tone === 'on' ? `발동함: ${who} 이번 턴 피해 ${signed(example.admirer.damage)}` : '이번 턴은 아직 발동하지 않음';
    } else if (p.action === 'none') text = `${nm(model)}이(가) 어떤 시기에 혼자 행동하면 발동`;
    else if (blocker) text = `시기 ${t}에 ${nm(blocker)}도 행동해서 발동하지 않음`;
    else {
      tone = 'maybe';
      const late = admirers.filter((u) => planOf(state, u).action !== 'none' && actualTiming(state, u) > t);
      text = `시기 ${t}에 적이 행동하지 않으면 발동${['attack', 'device'].includes(p.action) ? ` · ${nm(model)} 충전 ${signed(example.self.stage)}` : ''} · ${
        late.length ? `${late.map(nm).join(', ')} 피해 ${signed(example.admirer.damage)}은 못 받음 (먼저 행동함)` : `${who} 피해 ${signed(example.admirer.damage)}`}`;
    }
    cards.push({ name: example.name, ids: [model.id, ...admirers.map((u) => u.id)], tone, text, lit: tone === 'maybe' ? [model] : [] });
  }
  return cards;
}

/** 이 캐릭터의 관계: [{ other, text }] */
export function relationsOf(u) {
  const { state } = app;
  return [
    ...rivalPairs(state).filter((p) => p.units.includes(u)).map((p) => {
      const other = p.units.find((v) => v !== u);
      return { other, text: `라이벌 ${rivalScore(state, p, u)} : ${rivalScore(state, p, other)}` };
    }),
    ...rolePairs(state).flatMap(({ model, admirers }) => admirers.filter((a) => a === u || model === u)
      .map((a) => (a === u ? { other: model, text: '동경하는 대상' } : { other: a, text: '나를 동경함' }))),
  ];
}

/** 캐릭터의 지금 상태 알림: [{ tone, text }] */
export function statusNotes(u) {
  const { state } = app;
  const out = [];
  if (stageOf(state, u)) out.push({ tone: 'charge', text: `⚡ 충전 ${stageOf(state, u)}단계: 강화된 행동을 1회 쓰면 모두 사라져요. 평소 이동이나 대기로는 사라지지 않아요.` });
  if (u.shield?.amount > 0) out.push({ tone: 'plan', text: `보호막 ${u.shield.amount}: ${u.shield.until}턴 끝까지 피해를 막아요.` });
  if (u.exposed) out.push({ tone: 'watch', text: `노출: 이번 턴 받는 피해 +${GAME_DATA.rules.watch.exposeBonus}` });
  for (const c of synergyCards()) if (c.ids.includes(u.id)) out.push({ tone: 'synergy', text: `✦ ${c.name}: ${c.text}` });
  if (chargeBlocked(state, u)) out.push({ tone: 'watch', text: '◉ 감시 구역 안: 충전할 수 없음' });
  if (u.windup) {
    out.push({ tone: 'charge', text: `⚡ 충전 중: ${u.side === human() ? '발사할 수 있어요. 이동이나 공격을 하면 풀려요.' : windupVisible(u) ? '이번 턴부터 발사할 수 있고, 목표 칸이 드러났어요.' : '이번 턴부터 발사할 수 있어요. 목표 칸은 알 수 없어요.'}` });
  }
  if (isMarked(state, u)) out.push({ tone: 'watch', text: '◉ 감시 표식: 이번 턴 행동을 확정하면 이 캐릭터의 행동이 공개됨' });
  if (zoneOf(state, u) && canCommand(u) && !keepsZone(state, u)) out.push({ tone: 'watch', text: '이동이나 공격을 하면 그 시기에 감시가 끝나요.' });
  return out;
}

/** 능력치: [[이름, 값, 더해진 값]] */
export function statCells(u) {
  const { state } = app;
  const s = stats(state, u);
  const { range } = attackOf(state, u);
  return [
    ['속도', speedOf(state, u), topTiming(state, u) - speedOf(state, u)],
    ['사거리', attackAim(state, u) === 'self' ? '주변' : attackAim(state, u) === 'line' || range[0] === range[1] ? range[1] : `${range[0]}~${range[1]}`],
    ['피해', s.damage, attackBoost(state, u)],
    ['방어', s.defense ?? 0],
    ['이동', GAME_DATA.rules.moveRange],
  ];
}

const RELATION_TITLE = { rivalry: '라이벌', example: '동경' };
/** 시너지 설명. 수치는 데이터에서 읽음 */
export function synergyDesc(id) {
  const s = GAME_DATA.synergies[id];
  const fx = (e) => `최대 속도 ${signed(e.speed)}, 피해 ${signed(e.damage)}`;
  if (id === 'rivalry') return `라이벌 둘이 같은 적을 노리면 발동. 승점이 높은 쪽은 ${fx(s.ahead)}, 낮은 쪽은 ${fx(s.behind)} (동점이면 둘 다 낮은 쪽). 라이벌보다 먼저 행동해 그 적을 처치하면 승점 ${s.score}.`;
  return `동경받는 캐릭터가 그 시기에 적과 아군을 통틀어 혼자 행동하면 발동. 그 행동은 충전 ${s.self.stage}단계 높게 처리하고, 동경하는 캐릭터는 이번 턴 피해 ${signed(s.admirer.damage)}.`;
}

/** 캐릭터가 가진 기술 설명: [{ title, aim, text, foot }] */
export function skillBlocks(u) {
  const { state } = app;
  const s = stats(state, u);
  const out = [];
  if (s.weapon) out.push({ title: `공격 · ${s.weapon}`, aim: attackAim(state, u), text: '' });
  if (state.turnMode === 'stage') {
    for (const [name, forms] of [['이동', s.moveForms], ['공격', s.attackForms], ['장치', s.device?.forms], ['밀치기', pushOf(state, u)?.forms]]) {
      if (forms) out.push({ title: `⚡ 충전한 ${name}`, text: forms.map((f, i) => `${i + 1}단계 [${f.name}] ${f.description}`).join(' ') });
    }
  }
  const heavy = heavyOf(state, u);
  if (heavy) out.push({ title: `큰 기술 · ${heavy.name}`, aim: skillAim(state, heavy), text: `준비 1턴 뒤 발사. ${heavy.description}` });
  else if (s.device) {
    out.push({
      title: `장치 · ${s.device.name}`, aim: skillAim(state, s.device),
      text: `${isWatchDev(s.device) ? `${WATCH_MODE_NAME[s.device.mode]}. ` : ''}${deviceDesc(s.device)}`,
      foot: u.cooldown > 0 ? `재충전 중 (${u.cooldown}턴)` : '사용 가능',
    });
  }
  const push = pushOf(state, u);
  if (push) out.push({ title: `밀치기 · ${push.name}`, aim: skillAim(state, push), text: pushText(u) });
  for (const [id, has] of [['rivalry', rivalPairs(state).filter((p) => p.units.includes(u)).flatMap((p) => p.units.filter((v) => v !== u).map((v) => stats(state, v).name))],
    ['example', rolePairs(state).flatMap(({ model, admirers }) => (model === u ? admirers.map((a) => `${stats(state, a).name}이(가) 동경함`) : admirers.includes(u) ? [`${stats(state, model).name}을(를) 동경함`] : []))]]) {
    if (has.length) out.push({ title: `${RELATION_TITLE[id]} · ${GAME_DATA.synergies[id].name}`, text: `${has.join(', ')}. ${synergyDesc(id)}` });
  }
  return out;
}

export function actionTitle() {
  return responding() ? '대응 행동 · 바로 수행' : choosingBonus() ? '추가 행동 · 전투 시작 전' : reselecting() ? '행동 다시 선택' : '행동 선택';
}

/** 고를 수 있는 행동 버튼: [{ act, watch, skill, tone, icon, title, aim, desc, brief, note, disabled, cur }] */
export function actionList(u) {
  const { state } = app;
  const s = stats(state, u);
  const ep = editPlanOf(state, u);
  const extra = choosingBonus();
  const swap = responding();
  const holding = zoneOf(state, u);
  const out = [];
  const add = (a) => out.push({ ...a, cur: a.cur ?? ep.action === a.act });
  add({ act: 'move', tone: 'move', icon: 'move', title: '이동', desc: `인접한 칸으로 ${GAME_DATA.rules.moveRange}칸`, brief: `인접 ${GAME_DATA.rules.moveRange}칸`, cur: ep.action === 'move' && !ep.boost, note: canBoostMove(state, u) ? { on: false, text: '충전은 그대로 남아요' } : formNote(moveOf(state, u)) });
  if (canBoostMove(state, u)) {
    const def = moveOf(state, u, true);
    add({ act: 'move', boost: true, tone: 'charge', icon: 'move', title: `강화 이동: ${def.name}`, desc: def.description, brief: `${def.range}칸까지 이동`, cur: ep.action === 'move' && !!ep.boost, note: formNote(def) });
  }

  if (!(extra && state.bonus.moveOnly)) {
    const aim = attackAim(state, u);
    const reach = attackableTiles(state, u).length > 0;
    const maxCh = !canCharge(state, u) ? 0 : Math.min(GAME_DATA.rules.charge?.maxStage ?? 0, speedOf(state, u) - 1);
    const tip = extra ? ' · 충전 없음' : maxCh > 0 ? ` · 시기를 낮출수록 충전 (최대 +${chargeBonus(state, maxCh)})` : '';
    const atk = attackOf(state, u);
    const dist = aim === 'self' ? '주변 6칸' : aim === 'line' ? `길이 ${atk.range[1]}칸` : `사거리 ${atk.range[0]}~${atk.range[1]}`;
    add({
      act: 'attack', tone: 'attack', icon: 'attack', title: atk.form ? `공격: ${atk.name}` : '공격', aim, disabled: !reach, note: formNote(atk),
      desc: reach ? `${atk.form ? `${atk.description} ` : aimTip(aim)}${dist} · 피해 ${atk.damage}${tip}` : '사거리 안에 적이 없음',
      brief: reach ? `${dist} · 피해 ${atk.damage}` : '사거리 안에 적 없음',
    });

    const dev = heavyOf(state, u) ? deviceOf(state, u) : skillOf(state, u);
    const ready = deviceReady(state, u);
    const heavy = heavyOf(state, u);
    const cooling = `재충전 중 · ${u.cooldown}턴 뒤 사용 가능`;
    const noTarget = dev && skillAim(state, dev) === 'unit' && !deviceTiles(state, u, null).length;
    const curDev = ep.action === 'device' && !ep.skill;
    if (isSurveil(dev)) {
      add({
        act: 'device', tone: 'watch', icon: 'watch', title: holding ? '감시 구역 옮기기' : '감시 구역 정하기', disabled: !ready, cur: curDev,
        desc: ready ? deviceDesc(dev) : cooling, brief: ready ? deviceBrief(dev) : cooling, note: formNote(dev),
      });
    } else if (isWatchDev(dev) && dev.mode === 'zone') {
      for (const a of WATCH_ACTS) {
        const pen = PENALTY_NAME[watchPenalty(state, dev, a)] ?? '효과 없음';
        add({
          act: 'device', watch: a, tone: 'watch', icon: 'watch', title: `예측: 구역 ${WATCH_ACT_NAME[a]}`, disabled: !ready, cur: curDev && ep.watchAct === a,
          desc: ready ? `구역에서 ${WATCH_ACT_NAME[a]}한 적 → ${pen}` : cooling, brief: ready ? `걸린 적 → ${pen}` : cooling,
        });
      }
    } else if (heavy) {
      const canFire = deviceReady(state, u, 'fire');
      if (u.windup) {
        add({
          act: 'device', skill: 'fire', tone: 'charge', icon: 'charge', title: `발사: ${heavy.name}`, aim: skillAim(state, heavy), disabled: !canFire, cur: ep.action === 'device' && ep.skill === 'fire',
          desc: canFire ? '고정한 칸으로 발사. 시기는 행동 시기 패널에서 정함' : '고정한 칸이 사거리 밖이라 발사할 수 없음', brief: canFire ? '고정한 칸으로 발사' : '고정한 칸이 사거리 밖',
        });
      }
      if (!extra) {
        add({
          act: 'device', skill: 'windup', tone: 'charge', icon: 'charge', title: `${u.windup ? '다시 준비' : '준비'}: ${heavy.name}`, aim: skillAim(state, heavy), cur: ep.action === 'device' && ep.skill === 'windup',
          desc: u.windup ? '지금 충전을 버리고 새 칸에 조준 (1턴)' : `이번 턴은 충전, 다음 턴부터 발사. 목표 칸은 바꿀 수 없음. ${heavy.description}`, brief: u.windup ? '새 칸에 다시 조준' : '이번 턴 준비, 다음 턴 발사',
        });
      }
    } else if (dev) {
      const ok = ready && !noTarget;
      const none = `사거리 안에 ${dev.kind === 'heal' ? '아군' : '적'}이 없음`;
      add({
        act: 'device', tone: isWatchDev(dev) ? 'watch' : 'device', icon: isWatchDev(dev) ? 'watch' : 'device', title: `${isWatchDev(dev) ? '예측' : '장치'}: ${dev.name}`,
        aim: skillAim(state, dev), disabled: !ok, cur: curDev, note: formNote(dev),
        desc: ok ? deviceDesc(dev) : ready ? none : cooling, brief: ok ? deviceBrief(dev) : ready ? none : cooling,
      });
    }
    const push = skillOf(state, u, 'push');
    if (push) {
      add({
        act: 'device', skill: 'push', tone: 'device', icon: 'push', title: `밀치기: ${push.name}`, aim: skillAim(state, push), cur: ep.action === 'device' && ep.skill === 'push',
        desc: push.form ? `${push.description} 피해 ${push.power}` : pushText(u), brief: push.form ? `주변 적을 모두 밀기 · 피해 ${push.power}` : '옆 칸 적을 1칸 밀기', note: formNote(push),
      });
    }
    if (state.turnMode === 'stage' && !extra) {
      const can = canChargeUp(state, u);
      const blocked = chargeBlocked(state, u);
      add({
        act: 'charge', tone: 'charge', icon: 'charge', title: `충전 ${stageOf(state, u)}/${maxStage(state)}`, disabled: !can,
        desc: !can ? '이미 최대 단계예요' : `이번 턴의 행동으로 1단계 충전. 이동·공격·장치가 다른 기술로 바뀌고, 쓸 때까지 남아요${blocked ? '. 지금은 감시 구역 안이라 실패해요' : ''}`,
        brief: !can ? '이미 최대 단계' : blocked ? '감시 구역 안이라 실패' : '행동이 다른 기술로 바뀜',
      });
    }
  }
  add({
    act: 'none', tone: 'none', icon: 'wait', title: swap ? '바꾸지 않기' : extra ? '추가 행동 안 함' : '대기',
    desc: swap ? '원래 정한 행동을 그 시기에 그대로 함' : extra ? '원래 행동만 그대로 함' : holding ? '지금 감시 구역을 그대로 유지' : u.windup ? '충전을 그대로 유지' : '이번 턴은 아무것도 하지 않음',
    brief: swap || extra ? '원래 행동 그대로' : holding ? '감시 구역 유지' : u.windup ? '충전 유지' : '이번 턴 쉬기',
  });
  return out;
}

/** 상단에 보일 단계 이름과 곁들이는 글 */
export function phaseText() {
  const { state } = app;
  if (app.scene) return ['전투 진행 중', app.scene.tick ? `시기 ${app.scene.tick}` : ''];
  if (state.winner) return ['전투 종료', ''];
  if (responding()) return ['대응 선택', `시기 ${state.currentTick}`];
  if (state.phase === 'execute') return ['전투 진행 중', `시기 ${state.currentTick ?? '…'}`];
  const mine = aliveUnits(state).filter((u) => u.side === human());
  const name = app.revealing ? '작전 단계' : choosingBonus() ? '추가 행동 단계' : reselecting() ? '재선택 단계' : '작전 단계';
  return [name, `${mine.filter(isReady).length}/${mine.length} 준비`];
}
export const modeText = () => `${TURN_MODES[app.state.turnMode]?.[0] ?? ''}${app.state.aimMode === 'typed' ? ' · 세 유형' : ''}`;

/** 범위를 고르는 중의 안내: [캐릭터 이름, 고를 것] */
export function guideText() {
  const { state, targeting } = app;
  const u = unitById(state, targeting.unitId);
  const dev = deviceOf(state, u);
  const isDev = targeting.action === 'device';
  const aim = targeting.action === 'attack' ? attackAim(state, u) : isDev ? skillAim(state, skillOf(state, u, targeting.skill)) : null;
  let what = { move: '이동할 칸', attack: '공격할 칸', device: '장치를 쓸 칸' }[targeting.action];
  if (aim === 'unit') what = !isDev ? '공격할 적' : dev?.kind === 'heal' ? '수리할 아군' : '장치를 쓸 적';
  if (aim === 'line') what = isDev ? '장치를 쓸 방향' : '공격할 방향';
  if (targeting.skill === 'windup') what = '고정할 목표 칸';
  if (targeting.skill === 'push') what = aim === 'line' ? '밀어낼 방향' : '밀어낼 적이 있는 칸';
  if (isDev && !targeting.skill && isWatchDev(dev)) what = isSurveil(dev) ? '감시 구역의 가운데 칸' : dev.mode === 'target' ? '엄호할 아군' : `주시할 구역(${WATCH_ACT_NAME[targeting.watchAct]})의 가운데 칸`;
  return [stats(state, u).name, `${what} 선택`];
}

export const confirmLabel = () => (responding() ? '대응 확정' : choosingBonus() ? '추가 행동 확정' : reselecting() ? '다시 확정' : '전투 시작');

/** 감지·대응 안내판. 보일 필요가 없으면 null */
export function alertInfo() {
  const { state } = app;
  const extra = choosingBonus();
  const swap = responding();
  if (!(extra || swap || reselecting()) || app.scene || app.revealing || app.targeting || app.focusId != null || state.winner) return null;
  const swapped = swap && Object.values(state.response.plans).some((p) => p.action !== 'none');
  const items = (swap ? state.response.threats.map((t) => t.enemyId) : state.revealed).map((id) => {
    const e = unitById(state, id);
    const p = planOf(state, e);
    const c = p.target && (p.skill === 'windup' ? p.target : aimCell(state, e, p));
    const v = c && unitAt(state, c.x, c.y);
    const aimed = swap ? state.response.threats.find((t) => t.enemyId === id).allyIds.map((a) => stats(state, unitById(state, a)).name).join(', ') : v ? stats(state, v).name : '';
    const what = p.action === 'device' ? deviceLabel(e, p) : `시기 ${p.timing} · ${p.action === 'none' ? '대기' : actionName(e, p)}${e.windup ? ' (충전 중, 목표 칸 공개)' : ''}`;
    return `${stats(state, e).name}: ${what}${stageOf(state, e) ? ` ⚡${stageOf(state, e)}` : ''}${aimed ? ` → ${aimed}` : ''}`;
  });
  return {
    title: swap ? '적이 아군을 노리고 있어요' : '위험 감지: 적의 행동이 공개됐어요',
    items,
    help: swap ? '노려진 아군(금색 테두리)을 눌러 바로 할 행동으로 바꿀 수 있어요. 바꾸면 원래 행동은 하지 않아요.'
      : !extra ? '아군의 행동과 시기를 다시 고를 수 있어요. 적의 선택은 바뀌지 않아요.'
      : `노려진 아군(금색 테두리)은 전투 전에 ${state.bonus.moveOnly ? '한 번 이동할' : '한 번 더 행동할'} 수 있어요. 이동해서 원래 행동의 범위를 벗어나면 그 행동은 취소돼요.`,
    button: swap && !swapped ? '바꾸지 않고 진행' : confirmLabel(),
  };
}

/** 행동 시기 노브에 쓰는 글 */
export function knobText(u) {
  const { state } = app;
  const p = planOf(state, u);
  if (p.responded) return '대응함';
  if (p.action === 'none') return zoneOf(state, u) || u.windup ? '유지' : '대기';
  if (p.action === 'device') {
    const dev = deviceOf(state, u);
    return { fire: '발사', push: '밀치기' }[p.skill] ?? (!isWatchDev(dev) ? '장치' : isSurveil(dev) ? '감시' : '예측');
  }
  const ch = chargeOf(state, u);
  return (p.boost ? '강화 이동' : ACTION_NAME[p.action]) + (ch ? `⚡${ch}` : '');
}

export function resultText() {
  const w = app.state.winner;
  if (w === 'draw') return ['무승부', '승부가 나지 않았습니다'];
  return [w === human() ? '승리' : '패배', `${sideName(app.state, w)}이(가) ${app.state.turn}턴에 전장을 차지했습니다`];
}

export function openMenu() {
  app.result = false;
  app.menu = true;
  app.onChange();
}

// ---------- 설정 화면 ----------

/** [필드, 이름, 최소, 최대] */
export const SETTING_FIELDS = [
  ['hp', 'HP', 1, 99], ['speed', '속도', 1, GAME_DATA.rules.maxSpeed], ['range0', '최소 사거리', 1, 9], ['range1', '최대 사거리', 1, 9],
  ['damage', '피해', 0, 99], ['defense', '방어', 0, 99], ['devPower', '장치 위력', 0, 99], ['devCooldown', '장치 재충전', 0, 9],
  ['windPower', '턴 충전 위력', 0, 99],
];

export function openSettings() {
  const { characters, rules } = GAME_DATA;
  const chars = {};
  for (const [id, c] of Object.entries(characters)) {
    chars[id] = {
      hp: c.hp, speed: c.speed, range0: c.range[0], range1: c.range[1], damage: c.damage, defense: c.defense ?? 0,
      devPower: c.device && (c.device.power ?? 0), devCooldown: c.device && (c.device.cooldown ?? 0),
      windPower: c.device?.windup?.power,
    };
  }
  app.draft = {
    turnMode: rules.turnMode, aimMode: rules.aimMode, aiSpecials: rules.aiSpecials,
    watchMode: watcherDevice().mode, rival: relationValue('rival'), admire: relationValue('admire'), chars,
  };
  app.draftId ??= Object.keys(chars)[0];
  app.settings = true;
  app.onChange();
}
export const watcherDevice = () => Object.values(GAME_DATA.characters).find((c) => isWatchDev(c.device)).device;

/** 값을 바꾼다. 최소·최대 사거리는 서로 뒤집히지 않게 함께 움직임 */
export function stepDraft(field, delta) {
  const vals = app.draft.chars[app.draftId];
  const [, , lo, hi] = SETTING_FIELDS.find(([f]) => f === field);
  vals[field] = Math.max(lo, Math.min(hi, vals[field] + delta));
  if (field === 'range0') vals.range1 = Math.max(vals.range0, vals.range1);
  if (field === 'range1') vals.range0 = Math.min(vals.range0, vals.range1);
  app.onChange();
}

/** 저장하고 내보내는 형식 */
function readSettings() {
  const { draft } = app;
  const o = { version: SETTINGS_VERSION, turnMode: draft.turnMode, aimMode: draft.aimMode, aiSpecials: draft.aiSpecials, relations: { rival: draft.rival, admire: draft.admire } };
  for (const [id, v] of Object.entries(draft.chars)) {
    o[id] = { hp: v.hp, speed: v.speed, range: [v.range0, v.range1], damage: v.damage, defense: v.defense };
    const dev = ORIGINAL_CHARACTERS[id]?.device;
    if (!dev) continue;
    o[id].device = { ...dev, forms: undefined, power: v.devPower, cooldown: v.devCooldown };
    if (dev.windup) o[id].device.windup = { ...dev.windup, power: v.windPower };
    if (isWatchDev(dev)) o[id].device.mode = draft.watchMode;
  }
  return o;
}

export function applySettings() {
  const o = readSettings();
  saveOverrides(o);
  applyOverrides(o);
  startGame(app.state?.mapId ?? GAME_DATA.maps[0].id);
}

export function resetSettings() {
  saveOverrides({});
  applyOverrides({});
  openSettings();
  showToast('원래 값으로 되돌렸어요');
}

export async function exportSettings() {
  const text = JSON.stringify(readSettings(), null, 2);
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    // 클립보드 권한이 없는 환경: 보이지 않는 입력란을 거쳐 복사
    const area = document.createElement('textarea');
    area.value = text;
    area.style.cssText = 'position:fixed;left:-999px;opacity:0';
    document.body.append(area);
    area.select();
    ok = document.execCommand('copy');
    area.remove();
  }
  showToast(ok ? '설정을 복사했어요. Claude에게 붙여 넣어 주세요' : '이 브라우저에서는 복사할 수 없어요');
}
