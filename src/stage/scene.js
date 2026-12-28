// 전투 연출의 순서표: 한 시기에 일어난 일(state.events)을 언제 무엇을 보여줄지 적은 목록으로 바꿉니다.
// 그리기와 규칙은 다루지 않습니다. (재생: player.js, 사건 기록: rules/state.js 의 record)
// 클로즈업(close): 그 시기에 혼자 행동하거나 2단계 기술을 쓰면, 전장 대신 캐릭터를 크게 보여준다 (그리기: closeup.js)
//
// 규칙에서는 같은 시기의 행동이 동시에 처리되지만, 화면에서는 알아볼 수 있게 나누어 보여준다.
//   충전·시너지 → 이동(걷기와 도약은 모두 함께, 돌진은 이어서 부딪히는 순서대로) → 밀치기 → 공격·기술(한 명씩) → 수리 → 밀려남·기절(모두 함께) → 쓰러짐(모두 함께)
// 쓰러짐을 맨 뒤에 모으는 것은, 같은 시기에 서로 쓰러뜨린 캐릭터도 자기 공격까지 보여주기 위해서다.

import { isMelee } from './styles.js';

export const SCENE_MS = {
  note: 420, step: 150, leap: 340, settle: 90, // 충전·시너지 글, 이동 한 칸, 뛰어넘기, 이동 뒤 숨 고르기
  charge: 260, cutin: 760, // 1단계 기술의 기 모으기, 2단계 기술의 이름 장면
  dash: 95, ram: 130, ramRest: 200, // 돌진 한 칸, 부딪힐 때까지, 부딪힌 뒤
  strike: 190, rest: 330, // 공격이 닿을 때까지, 맞은 뒤
  closeIn: 800, closeName: 520, closeRest: 820, closeOut: 160, duet: 1900, // 클로즈업: 다가감, 기술 이름, 맞은 뒤, 전장으로 / 시너지 장면
  knock: 170, after: 420, fall: 430, final: 700,
};

/**
 * events : 이번에 일어난 일
 * units  : 화면에 지금 보이는 캐릭터 { id: { x, y, hp } }
 * styleOf: 캐릭터 id → 공격 모양 (data/characters.js 의 strike)
 * closeup: 클로즈업을 쓸 때 — 'all' 혼자 행동하거나 2단계 기술, 'big' 2단계 기술만, 'off' 쓰지 않음 (시너지 장면도)
 * heavy: 있으면 이 id 들이 쓴 큰 기술에만 클로즈업을 보여줌 (작은 턴 전투)
 * finale : 이번 일로 승부가 났는지
 * 반환값 { cues: [{ at, type, ... }], length }  — at 은 시작부터의 시간(ms), 시간 순서
 *
 * 일의 종류 (type). 화면에 보여주는 방법은 cues.js 에 같은 이름으로 있음
 *   spot { ids } 지금 행동하는 캐릭터들            finale { x, y } 승부를 낸 곳            close { unitId, name, big, cast, style … } 클로즈업
 *   pop { unitId, kind, text } 떠오르는 글         stage { unitId, stage } 충전 단계        glow { unitId, ms } 기 모으기
 *   cutin { unitId, name, ms } 기술 이름 장면      pulse { kind, x, y, radius } 구역 표시
 *   path { unitId, cells, ms, leap, slide } 이동   act { unitId, from, to, style, self, ms } 공격 동작
 *   impact { x, y, style, radius … } 닿은 순간      hit { unitId, damage, from } 피해         miss { x, y } 빗나감
 *   duet { ids, lines, ms } 시너지 장면
 *   heal { unitId, amount } 수리                   crash { unitId, x, y } 충돌               fall { unitId, ms } 쓰러짐
 */
export function buildScene(events, units, opts = {}) {
  // 공격이 모두 끝난 뒤에 이동하는 전투(작은 턴)에서는 둘로 나누어 이어 붙임
  const cut = events.findIndex((e) => e.type === 'mark' && e.name === 'next');
  if (cut < 0) return sceneOf(events, units, opts);
  const first = sceneOf(events.slice(0, cut), units, { ...opts, finale: false });
  const next = sceneOf(events.slice(cut + 1), first.end, opts);
  return { ...next, cues: [...first.cues, ...next.cues.map((c) => ({ ...c, at: c.at + first.length }))], length: first.length + next.length };
}

