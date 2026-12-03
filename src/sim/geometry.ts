// Géométrie du niveau : polygones pleins → arêtes orientées (normale vers l'extérieur), grille de recherche,
// et requêtes de collision. Uniquement + − × ÷ et sqrt : résultats identiques sur tous les moteurs JS.

export interface Edge {
  ax: number; ay: number; bx: number; by: number;
  tx: number; ty: number; // tangente unitaire a→b
  nx: number; ny: number; // normale unitaire sortante
  len: number;
  next: number; prev: number; // arêtes voisines dans le même polygone
  poly: number;
}

export interface LevelDef {
  solids: number[][]; // polygones [x0,y0,x1,y1,...]
  hazards: number[][];
  spawn: { x: number; y: number };
  checkpoints: number[]; // positions x
  finishX: number;
  killY: number;
}

export interface Grid {
  cell: number;
  cells: Map<number, number[]>;
  stamp: Int32Array;
  query: number;
}

export interface Level {
  def: LevelDef;
  edges: Edge[];
  hazards: Edge[];
  solidPolys: number[][]; // normalisés (sens trigonométrique écran), pour le rendu
  hazardPolys: number[][];
  grid: Grid;
  hazardGrid: Grid;
  checkpoints: { x: number; sx: number; sy: number }[]; // sx/sy : position de réapparition (centre du cercle bas)
  spawn: { x: number; y: number };
  finishX: number;
  killY: number;
  minX: number; maxX: number; minY: number; maxY: number;
}

const CELL = 128;
const KEY_OFFSET = 1 << 15;
const key = (cx: number, cy: number) => (cx + KEY_OFFSET) * 65536 + (cy + KEY_OFFSET);

function normalizePoly(p: number[]): number[] {
  // retire les points en double consécutifs
  const pts: number[] = [];
  for (let i = 0; i < p.length; i += 2) {
    const x = p[i], y = p[i + 1];
    const n = pts.length;
    if (n >= 2 && pts[n - 2] === x && pts[n - 1] === y) continue;
    pts.push(x, y);
  }
  if (pts.length >= 4 && pts[0] === pts[pts.length - 2] && pts[1] === pts[pts.length - 1]) pts.length -= 2;
  // aire signée (repère écran, y vers le bas) : positive = normales (dy, -dx) vers l'extérieur
  let area = 0;
  const n = pts.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += pts[i * 2] * pts[j * 2 + 1] - pts[j * 2] * pts[i * 2 + 1];
  }
  if (area < 0) {
    const r: number[] = [];
    for (let i = n - 1; i >= 0; i--) r.push(pts[i * 2], pts[i * 2 + 1]);
    return r;
  }
  return pts;
}

function buildEdges(polys: number[][]): Edge[] {
  const edges: Edge[] = [];
  polys.forEach((p, pi) => {
    const n = p.length / 2;
    const first = edges.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = p[i * 2], ay = p[i * 2 + 1], bx = p[j * 2], by = p[j * 2 + 1];
      const dx = bx - ax, dy = by - ay;
      const len = Math.sqrt(dx * dx + dy * dy);
      const tx = dx / len, ty = dy / len;
      edges.push({ ax, ay, bx, by, tx, ty, nx: ty, ny: -tx, len, next: first + ((i + 1) % n), prev: first + ((i - 1 + n) % n), poly: pi });
    }
  });
  return edges;
}

function buildGrid(edges: Edge[]): Grid {
  const cells = new Map<number, number[]>();
  edges.forEach((e, i) => {
    const x0 = Math.floor(Math.min(e.ax, e.bx) / CELL), x1 = Math.floor(Math.max(e.ax, e.bx) / CELL);
    const y0 = Math.floor(Math.min(e.ay, e.by) / CELL), y1 = Math.floor(Math.max(e.ay, e.by) / CELL);
    for (let cx = x0; cx <= x1; cx++)
      for (let cy = y0; cy <= y1; cy++) {
        const k = key(cx, cy);
        let c = cells.get(k);
        if (!c) cells.set(k, (c = []));
        c.push(i);
      }
  });
  return { cell: CELL, cells, stamp: new Int32Array(edges.length), query: 0 };
}

/** Appelle fn pour chaque arête (une seule fois) dont la cellule touche la boîte. Ordre déterministe. */
export function queryGrid(g: Grid, x0: number, y0: number, x1: number, y1: number, out: number[]): number[] {
  out.length = 0;
  g.query++;
  const cx0 = Math.floor(x0 / CELL), cx1 = Math.floor(x1 / CELL);
  const cy0 = Math.floor(y0 / CELL), cy1 = Math.floor(y1 / CELL);
  for (let cx = cx0; cx <= cx1; cx++)
    for (let cy = cy0; cy <= cy1; cy++) {
      const c = g.cells.get(key(cx, cy));
      if (!c) continue;
      for (let i = 0; i < c.length; i++) {
        const e = c[i];
        if (g.stamp[e] === g.query) continue;
        g.stamp[e] = g.query;
        out.push(e);
      }
    }
  return out;
}

