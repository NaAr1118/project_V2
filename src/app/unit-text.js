// 캐릭터의 계획·상태·능력치·기술을 알리는 글.

import { GAME_DATA } from '../../data/index.js';
import { hexDistance } from '../hex.js';
import {
  actualTiming, aimCell, aliveUnits, attackAim, attackOf, chargeBlocked, chargeBonus, chargeOf,
  computeDamage, hasAttack, ownSkillOf, secondOf, heavyOf, isDodging, isMarked, isSurveil, isWatchDev, keepsZone, isBeat, isCast, isSeen, chargeTurns, lineHits, maxStage, planSkillOf, planMoveOf, plannedFx,
  planOf, pushOf, rivalPairs, rolePairs, skillAim, speedOf, stageOf, stats, topTiming, turnsLeft, turnsSpent, unitAt, unitById, walkSteps, zoneOf,
} from '../rules/index.js';
import { ACTION_NAME, aimKind, AIM_NAME, skillDesc, synergyDesc, WATCH_ACT_NAME, WATCH_MODE_NAME } from './names.js';
import { bonusOf, canCommand, chargeVisible, planVisible, windupVisible } from './phase.js';
import { app, human } from './store.js';
import { synergyCards } from './synergy-text.js';

const inTurns = (n) => (n > 0 ? `${n}턴 뒤` : '지금');

/** 실제로 행동할 시기 (고른 시기가 최대 속도보다 높으면 최대 속도). 작은 턴 전투에서는 몇 턴 뒤인지 */
export const whenText = (u, p) => (isBeat(app.state) ? inTurns(turnsLeft(app.state, u, p)) : p === planOf(app.state, u) ? actualTiming(app.state, u) : p.timing);

/** 공격·이동의 이름. 충전으로 바뀐 기술이면 그 이름 */
const attackName = (u) => { const a = attackOf(app.state, u); return a.form ? `공격 [${a.name}]` : ACTION_NAME.attack; };

const moveName = (u, p) => (p.boost ? `이동 [${planMoveOf(app.state, u, p).name}]` : ACTION_NAME.move);
export const actionName = (u, p) => (p.action === 'attack' ? attackName(u) : p.action === 'move' ? moveName(u, p) : ACTION_NAME[p.action]);

/** 고유 기술·밀치기의 이름과 시기 (충전 준비는 시기가 없음) */
export function skillLabel(u, p) {
  const { name } = planSkillOf(app.state, u, p);
  if (p.skill === 'windup') return `충전 준비 [${name}] · 턴 끝에 완료`;
  return `${p.skill === 'fire' ? `발사 [${name}]` : `[${name}]`} · 시기 ${whenText(u, p)}`;
}

function watchSummary(u, p) {
  const dev = ownSkillOf(app.state, u);
  if (isSurveil(dev)) return `${isBeat(app.state) ? '' : '시기 '}${whenText(u, p)}부터 새 구역 감시`;
  if (dev.mode === 'zone') return `${WATCH_MODE_NAME.zone}: 구역 ${WATCH_ACT_NAME[p.watchAct]} 주시`;
  if (dev.mode === 'target') return `${WATCH_MODE_NAME.target}: ${stats(app.state, unitById(app.state, p.allyId)).name} 엄호`;
  return `${WATCH_MODE_NAME.timing}: 시기 ${whenText(u, p)}에 행동하는 적 주시`;
}

/** 걷는 이동에서 시기가 모자라 버려지는 칸 수 */
export const lostSteps = (u, p) => (!isBeat(app.state) && p.action === 'move' && planMoveOf(app.state, u, p).type === 'walk' ? p.path.length - walkSteps(p, whenText(u, p)) : 0);

// ---------- 충전 전투 ----------

/** 이동·공격·기술 계획이 쓰는 기술의 이름 */
export function planName(u, p) {
  return p.action === 'move' ? planMoveOf(app.state, u, p).name : planSkillOf(app.state, u, p).name;
}
export const prepName = (u) => planName(u, u.prep);

/** 충전해 둔 행동을 한 턴 더 충전하면 바뀌는 기술. 없으면 null */
export function heldForm(u) {
  const s = stats(app.state, u);
  const forms = { move: s.moveForms, attack: s.attackForms }[u.prep.action] ?? (u.prep.skill === 'second' ? s.second : s.skill)?.forms;
  return forms?.[0] ?? null;
}

