// 캐릭터 설정: 저장된 값 덮어쓰기와 설정 화면에서 고치는 중인 값(app.draft).

import { GAME_DATA } from '../../data/index.js';
import { openSetup } from './flow.js';
import { app } from './store.js';
import { showToast } from './windows.js';

const SETTINGS_KEY = 'tbs-character-overrides';
const SETTINGS_VERSION = 6; // 5보다 낮은 것은 V1.0 전투 이전의 규칙에 맞춘 값이라 쓰지 않음
const ORIGINAL_CHARACTERS = JSON.parse(JSON.stringify(GAME_DATA.characters));

/** [필드, 이름, 최소, 최대, 행동(없으면 캐릭터 자체), 값의 이름, 배열이면 몇 번째]. 캐릭터에 없는 값은 화면에 나오지 않음 */
export const SETTING_FIELDS = [
  ['hp', 'HP', 1, 99, null, 'hp'],
  ['moveCost', '이동에 드는 턴', 1, 20, 'move', 'cost'],
  ['range0', '공격 최소 사거리', 1, 9, 'attack', 'range', 0],
  ['range1', '공격 최대 사거리', 1, 9, 'attack', 'range', 1],
  ['damage', '공격 피해', 0, 99, 'attack', 'damage'],
  ['attackCost', '공격에 드는 턴', 1, 20, 'attack', 'cost'],
  ['skillPower', '기술 위력', 0, 99, 'skill', 'power'],
  ['skillCost', '기술에 드는 턴', 1, 20, 'skill', 'cost'],
  ['skillCooldown', '기술 재사용 대기', 0, 20, 'skill', 'cooldown'],
  ['secondPower', '둘째 기술 위력', 0, 99, 'second', 'power'],
  ['secondCost', '둘째 기술에 드는 턴', 1, 20, 'second', 'cost'],
  ['secondCooldown', '둘째 기술 재사용 대기', 0, 20, 'second', 'cooldown'],
  ['thirdPower', '셋째 기술 위력', 0, 99, 'third', 'power'],
  ['thirdCost', '셋째 기술에 드는 턴', 1, 20, 'third', 'cost'],
  ['thirdCooldown', '셋째 기술 재사용 대기', 0, 20, 'third', 'cooldown'],
];

function readField(c, [, , , , part, name, i]) {
  const owner = part ? c[part] : c;
  if (!owner || (name === 'range' && owner.aim === 'self')) return undefined; // 주변 공격은 사거리가 없음
  return i == null ? owner[name] : owner[name][i];
}
function writeField(c, [, , , , part, name, i], value) {
  if (i == null) (part ? c[part] : c)[name] = value;
  else c[part][name][i] = value;
}
const valuesOf = (c) => Object.fromEntries(SETTING_FIELDS.map((f) => [f[0], readField(c, f)]).filter(([, v]) => v != null));

/** 저장된 설정 { version, characters: { 캐릭터: { 필드: 값 } } } */
export function loadOverrides() {
  try {
    const o = JSON.parse(localStorage.getItem(SETTINGS_KEY));
    if (o?.version === 5) { // V1.4 에서 수선인의 수리가 매 턴 이어지는 것으로 바뀌어, 그 값만 버림
      for (const f of ['skillPower', 'skillCost', 'skillCooldown']) delete o.characters?.mender?.[f];
      return { ...o, version: SETTINGS_VERSION };
    }
    if (o?.version === SETTINGS_VERSION) return o;
  } catch { /* 저장 불가 환경 */ }
  return {};
}

function saveOverrides(o) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(o)); } catch { /* 저장 불가 환경 */ }
}

export function applyOverrides(o) {
  GAME_DATA.characters = JSON.parse(JSON.stringify(ORIGINAL_CHARACTERS));
  for (const [id, vals] of Object.entries(o.characters ?? {})) {
    const c = GAME_DATA.characters[id];
    if (!c) continue;
    for (const f of SETTING_FIELDS) if (Number.isFinite(vals[f[0]]) && readField(c, f) != null) writeField(c, f, vals[f[0]]);
  }
}

export function openSettings() {
  app.draft = Object.fromEntries(Object.entries(GAME_DATA.characters).map(([id, c]) => [id, valuesOf(c)]));
  app.draftId ??= Object.keys(app.draft)[0];
  app.settings = true;
  app.onChange();
}

/** 값을 바꾼다. 최소·최대 사거리는 서로 뒤집히지 않게 함께 움직임 */
export function stepDraft(field, delta) {
  const vals = app.draft[app.draftId];
  const [, , lo, hi] = SETTING_FIELDS.find(([f]) => f === field);
  vals[field] = Math.max(lo, Math.min(hi, vals[field] + delta));
  if (field === 'range0') vals.range1 = Math.max(vals.range0, vals.range1);
  if (field === 'range1') vals.range0 = Math.min(vals.range0, vals.range1);
  app.onChange();
}

/** 저장하고 내보내는 형식: 원래 값과 다른 것만 */
function readSettings() {
  const characters = {};
  for (const [id, vals] of Object.entries(app.draft)) {
    const base = valuesOf(ORIGINAL_CHARACTERS[id]);
    const diff = Object.entries(vals).filter(([f, v]) => v !== base[f]);
    if (diff.length) characters[id] = Object.fromEntries(diff);
  }
  return { version: SETTINGS_VERSION, characters };
}

export function applySettings() {
  const o = readSettings();
  saveOverrides(o);
  applyOverrides(o);
  if (app.state) return openSetup(app.state.mapId);
  app.settings = false; // 메뉴에서 바꿨으면 메뉴로
  showToast('바꾼 값을 적용했어요');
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
