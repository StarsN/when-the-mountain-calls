// Rendering: the ASCII map, the HUD, the choice prompt and the run's end,
// drawn on a 1280x720 canvas that scales to the window. All drawing is
// plain canvas text — no images, no network, no fonts to fetch.

import { FIELD, FOES, MAP, PALETTE, PLAYER, TILE } from './config.js';
import { gearMenu } from './gear.js';
import { questStatus } from './quest.js';

export const SCREEN_PLAY = 'play';
export const SCREEN_CHOICE = 'choice';
export const SCREEN_HELP = 'help';
export const SCREEN_OVER = 'over';

/** Layout of the 1280x720 field, in logical pixels. */
const LAYOUT = {
  mapX: 24, mapY: 64, mapW: 716, mapH: 560,
  hudX: 764, hudW: 492,
  titleY: 40, bottomY: 692,
};

function tileColor(tile) {
  switch (tile) {
    case TILE.rock: return '#39415a';
    case TILE.peak: return '#4a5468';
    case TILE.pine: return '#3f7d5a';
    case TILE.floor: return '#7d8598';
    case TILE.scree: return '#6e6a72';
    case TILE.stream: return '#4fa8c9';
    case TILE.ice: return '#9fd8ff';
    case TILE.chasm: return '#1a2233';
    case TILE.loose: return '#a08a6a';
    case TILE.gateIn: return PALETTE.gate;
    case TILE.gateOut: return PALETTE.gate;
    case TILE.tablet: return PALETTE.clue;
    case TILE.cache: return PALETTE.gear;
    case TILE.fire: return PALETTE.fire;
    case TILE.shrine: return PALETTE.quest;
    case TILE.relic: return PALETTE.quest;
    case TILE.den: return PALETTE.danger;
    default: return PALETTE.text;
  }
}

function sightRadius(state) {
  const region = state.world.regions[state.regionIndex];
  let radius = PLAYER_SIGHT;
  if (region.dark && !state.player.gear.lantern) radius = 2;
  else if (state.player.gear.lantern) radius = 9;
  if (state.player.gear.torch && (state.player.gear.torchFuel || 0) > 0) radius = Math.max(radius, 6);
  if (state.blizzard) radius -= 1;
  return Math.max(2, radius);
}
const PLAYER_SIGHT = 7;

function wrapText(ctx, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function bar(ctx, x, y, w, h, fraction, fill, label) {
  ctx.fillStyle = '#232c3d';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, Math.max(0, Math.min(1, fraction)) * w, h);
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 6, y + h - 4);
}

/** Draw the whole screen for a state. */
export function render(ctx, state) {
  const scaleX = ctx.canvas.width / FIELD.width;
  const scaleY = ctx.canvas.height / FIELD.height;
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  ctx.fillStyle = PALETTE.backdrop;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.textBaseline = 'top';

  // Title line: the game's name and its systems, with counts.
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 22px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('WHEN THE MOUNTAIN CALLS', 24, 14);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '14px monospace';
  ctx.textAlign = 'right';
  ctx.fillText('9 regions · 3 quests · 8 gear · 4 foes · 1 way down', FIELD.width - 24, 20);

  if (state.screen === SCREEN_OVER) {
    drawEnd(ctx, state);
  } else {
    drawMap(ctx, state);
    drawHud(ctx, state);
    if (state.screen === SCREEN_CHOICE) drawChoice(ctx, state);
    if (state.screen === SCREEN_HELP) drawHelp(ctx, state);
  }

  // Bottom line: controls, and the art credit the brief asks for on screen.
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '13px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('WASD/arrows move · F fight · U gear · G get · E examine · R rest · . wait · ? help · N new seed', 24, LAYOUT.bottomY);
  ctx.textAlign = 'right';
  ctx.fillText('ASCII only — no art packs used · original work for make.fun', FIELD.width - 24, LAYOUT.bottomY);
  if (state.blizzard && state.screen !== SCREEN_OVER) {
    // Below the map, above the controls: the top line is already taken by
    // the region banner and the HUD title, and the two must not collide.
    ctx.fillStyle = PALETTE.banner;
    ctx.font = 'bold 15px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('— THE PASS HAS CHANGED: A BLIZZARD SETS IN, THE OLD GATE IS BLOCKED —', FIELD.width / 2, 660);
  }
}

