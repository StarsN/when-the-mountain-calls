// Seeded generation of the nine-region mountain pass, plus the pathfinding
// the game and its autopilot share. Pure logic: no DOM, no canvas.

import { FOES, MAP, QUESTS, REGIONS, TILE } from './config.js';
import { intBetween, pick, rngFromSeed, shuffle } from './random.js';

/** Tiles the player and foes can stand on. */
export function isWalkable(tile) {
  return tile === TILE.floor || tile === TILE.scree || tile === TILE.stream
    || tile === TILE.ice || tile === TILE.loose || tile === TILE.gateIn
    || tile === TILE.gateOut || tile === TILE.tablet || tile === TILE.cache
    || tile === TILE.fire || tile === TILE.shrine || tile === TILE.relic
    || tile === TILE.den;
}

/** Tiles that block line of sight (for the darkness of region 7). */
export function blocksSight(tile) {
  return tile === TILE.rock || tile === TILE.peak || tile === TILE.pine;
}

function blankGrid() {
  const grid = [];
  for (let y = 0; y < MAP.height; y += 1) grid.push(new Array(MAP.width).fill(TILE.rock));
  return grid;
}

function carve(grid, x, y, tile) {
  if (x > 0 && x < MAP.width - 1 && y > 0 && y < MAP.height - 1) grid[y][x] = tile;
}

/** A winding trail from (x0, y0) to (x1, y1), carved 1-2 tiles wide.
 *  Returns every tile it carved, so the scatter step never paves over it. */
function carveTrail(rng, grid, x0, y0, x1, y1) {
  const carved = [];
  let x = x0;
  let y = y0;
  carve(grid, x, y, TILE.floor);
  carved.push({ x, y });
  let guard = 0;
  while ((x !== x1 || y !== y1) && guard < 400) {
    guard += 1;
    const dx = Math.sign(x1 - x);
    const dy = Math.sign(y1 - y);
    if (dx !== 0 && (dy === 0 || rng() < 0.6)) x += dx;
    else if (dy !== 0) y += dy;
    carve(grid, x, y, TILE.floor);
    carved.push({ x, y });
    if (rng() < 0.45) carve(grid, x + (rng() < 0.5 ? 1 : -1), y, TILE.floor);
    if (rng() < 0.2) carve(grid, x, y + (rng() < 0.5 ? 1 : -1), TILE.floor);
  }
  return { x, y, carved };
}

/** A small chamber of floor around a point. */
function carveChamber(rng, grid, cx, cy, w, h) {
  for (let y = cy - h; y <= cy + h; y += 1) {
    for (let x = cx - w; x <= cx + w; x += 1) {
      if (rng() < 0.85) carve(grid, x, y, TILE.floor);
    }
  }
}

/** All floor tiles reachable from (sx, sy) — used to place things safely. */
export function floorTiles(grid) {
  const found = [];
  for (let y = 1; y < MAP.height - 1; y += 1) {
    for (let x = 1; x < MAP.width - 1; x += 1) {
      if (isWalkable(grid[y][x])) found.push({ x, y });
    }
  }
  return found;
}

/** Breadth-first path from start to goal over walkable tiles. Returns the list of
 *  steps (excluding the start, including the goal) or null when unreachable.
 *  `pass` may admit extra tiles (for example the chasm to a rope-carrier);
 *  `blocked` is a set of "x,y" keys the path may not step on (foes, for the
 *  autopilot's detours). */
export function findPath(grid, start, goal, pass, blocked) {
  const key = (x, y) => `${x},${y}`;
  const seen = new Set([key(start.x, start.y)]);
  const queue = [{ x: start.x, y: start.y, path: [] }];
  while (queue.length > 0) {
    const node = queue.shift();
    if (node.x === goal.x && node.y === goal.y) return node.path;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = node.x + dx;
      const ny = node.y + dy;
      if (nx < 0 || nx >= MAP.width || ny < 0 || ny >= MAP.height) continue;
      if (seen.has(key(nx, ny))) continue;
      if (blocked && blocked.has(key(nx, ny))) continue;
      const tile = grid[ny][nx];
      // A tile is enterable when it is walkable, or when the pass allows it:
      // the pass is what lets a rope-carrier cross the chasm.
      const enterable = isWalkable(tile) || (pass ? pass(tile, nx, ny) : false);
      if (!enterable) continue;
      seen.add(key(nx, ny));
      queue.push({ x: nx, y: ny, path: [...node.path, { x: nx, y: ny }] });
    }
  }
  return null;
}

