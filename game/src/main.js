// The game itself: state, turns, screens, and the loop that ties the
// world, the quest, the gear and the encounters together. The renderer and
// the input only feed it; every rule lives here or in the modules it calls.

import { MAP, PLAYER, TILE } from './config.js';
import { blockedChoices, canEnter, foeTurn, looseRockCheck, playerAttack, slipTarget } from './encounter.js';
import { useGear, attackDamage, gearMenu } from './gear.js';
import { keyToAction } from './input.js';
import { interact, warmthDrain } from './quest.js';
import { render, SCREEN_CHOICE, SCREEN_HELP, SCREEN_OVER, SCREEN_PLAY } from './render.js';
import { buildWorld, changePass } from './world.js';
import { rngFromSeed } from './random.js';
import { stageShot } from './shots.js';

export function newGame(seed) {
  const world = buildWorld(seed);
  return {
    world,
    seed,
    regionIndex: 0,
    player: {
      x: world.regions[0].entry.x, y: world.regions[0].entry.y,
      hp: PLAYER.maxHp, warmth: PLAYER.maxWarmth, food: PLAYER.foodStart,
      turns: 0, gear: { herbs: 0, snare: 0 },
    },
    log: ['The mountain calls. One quest. Nine regions. Find the clue tablet early.'],
    screen: SCREEN_PLAY,
    choice: null,
    gearOpen: false,
    clueRead: false,
    blizzard: false,
    coldClock: 0,
    kills: 0,
    gearFound: 0,
    visited: new Set([1]),
    outcome: null,
    rng: rngFromSeed(`play-${seed}`),
  };
}

/** After the player's action: foes move, warmth drains, death is checked. */
function endTurn(state) {
  const region = state.world.regions[state.regionIndex];
  const { player } = state;
  player.turns += 1;
  if (player.gear.torch && (player.gear.torchFuel || 0) > 0) player.gear.torchFuel -= 1;
  const drain = warmthDrain(state);
  if (drain > 0) {
    player.warmth -= drain;
    if (player.warmth <= 0) {
      player.warmth = 0;
      return die(state, 'You freeze on the pass, a few steps from warmth.');
    }
  }
  for (const foe of region.foes) foeTurn(state, foe);
  if (player.hp <= 0) {
    player.hp = 0;
    return die(state, 'A beast of the pass ends your climb.');
  }
  return true;
}

function die(state, cause) {
  state.screen = SCREEN_OVER;
  state.outcome = {
    kind: 'death', cause,
    stats: [
      `Quest: ${state.world.quest.name} — ${state.world.quest.done ? 'done' : 'unfinished'}`,
      `Turns: ${state.player.turns} · Regions reached: ${Math.max(...state.visited)}/9`,
      `Gear found: ${state.gearFound} · Foes felled: ${state.kills}`,
    ],
  };
  return false;
}

function win(state) {
  state.screen = SCREEN_OVER;
  state.outcome = {
    kind: 'win',
    cause: `${state.world.quest.name} — done, and you walked back down alive.`,
    stats: [
      `Turns: ${state.player.turns} · Regions visited: ${state.visited.size}/9`,
      `Gear found: ${state.gearFound} · Foes felled: ${state.kills}`,
      `Seed ${state.world.seed} — the mountain will call again.`,
    ],
  };
}