function drawMap(ctx, state) {
  const region = state.world.regions[state.regionIndex];
  const { grid } = region;
  const { player } = state;
  const cellW = LAYOUT.mapW / MAP.width;
  const cellH = LAYOUT.mapH / MAP.height;
  const fontSize = Math.min(cellW / 0.6, cellH);
  const radius = sightRadius(state);

  // Region banner.
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 16px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`REGION ${region.id}/9 — ${region.name.toUpperCase()}${region.changed ? '  ·  THE PASS HAS CHANGED' : ''}`, LAYOUT.mapX, LAYOUT.mapY - 22);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '13px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`seed ${state.world.seed}`, LAYOUT.mapX + LAYOUT.mapW, LAYOUT.mapY - 22);

  ctx.font = `${fontSize}px monospace`;
  for (let y = 0; y < MAP.height; y += 1) {
    for (let x = 0; x < MAP.width; x += 1) {
      const tile = grid[y][x];
      const dx = Math.abs(x - player.x) + Math.abs(y - player.y);
      const seen = dx <= radius;
      const px = LAYOUT.mapX + x * cellW;
      const py = LAYOUT.mapY + y * cellH;
      if (!seen) {
        // The pass reads at a glance: the trail and its features are drawn
        // dim beyond sight, so the map's shape is always legible — but the
        // solid rock stays blank, or the frame drowns in hash marks.
        if (tile === TILE.rock || tile === TILE.peak || tile === TILE.pine) {
          ctx.fillStyle = '#10151f';
          ctx.fillText(' ', px, py);
        } else {
          ctx.fillStyle = '#232c3d';
          ctx.fillText(tile, px, py);
        }
        continue;
      }
      ctx.fillStyle = tileColor(tile);
      ctx.fillText(tile, px, py);
    }
  }
  // Foes, drawn over the map.
  for (const foe of region.foes) {
    if (foe.hp <= 0) continue;
    const dx = Math.abs(foe.x - player.x) + Math.abs(foe.y - player.y);
    if (dx > radius) continue;
    ctx.fillStyle = foe.kind === 'alpha' ? PALETTE.alpha : PALETTE.foe;
    ctx.font = `bold ${fontSize}px monospace`;
    ctx.fillText(foe.glyph, LAYOUT.mapX + foe.x * cellW, LAYOUT.mapY + foe.y * cellH);
  }
  // The player, bright and unmistakable.
  ctx.fillStyle = PALETTE.player;
  ctx.font = `bold ${fontSize}px monospace`;
  ctx.fillText('@', LAYOUT.mapX + player.x * cellW, LAYOUT.mapY + player.y * cellH);
  // A thin frame around the map.
  ctx.strokeStyle = PALETTE.panelLine;
  ctx.lineWidth = 1;
  ctx.strokeRect(LAYOUT.mapX - 6, LAYOUT.mapY - 6, LAYOUT.mapW + 12, LAYOUT.mapH + 12);
}

