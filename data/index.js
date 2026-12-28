// 모든 게임 데이터를 한곳에 모아 내보냅니다.
import { CHARACTERS } from './characters.js';
import { BEAT_KITS } from './beat.js';
import { CAST_KITS } from './cast.js';
import { TERRAIN } from './terrain.js';
import { RULES } from './rules.js';
import { MAPS } from './maps.js';
import { RELATIONS, SYNERGIES } from './synergies.js';

export const GAME_DATA = { characters: CHARACTERS, kits: { cast: CAST_KITS, beat: BEAT_KITS }, terrain: TERRAIN, rules: RULES, maps: MAPS, relations: RELATIONS, synergies: SYNERGIES };
