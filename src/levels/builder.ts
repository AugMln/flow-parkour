// Outils de construction de niveaux. Courbes en arithmétique pure (smoothstep, Bézier quadratique) :
// la géométrie est identique au bit près sur tous les navigateurs.

const STEP = 16;

export class Path {
  pts: number[] = [];
  get x() { return this.pts[this.pts.length - 2]; }
  get y() { return this.pts[this.pts.length - 1]; }

  start(x: number, y: number) { this.pts = [x, y]; return this; }
  line(x: number, y: number) { this.pts.push(x, y); return this; }
  /** Courbe en S à pente nulle aux deux bouts (bosses, vallées). */
  smooth(x: number, y: number) {
    const x0 = this.x, y0 = this.y;
    const n = Math.max(1, Math.round(Math.abs(x - x0) / STEP));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const s = t * t * (3 - 2 * t);
      this.pts.push(x0 + (x - x0) * t, y0 + (y - y0) * s);
    }
    return this;
  }
  /** Bézier quadratique (tremplins : la pente à l'arrivée suit le point de contrôle). */
  quad(cx: number, cy: number, x: number, y: number) {
    const x0 = this.x, y0 = this.y;
    const n = Math.max(2, Math.round(Math.abs(x - x0) / STEP));
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      this.pts.push(u * u * x0 + 2 * u * t * cx + t * t * x, u * u * y0 + 2 * u * t * cy + t * t * y);
    }
    return this;
  }
  /** Ferme en sol plein jusqu'à bottom. */
  ground(bottom: number): number[] {
    const firstX = this.pts[0];
    return [...this.pts, this.x, bottom, firstX, bottom];
  }
}

export function rect(x0: number, y0: number, x1: number, y1: number): number[] {
  return [x0, y0, x1, y0, x1, y1, x0, y1];
}

/** Rangée de pics (triangles) posés sur y, pointe vers le haut. */
export function spikes(x0: number, x1: number, y: number, size = 24): number[][] {
  const out: number[][] = [];
  const n = Math.max(1, Math.round((x1 - x0) / size));
  const w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w;
    out.push([a, y, a + w / 2, y - size, a + w, y]);
  }
  return out;
}