function drawHud(ctx, state) {
  const { player } = state;
  const region = state.world.regions[state.regionIndex];
  const quest = questStatus(state);
  const x = LAYOUT.hudX;
  const w = LAYOUT.hudW;
  let y = LAYOUT.mapY - 22;

  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 16px monospace';
  ctx.fillText('THE PASS', x, y);
  y += 24;
  ctx.font = '14px monospace';
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText(`Seed ${state.world.seed} · Region ${region.id}/9 · Turn ${player.turns}`, x, y);
  y += 26;

  // Quest block: the quest line wraps, so the panel grows to fit it.
  ctx.font = 'bold 15px monospace';
  const questLines = wrapText(ctx, `QUEST: ${quest.line}`, w).slice(0, 2);
  ctx.font = '14px monospace';
  const statusText = state.world.quest.done ? 'Return to region 1 to finish.' : `Clue: ${state.clueRead ? 'read — see below' : 'a tablet waits in region 2 or 3'}`;
  const panelH = 12 + questLines.length * 20 + 22 + 22 + 6;
  ctx.fillStyle = PALETTE.panel;
  ctx.fillRect(x - 8, y - 6, w + 16, panelH);
  ctx.strokeStyle = PALETTE.panelLine;
  ctx.strokeRect(x - 8, y - 6, w + 16, panelH);
  ctx.fillStyle = PALETTE.quest;
  ctx.font = 'bold 15px monospace';
  let qy = y + 6;
  for (const line of questLines) {
    ctx.fillText(line, x, qy);
    qy += 20;
  }
  ctx.fillStyle = PALETTE.text;
  ctx.font = '14px monospace';
  ctx.fillText(quest.detail, x, qy);
  qy += 22;
  ctx.fillStyle = state.world.quest.done ? PALETTE.quest : PALETTE.muted;
  ctx.fillText(statusText, x, qy);
  y += panelH + 10;

  // The true clue, once read, stays on screen.
  if (state.clueRead) {
    ctx.fillStyle = PALETTE.clue;
    ctx.font = 'bold 14px monospace';
    ctx.fillText('TRUE CLUE', x, y);
    y += 20;
    ctx.font = '13px monospace';
    ctx.fillStyle = PALETTE.text;
    const lines = wrapText(ctx, state.world.quest.clue, w);
    for (const line of lines) {
      ctx.fillText(line, x, y);
      y += 17;
    }
    y += 8;
  }

  // Gear block.
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 15px monospace';
  ctx.fillText('GEAR', x, y);
  y += 20;
  ctx.font = '14px monospace';
  const menu = gearMenu(state).filter((g) => g.held);
  if (menu.length === 0) {
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('Empty hands. Caches (%) hold gear.', x, y);
    y += 20;
  }
  for (const item of menu) {
    ctx.fillStyle = PALETTE.gear;
    ctx.fillText(`[${item.key}] ${item.name}${item.count > 1 ? ` ×${item.count}` : ''}`, x, y);
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`— ${item.note}`, x + 190, y);
    y += 19;
  }
  y += 6;

  // Vital bars.
  bar(ctx, x, y, w, 18, player.hp / PLAYER.maxHp, '#e5534b', `HP ${player.hp}/${PLAYER.maxHp}`);
  y += 24;
  bar(ctx, x, y, w, 18, player.warmth / PLAYER.maxWarmth, '#4fa8c9', `WARMTH ${player.warmth}/${PLAYER.maxWarmth}`);
  y += 24;
  bar(ctx, x, y, w, 18, Math.min(1, player.food / PLAYER.foodStart), '#f2c94c', `FOOD ${player.food}`);
  y += 30;

  // Message log, last four lines.
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 14px monospace';
  ctx.fillText('THE MOUNTAIN SAYS', x, y);
  y += 20;
  ctx.font = '13px monospace';
  const lines = state.log.slice(-4);
  for (const line of lines) {
    ctx.fillStyle = PALETTE.muted;
    const wrapped = wrapText(ctx, line, w);
    for (const part of wrapped.slice(0, 2)) {
      ctx.fillText(part, x, y);
      y += 17;
    }
  }
}

