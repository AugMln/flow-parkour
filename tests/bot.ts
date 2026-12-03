// Joueur automatique simple pour le niveau de test : vérifie qu'il est faisable et sert aux captures.
import { BTN } from '../src/sim/input';
import { MODE } from '../src/sim/player';
import type { World } from '../src/sim/world';

const X = 1300;
// [x de déclenchement, durée de maintien du saut en images]
export const BOT_JUMPS: [number, number][] = [
  [9498 + X, 20], [10098 + X, 20], [10698 + X, 20],
  [12745 + X, 14], [13280 + X, 4],
  [13960 + X, 20], [14200 + X, 20], [14440 + X, 20], [14955 + X, 22],
];

export function botPolicy(w: World): number {
  const p = w.p, x = p.x;
  let b: number = BTN.RIGHT;
  if (p.mode === MODE.GROUND) {
    const e = w.level.edges[p.edge];
    if (e.ty > 0.08 && x < 9600) b |= BTN.DOWN; // glisser dans les descentes
    if (x > 11120 + X && x < 12360 + X) b |= BTN.DOWN; // tunnel
    if (x > 9600 && x < 9440 + X && p.gsp > 560) b = BTN.LEFT; // freine sur la piste avant les trous
    const win = Math.max(26, Math.abs(p.gsp) / 60 + 4); // fenêtre ≥ distance parcourue en une image
    for (const [jx] of BOT_JUMPS) if (x > jx - win && x <= jx) { b |= BTN.JUMP; (w as any)._botHold = 0; }
    // bloqué contre un mur : on saute
    if (Math.abs(p.gsp) < 30 && p.groundFrames > 10) { b |= BTN.JUMP; (w as any)._botHold = 0; }
  } else {
    const st = (w as any)._botHold ?? 99;
    const hold = BOT_JUMPS.find(([jx]) => x > jx - 60 && x < jx + 400)?.[1] ?? 20;
    if (p.jumpRise && st < hold) b |= BTN.JUMP;
    (w as any)._botHold = st + 1;
  }
  return b;
}
