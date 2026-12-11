// Every tuning number, colour and catalogue in one place for
// When the Mountain Calls. No rule below depends on the screen size:
// the renderer scales a fixed 1280x720 logical field to the window.

export const FIELD = { width: 1280, height: 720 };

/** Region maps are this many tiles wide and tall. */
export const MAP = { width: 54, height: 26 };

export const PLAYER = {
  maxHp: 12,
  maxWarmth: 12,
  foodStart: 6,
  sight: 7,
  sightDark: 2,
  sightLantern: 9,
};

/** The nine regions of the pass, in order, with their theme and cold flag. */
export const REGIONS = [
  { id: 1, name: 'Meadow Gate', theme: 'meadow', cold: false },
  { id: 2, name: 'Pinewood', theme: 'pine', cold: false },
  { id: 3, name: 'Scree Slope', theme: 'scree', cold: false },
  { id: 4, name: 'Cold Stream', theme: 'stream', cold: true },
  { id: 5, name: 'Wolf Den', theme: 'den', cold: true },
  { id: 6, name: 'Ice Field', theme: 'ice', cold: true },
  { id: 7, name: 'Old Shrine', theme: 'shrine', cold: true, dark: true },
  { id: 8, name: 'Beast Lair', theme: 'lair', cold: true },
  { id: 9, name: 'The Summit', theme: 'summit', cold: true },
];

/** The three quests; the seed picks exactly one. */
export const QUESTS = {
  relic: {
    type: 'relic',
    name: 'Recover the Sunstone',
    targetRegion: 9,
    verb: 'Take the Sunstone from the summit vault',
    doneLine: 'The Sunstone is yours. Now get back down alive.',
  },
  curse: {
    type: 'curse',
    name: 'Break the White Curse',
    targetRegion: 7,
    verb: 'Break the curse at the White Shrine',
    doneLine: 'The shrine goes quiet. The curse is broken.',
  },
  beast: {
    type: 'beast',
    name: 'Drive Out the Beast',
    targetRegion: 8,
    verb: 'Drive the Alpha out of its den',
    doneLine: 'The Alpha flees down the far slope. The pass is yours.',
  },
};

/** Gear: what it is, what danger it gates, and how the HUD shows it. */
export const GEAR = {
  cloak: { name: 'Warm Cloak', key: '1', note: 'the cold bites half as hard' },
  rope: { name: 'Rope', key: '2', note: 'cross the chasm in region 4' },
  lantern: { name: 'Lantern', key: '3', note: 'light the dark shrine, see far' },
  crampons: { name: 'Crampons', key: '4', note: 'walk the ice without slipping' },
  axe: { name: 'Axe', key: '5', note: 'clear rockfall, hit hard in a fight' },
  snare: { name: 'Snare', key: '6', note: 'trap a beast for 3 turns' },
  torch: { name: 'Torch', key: '7', note: 'scare wolves off, warm the dark' },
  herbs: { name: 'Herbs', key: '8', note: 'eat to heal 6 HP' },
};

/** Enemies: glyph, hit points, damage, speed and behaviour. */
export const FOES = {
  wolf: { glyph: 'W', name: 'Ice Wolf', hp: 4, dmg: 1, speed: 1, fleesTorch: true },
  bear: { glyph: 'B', name: 'Rock Bear', hp: 8, dmg: 2, speed: 1, slow: true },
  goat: { glyph: 'G', name: 'Goat-Beast', hp: 3, dmg: 1, speed: 2 },
  alpha: { glyph: 'A', name: 'The Alpha', hp: 12, dmg: 2, speed: 1 },
};

/** Terrain glyphs and what they mean. */
export const TILE = {
  rock: '#',
  floor: '.',
  scree: ',',
  stream: '~',
  pine: 'T',
  peak: '^',
  chasm: '=',
  ice: ':',
  loose: 'x',
  gateIn: '<',
  gateOut: '>',
  tablet: '?',
  cache: '%',
  fire: 'o',
  shrine: '*',
  relic: '!',
  den: 'D',
};

export const PALETTE = {
  backdrop: '#0d1420',
  panel: '#141c2c',
  panelLine: '#2a3648',
  text: '#e8ecf2',
  muted: '#8b93a3',
  dim: '#5a6373',
  player: '#ffd75e',
  foe: '#ff6b5e',
  alpha: '#ff3b30',
  gear: '#f2c94c',
  quest: '#7fe0c3',
  clue: '#6fc3ff',
  gate: '#4fc3f7',
  danger: '#ff8a5c',
  fire: '#ff9d45',
  cold: '#9fd8ff',
  banner: '#ffd75e',
};
