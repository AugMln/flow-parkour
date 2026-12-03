// PRNG à graine (sfc32) : entiers 32 bits uniquement, identique partout. Pour la course infinie et le défi du jour.
export interface Rng { a: number; b: number; c: number; d: number }

export function makeRng(seed: number): Rng {
  const r = { a: 0x9e3779b9, b: 0x243f6a88, c: 0xb7e15162, d: seed >>> 0 };
  for (let i = 0; i < 15; i++) nextU32(r);
  return r;
}

export function nextU32(r: Rng): number {
  const t = (((r.a + r.b) >>> 0) + r.d) >>> 0;
  r.d = (r.d + 1) >>> 0;
  r.a = r.b ^ (r.b >>> 9);
  r.b = (r.c + (r.c << 3)) >>> 0;
  r.c = ((r.c << 21) | (r.c >>> 11)) >>> 0;
  r.c = (r.c + t) >>> 0;
  return t;
}

/** Flottant dans [0, 1) : division exacte d'un entier, donc déterministe. */
export function nextFloat(r: Rng): number {
  return nextU32(r) / 4294967296;
}