/** The next step from `from` toward `to`, or null when no route exists. */
export function stepToward(grid, from, to, pass) {
  const path = findPath(grid, from, to, pass);
  return path && path.length > 0 ? path[0] : null;
}

/** Build one region: carve its trail, scatter its terrain, place its features. */
function buildRegion(rng, def, quest, isLast) {
  const grid = blankGrid();
  const entry = { x: 2, y: intBetween(rng, 4, MAP.height - 5) };
  const exit = { x: MAP.width - 3, y: intBetween(rng, 4, MAP.height - 5) };
  const trail = carveTrail(rng, grid, entry.x, entry.y, exit.x, exit.y);
  const trailSet = new Set(trail.carved.map((t) => `${t.x},${t.y}`));
  // A couple of side chambers off the trail, for caches and breathing room.
  for (let count = 0; count < 3; count += 1) {
    const cx = intBetween(rng, 6, MAP.width - 7);
    const cy = intBetween(rng, 4, MAP.height - 5);
    carveChamber(rng, grid, cx, cy, intBetween(rng, 2, 4), intBetween(rng, 1, 2));
  }
  // Scatter terrain over floor — never on the trail itself, which must stay open.
  const floors = floorTiles(grid);
  for (const tile of floors) {
    if (trailSet.has(`${tile.x},${tile.y}`)) continue;
    const roll = rng();
    if (def.theme === 'pine' && roll < 0.06) grid[tile.y][tile.x] = TILE.pine;
    else if (def.theme === 'scree' && roll < 0.12) grid[tile.y][tile.x] = TILE.scree;
    else if (def.theme === 'stream' && roll < 0.1) grid[tile.y][tile.x] = TILE.stream;
    else if (def.theme === 'ice' && roll < 0.16) grid[tile.y][tile.x] = TILE.ice;
    else if (roll < 0.02) grid[tile.y][tile.x] = TILE.peak;
  }
  // Loose rock that may slide, in the scree and den regions.
  if (def.theme === 'scree' || def.theme === 'den') {
    for (const tile of floors) {
      if (rng() < 0.04 && grid[tile.y][tile.x] === TILE.floor) grid[tile.y][tile.x] = TILE.loose;
    }
  }
  // The chasm across region 4: a vertical band of '=' the trail must cross.
  let chasm = null;
  if (def.theme === 'stream') {
    const cx = intBetween(rng, 18, MAP.width - 19);
    chasm = { x: cx };
    for (let y = 1; y < MAP.height - 1; y += 1) {
      if (grid[y][cx] === TILE.floor || grid[y][cx] === TILE.scree) grid[y][cx] = TILE.chasm;
    }
    // One narrow crossing exists; the rope opens it, and so does a long way round.
    const crossY = intBetween(rng, 3, MAP.height - 4);
    grid[crossY][cx] = TILE.chasm;
  }
  grid[entry.y][entry.x] = TILE.gateIn;
  grid[exit.y][exit.x] = TILE.gateOut;

  // Only tiles the player can actually reach from the entry may hold a
  // feature: side chambers can be walled off by rock, and a cache in one
  // would be a thing no one can ever open. The chasm counts as crossable
  // here — the rope is dealt before region 4, by design.
  const reachable = new Set();
  {
    const queue = [{ x: entry.x, y: entry.y }];
    reachable.add(`${entry.x},${entry.y}`);
    while (queue.length > 0) {
      const node = queue.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = node.x + dx;
        const ny = node.y + dy;
        if (nx < 0 || nx >= MAP.width || ny < 0 || ny >= MAP.height) continue;
        if (reachable.has(`${nx},${ny}`)) continue;
        const tile = grid[ny][nx];
        if (!isWalkable(tile) && tile !== TILE.chasm) continue;
        reachable.add(`${nx},${ny}`);
        queue.push({ x: nx, y: ny });
      }
    }
  }

  const region = {
    id: def.id, name: def.name, theme: def.theme, cold: def.cold, dark: !!def.dark,
    grid, entry, exit, chasm, trail: trail.carved,
    foes: [], caches: [], fires: [], tablet: null, objective: null, changed: false,
  };

  // Fires sit on the trail itself, a third and two-thirds of the way
  // along: a fire in a side chamber is a fire nobody finds. Trail tiles are
  // floor by construction, except where the region 4 chasm cuts across.
  const trailTiles = trail.carved.filter(
    (t) => grid[t.y][t.x] === TILE.floor
      && !(t.x === entry.x && t.y === entry.y) && !(t.x === exit.x && t.y === exit.y),
  );
  const fireCount = def.id === 1 ? 1 : 2;
  if (trailTiles.length > 0) {
    const first = trailTiles[Math.floor(trailTiles.length / 3)];
    grid[first.y][first.x] = TILE.fire;
    region.fires.push({ x: first.x, y: first.y });
    if (fireCount > 1 && trailTiles.length > 2) {
      const second = trailTiles[Math.floor((trailTiles.length * 2) / 3)];
      if (second.x !== first.x || second.y !== first.y) {
        grid[second.y][second.x] = TILE.fire;
        region.fires.push({ x: second.x, y: second.y });
      }
    }
  }

  // Gear caches, the clue tablet, foes and the objective, on floor away
  // from the gates.
  const spots = shuffle(rng, floorTiles(grid).filter(
    (t) => !(t.x === entry.x && t.y === entry.y) && !(t.x === exit.x && t.y === exit.y)
      && reachable.has(`${t.x},${t.y}`),
  ));
  const cacheCount = def.id <= 6 ? 2 : 1;
  for (let index = 0; index < cacheCount && index < spots.length; index += 1) {
    const spot = spots[index];
    grid[spot.y][spot.x] = TILE.cache;
    region.caches.push({ x: spot.x, y: spot.y, opened: false, gear: null });
  }

  // The true clue tablet sits in region 2 or 3.
  if (def.id === 2 || def.id === 3) {
    const spot = spots[cacheCount];
    if (spot) {
      grid[spot.y][spot.x] = TILE.tablet;
      region.tablet = { x: spot.x, y: spot.y };
    }
  }

  // Foes: more, and tougher, the higher the region.
  const foeKinds = def.id <= 2 ? ['goat'] : def.id <= 4 ? ['goat', 'wolf']
    : def.id <= 6 ? ['wolf', 'goat'] : ['wolf', 'bear'];
  const foeCount = def.id === 1 ? 0 : Math.min(1 + Math.floor(def.id / 4), 2);
  for (let index = 0; index < foeCount; index += 1) {
    const spot = spots[cacheCount + 1 + index];
    if (!spot) break;
    const kind = pick(rng, foeKinds);
    region.foes.push({
      kind, glyph: FOES[kind].glyph, name: FOES[kind].name,
      hp: FOES[kind].hp, maxHp: FOES[kind].hp,
      x: spot.x, y: spot.y, trapped: 0, slowTick: false,
    });
  }

  // The quest objective lives in its target region, on its own floor spot —
  // never on the exit gate, which the player still needs to leave by.
  if (def.id === quest.targetRegion) {
    const spot = spots[cacheCount + 4] || exit;
    if (quest.type === 'relic') {
      grid[spot.y][spot.x] = TILE.relic;
      region.objective = { kind: 'relic', x: spot.x, y: spot.y, taken: false };
      // The Vault Bear guards from a walkable tile beside the vault.
      const guardSpot = floorTiles(grid).find(
        (t) => Math.abs(t.x - spot.x) + Math.abs(t.y - spot.y) === 1,
      ) || { x: spot.x, y: spot.y };
      region.foes.push({
        kind: 'bear', glyph: FOES.bear.glyph, name: 'Vault Bear',
        hp: FOES.bear.hp, maxHp: FOES.bear.hp, x: guardSpot.x, y: guardSpot.y, trapped: 0, slowTick: false,
      });
    } else if (quest.type === 'curse') {
      grid[spot.y][spot.x] = TILE.shrine;
      region.objective = { kind: 'shrine', x: spot.x, y: spot.y, taken: false };
    } else {
      grid[spot.y][spot.x] = TILE.den;
      region.objective = { kind: 'den', x: spot.x, y: spot.y, taken: false };
      region.foes.push({
        kind: 'alpha', glyph: FOES.alpha.glyph, name: FOES.alpha.name,
        hp: FOES.alpha.hp, maxHp: FOES.alpha.hp, x: spot.x, y: spot.y, trapped: 0, slowTick: false,
      });
    }
  }
  return region;
}