function drawChoice(ctx, state) {
  const { foe, options } = state.choice;
  // One option is two lines — its label, then its cost — so each option
  // takes two lines of room, or the cost of one crowds the next label.
  const boxW = 620;
  const boxH = 118 + options.length * 44;
  // Centred over the map, not the whole field: the box must not cover the
  // HUD, which is the player's record of the quest and the clue.
  const boxX = LAYOUT.mapX + (LAYOUT.mapW - boxW) / 2;
  const boxY = 190;
  ctx.fillStyle = 'rgba(13, 20, 32, 0.96)';
  ctx.fillRect(boxX, boxY, boxW, boxH);
  ctx.strokeStyle = PALETTE.danger;
  ctx.lineWidth = 2;
  ctx.strokeRect(boxX, boxY, boxW, boxH);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.danger;
  ctx.font = 'bold 20px monospace';
  ctx.fillText(`THE ${foe.name.toUpperCase()} BLOCKS THE PASS`, boxX + 24, boxY + 22);
  ctx.fillStyle = PALETTE.text;
  ctx.font = '15px monospace';
  ctx.fillText(`It has ${foe.hp} HP. You have ${state.player.hp} HP. Choose — every choice costs a turn.`, boxX + 24, boxY + 52);
  let y = boxY + 86;
  for (const option of options) {
    ctx.fillStyle = PALETTE.banner;
    ctx.font = 'bold 16px monospace';
    ctx.fillText(`[${option.key}]`, boxX + 24, y);
    ctx.fillStyle = PALETTE.text;
    ctx.font = '16px monospace';
    ctx.fillText(`${option.label} — ${option.detail}`, boxX + 70, y);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '14px monospace';
    ctx.fillText(option.cost, boxX + 70, y + 20);
    y += 44;
  }
}

function drawHelp(ctx, state) {
  const boxW = 640;
  const boxH = 330;
  const boxX = (FIELD.width - boxW) / 2;
  const boxY = 150;
  ctx.fillStyle = 'rgba(13, 20, 32, 0.97)';
  ctx.fillRect(boxX, boxY, boxW, boxH);
  ctx.strokeStyle = PALETTE.panelLine;
  ctx.lineWidth = 2;
  ctx.strokeRect(boxX, boxY, boxW, boxH);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 20px monospace';
  ctx.fillText('HOW TO CLIMB', boxX + 24, boxY + 24);
  ctx.font = '15px monospace';
  const lines = [
    'Move with WASD or the arrow keys. Every step is one turn.',
    'F fights the beast beside you. U opens your gear.',
    'G takes what is under your feet. E reads a tablet or shrine.',
    'R rests: eats 1 food, heals 3 HP, warms 6 at a fire ring.',
    '. waits one turn. The beasts move after you do.',
    '',
    'The cold drains warmth. At 0 warmth you freeze.',
    'Fire rings (o) warm you. Caches (%) hold gear.',
    'The clue tablet (?) tells the truth: read it early.',
    'Finish the quest, then walk back to region 1 alive.',
  ];
  let y = boxY + 60;
  for (const line of lines) {
    ctx.fillText(line, boxX + 24, y);
    y += 24;
  }
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('Press ? again to close.', boxX + 24, boxY + boxH - 28);
}

function drawEnd(ctx, state) {
  const outcome = state.outcome;
  const won = outcome && outcome.kind === 'win';
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? PALETTE.quest : PALETTE.danger;
  ctx.font = 'bold 44px monospace';
  ctx.fillText(won ? 'THE MOUNTAIN LETS YOU GO' : 'THE MOUNTAIN KEEPS YOU', FIELD.width / 2, 150);
  ctx.fillStyle = PALETTE.text;
  ctx.font = '20px monospace';
  const cause = outcome ? outcome.cause : '';
  ctx.fillText(cause, FIELD.width / 2, 210);
  ctx.font = '17px monospace';
  ctx.fillStyle = PALETTE.muted;
  const stats = outcome ? outcome.stats : [];
  let y = 280;
  for (const line of stats) {
    ctx.fillText(line, FIELD.width / 2, y);
    y += 30;
  }
  y += 30;
  ctx.fillStyle = PALETTE.banner;
  ctx.font = 'bold 18px monospace';
  ctx.fillText(won ? 'QUEST COMPLETE — THE PASS IS OPEN AGAIN' : 'DEATH ENDS THE RUN — PRESS N FOR A NEW SEED', FIELD.width / 2, y);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '14px monospace';
  ctx.fillText('When the Mountain Calls — 9 regions · 3 quests · 8 gear · 4 foes', FIELD.width / 2, y + 40);
}