/** 이번 턴의 충전을 알리는 글 */
function chargeText(u, p) {
  if (p.hold) return `한 턴 더 충전 · 시기 ${whenText(u, p)}`;
  return `충전 시작${chargeVisible(u) ? ` [${planName(u, p.ready)}]` : ''} · 시기 ${whenText(u, p)} (다음 턴에 발동)`;
}

/** 캐릭터가 하려는 행동: [{ text, warn }] */
export function planLines(u) {
  const { state } = app;
  const p = planOf(state, u);
  const own = [];
  const add = (text, warn = false) => own.push({ text, warn });
  if (p && planVisible(u)) {
    if (p.responded) add('감시 대응으로 이미 행동함');
    else if (isBeat(state)) beatLine(u, p, add);
    else if (p.release && p.action !== 'none') add(`발동 [${planName(u, p)}] · 시기 ${whenText(u, p)}`);
    else if (p.action === 'skill') add(skillLabel(u, p));
    else if (p.action === 'charge' && isCast(state)) add(chargeText(u, p));
    else if (p.action === 'charge') add(`충전 (${stageOf(state, u) + 1}단계로) · 시기 ${whenText(u, p)}`);
    else if (p.action === 'none') {
      add(u.windup || u.prep ? '대기 · 충전 유지' : zoneOf(state, u) ? '대기 · 감시 유지'
        : u.side === human() && state.phase === 'plan' ? '아직 행동을 정하지 않음' : `대기 · 시기 ${whenText(u, p)}`);
    } else {
      const ch = chargeOf(state, u);
      add(`${actionName(u, p)} · 시기 ${whenText(u, p)}${ch ? ` · 충전 ${ch}단계 (+${chargeBonus(state, ch)})` : ''}`);
    }
    const spare = lostSteps(u, p);
    if (spare) add(`시기 ${whenText(u, p)}에 출발하면 ${p.path.length - spare}칸만 걷고 ${spare}칸은 버려져요`, true);
    if (p.action === 'charge' && chargeBlocked(state, u)) add('지금은 감시 구역 안이라 충전에 실패해요', true);
    if (p.action === 'skill' && !p.skill && isWatchDev(ownSkillOf(state, u))) add(watchSummary(u, p));
    if (p.action === 'attack' && attackAim(state, u) === 'self') {
      const near = aliveUnits(state).filter((v) => v.side !== u.side && hexDistance(u, v) === 1);
      add(near.length ? `지금 주변의 적: ${near.map((v) => `${stats(state, v).name} ${computeDamage(state, withPlannedFx(u), v)} 피해`).join(', ')}` : '지금은 주변에 적이 없음');
    } else if (p.action === 'attack' && attackAim(state, u) === 'line') {
      const met = lineHits(state, u, p);
      const hit = (v) => `${stats(state, v).name} ${computeDamage(state, withPlannedFx(u), v)} 피해`;
      const foes = met.filter((v) => v.side !== u.side);
      const mates = met.filter((v) => v.side === u.side);
      add(foes.length ? `지금 맞는 적: ${foes.map(hit).join(', ')}` : '지금은 맞는 적이 없음');
      if (mates.length) add(`아군도 맞아요: ${mates.map(hit).join(', ')}`, true);
    } else if (p.action === 'attack') {
      const at = aimCell(state, u, p);
      const v = at && unitAt(state, at.x, at.y);
      const foe = v && v.side !== u.side;
      add(!at ? '지금은 대상이 사거리 밖' : foe ? `지금 그 칸의 ${stats(state, v).name}에게 ${computeDamage(state, withPlannedFx(u), v)} 피해` : '지금은 빈 칸');
    }
  } else if (isBeat(state)) {
    add(p?.busy && p.action !== 'none' ? `${turnsSpent(state, u)}턴째 충전 중 · 무엇인지 알 수 없음 (감시 구역에 넣으면 보여요)` : '충전하고 있지 않음');
  } else {
    const { again } = stats(state, u);
    if (isCast(state)) add(u.prep ? '충전 중 · 이번 턴에 무엇을 할지 알 수 없음 (감시 구역에 넣으면 보여요)' : '이번 턴에 새로 충전을 시작함');
    else add(again ? `한 턴에 두 번 행동 · 첫 번째는 시기 1~${speedOf(state, u)}, 두 번째는 ${again} 이하 (전투 시작 후 공개)` : `행동 시기는 1~${speedOf(state, u)} 중 하나 (전투 시작 후 공개)`);
  }
  const extra = state.bonus?.plans[u.id];
  const res = state.response?.plans[u.id];
  if (!extra && !res) return own;
  const x = extra ?? res;
  const what = x.action === 'none' ? (extra ? '아직 고르지 않음' : isDodging(state) ? '피하지 않음' : '바꾸지 않음') : x.action === 'skill' ? `[${planSkillOf(state, u, x).name}]` : actionName(u, x);
  const out = [{ text: `${extra ? '추가' : '대응'} 행동: ${what}` }, { ...own[0], text: `원래 행동: ${own[0].text}` }, ...own.slice(1)];
  if (extra && bonusOf(u)?.breaks && p.action !== 'none') out.push({ text: '추가 행동을 하면 원래 행동이 취소돼요', warn: true });
  if (res && res.action !== 'none') out.push({ text: isBeat(state) ? '피하면 충전하던 행동을 잃어요' : isCast(state) ? '피하면 충전해 둔 것과 이번 턴에 남은 행동을 모두 잃어요' : '원래 행동 대신 대응 행동을 바로 해요', warn: true });
  return out;
}

