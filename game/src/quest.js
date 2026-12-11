// The quest: what the seed asks, whether it is done, and what the player
// must do next. Pure logic; the renderer only reads the answers.

import { TILE } from './config.js';

/** The player's current objective, in plain words, for the HUD. */
export function questStatus(state) {
  const { quest } = state.world;
  if (!quest.done) {
    return {
      line: `${quest.name} — ${quest.verb}`,
      detail: `Target: region ${quest.targetRegion} of 9`,
      done: false,
    };
  }
  return {
    line: `${quest.name} — DONE`,
    detail: 'Get back to the Meadow Gate, region 1',
    done: true,
  };
}

/** What happens when the player uses E (examine) or G (take) on the tile ahead. */
export function interact(state) {
  const region = state.world.regions[state.regionIndex];
  const { player } = state;
  const tile = region.grid[player.y][player.x];
  const here = { x: player.x, y: player.y };

  // The clue tablet: reading it pins the true clue to the HUD for good.
  if (tile === TILE.tablet) {
    state.clueRead = true;
    state.log.push('You read the tablet. The clue is true — and it names the way.');
    return true;
  }
  // A gear cache: open it and take what is inside — gear, and rations.
  const cache = region.caches.find((c) => c.x === here.x && c.y === here.y && !c.opened);
  if (cache) {
    cache.opened = true;
    region.grid[here.y][here.x] = TILE.floor;
    const gear = cache.gear;
    player.food = Math.min(9, player.food + 3);
    if (gear === 'herbs') {
      player.gear.herbs = (player.gear.herbs || 0) + 1;
      state.log.push('Cache: a pouch of Herbs. Eat them (U, 8) to heal 6 HP.');
    } else if (gear === 'snare') {
      player.gear.snare = (player.gear.snare || 0) + 1;
      state.log.push('Cache: a Snare. Trap a beast for 3 turns (U, 6).');
    } else if (gear === 'torch') {
      player.gear.torch = true;
      player.gear.torchFuel = 20;
      state.log.push('Cache: a Torch. It scares wolves off and warms the dark (U, 7).');
    } else {
      player.gear[gear] = true;
      const names = { cloak: 'Warm Cloak', rope: 'Rope', lantern: 'Lantern', crampons: 'Crampons', axe: 'Axe' };
      state.log.push(`Cache: the ${names[gear]}. ${gearNote(gear)}`);
    }
    state.log.push('The cache also holds dried rations. +3 food.');
    state.gearFound += 1;
    return true;
  }
  // The quest objective itself.
  const objective = region.objective;
  if (objective && !objective.taken && objective.x === here.x && objective.y === here.y) {
    if (objective.kind === 'relic') {
      const guard = region.foes.find((f) => f.hp > 0 && Math.abs(f.x - here.x) + Math.abs(f.y - here.y) <= 2);
      if (guard) {
        state.log.push('The Vault Bear stands between you and the Sunstone. Deal with it first.');
        return false;
      }
      objective.taken = true;
      state.world.quest.done = true;
      state.log.push('You lift the Sunstone. It is warm as a coal. Now get back down.');
      return true;
    }
    if (objective.kind === 'shrine') {
      if (!player.gear.lantern) {
        state.log.push('The shrine is dark and cold. The tablet said: only a lantern breaks this curse.');
        return false;
      }
      objective.taken = true;
      state.world.quest.done = true;
      state.log.push('Lantern-light falls on the shrine. The curse breaks like ice.');
      return true;
    }
    if (objective.kind === 'den') {
      // Driving the Alpha away counts: it only guards while it stands by
      // the den — a snared Alpha, tangled and held, guards nothing.
      const alpha = region.foes.find(
        (f) => f.kind === 'alpha' && f.hp > 0 && f.trapped <= 0
          && Math.abs(f.x - objective.x) + Math.abs(f.y - objective.y) <= 2,
      );
      if (alpha) {
        state.log.push('The Alpha is still here. Drive it out — fight, snare or torch will do.');
        return false;
      }
      objective.taken = true;
      state.world.quest.done = true;
      state.log.push('The den is empty. The Alpha is gone down the far slope.');
      return true;
    }
  }
  state.log.push('Nothing here answers to that.');
  return false;
}

function gearNote(gear) {
  return {
    cloak: 'The cold bites half as hard.',
    rope: 'It crosses the chasm in region 4.',
    lantern: 'It lights the dark shrine; you see far.',
    crampons: 'You walk the ice without slipping.',
    axe: 'It clears rockfall and hits hard.',
  }[gear] || '';
}

/** The cold is a slow clock, not a per-turn tax: a region crossing costs a
 *  few warmth, a fire restores it, and the cloak halves the rate. Returns
 *  1 when this turn ticks the cold down, else 0. */
export function warmthDrain(state) {
  const region = state.world.regions[state.regionIndex];
  if (!region.cold && !state.blizzard) return 0;
  state.coldClock += 1;
  // The blizzard bites no harder than the cold itself; its threat is the
  // changed pass and the short sight, not a faster freeze.
  const threshold = state.player.gear.cloak ? 12 : 6;
  if (state.coldClock >= threshold) {
    state.coldClock = 0;
    return 1;
  }
  return 0;
}
