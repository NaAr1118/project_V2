// 모든 게임 데이터를 한곳에 모아 내보냅니다.
import { CHARACTERS } from './characters.js';
import { TERRAIN } from './terrain.js';
import { RULES } from './rules.js';
import { MAPS } from './maps.js';

export const GAME_DATA = { characters: CHARACTERS, terrain: TERRAIN, rules: RULES, maps: MAPS };
