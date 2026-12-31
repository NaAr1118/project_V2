// 모든 게임 데이터를 한곳에 모아 내보냅니다.
import { CHARACTERS, ROSTER } from './characters.js';
import { TERRAIN } from './terrain.js';
import { RULES } from './rules.js';
import { MAPS, VERSION } from './maps.js';

export const GAME_DATA = { version: VERSION, characters: CHARACTERS, roster: ROSTER, terrain: TERRAIN, rules: RULES, maps: MAPS };
