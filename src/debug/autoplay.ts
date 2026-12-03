// Pilote automatique par anticipation : à chaque décision, il simule plusieurs options en avance
// (la simulation est déterministe et rapide) et choisit celle qui progresse le plus sans mourir.
// Chaque option est suivie de quelques « suites » possibles (courir, puis plus tard sauter ou glisser) :
// une option n'est mauvaise que si toutes ses suites meurent.
// Sert aux tests (le niveau est-il faisable ?) et aux captures automatiques.
import { BTN } from '../sim/input';
import { MODE } from '../sim/player';
import { step, type World } from '../sim/world';

const R = BTN.RIGHT, L = BTN.LEFT, J = BTN.JUMP, D = BTN.DOWN;

function clone(w: World): World {
  return { ...w, p: { ...w.p }, spawn: { ...w.spawn }, splits: [...w.splits], events: [] };
}

function progress(w: World) {
  const [bx, by] = w.level.rooms[w.room].bot;
  return w.room * 100000 + bx * w.p.x + by * w.p.y;
}

const rep = (b: number, n: number) => Array<number>(n).fill(b);
/** Direction horizontale tenue à la fin d'une action (on la garde en attendant la suivante). */
const dirOf = (seq: number[]) => (seq[seq.length - 1] & (L | R)) || R;

const FIRST: number[][] = [
  [R],
  ...[1, 3, 6, 9, 12, 16].map((h) => rep(R | J, h)),
  rep(J, 3), rep(J, 12),
  rep(R | D, 8), rep(R | D, 24),
  rep(0, 4), rep(L, 6), rep(L, 16),
  ...[3, 9, 16].map((h) => rep(L | J, h)),
];
const SECOND: number[][] = [[], rep(R | J, 3), rep(R | J, 16), rep(L | J, 16), rep(R | D, 30)];
const DELAYS = [0, 8, 16, 24];
const HORIZON = 50;

function rollout(w: World, seq: number[]): number {
  const s = clone(w);
  const deaths = s.deaths, fill = dirOf(seq);
  let best = -Infinity; // meilleur point atteint en chemin (dans une cheminée, la hauteur gagnée compte)
  for (let i = 0; i < HORIZON; i++) {
    const b = i < seq.length ? seq[i] : fill | (s.p.duck && s.p.mode === MODE.GROUND ? D : 0);
    step(s, b);
    if (s.deaths > deaths) return -1e9 + i;
    if (s.finished) return 1e9 - i;
    best = Math.max(best, progress(s));
  }
  return best;
}

function evaluate(w: World, first: number[]): number {
  let best = -Infinity;
  for (const d of DELAYS)
    for (const second of SECOND) {
      if (second.length === 0 && d > 0) continue;
      const sc = rollout(w, [...first, ...rep(dirOf(first), d), ...second]);
      if (sc > best) best = sc;
    }
  return best;
}

export class Autoplay {
  private queue: number[] = [];

  next(w: World): number {
    if (this.queue.length) return this.queue.shift()!;
    if (w.p.mode === MODE.DEAD) return 0;
    let best = FIRST[0], bestScore = -Infinity;
    for (const c of FIRST) {
      const sc = evaluate(w, c) - c.length * 0.01;
      if (sc > bestScore) { bestScore = sc; best = c; }
    }
    this.queue = best.slice(1);
    return best[0];
  }
}