export function buildLevel(def: LevelDef): Level {
  const solidPolys = def.solids.map(normalizePoly);
  const hazardPolys = def.hazards.map(normalizePoly);
  const edges = buildEdges(solidPolys);
  const hazards = buildEdges(hazardPolys);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const e of edges) {
    minX = Math.min(minX, e.ax); maxX = Math.max(maxX, e.ax);
    minY = Math.min(minY, e.ay); maxY = Math.max(maxY, e.ay);
  }
  const level: Level = {
    def, edges, hazards, solidPolys, hazardPolys,
    grid: buildGrid(edges), hazardGrid: buildGrid(hazards),
    checkpoints: [], spawn: def.spawn, finishX: def.finishX, killY: def.killY,
    minX, maxX, minY, maxY,
  };
  const r = 14;
  level.checkpoints = def.checkpoints.map((x) => {
    const hit = findFloorBelow(level, x, -100000, 1e9, 0.3);
    const gy = hit ? hit.y : 0;
    return { x, sx: x, sy: gy - r - 1 };
  });
  return level;
}

// ---------------------------------------------------------------------------------------------
// Contact cercle / arêtes

export interface Contact {
  depth: number;
  nx: number; ny: number;
  edge: number;
  vertex: number; // 0 = intérieur de l'arête, 1 = sommet a, 2 = sommet b
  px: number; py: number; // point de contact sur la surface
}

const scratch: number[] = [];

/**
 * Contact le plus profond entre un cercle et les arêtes du niveau.
 * Les faces dont le centre est derrière (côté plein) sont ignorées : le pas de simulation est découpé
 * pour qu'un centre ne traverse jamais une face.
 * skipFloorNy > 0 : ignore les contacts dont la normale est un sol (ny < -skipFloorNy).
 */
export function circleContact(
  edges: Edge[], grid: Grid, cx: number, cy: number, r: number, out: Contact, skipFloorNy = 0, ignoreEdge = -1,
): boolean {
  const list = queryGrid(grid, cx - r, cy - r, cx + r, cy + r, scratch);
  let best = 0;
  let found = false;
  for (let i = 0; i < list.length; i++) {
    const ei = list[i];
    if (ei === ignoreEdge) continue;
    const e = edges[ei];
    const rx = cx - e.ax, ry = cy - e.ay;
    const side = rx * e.nx + ry * e.ny;
    if (side >= r || side < 0) continue;
    const along = rx * e.tx + ry * e.ty;
    let depth: number, nx: number, ny: number, px: number, py: number, vertex = 0;
    if (along >= 0 && along <= e.len) {
      depth = r - side;
      nx = e.nx; ny = e.ny;
      px = e.ax + e.tx * along; py = e.ay + e.ty * along;
    } else {
      vertex = along < 0 ? 1 : 2;
      px = along < 0 ? e.ax : e.bx;
      py = along < 0 ? e.ay : e.by;
      const dx = cx - px, dy = cy - py;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r * r || d2 < 1e-9) continue;
      const d = Math.sqrt(d2);
      depth = r - d;
      nx = dx / d; ny = dy / d;
    }
    if (skipFloorNy > 0 && ny < -skipFloorNy) continue;
    if (depth > best) {
      best = depth;
      found = true;
      out.depth = depth; out.nx = nx; out.ny = ny; out.edge = ei; out.vertex = vertex; out.px = px; out.py = py;
    }
  }
  return found;
}

/** Sol le plus haut sous (x, yTop), à moins de maxDist. Ne considère que les arêtes « sol » (ny < -minNy). */
export function findFloorBelow(level: Level, x: number, yTop: number, maxDist: number, minNy: number):
  { edge: number; y: number; s: number } | null {
  const yBottom = yTop + maxDist;
  const list = maxDist > 1e6
    ? level.edges.map((_, i) => i)
    : queryGrid(level.grid, x - 1, yTop, x + 1, yBottom, scratch);
  let bestY = Infinity, bestE = -1, bestS = 0;
  for (let i = 0; i < list.length; i++) {
    const e = level.edges[list[i]];
    if (e.ny > -minNy) continue;
    const lo = Math.min(e.ax, e.bx), hi = Math.max(e.ax, e.bx);
    if (x < lo || x > hi) continue;
    const s = (x - e.ax) / e.tx; // tx > 0 pour un sol
    const y = e.ay + e.ty * s;
    if (y < yTop || y > yBottom) continue;
    if (y < bestY) { bestY = y; bestE = list[i]; bestS = s; }
  }
  return bestE < 0 ? null : { edge: bestE, y: bestY, s: bestS };
}
