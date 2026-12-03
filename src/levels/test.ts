// Niveau gris de test, couche 1 : six salles, chacune teste une chose.
// Repères : un saut complet monte de 3 tuiles (24 px) et franchit ~6 tuiles en courant.
// Règle de confort : marches ≤ 2 tuiles, trous ≤ 4 tuiles.
import type { RoomDef } from '../sim/level';

class Grid {
  g: string[][];
  constructor(public w: number, public h: number) {
    this.g = Array.from({ length: h }, () => Array<string>(w).fill('.'));
  }
  /** Remplit le rectangle de tuiles [x0..x1] × [y0..y1] (inclus). */
  rect(x0: number, y0: number, x1: number, y1: number, c = '#') {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.g[y][x] = c;
    return this;
  }
  set(x: number, y: number, c: string) { this.g[y][x] = c; return this; }
  /** Fosse à pics : creuse le sol entre x0 et x1 (lignes y0..21), pics sur la ligne 21. */
  pit(x0: number, x1: number, y0: number) {
    this.rect(x0, y0, x1, 21, '.');
    this.rect(x0, 21, x1, 21, '^');
    return this;
  }
  rows() { return this.g.map((r) => r.join('')); }
}

/** Salle standard : plafond, murs gauche/droite avec ouvertures (lignes ouvertes incluses). */
function room(w: number, open: { left?: [number, number]; right?: [number, number] }) {
  const g = new Grid(w, 23);
  g.rect(0, 0, w - 1, 0);
  g.rect(0, 0, 0, 22);
  g.rect(w - 1, 0, w - 1, 22);
  if (open.left) g.rect(0, open.left[0], 0, open.left[1], '.');
  if (open.right) g.rect(w - 1, open.right[0], w - 1, open.right[1], '.');
  return g;
}

export function testLevel(): RoomDef[] {
  // 1 — courir et sauter
  const r1 = room(40, { right: [13, 18] });
  r1.rect(0, 19, 39, 22).rect(10, 18, 11, 18).rect(17, 17, 18, 18).pit(24, 27, 19).pit(31, 33, 19).set(3, 18, 'S');

  // 2 — saut à hauteur variable : petit saut sous un plafond bas, grand saut sur une marche
  const r2 = room(40, { left: [13, 18], right: [13, 18] });
  r2.rect(0, 19, 39, 22).rect(8, 0, 15, 15).set(11, 18, '^').set(12, 18, '^')
    .rect(22, 17, 30, 18).pit(34, 36, 19).set(2, 18, 'S');

  // 3 — plateformes au-dessus du vide (coyote time, saut mémorisé)
  const r3 = room(40, { left: [13, 18], right: [11, 16] });
  r3.rect(0, 19, 6, 22).rect(7, 22, 35, 22).pit(7, 35, 19)
    .rect(10, 17, 11, 17).rect(15, 15, 16, 15).rect(20, 16, 22, 16).rect(26, 14, 27, 14).rect(31, 16, 32, 16)
    .rect(36, 17, 39, 22).set(2, 18, 'S');

  // 4 — glissade : passages d'une tuile de haut (glisser vite ou ramper), puis un trou à la sortie
  const r4 = room(40, { left: [11, 16], right: [11, 16] });
  r4.rect(0, 17, 39, 22).rect(8, 0, 13, 15).rect(20, 0, 27, 15).pit(30, 32, 17).set(2, 16, 'S');

  // 5 — rebords et coins : piliers de plus en plus hauts, un bloc pour la correction de coin
  const r5 = room(40, { left: [11, 16], right: [4, 8] });
  r5.rect(0, 17, 8, 22).rect(9, 22, 39, 22).rect(9, 21, 39, 21, '^')
    .rect(10, 15, 13, 22).rect(16, 13, 19, 22).rect(22, 11, 25, 22).rect(28, 9, 39, 22)
    .rect(14, 10, 14, 10).set(3, 16, 'S');

  // 6 — enchaînement, salle large (la caméra défile) et arrivée
  const r6 = room(80, { left: [4, 8] });
  r6.rect(0, 9, 9, 22).rect(10, 19, 79, 22)
    .rect(18, 17, 19, 18).pit(24, 27, 19)
    .rect(32, 0, 37, 17)
    .rect(40, 0, 46, 15).set(42, 18, '^').set(43, 18, '^')
    .rect(50, 16, 55, 18).pit(56, 59, 19)
    .rect(74, 15, 74, 18, 'F').set(3, 8, 'S');

  return [
    { name: '1 · Courir et sauter', x: 0, y: 0, rows: r1.rows() },
    { name: '2 · Saut à hauteur variable', x: 40, y: 0, rows: r2.rows() },
    { name: '3 · Plateformes (coyote, saut mémorisé)', x: 80, y: 0, rows: r3.rows() },
    { name: '4 · Glissade', x: 120, y: 0, rows: r4.rows() },
    { name: '5 · Rebords et coins', x: 160, y: 0, rows: r5.rows() },
    { name: '6 · Enchaînement', x: 200, y: 0, rows: r6.rows() },
  ];
}
