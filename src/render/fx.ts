// Effets visuels : particules, lignes de vitesse, écharpe (corde verlet). Aléatoire libre : purement visuel.

export interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; max: number; size: number; grow: number;
  color: string; kind: 0 | 1 | 2; // 0 rond (poussière), 1 trait (étincelle), 2 carré (débris)
  g: number; drag: number; rot: number; vr: number;
}

export class Particles {
  list: Particle[] = [];
  mult = 1;

  spawn(p: Partial<Particle> & { x: number; y: number }) {
    if (this.list.length > 900) return;
    this.list.push({
      vx: 0, vy: 0, life: 0.5, max: 0.5, size: 4, grow: 0, color: '#9aa3ad', kind: 0, g: 0, drag: 2, rot: 0, vr: 0, ...p,
    } as Particle);
  }

  burst(n: number, f: (i: number) => Partial<Particle> & { x: number; y: number }) {
    const count = Math.round(n * this.mult);
    for (let i = 0; i < count; i++) this.spawn(f(i));
  }

  update(dt: number) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      p.life -= dt;
      if (p.life <= 0) { L[i] = L[L.length - 1]; L.pop(); continue; }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy = p.vy * d + p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.size += p.grow * dt;
      p.rot += p.vr * dt;
    }
  }

  draw(ctx: CanvasRenderingContext2D) {
    for (const p of this.list) {
      const a = Math.max(0, p.life / p.max);
      ctx.globalAlpha = a;
      if (p.kind === 0) {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.5, p.size), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 1) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.025, p.y - p.vy * 0.025);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }
}

/** Lignes de vitesse en espace écran. */
export class SpeedLines {
  private lines: { x: number; y: number; len: number; w: number; sp: number }[] = [];

  draw(ctx: CanvasRenderingContext2D, W: number, H: number, vx: number, vy: number, intensity: number, dt: number) {
    const target = Math.round(60 * intensity);
    while (this.lines.length < target) this.lines.push(this.fresh(W, H, true));
    if (this.lines.length > target) this.lines.length = target;
    if (target === 0) return;
    const sp = Math.sqrt(vx * vx + vy * vy) || 1;
    const dx = -vx / sp, dy = -vy / sp;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < this.lines.length; i++) {
      const l = this.lines[i];
      const move = l.sp * (0.6 + intensity) * dt * H;
      l.x += dx * move; l.y += dy * move;
      if (l.x < -200 || l.x > W + 200 || l.y < -200 || l.y > H + 200) { this.lines[i] = this.fresh(W, H, false, dx, dy); continue; }
      const len = l.len * H * (0.4 + intensity);
      // plus visibles sur les bords (le centre reste lisible)
      const cx = (l.x / W - 0.5) * 2, cy = (l.y / H - 0.5) * 2;
      const edge = Math.min(1, Math.sqrt(cx * cx + cy * cy) * 0.9);
      ctx.globalAlpha = Math.min(0.55, intensity * 0.6) * (0.25 + edge * 0.75);
      ctx.strokeStyle = '#e8eef5';
      ctx.lineWidth = l.w * (H / 700);
      ctx.beginPath();
      ctx.moveTo(l.x, l.y);
      ctx.lineTo(l.x - dx * len, l.y - dy * len);
      ctx.stroke();
    }
    ctx.restore();
  }

  private fresh(W: number, H: number, anywhere: boolean, dx = -1, dy = 0) {
    let x = Math.random() * W, y = Math.random() * H;
    if (!anywhere) {
      // réapparaît du côté d'où vient le décor
      if (Math.abs(dx) > Math.abs(dy)) x = dx < 0 ? W + 100 + Math.random() * 100 : -100 - Math.random() * 100;
      else y = dy < 0 ? H + 100 + Math.random() * 100 : -100 - Math.random() * 100;
    }
    return { x, y, len: 0.06 + Math.random() * 0.14, w: 1 + Math.random() * 2, sp: 1.2 + Math.random() * 1.6 };
  }
}

/** Écharpe : chaîne verlet accrochée au cou, poussée par le vent relatif. Excellent indicateur de vitesse. */
export class Scarf {
  pts: { x: number; y: number; px: number; py: number }[] = [];
  constructor(private n = 9, private seg = 7) {}

  reset(x: number, y: number) {
    this.pts = [];
    for (let i = 0; i < this.n; i++) this.pts.push({ x, y: y + i, px: x, py: y + i });
  }

  update(dt: number, ax: number, ay: number, vx: number, vy: number) {
    if (this.pts.length === 0) this.reset(ax, ay);
    const P = this.pts;
    P[0].x = ax; P[0].y = ay; P[0].px = ax; P[0].py = ay;
    const t = Math.min(dt, 1 / 30);
    const flutter = Math.sin(performance.now() * 0.025) * Math.min(1, Math.abs(vx) / 800) * 60;
    for (let i = 1; i < P.length; i++) {
      const p = P[i];
      const nx = p.x + (p.x - p.px) * 0.9 + (-vx * 0.9) * t * t + 0 * vy;
      const ny = p.y + (p.y - p.py) * 0.9 + (500 + flutter * (i % 2 ? 1 : -1)) * t * t;
      p.px = p.x; p.py = p.y; p.x = nx; p.y = ny;
    }
    for (let k = 0; k < 4; k++) {
      for (let i = 1; i < P.length; i++) {
        const a = P[i - 1], b = P[i];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 0.0001;
        const diff = (d - this.seg) / d;
        if (i === 1) { b.x -= dx * diff; b.y -= dy * diff; }
        else { a.x += dx * diff * 0.5; a.y += dy * diff * 0.5; b.x -= dx * diff * 0.5; b.y -= dy * diff * 0.5; }
      }
      P[0].x = ax; P[0].y = ay;
    }
  }

  draw(ctx: CanvasRenderingContext2D, color: string, width = 1) {
    const P = this.pts;
    if (P.length < 2) return;
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < P.length; i++) {
      ctx.lineWidth = (6 * (1 - i / P.length) + 1.5) * width;
      ctx.beginPath();
      ctx.moveTo(P[i - 1].x, P[i - 1].y);
      ctx.lineTo(P[i].x, P[i].y);
      ctx.stroke();
    }
  }
}
