// Niveau gris de test. Couche 1 : salles 1 à 6 ; couche 2 (murs) : 7 à 9 ; couche 3 (dash) : 10 à 12. Chaque salle teste une chose.
// Repères : un saut complet monte de 3 tuiles (24 px) et franchit ~6 tuiles en courant.
// Règle de confort : marches ≤ 2 tuiles, trous ≤ 4 tuiles, cheminées de 4 tuiles de large.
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
function room(w: number, open: { left?: [number, number]; right?: [number, number] }, h = 23) {
  const g = new Grid(w, h);
  g.rect(0, 0, w - 1, 0);
  g.rect(0, 0, 0, h - 1);
  g.rect(w - 1, 0, w - 1, h - 1);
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

  // 6 — enchaînement, salle large (la caméra défile)
  const r6 = room(80, { left: [4, 8], right: [13, 18] });
  r6.rect(0, 9, 9, 22).rect(10, 19, 79, 22)
    .rect(18, 17, 19, 18).pit(24, 27, 19)
    .rect(32, 0, 37, 17)
    .rect(40, 0, 46, 15).set(42, 18, '^').set(43, 18, '^')
    .rect(50, 16, 55, 18).pit(56, 59, 19)
    .set(3, 8, 'S');

  // 7 — rebond mural : une cheminée de 4 tuiles à remonter en zigzag (sol en dessous, aucun danger)
  const r7 = room(40, { left: [13, 18], right: [1, 4] });
  r7.rect(0, 19, 39, 22).rect(14, 0, 15, 15).rect(20, 5, 39, 22).set(2, 18, 'S');

  // 8 — descente : glisser contre les murs pour se placer, éviter les avancées à pics
  const r8 = room(24, { left: [1, 4], right: [31, 36] }, 40);
  r8.rect(1, 5, 4, 39).rect(18, 0, 22, 30).rect(1, 37, 22, 39)
    .rect(5, 12, 9, 12).rect(5, 11, 9, 11, '^')
    .rect(12, 21, 17, 21).rect(12, 20, 17, 20, '^')
    .rect(5, 29, 10, 29).rect(5, 28, 10, 28, '^')
    .set(2, 4, 'S');

  // 9 — enchaînement murs : glissade, trou, cheminée, saut au sommet
  const r9 = room(60, { left: [13, 18], right: [1, 6] });
  r9.rect(0, 19, 59, 22).rect(8, 0, 12, 17).pit(16, 19, 19)
    .rect(24, 0, 25, 15).rect(30, 7, 59, 22).pit(38, 41, 7)
    .set(2, 18, 'S');

  // Repères dash (mesurés) : saut + dash ≈ 14 tuiles, saut + dash haut ≈ 8 tuiles de haut,
  // super saut + dash ≈ 20 tuiles, hyper saut ≈ 13 tuiles à moins d'une tuile de haut.
  // 10 — dash : un trou trop large pour un saut, un mur trop haut, un second trou
  const r10 = room(50, { left: [13, 18], right: [13, 18] });
  r10.rect(0, 19, 49, 22).pit(10, 19, 19).rect(26, 13, 31, 18).pit(36, 45, 19).set(3, 18, 'S');

  // 11 — diagonales : un pilier au-dessus des pics, puis une corniche plus haute
  const r11 = room(40, { left: [13, 18], right: [5, 10] });
  r11.rect(0, 19, 7, 22).rect(8, 22, 39, 22).rect(8, 21, 39, 21, '^')
    .rect(16, 14, 21, 22).rect(30, 11, 39, 22).set(3, 18, 'S');

  // 12 — vitesse : un trou de 17 tuiles (super saut + dash), un tunnel bas au-dessus de pics (hyper saut)
  const r12 = room(60, { left: [13, 18], right: [13, 18] });
  r12.rect(0, 19, 59, 22).pit(13, 29, 19)
    .rect(36, 0, 52, 16).pit(40, 48, 19)
    .set(3, 18, 'S');

  // Repère grappin (mesuré) : un anneau, élan tenu, lâcher au bon moment ≈ 25 tuiles franchies.
  // 13 — grappin : un trou de 22 tuiles (au-delà de super saut + dash), un anneau
  const r13 = room(50, { left: [13, 18], right: [13, 18] });
  r13.rect(0, 19, 49, 22).pit(10, 31, 19).set(18, 8, 'o').set(3, 18, 'S');

  // 14 — balanciers en chaîne au-dessus d'une longue fosse
  const r14 = room(70, { left: [13, 18], right: [13, 18] });
  r14.rect(0, 19, 69, 22).pit(6, 61, 19).set(14, 8, 'o').set(32, 7, 'o').set(50, 8, 'o').set(2, 18, 'S');

  // 15 — final : trou (saut + dash), mur trop haut (grappin au-dessus), balancier, arrivée
  const r15 = room(60, { left: [13, 18] });
  r15.rect(0, 19, 59, 22).pit(8, 19, 19).rect(30, 9, 33, 18).set(25, 6, 'o')
    .pit(34, 49, 19).set(42, 6, 'o')
    .rect(57, 15, 57, 18, 'F').set(3, 18, 'S');

  return [
    { name: '1 · Courir et sauter', x: 0, y: 0, rows: r1.rows() },
    { name: '2 · Saut à hauteur variable', x: 40, y: 0, rows: r2.rows() },
    { name: '3 · Plateformes (coyote, saut mémorisé)', x: 80, y: 0, rows: r3.rows() },
    { name: '4 · Glissade', x: 120, y: 0, rows: r4.rows() },
    { name: '5 · Rebords et coins', x: 160, y: 0, rows: r5.rows() },
    { name: '6 · Enchaînement', x: 200, y: 0, rows: r6.rows() },
    { name: '7 · Rebond mural (cheminée)', x: 280, y: 0, rows: r7.rows(), bot: [1, -0.6] },
    { name: '8 · Descente le long des murs', x: 320, y: 0, rows: r8.rows(), bot: [1, 1] },
    { name: '9 · Enchaînement murs', x: 344, y: 18, rows: r9.rows(), bot: [1, -0.5] },
    { name: '10 · Dash', x: 404, y: 6, rows: r10.rows(), bot: [1, -0.5] },
    { name: '11 · Diagonales', x: 454, y: 6, rows: r11.rows(), bot: [1, -0.5] },
    { name: '12 · Super et hyper sauts', x: 494, y: -2, rows: r12.rows() },
    { name: '13 · Grappin', x: 554, y: -2, rows: r13.rows() },
    { name: '14 · Balanciers en chaîne', x: 604, y: -2, rows: r14.rows() },
    { name: '15 · Final', x: 674, y: -2, rows: r15.rows(), bot: [1, -0.3] },
  ];
}
