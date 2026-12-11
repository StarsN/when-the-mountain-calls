// Gear: what each piece does when the player uses it, and what it costs.
// Pure logic; the renderer only reads the answers.

import { FOES, GEAR, MAP, PLAYER, TILE } from './config.js';
import { isWalkable } from './world.js';

/** The gear menu the U key opens: key, name, count, note, usable now. */
export function gearMenu(state) {
  const { player } = state;
  const has = (kind) => kind === 'herbs' || kind === 'snare'
    ? (player.gear[kind] || 0) > 0 : !!player.gear[kind];
  return Object.keys(GEAR).map((kind) => ({
    kind,
    key: GEAR[kind].key,
    name: GEAR[kind].name,
    count: kind === 'herbs' || kind === 'snare' ? (player.gear[kind] || 0) : (player.gear[kind] ? 1 : 0),
    note: GEAR[kind].note,
    held: has(kind),
  }));
}

/** Use a piece of gear. Returns true when a turn was spent. */
export function useGear(state, kind) {
  const { player } = state;
  const region = state.world.regions[state.regionIndex];
  const adjacent = region.foes.filter(
    (f) => f.hp > 0 && Math.abs(f.x - player.x) + Math.abs(f.y - player.y) === 1,
  );
  const nearest = adjacent[0] || null;

  if (kind === 'herbs') {
    if ((player.gear.herbs || 0) <= 0) { state.log.push('No herbs left.'); return false; }
    if (player.hp >= PLAYER.maxHp) { state.log.push('You are already hale. Save the herbs.'); return false; }
    player.gear.herbs -= 1;
    player.hp = Math.min(PLAYER.maxHp, player.hp + 6);
    state.log.push('You chew the herbs. +6 HP.');
    return true;
  }
  if (kind === 'snare') {
    if ((player.gear.snare || 0) <= 0) { state.log.push('No snare left.'); return false; }
    if (!nearest) { state.log.push('No beast beside you to snare.'); return false; }
    player.gear.snare -= 1;
    nearest.trapped = 3;
    state.log.push(`The snare snaps shut on the ${nearest.name}. It is held for 3 turns.`);
    return true;
  }
  if (kind === 'torch') {
    if (!player.gear.torch) { state.log.push('You carry no torch.'); return false; }
    if ((player.gear.torchFuel || 0) <= 0) { state.log.push('The torch is spent.'); return false; }
    if (!nearest) { state.log.push('No beast beside you to scare off.'); return false; }
    if (!FOES[nearest.kind].fleesTorch && nearest.kind !== 'alpha') {
      state.log.push(`The ${nearest.name} does not fear fire. It stands its ground.`);
      return false;
    }
    player.gear.torchFuel -= 5;
    // Drive the beast away from the player, step by step, landing only on
    // walkable ground: the Alpha is driven four steps, far enough that it
    // no longer guards its den; a wolf is driven three.
    const steps = nearest.kind === 'alpha' ? 4 : 3;
    for (let step = 0; step < steps; step += 1) {
      let best = null;
      let bestDistance = Math.abs(nearest.x - player.x) + Math.abs(nearest.y - player.y);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = nearest.x + dx;
        const ny = nearest.y + dy;
        if (nx < 0 || nx >= MAP.width || ny < 0 || ny >= MAP.height) continue;
        if (nx === player.x && ny === player.y) continue;
        const tile = region.grid[ny][nx];
        if (!isWalkable(tile)) continue;
        const other = region.foes.find((f) => f !== nearest && f.hp > 0 && f.x === nx && f.y === ny);
        if (other) continue;
        const distance = Math.abs(nx - player.x) + Math.abs(ny - player.y);
        if (distance > bestDistance) { best = { x: nx, y: ny }; bestDistance = distance; }
      }
      if (!best) break;
      nearest.x = best.x;
      nearest.y = best.y;
    }
    state.log.push(nearest.kind === 'alpha'
      ? 'Torchlight flares. The Alpha flees down the far slope, driven out.'
      : `Torchlight flares. The ${nearest.name} yelps and backs off.`);
    return true;
  }
  if (kind === 'axe') {
    if (!player.gear.axe) { state.log.push('You carry no axe.'); return false; }
    // The axe clears the rockfall that buried region 6's old gate, when the
    // player stands beside it: the pass changes, and so does the way home.
    const region6 = state.world.regions[5];
    if (region6.blockedEntry
      && Math.abs(region6.blockedEntry.x - player.x) + Math.abs(region6.blockedEntry.y - player.y) === 1) {
      region6.grid[region6.blockedEntry.y][region6.blockedEntry.x] = TILE.floor;
      region6.blockedEntry = null;
      state.log.push('You clear the rockfall with the axe. The old gate is open again.');
      return true;
    }
    if (!nearest) { state.log.push('Nothing beside you for the axe.'); return false; }
    return false; // fighting is the F key's job; the axe only sharpens it.
  }
  if (kind === 'rope') {
    state.log.push(player.gear.rope
      ? 'The rope is ready: step onto the chasm and it carries you across.'
      : 'You carry no rope.');
    return false;
  }
  if (kind === 'lantern') {
    state.log.push(player.gear.lantern
      ? 'The lantern burns steady. You see far, even in the dark shrine.'
      : 'You carry no lantern.');
    return false;
  }
  if (kind === 'crampons') {
    state.log.push(player.gear.crampons
      ? 'The crampons bite the ice. You will not slip.'
      : 'You carry no crampons.');
    return false;
  }
  if (kind === 'cloak') {
    state.log.push(player.gear.cloak
      ? 'The cloak holds the cold off. It bites half as hard.'
      : 'You carry no cloak.');
    return false;
  }
  return false;
}

/** Attack damage: bare hands 3, axe 5. */
export function attackDamage(state) {
  return state.player.gear.axe ? 5 : 3;
}
