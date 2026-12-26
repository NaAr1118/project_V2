// 관계와 시너지를 알리는 글.

import {
  actingAt, actualTiming, plannedFx, planOf, rivalPairs, rivalScore, rolePairs, sharedTargets, signed, speedOf, stats,
  topTiming, unitById,
} from '../rules/index.js';
import { planVisible } from './phase.js';
import { app, human } from './store.js';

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