/** 작은 턴 전투의 행동 한 줄 */
function beatLine(u, p, add) {
  if (p.action !== 'none') add(`[${planName(u, p)}] · ${whenText(u, p)} ${p.action === 'move' ? '도착' : '발동'}`);
  else if (p.wait) add(`${whenText(u, p)}까지 기다림`);
  else add(u.stunned ? '기절해서 움직일 수 없음' : '아직 행동을 정하지 않음');
}

/** 계획 단계의 예상 피해에 과열 경쟁 효과를 미리 반영 */
const withPlannedFx = (u) => (app.state.phase === 'plan' ? { ...u, fx: plannedFx(app.state, u) } : u);

/** 충전 없이 바로 하는 행동 */
const knobSkill = (u, p) => (p.action === 'move' ? '이동' : { push: '밀치기', delay: '교란', watch: '감시', heal: '보호막' }[planSkillOf(app.state, u, p).kind] ?? '기술');

/** 행동 시기 노브에 쓰는 글 */
export function knobText(u) {
  const { state } = app;
  const p = planOf(state, u);
  if (p.responded) return '대응함';
  if (isCast(state) && p.action !== 'none') return p.hold ? '더 충전' : p.ready ? '충전' : p.release ? '발동' : knobSkill(u, p);
  if (p.action === 'none') return zoneOf(state, u) || u.windup || u.prep ? '유지' : '대기';
  if (p.action === 'skill') {
    const dev = planSkillOf(state, u, p);
    return { fire: '발사' }[p.skill] ?? { push: '밀치기', heal: dev.power ? '수리' : '보호막', mark: '노출', delay: '교란' }[state.grades || dev.kind === 'push' ? dev.kind : ''] ?? (!isWatchDev(dev) ? '기술' : isSurveil(dev) ? '감시' : '예측');
  }
  const ch = chargeOf(state, u);
  return ACTION_NAME[p.action] + (ch ? `⚡${ch}` : '');
}