function sceneOf(events, units, { styleOf = () => 'punch', finale = false, closeup = 'off', heavy = null } = {}) {
  const M = SCENE_MS;
  const cues = [];
  const pos = Object.fromEntries(Object.entries(units).map(([id, u]) => [id, { x: u.x, y: u.y }]));
  const hp = Object.fromEntries(Object.entries(units).map(([id, u]) => [id, u.hp]));
  let t = 0;
  const add = (at, type, rest) => cues.push({ at, type, ...rest });
  const pop = (at, e) => {
    add(at, 'pop', { unitId: e.unitId, kind: e.type, text: e.text });
    if (e.stage != null) add(at, 'stage', { unitId: e.unitId, stage: e.stage });
  };

  // 처리 순서의 경계(mark)로 나눔. 첫 경계 앞은 시너지와 감시 구역
  const parts = { before: [], moves: [], pushes: [], actions: [], after: [] };
  let part = 'before';
  for (const e of events) {
    if (e.type === 'mark') part = e.name;
    else if (part === 'moves' && e.type === 'status' && e.stage != null) parts.before.push(e);
    else parts[part].push(e);
  }

  // ---------- 충전 · 시너지 · 감시 구역 ----------
  const synergies = parts.before.filter((e) => e.type === 'synergy');
  const pair = [...new Set(synergies.map((e) => e.unitId))].slice(0, 2);
  if (closeup !== 'off' && pair.length === 2) {
    add(t, 'duet', { ids: pair, lines: Object.fromEntries(pair.map((id) => [id, synergies.filter((e) => e.unitId === id).map((e) => e.text)])), ms: M.duet });
    t += M.duet;
    parts.before = parts.before.filter((e) => e.type !== 'synergy');
  }
  if (parts.before.length) {
    for (const e of parts.before) {
      if (e.type === 'status' || e.type === 'synergy') pop(t, e);
      else if (e.type === 'cast') add(t, 'pulse', { kind: e.kind, x: e.x, y: e.y, radius: 1 });
      else if (e.type === 'skill') { add(t, 'pop', { unitId: e.unitId, kind: 'skill', text: e.name }); add(t, 'stage', { unitId: e.unitId, stage: 0 }); }
      if (e.stage != null && e.type === 'status') add(t, 'glow', { unitId: e.unitId, ms: M.note });
    }
    t += M.note;
  }

  /** 기술 이름 장면. 걸리는 시간을 돌려줌 */
  const announce = (skill) => {
    if (!skill) return 0;
    add(t, 'stage', { unitId: skill.unitId, stage: 0 });
    const big = skill.stage >= 2;
    const ms = big ? M.cutin : M.charge;
    add(t, 'glow', { unitId: skill.unitId, ms });
    if (big) add(t, 'cutin', { unitId: skill.unitId, name: skill.name, ms });
    else add(t, 'pop', { unitId: skill.unitId, kind: 'skill', text: skill.name });
    return ms;
  };

  // ---------- 이동 ----------
  const travel = (at, e) => {
    const ms = e.leap ? M.leap : M.step * (e.path.length - 1);
    add(at, 'path', { unitId: e.unitId, cells: e.path, ms, leap: !!e.leap });
    pos[e.unitId] = e.path.at(-1);
    return ms;
  };
  const moves = parts.moves.filter((e) => e.type === 'move');
  // 뒤이어 자기 행동을 보여줄 캐릭터 (돌진에 쓰러져도 같은 시기의 행동은 함)
  const later = new Set([...parts.pushes, ...parts.actions].map((e) => e.by ?? e.attackerId ?? e.unitId));
  const wrecked = new Set(); // 돌진에 쓰러져 이미 치운 캐릭터
  /** 돌진: 달리다가 부딪히고, 앞이 비면 다시 달린다 */
  const dashes = () => {
    const list = [];
    for (const e of parts.moves) {
      const last = list.at(-1);
      if (e.type === 'move' && e.dash && last?.type === 'move' && last.unitId === e.unitId) last.path.push(e.path[1]);
      else if (e.type === 'hit' || e.dash) list.push(e.dash ? { ...e, path: [...e.path] } : e);
    }
    for (const e of list) {
      if (e.type === 'move') {
        const ms = M.dash * (e.path.length - 1);
        add(t, 'path', { unitId: e.unitId, cells: e.path, ms, leap: false });
        pos[e.unitId] = e.path.at(-1);
        t += ms;
        continue;
      }
      const from = { ...pos[e.attackerId] };
      const to = { ...pos[e.victimId] };
      add(t, 'act', { unitId: e.attackerId, from, to: [to], style: 'ram', self: false, ms: M.ram });
      t += M.ram;
      add(t, 'impact', { unitId: e.attackerId, style: 'ram', from, ...to, radius: 0, missed: false, stop: Math.min(140, 35 + e.damage * 9), shake: Math.min(14, 2 + e.damage * 0.8) });
      add(t, 'hit', { unitId: e.victimId, damage: e.damage, from });
      hp[e.victimId] = Math.max(0, hp[e.victimId] - e.damage);
      t += M.ramRest;
      if (hp[e.victimId] > 0 || later.has(e.victimId) || wrecked.has(e.victimId)) continue;
      wrecked.add(e.victimId);
      add(t, 'fall', { unitId: e.victimId, ms: M.fall });
      t += M.ramRest;
    }
  };
  if (parts.moves.length) {
    const skills = parts.moves.filter((e) => e.type === 'skill');
    add(t, 'spot', { ids: moves.map((e) => e.unitId) });
    t += Math.max(0, ...skills.map(announce));
    t += Math.max(0, ...moves.filter((e) => !e.dash).map((e) => travel(t, e)));
    dashes();
    const notes = parts.moves.filter((e) => e.type === 'status');
    for (const e of notes) pop(t, e);
    t += M.settle + (notes.length ? M.note / 2 : 0);
  }

  // ---------- 밀려남 · 충돌 ----------
  const shoves = (at, list) => {
    for (const e of list) {
      if (e.type === 'knock') {
        add(at, 'path', { unitId: e.unitId, cells: [pos[e.unitId], { x: e.x, y: e.y }], ms: M.knock, leap: false, slide: true });
        pos[e.unitId] = { x: e.x, y: e.y };
      } else if (e.type === 'crash') add(at, 'crash', { unitId: e.unitId, x: e.x, y: e.y, stop: 90, shake: 7 });
      else if (e.type === 'status') pop(at + (list.some((c) => c.type === 'crash' && c.unitId === e.unitId) ? 90 : 0), e);
    }
  };

  // ---------- 공격 · 기술: 일으킨 캐릭터별로 묶음 ----------
  const acts = [];
  const actOf = (id) => {
    let a = acts.find((x) => x.id === id);
    if (!a) acts.push(a = { id, hits: [], misses: [], notes: [], heals: [], shoves: [], cast: null, skill: null, lunge: null });
    return a;
  };
  const pushed = new Set();
  let current = null;
  const tail = []; // 승점처럼 결과가 나온 뒤에 보여줄 것
  for (const [name, list] of [['pushes', parts.pushes], ['actions', parts.actions]]) {
    for (const e of list) {
      const id = e.by ?? e.attackerId ?? (['skill', 'lunge'].includes(e.type) ? e.unitId : null);
      if (e.type === 'synergy') { tail.push(e); continue; }
      if (id == null) {
        // 누가 일으켰는지 없는 글 (취소, 감시): 행동하려던 자신의 차례에
        actOf(e.unitId).notes.push(e);
        continue;
      }
      current = actOf(id);
      if (name === 'pushes') pushed.add(id);
      if (e.type === 'skill') current.skill = e;
      else if (e.type === 'lunge') current.lunge = e;
      else if (e.type === 'cast') current.cast = e;
      else if (e.type === 'miss') current.misses.push(e);
      else if (e.type === 'hit') current.hits.push(e);
      else if (e.type === 'heal') current.heals.push(e);
      else if (e.type === 'knock' || e.type === 'crash' || (name === 'pushes' && e.type === 'status')) current.shoves.push(e);
      else current.notes.push(e);
    }
  }
  const movers = new Set(moves.map((e) => e.unitId));
  const rank = (a) => (a.heals.length || a.cast?.kind === 'heal' ? 3 : pushed.has(a.id) ? 0 : movers.has(a.id) ? 1 : 2);
  acts.sort((a, b) => rank(a) - rank(b)); // 같은 순위끼리는 처리한 순서 그대로

  // 이 시기에 행동한 캐릭터: 이동·충전·감시도 행동 (실행하지 못한 것은 세지 않음)
  const actors = new Set([
    ...movers, ...acts.filter((a) => a.cast || a.hits.length || a.misses.length || a.heals.length).map((a) => a.id),
    ...parts.before.filter((e) => e.type === 'cast' || (e.type === 'status' && e.stage != null)).map((e) => e.attackerId ?? e.unitId),
  ]);
  /** 클로즈업에 함께 나올 상대. 보여줄 것이 없으면 null */
  const castOf = (a, landing) => {
    if (closeup === 'off' || landing || !(heavy ? heavy.includes(a.id) : a.skill?.stage >= 2 || (closeup === 'all' && actors.size === 1))) return null;
    const cast = [];
    const slot = (id) => cast.find((c) => c.id === id) ?? cast[cast.push({ id, hp: hp[id], damage: 0, heal: 0, text: '' }) - 1];
    for (const h of a.hits) if (h.victimId !== a.id) slot(h.victimId).damage += h.damage;
    for (const e of a.heals) slot(e.unitId).heal += e.amount;
    for (const e of [...a.notes, ...a.shoves]) if (e.type === 'status' && e.by === a.id && e.unitId !== a.id) slot(e.unitId).text = e.text;
    return cast.length ? cast : null;
  };

  for (const a of acts) {
    const landing = !a.cast && a.heals.length > 0; // 이동해 도착한 자리의 수리
    const target = a.cast ?? (landing ? pos[a.id] : a.misses[0]) ?? (a.hits[0] && pos[a.hits[0].victimId]);
    if (!target) {
      // 실행하지 못한 행동
      for (const e of a.notes) pop(t, e);
      t += M.note;
      continue;
    }
    add(t, 'spot', { ids: [a.id] });
    const cast = castOf(a, landing);
    let shot = null;
    if (cast) {
      if (a.skill) add(t, 'stage', { unitId: a.id, stage: 0 });
      const big = heavy ? !!a.skill : a.skill?.stage >= 2;
      add(t, 'close', { unitId: a.id, name: a.skill?.name ?? null, big, cast, style: a.cast ? a.cast.kind : styleOf(a.id) });
      shot = { cue: cues.at(-1), t0: t }; // actAt·hitAt·ms 는 아래에서 채움
      t += M.closeIn + (big ? M.closeName : 0);
    } else t += announce(a.skill);
    if (a.lunge) {
      const ms = M.step * 1.2;
      add(t, 'path', { unitId: a.id, cells: a.lunge.path, ms, leap: true });
      pos[a.id] = a.lunge.path.at(-1);
      t += ms;
    }
    const style = a.cast ? a.cast.kind : styleOf(a.id);
    const ends = a.cast ? [a.cast] : a.hits.length ? a.hits.map((h) => pos[h.victimId]) : a.misses;
    const self = !!a.cast?.self || (ends.length > 1 && isMelee(style));
    if (shot) shot.cue.actAt = t - shot.t0;
    if (!landing) add(t, 'act', { unitId: a.id, from: { ...pos[a.id] }, to: ends.map(({ x, y }) => ({ x, y })), style, self, ms: M.strike });
    if (!landing) t += M.strike;
    // 닿는 순간
    if (shot) shot.cue.hitAt = t - shot.t0;
    const most = Math.max(0, ...a.hits.map((h) => h.damage));
    const quake = a.cast?.kind === 'blast' ? 3 : 0;
    add(t, 'impact', {
      unitId: a.id, style: landing ? 'heal' : style, from: { ...pos[a.id] },
      x: a.cast ? a.cast.x : landing ? pos[a.id].x : target.x, y: a.cast ? a.cast.y : landing ? pos[a.id].y : target.y,
      radius: a.cast?.radius ?? (landing ? 1 : 0), missed: !a.hits.length && a.misses.length > 0,
      stop: most ? Math.min(140, 35 + most * 9) : 0, shake: most ? Math.min(14, 2 + most * 0.8 + quake) : quake,
    });
    for (const h of a.hits) {
      add(t, 'hit', { unitId: h.victimId, damage: h.damage, from: { ...pos[a.id] } });
      hp[h.victimId] = Math.max(0, hp[h.victimId] - h.damage);
    }
    for (const e of a.misses) add(t, 'miss', { x: e.x, y: e.y });
    for (const e of a.heals) {
      add(t, 'heal', { unitId: e.unitId, amount: e.amount });
      hp[e.unitId] += e.amount;
    }
    for (const e of a.notes) pop(t, e);
    shoves(t, a.shoves);
    t += (shot ? M.closeRest : M.rest) + (a.shoves.length ? 90 : 0);
    if (shot) {
      shot.cue.ms = t - shot.t0;
      t += M.closeOut;
    }
  }

  // ---------- 결과: 밀려남·기절, 쓰러짐 ----------
  if (parts.after.length) {
    shoves(t, parts.after);
    t += M.after;
  }
  const fallen = Object.keys(units).filter((id) => units[id].hp > 0 && hp[id] <= 0).map(Number);
  if (finale) add(t, 'finale', { ...(fallen.length ? pos[fallen.at(-1)] : { x: 0, y: 0 }), ms: M.final });
  for (const e of tail) pop(t, e);
  for (const id of fallen) if (!wrecked.has(id)) add(t, 'fall', { unitId: id, ms: M.fall });
  if (fallen.length || tail.length || finale) t += finale ? M.final : M.fall;

  return { cues: cues.map((c, i) => [c, i]).sort(([a, i], [b, j]) => a.at - b.at || i - j).map(([c]) => c), length: t, end: Object.fromEntries(Object.keys(units).map((id) => [id, { ...pos[id], hp: hp[id] }])) };
}