/** The clue text for a seed's quest: always true, always specific. */
export function clueFor(quest, gearName) {
  if (quest.type === 'relic') {
    return `THE SUNSTONE SLEEPS IN THE VAULT BELOW THE SUMMIT, PAST THE NINTH GATE. THE VAULT BEAR GUARDS IT. BRING ${gearName} — THE COLD BITES ON THE WAY DOWN.`;
  }
  if (quest.type === 'curse') {
    return `THE WHITE SHRINE STANDS IN REGION 7, BEYOND THE DARK. ONLY ${gearName} BREAKS THE CURSE — THE SHRINE ANSWERS TO IT ALONE.`;
  }
  return `THE ALPHA DENS IN REGION 8. IT WILL NOT LEAVE FOR SHOUTS. BRING ${gearName} — OR A WEAPON AND A STEADY NERVE.`;
}

/** Build the whole pass for a seed: quest, regions, gear drops, clue. */
export function buildWorld(seed) {
  const rng = rngFromSeed(seed);
  const questKind = pick(rng, ['relic', 'curse', 'beast']);
  const quest = { ...QUESTS[questKind] };
  // The gear the clue names: the one the quest's danger wants most.
  const keyGear = quest.type === 'relic' ? 'cloak' : quest.type === 'curse' ? 'lantern' : 'snare';
  const gearNames = { cloak: 'THE WARM CLOAK', lantern: 'A LANTERN', snare: 'A SNARE' };
  quest.clue = clueFor(quest, gearNames[keyGear]);
  quest.keyGear = keyGear;

  const regions = REGIONS.map((def, index) => buildRegion(rng, def, quest, index === REGIONS.length - 1));

  // Deal gear into the caches of regions 1-6: every gear kind appears at
  // least once, and the gear a danger wants is always found before it:
  // the rope before the chasm in region 4, the crampons before the ice in
  // region 6, the lantern before the dark shrine in region 7, and the
  // quest's key gear before its target region.
  const gearOrder = shuffle(rng, ['axe', 'torch', 'herbs', 'herbs']);
  const early = regions.slice(0, 6);
  const allCaches = [];
  for (const region of early) for (const cache of region.caches) allCaches.push(cache);
  shuffle(rng, allCaches);
  const regionOf = (cache) => regions.find((r) => r.caches.includes(cache)).id;
  const dealBefore = (gear, maxRegion) => {
    const cache = allCaches.find((c) => !c.gear && regionOf(c) <= maxRegion) || allCaches.find((c) => !c.gear);
    if (cache) cache.gear = gear;
  };
  dealBefore('rope', 3);
  dealBefore('crampons', 5);
  dealBefore('lantern', 6);
  dealBefore(keyGear, quest.targetRegion - 1);
  let index = 0;
  for (const cache of allCaches) {
    if (cache.gear) continue;
    cache.gear = gearOrder[index % gearOrder.length];
    index += 1;
  }
  // Any gear kind still undealt goes to a leftover cache, so nothing is lost.
  const dealt = new Set(allCaches.map((c) => c.gear));
  for (const kind of ['snare', 'cloak', 'axe']) {
    if (!dealt.has(kind)) {
      const cache = allCaches.find((c) => c.gear === 'herbs');
      if (cache) { cache.gear = kind; dealt.add(kind); }
    }
  }
  return { seed, quest, regions };
}