/** 캐릭터의 지금 상태 알림: [{ tone, text }] */
export function statusNotes(u) {
  const { state } = app;
  const out = [];
  if (isBeat(state)) {
    if (isSeen(state, u)) out.push({ tone: 'watch', text: '◉ 감시로 드러남: 보이는 대로 발동해요. 밀거나 기절시키면 막을 수 있어요.' });
    else if (u.side !== human() && planOf(state, u)?.busy && planOf(state, u).action !== 'none') out.push({ tone: 'charge', text: '⚡ 충전 중: 밀거나 기절시키면 막을 수 있어요.' });
  } else if (isCast(state)) {
    if (u.prep && u.side === human()) out.push({ tone: 'charge', text: `⚡ 충전 ${chargeTurns(u)}턴 [${prepName(u)}]: 밀려나거나 기절하면 잃어요.` });
    else if (u.prep) out.push({ tone: isSeen(state, u) ? 'watch' : 'charge', text: isSeen(state, u) ? `◉ 감시로 드러남 [${prepName(u)}]: 이번 턴에 보이는 대로 발동해요. 밀거나 기절시키면 막을 수 있어요.` : '⚡ 충전 중: 밀거나 기절시키면 막을 수 있어요.' });
  } else if (stageOf(state, u)) out.push({ tone: 'charge', text: `⚡ 충전 ${stageOf(state, u)}단계: 강화된 행동을 1회 쓰면 모두 사라져요. 이동도 강화돼요. 대기로는 사라지지 않아요.` });
  if (u.shield?.amount > 0) out.push({ tone: 'plan', text: `보호막 ${u.shield.amount}: ${u.shield.until}턴 끝까지 피해를 막아요.` });
  if (u.exposed) out.push({ tone: 'watch', text: `노출: ${isBeat(state) ? '' : '이번 턴 '}받는 피해 +${GAME_DATA.rules.watch.exposeBonus}` });
  for (const c of synergyCards()) if (c.ids.includes(u.id)) out.push({ tone: 'synergy', text: `✦ ${c.name}: ${c.text}` });
  if (chargeBlocked(state, u)) out.push({ tone: 'watch', text: '◉ 감시 구역 안: 충전할 수 없음' });
  if (u.windup) {
    out.push({ tone: 'charge', text: `⚡ 충전 중: ${u.side === human() ? '발사할 수 있어요. 이동이나 공격을 하면 풀려요.' : windupVisible(u) ? '이번 턴부터 발사할 수 있고, 목표 칸이 드러났어요.' : '이번 턴부터 발사할 수 있어요. 목표 칸은 알 수 없어요.'}` });
  }
  if (isMarked(state, u)) out.push({ tone: 'watch', text: '◉ 감시 표식: 이번 턴 행동을 확정하면 이 캐릭터의 행동이 공개됨' });
  if (zoneOf(state, u) && canCommand(u) && !keepsZone(state, u)) out.push({ tone: 'watch', text: '이동이나 공격을 하면 그 시기에 감시가 끝나요.' });
  return out;
}

/** 충전 단계와 속도: [[이름, 값, 시너지로 바뀌었는지]]. 공격의 사거리·피해는 행동 버튼과 기술 설명에서 보여줌 */
export function statCells(u) {
  const { state } = app;
  if (isBeat(state)) return beatCells(u);
  const plus = topTiming(state, u) - speedOf(state, u);
  const { again } = stats(state, u);
  const cells = [['속도', `${speedOf(state, u)}${plus > 0 ? '+' : ''}${plus || ''}`, plus !== 0]];
  if (again) cells.push(['두 번째 행동', `${again}`]);
  if (isCast(state)) cells.unshift(['충전한 턴', `${chargeTurns(u)}/2`]);
  if (state.turnMode === 'stage') cells.unshift(['충전 단계', `${stageOf(state, u)}/${maxStage(state)}`]);
  return cells;
}

function beatCells(u) {
  const { state } = app;
  const p = planOf(state, u);
  if (!p || p.action === 'none') return [['충전', '-']];
  return planVisible(u) ? [['발동까지', `${turnsLeft(state, u)}`], ['충전한 턴', `${turnsSpent(state, u)}`]] : [['충전한 턴', `${turnsSpent(state, u)}`]];
}

/** 공격의 거리와 피해 */
export function attackReach(u) {
  const { range, damage } = attackOf(app.state, u);
  const aim = attackAim(app.state, u);
  const reach = aim === 'self' ? '주변 6칸' : aim === 'line' ? `길이 ${range[1]}칸` : `사거리 ${range[0]}~${range[1]}`;
  return `${reach} · 피해 ${damage}`;
}

/** 밀치기 설명. 세 유형에서는 충돌 규칙이 더해짐 */
export const pushText = (u) => (isCast(app.state) || isBeat(app.state) ? pushOf(app.state, u).description : app.state.aimMode === 'typed'
  ? '고른 방향의 옆 칸 적을 1칸 밀어낸다. 밀려날 칸에 다른 캐릭터가 있으면 밀리지 않고 충돌해 기절하고, 그 적의 예정 행동이 취소된다. 피해는 없다.'
  : pushOf(app.state, u).description);

