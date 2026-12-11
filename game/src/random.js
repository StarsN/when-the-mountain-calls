// Seeded randomness for When the Mountain Calls.
// One small deterministic generator (mulberry32) plus a string hash, so a seed
// always builds the same pass, the same quest and the same gear.

/** FNV-1a hash of a string into a 32-bit unsigned integer. */
export function hashString(text) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** mulberry32: a tiny deterministic PRNG. `seed` is any 32-bit integer. */
export function mulberry32(seed) {
  let value = seed >>> 0;
  return function next() {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Build a generator from a numeric seed or a seed string. */
export function rngFromSeed(seed) {
  const number = typeof seed === 'number' ? seed : hashString(String(seed));
  return mulberry32(number);
}

/** Integer in [min, max] inclusive. */
export function intBetween(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

/** Pick one element of an array. */
export function pick(rng, items) {
  return items[Math.floor(rng() * items.length)];
}

/** Fisher-Yates shuffle, in place, driven by the seeded generator. */
export function shuffle(rng, items) {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const other = Math.floor(rng() * (index + 1));
    const temp = items[index];
    items[index] = items[other];
    items[other] = temp;
  }
  return items;
}
