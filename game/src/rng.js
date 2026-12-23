// Deterministic random numbers: one seeded stream drives item rolls,
// scenery placement and AI temperament, so a given ?seed= always deals
// the same race. Nothing in the game calls Math.random().

export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedFromUrl() {
  const raw = new URLSearchParams(location.search).get('seed');
  const n = raw === null ? 20261222 : Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : 20261222;
}
