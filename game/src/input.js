// Keyboard input: one keypress is one turn. Arrows and WASD move; the rest
// are the game's verbs. No mouse, no touch — the brief says keyboard turns.

/** Map a key event to an action: { kind, dx, dy } or { kind } or null. */
export function keyToAction(event) {
  const key = event.key;
  const moves = {
    ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
    w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
    W: [0, -1], S: [0, 1], A: [-1, 0], D: [1, 0],
  };
  if (moves[key]) {
    const [dx, dy] = moves[key];
    return { kind: 'move', dx, dy };
  }
  const verbs = {
    f: 'fight', F: 'fight',
    u: 'gear', U: 'gear',
    g: 'take', G: 'take',
    e: 'examine', E: 'examine',
    r: 'rest', R: 'rest',
    '.': 'wait',
    '?': 'help',
    n: 'new', N: 'new',
    x: 'retreat', X: 'retreat',
  };
  if (verbs[key]) return { kind: verbs[key] };
  if (/^[1-8]$/.test(key)) return { kind: 'gearKey', key };
  return null;
}
