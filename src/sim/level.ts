// Monde en tuiles de 8 px, découpé en salles. Une salle = un défi ; la caméra reste dans la salle,
// et la mort renvoie au point d'apparition de la salle.
import { TILE } from './constants';

export const T = { EMPTY: 0, SOLID: 1, SPIKE_UP: 2, SPIKE_DOWN: 3, FINISH: 4 } as const;

export interface RoomDef {
  name: string;
  x: number; y: number; // position dans le monde, en tuiles
  /** Sens de progression pour le pilote automatique : score = bx·x + by·y (défaut : vers la droite). */
  bot?: [number, number];
  rows: string[]; // '#' plein, '.' vide, '^' pics vers le haut, 'v' pics vers le bas, 'S' apparition, 'F' arrivée, 'o' anneau de grappin
}

export interface Room {
  name: string;
  x: number; y: number; w: number; h: number; // en pixels
  spawns: { x: number; y: number }[]; // pieds du personnage (centre bas), en pixels
  bot: [number, number];
}

export interface Level {
  tx0: number; ty0: number; tw: number; th: number; // grille du monde, en tuiles
  tiles: Uint8Array;
  rooms: Room[];
  anchors: { x: number; y: number }[]; // anneaux de grappin (centre, en pixels)
}

export function buildLevel(defs: RoomDef[]): Level {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const d of defs) {
    x0 = Math.min(x0, d.x); y0 = Math.min(y0, d.y);
    x1 = Math.max(x1, d.x + d.rows[0].length); y1 = Math.max(y1, d.y + d.rows.length);
  }
  const tw = x1 - x0, th = y1 - y0;
  const tiles = new Uint8Array(tw * th);
  const rooms: Room[] = [];
  const anchors: { x: number; y: number }[] = [];
  for (const d of defs) {
    const w = d.rows[0].length;
    const spawns: { x: number; y: number }[] = [];
    d.rows.forEach((row, j) => {
      if (row.length !== w) throw new Error(`salle « ${d.name} », ligne ${j} : ${row.length} colonnes au lieu de ${w}`);
      for (let i = 0; i < w; i++) {
        const c = row[i];
        const t = c === '#' ? T.SOLID : c === '^' ? T.SPIKE_UP : c === 'v' ? T.SPIKE_DOWN : c === 'F' ? T.FINISH : T.EMPTY;
        tiles[(d.y + j - y0) * tw + (d.x + i - x0)] = t;
        if (c === 'S') spawns.push({ x: (d.x + i) * TILE + TILE / 2, y: (d.y + j + 1) * TILE });
        if (c === 'o') anchors.push({ x: (d.x + i) * TILE + TILE / 2, y: (d.y + j) * TILE + TILE / 2 });
      }
    });
    rooms.push({ name: d.name, x: d.x * TILE, y: d.y * TILE, w: w * TILE, h: d.rows.length * TILE, spawns, bot: d.bot ?? [1, -0.01] });
  }
  return { tx0: x0, ty0: y0, tw, th, tiles, rooms, anchors };
}

export function tileAt(L: Level, tx: number, ty: number): number {
  const i = tx - L.tx0, j = ty - L.ty0;
  if (i < 0 || j < 0 || i >= L.tw || j >= L.th) return T.EMPTY;
  return L.tiles[j * L.tw + i];
}

/** Un rectangle (pixels entiers) touche-t-il une tuile pleine ? */
export function solidIn(L: Level, x: number, y: number, w: number, h: number): boolean {
  const a = Math.floor(x / TILE), b = Math.floor((x + w - 1) / TILE);
  const c = Math.floor(y / TILE), d = Math.floor((y + h - 1) / TILE);
  for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) if (tileAt(L, i, j) === T.SOLID) return true;
  return false;
}

/** Type de tuile spéciale touchée (pics, arrivée) ; les pics n'occupent que 3 px de la tuile. */
export function hazardIn(L: Level, x: number, y: number, w: number, h: number, vy: number): 'spike' | 'finish' | null {
  const a = Math.floor(x / TILE), b = Math.floor((x + w - 1) / TILE);
  const c = Math.floor(y / TILE), d = Math.floor((y + h - 1) / TILE);
  let finish = false;
  for (let j = c; j <= d; j++)
    for (let i = a; i <= b; i++) {
      const t = tileAt(L, i, j);
      if (t === T.FINISH) finish = true;
      else if (t === T.SPIKE_UP && vy >= 0 && y + h > j * TILE + TILE - 3) return 'spike';
      else if (t === T.SPIKE_DOWN && vy <= 0 && y < j * TILE + 3) return 'spike';
    }
  return finish ? 'finish' : null;
}

/** Ligne de vue entre deux points : aucune tuile pleine sur le segment (échantillonné tous les 2 px). */
export function lineClear(L: Level, x0: number, y0: number, x1: number, y1: number): boolean {
  const dx = x1 - x0, dy = y1 - y0;
  const n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 2);
  for (let k = 1; k < n; k++) {
    const x = x0 + (dx * k) / n, y = y0 + (dy * k) / n;
    if (tileAt(L, Math.floor(x / TILE), Math.floor(y / TILE)) === T.SOLID) return false;
  }
  return true;
}

export function roomAt(L: Level, x: number, y: number): number {
  for (let i = 0; i < L.rooms.length; i++) {
    const r = L.rooms[i];
    if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return i;
  }
  return -1;
}