/** 행동 버튼에 붙이는 충전 안내: 지금 몇 단계 기술인지, 충전하면 무엇으로 바뀌는지 */
export function formNote(def) {
  if (app.state.turnMode !== 'stage' || !def?.forms) return null;
  if (def.form) return { on: true, text: `⚡ ${def.form}단계 · 충전을 모두 씀` };
  return { on: false, text: `충전하면 ${def.forms.map((f) => f.name).join(' → ')}` };
}

/** 행동에 드는 턴 */
export const costText = (def) => (!isBeat(app.state) ? (def.instant ? '바로' : '1턴 충전') : def.type === 'walk' ? `${def.cost + 1}~${def.cost + def.range}턴` : `${def.cost}턴`);

const RELATION_TITLE = { rivalry: '라이벌', example: '동경' };

/** 캐릭터가 가진 기술 설명: [{ title, aim, text, foot }] */
export function skillBlocks(u) {
  const { state } = app;
  const timed = isCast(state) || isBeat(state); // 행동마다 충전에 드는 턴을 함께 씀
  const s = stats(state, u);
  const out = [];
  if (timed) out.push({ title: `이동 · ${s.move.name} (${costText(s.move)})`, aim: s.move.type, text: s.move.description });
  if (hasAttack(state, u)) out.push({ title: timed ? `공격 · ${attackOf(state, u).name} (${costText(s.attack)})` : `공격 · ${s.weapon}`, aim: aimKind(attackOf(state, u), attackAim(state, u)), text: attackReach(u) });
  if (state.turnMode === 'stage') {
    const second = secondOf(state, u);
    for (const [name, forms] of [['이동', s.moveForms], ['공격', s.attackForms], [s.skill?.name, s.skill?.forms], [second?.name, second?.forms], [pushOf(state, u)?.name, pushOf(state, u)?.forms]]) {
      if (forms) out.push({ title: `⚡ 충전한 ${name}`, text: forms.map((f, i) => `${i + 1}단계 [${f.name}]${f.type ? ` (${AIM_NAME[f.type]}형)` : ''} ${f.description}`).join(' ') });
    }
  }
  const heavy = heavyOf(state, u);
  if (heavy) out.push({ title: `큰 기술 · ${heavy.name}`, aim: skillAim(state, heavy), text: `준비 1턴 뒤 발사. ${heavy.description}` });
  else if (s.skill) {
    out.push({
      title: s.skill.name + (timed ? ` (${costText(s.skill)})` : ''), aim: skillAim(state, s.skill),
      text: `${isWatchDev(s.skill) ? `${WATCH_MODE_NAME[s.skill.mode]}. ` : ''}${skillDesc(s.skill)}`,
      foot: u.cooldown > 0 ? `재사용 대기 중 (${u.cooldown}턴)` : '사용 가능',
    });
  }
  const second = secondOf(state, u);
  if (second) {
    out.push({
      title: (second.role === s.role ? second.name : `${second.name} · ${second.role}의 역할도 조금`) + (timed ? ` (${costText(second)})` : ''), aim: skillAim(state, second), text: skillDesc(second),
      foot: u.cooldown2 > 0 ? `재사용 대기 중 (${u.cooldown2}턴)` : '사용 가능',
    });
  }
  const push = pushOf(state, u);
  if (push) out.push({ title: push.name + (timed ? ` (${costText(push)})` : ''), aim: skillAim(state, push), text: pushText(u) });
  if (isCast(state)) {
    for (const forms of [s.moveForms, s.attackForms, s.skill?.forms, second?.forms]) if (forms) out.push({ title: `⚡ 한 턴 더 충전 · ${forms[0].name}`, text: forms[0].description });
  }
  for (const [id, has] of [['rivalry', rivalPairs(state).filter((p) => p.units.includes(u)).flatMap((p) => p.units.filter((v) => v !== u).map((v) => stats(state, v).name))],
    ['example', rolePairs(state).flatMap(({ model, admirers }) => (model === u ? admirers.map((a) => `${stats(state, a).name}이(가) 동경함`) : admirers.includes(u) ? [`${stats(state, model).name}을(를) 동경함`] : []))]]) {
    if (has.length) out.push({ title: `${RELATION_TITLE[id]} · ${GAME_DATA.synergies[id].name}`, text: `${has.join(', ')}. ${synergyDesc(id)}` });
  }
  return out;
}
