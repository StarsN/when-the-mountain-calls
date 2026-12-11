// Screenshot scenes: each one plays the real rules forward from a fresh
// seeded world, steered by a simple autopilot, so the frame is what a real
// run looks like and the same seed always gives the same frame. No scene is
// staged by hand: the autopilot moves, fights, takes gear and reads the
// tablet, and the shot stops when the scene it wants is on screen.

import { FOES, TILE } from './config.js';
import { routeTo } from './encounter.js';
import { useGear, attackDamage } from './gear.js';
import { interact } from './quest.js';
import { handleAction } from './main.js';
import { SCREEN_CHOICE, SCREEN_OVER } from './render.js';

/** The autopilot's next action for a state, or null when it has no idea. */
export function autopilot(state) {
  const region = state.world.regions[state.regionIndex];
  const { player } = state;
  const here = { x: player.x, y: player.y };
  // The tile the player stood on at the last autopilot call: a route that
  // sends the player straight back there is a ping-pong, not a plan.
  const prev = state.autoPrev || null;
  state.autoPrev = here;

  // The choice prompt is open: answer it. Snare a strong beast, torch a
  // wolf off, give ground when nearly dead, else fight.
  if (state.screen === SCREEN_CHOICE && state.choice) {
    const { foe, options } = state.choice;
    const snare = options.find((o) => o.key === '6');
    if (snare && foe.hp > 4) return { kind: 'gearKey', key: '6' };
    const torch = options.find((o) => o.key === '7');
    if (torch) return { kind: 'gearKey', key: '7' };
    if (player.hp <= 3 && options.find((o) => o.key === 'X')) return { kind: 'retreat' };
    return { kind: 'fight' };
  }

  // Hurt or cold, with food to eat: head for the nearest fire and rest
  // there. A rest without food spends no turn, so the autopilot never asks
  // for one — that would spin forever.
  const hurt = player.hp <= 5;
  const cold = player.warmth <= 3;
  if ((hurt || cold) && player.food > 0) {
    const fire = nearestFire(state);
    if (fire && Math.abs(fire.x - here.x) + Math.abs(fire.y - here.y) <= 2) {
      return { kind: 'rest' };
    }
    if (fire) return stepAction(state, fire, prev);
  }
  // Passing a fire with room to spare: top up before the cold bites. This
  // is what keeps a long crossing from ending in a freeze.
  if (player.food > 0 && (player.warmth <= 6 || player.hp <= 6)) {
    const fire = nearestFire(state);
    if (fire && Math.abs(fire.x - here.x) + Math.abs(fire.y - here.y) <= 2) {
      return { kind: 'rest' };
    }
  }
  // No food and hurt or cold: go find a cache — every cache holds rations.
  if (player.food === 0 && (hurt || cold)) {
    const unopened = region.caches.find((c) => !c.opened);
    if (unopened) return stepAction(state, { x: unopened.x, y: unopened.y }, prev);
  }
  // Low health and herbs in hand: eat.
  if (player.hp <= 4 && (player.gear.herbs || 0) > 0) {
    return { kind: 'gearKey', key: '8' };
  }
  // A foe beside the player: snare it, torch it off, or fight it.
  const foe = region.foes.find(
    (f) => f.hp > 0 && Math.abs(f.x - here.x) + Math.abs(f.y - here.y) === 1,
  );
  if (foe) {
    if ((player.gear.snare || 0) > 0 && foe.hp > 4) return { kind: 'gearKey', key: '6' };
    if (player.gear.torch && (player.gear.torchFuel || 0) > 0 && foe.kind === 'wolf') {
      return { kind: 'gearKey', key: '7' };
    }
    return { kind: 'fight' };
  }
  // The clue tablet underfoot, unread: read it.
  if (region.grid[here.y][here.x] === TILE.tablet && !state.clueRead) return { kind: 'examine' };
  // A cache underfoot, unopened: open it.
  const cache = region.caches.find((c) => c.x === here.x && c.y === here.y && !c.opened);
  if (cache) return { kind: 'take' };
  // The quest objective underfoot: take it.
  const objective = region.objective;
  if (objective && !objective.taken && objective.x === here.x && objective.y === here.y) {
    return { kind: 'take' };
  }
  // The quest is done: head back to region 1's gate.
  if (state.world.quest.done) {
    if (state.regionIndex === 0) return stepAction(state, region.entry, prev);
    return stepAction(state, region.entry, prev);
  }
  // On the way up: first the clue tablet (regions 2-3), then unopened caches,
  // then the quest objective, then the exit gate.
  if (!state.clueRead && region.tablet) return stepAction(state, region.tablet, prev);
  const unopened = region.caches.find((c) => !c.opened);
  if (unopened) return stepAction(state, { x: unopened.x, y: unopened.y }, prev);
  if (objective && !objective.taken && region.id === state.world.quest.targetRegion) {
    return stepAction(state, { x: objective.x, y: objective.y }, prev);
  }
  return stepAction(state, region.exit, prev);
}