/** Move the player one tile, if the tile lets them in. */
function doMove(state, dx, dy) {
  const region = state.world.regions[state.regionIndex];
  const { player } = state;
  const nx = player.x + dx;
  const ny = player.y + dy;
  if (nx < 0 || nx >= MAP.width || ny < 0 || ny >= MAP.height) return false;
  const tile = region.grid[ny][nx];
  if (tile === TILE.gateOut) {
    if (state.regionIndex === 8) {
      state.log.push('The summit. The way down is behind you.');
      return false;
    }
    state.regionIndex += 1;
    state.visited.add(state.regionIndex + 1);
    const next = state.world.regions[state.regionIndex];
    player.x = next.entry.x;
    player.y = next.entry.y;
    state.log.push(`You climb into region ${next.id}: ${next.name}.`);
    return endTurn(state);
  }
  if (tile === TILE.gateIn) {
    if (state.regionIndex === 0) {
      if (state.world.quest.done) {
        win(state);
        return true;
      }
      state.log.push('The Meadow Gate. The quest is not done — the mountain waits.');
      return false;
    }
    state.regionIndex -= 1;
    state.visited.add(state.regionIndex + 1);
    const prev = state.world.regions[state.regionIndex];
    player.x = prev.exit.x;
    player.y = prev.exit.y;
    state.log.push(`You drop back into region ${prev.id}: ${prev.name}.`);
    return endTurn(state);
  }
  if (!canEnter(state, tile)) {
    if (tile === TILE.chasm) state.log.push('A chasm cuts the trail. The rope (U, 2) carries you across.');
    else if (tile === TILE.rock || tile === TILE.peak || tile === TILE.pine) state.log.push('Rock. No way through here.');
    return false;
  }
  const target = slipTarget(state, state.rng, nx, ny);
  player.x = target.x;
  player.y = target.y;
  looseRockCheck(state, state.rng);
  // Stepping onto a cache or tablet is a hint, not an action: G or E takes it.
  if (tile === TILE.cache) state.log.push('A cache (%) lies here. Press G to open it.');
  if (tile === TILE.tablet) state.log.push('A stone tablet (?) stands here. Press E to read it.');
  if (tile === TILE.fire) state.log.push('A fire ring (o). Rest (R) here to warm up.');
  return endTurn(state);
}

/** Rest: eat, heal a little, warm up at a fire. */
function doRest(state) {
  const region = state.world.regions[state.regionIndex];
  const { player } = state;
  if (player.food <= 0) {
    state.log.push('No food left. The caches hold some, if you can find them.');
    return false;
  }
  player.food -= 1;
  player.hp = Math.min(PLAYER.maxHp, player.hp + 3);
  const nearFire = region.fires.some(
    (f) => Math.abs(f.x - player.x) + Math.abs(f.y - player.y) <= 2,
  );
  if (nearFire) {
    player.warmth = Math.min(PLAYER.maxWarmth, player.warmth + 6);
    state.log.push('You rest by the fire. +3 HP, +6 warmth.');
  } else {
    state.log.push('You rest and eat. +3 HP. A fire would warm you more.');
  }
  return endTurn(state);
}

/** One keypress, one turn. Returns nothing; the state carries the result. */
export function handleAction(state, action) {
  if (!action) return;
  if (state.screen === SCREEN_OVER) {
    if (action.kind === 'new') {
      const next = newGame(state.seed + 1);
      Object.assign(state, next);
    }
    return;
  }
  if (state.screen === SCREEN_HELP) {
    if (action.kind === 'help') state.screen = SCREEN_PLAY;
    return;
  }
  if (state.screen === SCREEN_CHOICE) {
    resolveChoice(state, action);
    return;
  }
  // A number key uses gear at once, menu or no menu: the U menu is only
  // there to show what the gear does.
  if (action.kind === 'gearKey') {
    const item = gearMenu(state).find((g) => g.key === action.key);
    state.gearOpen = false;
    if (item && item.held && useGear(state, item.kind)) endTurn(state);
    return;
  }
  // The gear menu is open: U or Escape closes it.
  if (state.gearOpen) {
    if (action.kind === 'gear') { state.gearOpen = false; return; }
    state.gearOpen = false;
  }
  switch (action.kind) {
    case 'move': {
      // A foe beside the path? Stepping into it is a fight, not a walk.
      const region = state.world.regions[state.regionIndex];
      const target = region.foes.find(
        (f) => f.hp > 0 && f.x === state.player.x + action.dx && f.y === state.player.y + action.dy,
      );
      if (target) {
        const choices = blockedChoices(state);
        if (choices && choices.options.length > 1) {
          state.choice = choices;
          state.screen = SCREEN_CHOICE;
          return;
        }
        playerAttack(state, attackDamage(state));
        endTurn(state);
        return;
      }
      doMove(state, action.dx, action.dy);
      return;
    }
    case 'fight': {
      const target = playerAttack(state, attackDamage(state));
      if (target) {
        endTurn(state);
        maybeOpenChoice(state);
      }
      return;
    }
    case 'gear': state.gearOpen = true; return;
    case 'take':
    case 'examine': {
      if (interact(state)) {
        if (state.world.quest.done && !state.blizzard) {
          state.blizzard = true;
          changePass(state.world);
          state.log.push('THE PASS HAS CHANGED. A rockfall blocks the old gate; a blizzard sets in.');
        }
        endTurn(state);
      }
      return;
    }
    case 'rest': doRest(state); return;
    case 'wait': endTurn(state); return;
    case 'help': state.screen = SCREEN_HELP; return;
    case 'new': {
      const next = newGame(state.seed + 1);
      Object.assign(state, next);
      return;
    }
    case 'retreat': {
      state.log.push('You give ground, step back, and look for another way.');
      state.player.warmth = Math.max(0, state.player.warmth - 1);
      endTurn(state);
      return;
    }
    default: return;
  }
}

