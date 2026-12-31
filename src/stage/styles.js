// 공격·기술의 모양(style)에 관한 것. 공격은 data/characters.js 의 strike, 기술은 종류(kind)가 모양이 됩니다.

const MELEE = ['swing', 'thrust', 'punch', 'bite', 'ram'];
/** 다가가서 때리는 공격인지 */
export const isMelee = (style) => MELEE.includes(style);

/** 날아가는 것과 불꽃의 색 */
export const STYLE_TINT = {
  shell: '#ffb347', spark: '#ff7ad1', bolt: '#7fd8ff', shot: '#ffe9a8', blast: '#ff8a3c', delay: '#b59cff', heal: '#7dffb0', haste: '#ffd66b', pull: '#c9a27a', swap: '#8df0dc', cover: '#9fe3ff', mine: '#ffcf6b',
};
export const PLAIN_TINT = '#ffe0b0';

/** 때리거나 쏘는 순간의 소리 (sound.js) */
export const STYLE_SOUND = {
  shell: 'shell', spark: 'spark', bolt: 'bolt', shot: 'shot', blast: 'lob', delay: 'lob', heal: 'lob', haste: 'lob', pull: 'clang', swap: 'leap', cover: 'lob', mine: 'lob',
};
