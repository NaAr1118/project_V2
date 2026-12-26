// 캐릭터·규칙 설정: 저장된 값 덮어쓰기와 설정 화면에서 고치는 중인 값(app.draft).

import { GAME_DATA } from '../../data/index.js';
import { isWatchDev } from '../rules/index.js';
import { startGame } from './flow.js';
import { AIM_MODES, TURN_MODES } from './names.js';
import { app, human } from './store.js';
import { showToast } from './windows.js';

const SETTINGS_KEY = 'tbs-character-overrides';
const SETTINGS_VERSION = 4;
const OLD_HP = { mender: 14, guard: 10, golem: 16 }; // 방어를 없앤 보상으로 올리기 전의 체력
const ORIGINAL_CHARACTERS = JSON.parse(JSON.stringify(GAME_DATA.characters));
const ORIGINAL_AI_SPECIALS = GAME_DATA.rules.aiSpecials;
const ORIGINAL_TURN_MODE = GAME_DATA.rules.turnMode;
const ORIGINAL_AIM_MODE = GAME_DATA.rules.aimMode;
const ORIGINAL_RELATIONS = GAME_DATA.relations;

/**
 * 이전 버전에서 저장한 값을 지금 형식으로 바꾼다.
 * v3 이전: 충전 행동·감시 대응이 생기기 전의 전투 구조와 주시자 효과는 버림
 * v4 이전: 고유 기술의 이름이 device 였고, 고치지 않은 체력은 새 기본값을 따름
 */
function migrateOverrides(o) {
  if (o.version === SETTINGS_VERSION) return o;
  const { turnMode, ...rest } = o;
  for (const [id, c] of Object.entries(rest)) {
    if (c?.device) {
      if (!(o.version >= 3)) delete c.device.mode;
      c.skill = c.device;
      delete c.device;
    }
    if (c?.hp != null && c.hp === OLD_HP[id]) delete c.hp;
  }
  return { ...rest, ...(o.version >= 3 && { turnMode }), version: SETTINGS_VERSION };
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
    const { skill, device, charge, defense, ...rest } = vals; // device(skill 의 이전 이름)·charge(단계당 수치)·defense(방어): 이전 버전의 값, 지금은 없음
    Object.assign(c, rest);
    // 기술은 설정 창에서 바꿀 수 있는 값만 덮어씀
    if (!skill || !c.skill) continue;
    if (skill.windup?.power != null && c.skill.windup) c.skill.windup.power = skill.windup.power;
    for (const f of ['power', 'cooldown']) if (skill[f] != null) c.skill[f] = skill[f];
    if (skill.mode) c.skill.mode = skill.mode;
  }
  GAME_DATA.relations = ORIGINAL_RELATIONS;
  for (const [type, value] of Object.entries(o.relations ?? {})) if (relationOptions(type)[value]) setRelation(type, value);
  GAME_DATA.rules.aiSpecials = o.aiSpecials ?? ORIGINAL_AI_SPECIALS;
  GAME_DATA.rules.turnMode = TURN_MODES[o.turnMode] ? o.turnMode : ORIGINAL_TURN_MODE;
  GAME_DATA.rules.aimMode = AIM_MODES[o.aimMode] ? o.aimMode : ORIGINAL_AIM_MODE;
}

/** 메뉴에서 바꾸면 다음에 시작하는 게임부터 적용 (진행 중인 게임은 시작할 때의 구조를 유지) */
export function setMenuMode(name, value) {
  saveOverrides({ ...loadOverrides(), [name]: value });
  GAME_DATA.rules[name] = value;
  app.onChange();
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

/** [필드, 이름, 최소, 최대] */
export const SETTING_FIELDS = [
  ['hp', 'HP', 1, 99], ['speed', '속도', 1, GAME_DATA.rules.maxSpeed], ['range0', '최소 사거리', 1, 9], ['range1', '최대 사거리', 1, 9],
  ['damage', '피해', 0, 99], ['skillPower', '기술 위력', 0, 99], ['skillCooldown', '기술 재사용 대기', 0, 9],
  ['windPower', '턴 충전 위력', 0, 99],
];

export const watchSkill = () => Object.values(GAME_DATA.characters).find((c) => isWatchDev(c.skill)).skill;

export function openSettings() {
  const { characters, rules } = GAME_DATA;
  const chars = {};
  for (const [id, c] of Object.entries(characters)) {
    chars[id] = {
      hp: c.hp, speed: c.speed, range0: c.range[0], range1: c.range[1], damage: c.damage,
      skillPower: c.skill && (c.skill.power ?? 0), skillCooldown: c.skill && (c.skill.cooldown ?? 0),
      windPower: c.skill?.windup?.power,
    };
  }
  app.draft = {
    turnMode: rules.turnMode, aimMode: rules.aimMode, aiSpecials: rules.aiSpecials,
    watchMode: watchSkill().mode, rival: relationValue('rival'), admire: relationValue('admire'), chars,
  };
  app.draftId ??= Object.keys(chars)[0];
  app.settings = true;
  app.onChange();
}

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
    o[id] = { hp: v.hp, speed: v.speed, range: [v.range0, v.range1], damage: v.damage };
    const dev = ORIGINAL_CHARACTERS[id]?.skill;
    if (!dev) continue;
    o[id].skill = { ...dev, forms: undefined, power: v.skillPower, cooldown: v.skillCooldown };
    if (dev.windup) o[id].skill.windup = { ...dev.windup, power: v.windPower };
    if (isWatchDev(dev)) o[id].skill.mode = draft.watchMode;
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