/** After a fight, if a foe still stands beside the player, offer the choice. */
function maybeOpenChoice(state) {
  if (state.screen !== SCREEN_PLAY) return;
  const choices = blockedChoices(state);
  if (choices && choices.options.length > 1) {
    state.choice = choices;
    state.screen = SCREEN_CHOICE;
  }
}

/** Resolve a keypress while the choice prompt is open. */
function resolveChoice(state, action) {
  const { foe, options } = state.choice;
  const option = options.find((o) => o.key.toLowerCase() === (action.key || action.kind || '').toLowerCase()
    || (action.kind === 'fight' && o.key === 'F')
    || (action.kind === 'retreat' && o.key === 'X'));
  if (!option) {
    state.screen = SCREEN_PLAY;
    state.choice = null;
    return;
  }
  state.screen = SCREEN_PLAY;
  state.choice = null;
  if (option.key === 'F') {
    playerAttack(state, attackDamage(state));
    endTurn(state);
    maybeOpenChoice(state);
    return;
  }
  if (option.key === 'X') {
    // Give ground means stepping away: try the direction away from the
    // beast, then the two sideways steps, and only stand fast when boxed in.
    const dx = Math.sign(state.player.x - foe.x);
    const dy = Math.sign(state.player.y - foe.y);
    const away = dx !== 0 && Math.abs(state.player.x - foe.x) >= Math.abs(state.player.y - foe.y)
      ? [{ dx, dy: 0 }, { dx: 0, dy }, { dx: 0, dy: -dy }, { dx: -dx, dy: 0 }]
      : [{ dx: 0, dy }, { dx, dy: 0 }, { dx: -dx, dy: 0 }, { dx: 0, dy: -dy }];
    let moved = false;
    for (const step of away) {
      if (step.dx === 0 && step.dy === 0) continue;
      const nx = state.player.x + step.dx;
      const ny = state.player.y + step.dy;
      const region = state.world.regions[state.regionIndex];
      if (nx < 0 || nx >= MAP.width || ny < 0 || ny >= MAP.height) continue;
      if (!canEnter(state, region.grid[ny][nx])) continue;
      const other = region.foes.find((f) => f.hp > 0 && f.x === nx && f.y === ny);
      if (other) continue;
      state.player.x = nx;
      state.player.y = ny;
      moved = true;
      break;
    }
    state.player.warmth = Math.max(0, state.player.warmth - 1);
    state.log.push(moved
      ? 'You give ground and step back. The beast watches you go.'
      : 'Nowhere to step back to. You hold your ground, cold and still.');
    endTurn(state);
    return;
  }
  const item = gearMenu(state).find((g) => g.key === option.key);
  if (item && useGear(state, item.kind)) endTurn(state);
}

/** Boot the game in the browser: read the seed and the shot from the URL,
 *  stage a screenshot scene when asked, and run the loop. */
export function boot(document, window) {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const params = new URLSearchParams(window.location.search);
  const seed = Number(params.get('seed')) || 7;
  let state = newGame(seed);
  const shot = params.get('shot');
  if (shot) {
    const staged = stageShot(shot, state, seed);
    state = staged.state;
  }
  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  window.addEventListener('resize', resize);
  resize();
  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) event.preventDefault();
    handleAction(state, keyToAction(event));
    render(ctx, state);
  });
  render(ctx, state);
  return state;
}
