// Encounters: what the foes do on their turn, what a fight costs, and the
// choice a blocked pass forces on the player. Pure logic.

import { FOES, TILE } from './config.js';
import { findPath, isWalkable, stepToward } from './world.js';
import { attackDamage } from './gear.js';

/** A foe's turn: move toward the player, then strike if adjacent. */
export function foeTurn(state, foe) {
  const region = state.world.regions[state.regionIndex];
  const { player } = state;
  if (foe.hp <= 0) return;
  if (foe.trapped > 0) {
    foe.trapped -= 1;
    return;
  }
  if (FOES[foe.kind].slow) {
    foe.slowTick = !foe.slowTick;
    if (!foe.slowTick) return;
  }
  const distance = Math.abs(foe.x - player.x) + Math.abs(foe.y - player.y);
  if (distance > 3) return; // too far to smell you
  if (distance === 1) {
    player.hp -= FOES[foe.kind].dmg;
    state.log.push(`The ${foe.name} hits you for ${FOES[foe.kind].dmg}.`);
    return;
  }
  const steps = FOES[foe.kind].speed;
  for (let step = 0; step < steps; step += 1) {
    const next = stepToward(region.grid, { x: foe.x, y: foe.y }, { x: player.x, y: player.y });
    if (!next) break;
    if (next.x === player.x && next.y === player.y) break;
    const other = region.foes.find((f) => f !== foe && f.hp > 0 && f.x === next.x && f.y === next.y);
    if (other) break;
    foe.x = next.x;
    foe.y = next.y;
    // A beast that spent its turn closing in does not also strike: moving
    // and attacking are one action each, so stepping away buys a turn.
  }
}

/** The player attacks the foe beside them. Returns the foe hit, or null. */
export function playerAttack(state, damage) {
  const region = state.world.regions[state.regionIndex];
  const { player } = state;
  const target = region.foes.find(
    (f) => f.hp > 0 && Math.abs(f.x - player.x) + Math.abs(f.y - player.y) === 1,
  );
  if (!target) {
    state.log.push('You swing at the air. Nothing is beside you.');
    return null;
  }
  target.hp -= damage;
  if (target.hp <= 0) {
    state.log.push(`You fell the ${target.name}.`);
    state.kills += 1;
    if (target.kind === 'alpha') {
      state.log.push('The Alpha flees, howling, down the far slope.');
      const objective = region.objective;
      if (objective && objective.kind === 'den') {
        objective.taken = true;
        state.world.quest.done = true;
        state.log.push('The den is empty. The pass is yours — now get back down.');
      }
    }
  } else {
    state.log.push(`You hit the ${target.name} for ${damage}. It has ${target.hp} left.`);
  }
  return target;
}

/** Loose rock underfoot may slide: a 30% chance of 2 damage when stepped on. */
export function looseRockCheck(state, rng) {
  const region = state.world.regions[state.regionIndex];
  const { player } = state;
  if (region.grid[player.y][player.x] !== TILE.loose) return;
  if (rng() < 0.3) {
    player.hp -= 2;
    state.log.push('Loose rock slides under you. You fall hard. -2 HP.');
  }
}

/** The choice a blocked pass forces: fight, snare, torch, or give ground.
 *  Returns the options for the choice prompt, each with its cost. */
export function blockedChoices(state) {
  const region = state.world.regions[state.regionIndex];
  const { player } = state;
  const foe = region.foes.find(
    (f) => f.hp > 0 && Math.abs(f.x - player.x) + Math.abs(f.y - player.y) === 1,
  );
  if (!foe) return null;
  const options = [];
  options.push({
    key: 'F', label: 'Fight it', cost: `you take ${FOES[foe.kind].dmg} if it lives`,
    detail: player.gear.axe ? `Axe: ${attackDamage(state)} damage` : `Bare hands: ${attackDamage(state)} damage`,
  });
  if ((player.gear.snare || 0) > 0) {
    options.push({ key: '6', label: 'Snare it', cost: 'uses 1 snare', detail: 'held 3 turns' });
  }
  if (player.gear.torch && (player.gear.torchFuel || 0) > 0 && (FOES[foe.kind].fleesTorch || foe.kind === 'alpha')) {
    options.push({ key: '7', label: 'Torch it off', cost: '5 torch fuel', detail: foe.kind === 'alpha' ? 'it flees 4 tiles' : 'it backs off 3 tiles' });
  }
  options.push({
    key: 'X', label: 'Give ground', cost: '1 warmth, 1 turn',
    detail: 'step back and find another way',
  });
  return { foe, options };
}

/** Can the player step onto this tile right now? The chasm needs the rope. */
export function canEnter(state, tile) {
  if (tile === TILE.chasm) return !!state.player.gear.rope;
  return isWalkable(tile);
}

/** The ice sheet: without crampons, a step may slip to a neighbouring tile. */
export function slipTarget(state, rng, x, y) {
  const region = state.world.regions[state.regionIndex];
  if (region.grid[y][x] !== TILE.ice || state.player.gear.crampons) return { x, y };
  if (rng() >= 0.4) return { x, y };
  const neighbours = [[1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([dx, dy]) => ({ x: x + dx, y: y + dy }))
    .filter((t) => isWalkable(region.grid[t.y][t.x]));
  if (neighbours.length === 0) return { x, y };
  const slipped = neighbours[Math.floor(rng() * neighbours.length)];
  state.log.push('The ice takes your feet. You slip.');
  return slipped;
}

/** Find a route to a tile, for the autopilot: the player's own pathing.
 *  The pass admits only the chasm, and only when the player carries a rope;
 *  every other tile must be walkable on its own. */
export function routeTo(state, goal, blocked) {
  const region = state.world.regions[state.regionIndex];
  const pass = (tile) => tile === TILE.chasm && !!state.player.gear.rope;
  return findPath(region.grid, { x: state.player.x, y: state.player.y }, goal, pass, blocked);
}