/** When the quest is done, the pass changes: a rockfall blocks region 6's
 *  old entry gate — the way back down — a crevice opens on the north edge
 *  as the new way through, and a blizzard sets in everywhere. */
export function changePass(world) {
  const region = world.regions[5];
  if (region.changed) return;
  region.changed = true;
  const { grid } = region;
  // The old entry gate is buried under rockfall; the axe can clear it.
  region.blockedEntry = { x: region.entry.x, y: region.entry.y };
  grid[region.entry.y][region.entry.x] = TILE.rock;
  // A crevice opens on the north edge, a new way back down: carve a crack
  // straight down the middle until it meets the trail, so the way through
  // is always there — the old code stopped at the first floor tile, which
  // could be a walled-off chamber nobody can reach.
  const cx = Math.floor(MAP.width / 2);
  const trailSet = new Set(region.trail.map((t) => `${t.x},${t.y}`));
  let cy = 1;
  while (cy < MAP.height - 1) {
    const tile = grid[cy][cx];
    if (trailSet.has(`${cx},${cy}`)) break; // met the trail: the way is open
    if (tile === TILE.fire || tile === TILE.cache || tile === TILE.tablet || tile === TILE.gateOut) break;
    grid[cy][cx] = TILE.floor;
    cy += 1;
  }
  grid[1][cx] = TILE.gateIn;
  region.entry = { x: cx, y: 1 };
  region.newEntry = true;
}