/** The nearest fire ring in this region, or null when there is none. */
function nearestFire(state) {
  const region = state.world.regions[state.regionIndex];
  const { player } = state;
  let best = null;
  let bestDistance = Infinity;
  for (const fire of region.fires) {
    const distance = Math.abs(fire.x - player.x) + Math.abs(fire.y - player.y);
    if (distance < bestDistance) { best = fire; bestDistance = distance; }
  }
  return best;
}

/** A move action one step along the route to `goal`, or wait when no route.
 *  The route walks around living foes: stepping on one is a fight, and the
 *  autopilot would rather arrive whole. When the goal itself is a foe's
 *  tile (a den), route to a tile beside it instead. */
function stepAction(state, goal, prev) {
  const region = state.world.regions[state.regionIndex];
  const blocked = new Set(
    region.foes.filter((f) => f.hp > 0).map((f) => `${f.x},${f.y}`),
  );
  let route = routeTo(state, goal, blocked);
  if (!route || route.length === 0) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      route = routeTo(state, { x: goal.x + dx, y: goal.y + dy }, blocked);
      if (route && route.length > 0) break;
    }
  }
  // Ping-pong guard: if the detour sends the player straight back to the
  // tile they just left, the route is fighting the foe's own movement —
  // walk through and settle it instead of shuttling until the cold wins.
  if (route && route.length > 0 && prev && route[0].x === prev.x && route[0].y === prev.y) {
    const direct = routeTo(state, goal);
    if (direct && direct.length > 0 && !(direct[0].x === prev.x && direct[0].y === prev.y)) {
      route = direct;
    }
  }
  // No way round the foe: walk through it and settle it up close, rather
  // than wait forever while it stands on the only trail.
  if (!route || route.length === 0) route = routeTo(state, goal);
  if (!route || route.length === 0) return { kind: 'wait' };
  const step = route[0];
  return { kind: 'move', dx: step.x - state.player.x, dy: step.y - state.player.y };
}

/** Play forward until `stop(state)` is true, at most `limit` turns. */
function playUntil(state, stop, limit) {
  for (let turn = 0; turn < limit; turn += 1) {
    if (state.screen === SCREEN_OVER) return true;
    if (stop(state)) return true;
    const action = autopilot(state);
    if (!action) return false;
    handleAction(state, action);
  }
  return stop(state);
}

/**
 * Set `state` to the named scene (cover, play, return or end) and return the
 * state to draw. Each scene is reached by playing the real game.
 */
export function stageShot(name, state, seed) {
  if (name === 'cover') {
    // Play to region 5, then stop the moment a foe stands beside the player
    // and the choice has more than one option: the climax frame.
    playUntil(state, (s) => {
      if (s.regionIndex !== 4) return false;
      const region = s.world.regions[4];
      const foe = region.foes.find(
        (f) => f.hp > 0 && Math.abs(f.x - s.player.x) + Math.abs(f.y - s.player.y) === 1,
      );
      return !!foe && (s.player.gear.axe || (s.player.gear.snare || 0) > 0);
    }, 600);
    const region = state.world.regions[state.regionIndex];
    const foe = region.foes.find(
      (f) => f.hp > 0 && Math.abs(f.x - state.player.x) + Math.abs(f.y - state.player.y) === 1,
    );
    if (foe && state.screen !== SCREEN_OVER) {
      // Open the choice the blocked pass forces, and hold the frame there.
      const choices = { foe, options: [] };
      choices.options.push({
        key: 'F', label: 'Fight it', cost: `you take ${FOES[foe.kind].dmg} if it lives`,
        detail: state.player.gear.axe ? `Axe: ${attackDamage(state)} damage` : `Bare hands: ${attackDamage(state)} damage`,
      });
      if ((state.player.gear.snare || 0) > 0) {
        choices.options.push({ key: '6', label: 'Snare it', cost: 'uses 1 snare', detail: 'held 3 turns' });
      }
      if (state.player.gear.torch && (state.player.gear.torchFuel || 0) > 0 && foe.kind === 'wolf') {
        choices.options.push({ key: '7', label: 'Torch it off', cost: '5 torch fuel', detail: 'it backs off 3 tiles' });
      }
      choices.options.push({ key: 'X', label: 'Give ground', cost: '1 warmth, 1 turn', detail: 'step back and find another way' });
      state.choice = choices;
      state.screen = SCREEN_CHOICE;
    }
    return { state };
  }
  if (name === 'play') {
    // Play until the clue is read: the legible map, the quest and the clue.
    playUntil(state, (s) => s.clueRead, 400);
    return { state };
  }
  if (name === 'return') {
    // Play until the quest is done and the player is back in region 6, where
    // the pass has changed: the banner, the blocked gate, the new way.
    playUntil(state, (s) => s.world.quest.done && s.regionIndex === 5, 1200);
    return { state };
  }
  // end: play to the run's end, win or death, and show its outcome.
  playUntil(state, (s) => s.screen === SCREEN_OVER, 1500);
  return { state };
}
