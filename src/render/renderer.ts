// Rendu Canvas 2D : décor gris à parallaxe, niveau, personnage (squash & stretch, écharpe, traînée),
// particules, lignes de vitesse. Lit l'état de la simulation, ne le modifie jamais.
import { RADIUS as R } from '../sim/constants';
import type { Level } from '../sim/geometry';
import { MODE } from '../sim/player';
import type { SimEvent, World } from '../sim/world';
import { Camera } from './camera';
import { Particles, Scarf, SpeedLines } from './fx';
import type { ViewParams } from './presentation';

const COL = {
  skyTop: '#161a21', skyBot: '#2b313b',
  far: '#20252d', mid: '#262c35',
  ground: '#3d444f', groundTop: '#a7b2bf', groundEdge: '#59626e',
  hazard: '#ff4d5e',
  body: '#ff7a3d', limb: '#d9572a', head: '#ffe3cf', visor: '#1b1f27', scarf: '#3fe0d0',
  cp: '#5fb3ff', cpDone: '#58e08a',
};

const hash = (i: number) => {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

interface Afterimage { x: number; y: number; lean: number; sx: number; sy: number; crouch: boolean; face: number; age: number }

export interface GhostView { x: number; y: number; crouch: boolean; facing: number; visible: boolean }

export class Renderer {
  ctx: CanvasRenderingContext2D;
  cam: Camera;
  particles = new Particles();
  lines = new SpeedLines();
  scarf = new Scarf();
  W = 0; H = 0; dpr = 1; scale = 1;
  private solidPath = new Path2D();
  private floorPath = new Path2D();
  private edgePath = new Path2D();
  private hazardPath = new Path2D();
  private level!: Level;
  // état visuel du personnage
  private sx = 1; private sy = 1; private svx = 0; private svy = 0;
  private lean = 0;
  private phase = 0;
  private dustAcc = 0;
  private after: Afterimage[] = [];
  private afterAcc = 0;
  private flash = 0;
  private lastX = 0; private lastY = 0;
  private finishFlash = 0;

  constructor(public canvas: HTMLCanvasElement, private view: ViewParams) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.cam = new Camera(view);
  }

  setLevel(level: Level) {
    this.level = level;
    this.solidPath = new Path2D();
    this.floorPath = new Path2D();
    this.edgePath = new Path2D();
    this.hazardPath = new Path2D();
    for (const p of level.solidPolys) {
      this.solidPath.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) this.solidPath.lineTo(p[i], p[i + 1]);
      this.solidPath.closePath();
    }
    for (const e of level.edges) {
      const path = e.ny < -0.55 ? this.floorPath : this.edgePath;
      path.moveTo(e.ax, e.ay);
      path.lineTo(e.bx, e.by);
    }
    for (const p of level.hazardPolys) {
      this.hazardPath.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) this.hazardPath.lineTo(p[i], p[i + 1]);
      this.hazardPath.closePath();
    }
  }

  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(innerWidth * this.dpr), h = Math.round(innerHeight * this.dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.W = w; this.H = h;
    // la hauteur de vue fixe l'échelle ; en portrait on limite pour garder de la largeur
    this.scale = Math.min(h / this.view.viewHeight, w / (this.view.viewHeight * 1.25));
  }

  snapTo(x: number, y: number) {
    this.cam.snap(x, y);
    this.scarf.reset(x, y - 40);
    this.after.length = 0;
    this.lastX = x; this.lastY = y;
  }

  // ------------------------------------------------------------------------------------------
  /** Réagit aux événements de la simulation (une seule fois par événement). */
  onEvents(events: SimEvent[], w: World) {
    const P = this.particles, sq = this.view.squash, p = w.p;
    P.mult = this.view.particles;
    const feetY = (y: number) => y + R;
    for (const ev of events) {
      switch (ev.type) {
        case 'jump': {
          this.setSquash(1 - 0.28 * sq, 1 + 0.38 * sq);
          P.burst(7, () => ({ x: ev.x + (Math.random() - 0.5) * 16, y: feetY(ev.y), vx: (Math.random() - 0.5) * 160 - p.vx * 0.1, vy: -Math.random() * 60, life: 0.35, max: 0.35, size: 3 + Math.random() * 3, grow: 14, color: '#8d96a1' }));
          break;
        }
        case 'land': {
          const k = Math.min(1, ev.v / 1800);
          this.setSquash(1 + 0.45 * k * sq + 0.05, 1 - 0.42 * k * sq - 0.04);
          const n = 3 + k * 26;
          const tx = p.mode === MODE.GROUND ? this.level.edges[p.edge].tx : 1, ty = p.mode === MODE.GROUND ? this.level.edges[p.edge].ty : 0;
          P.burst(n, (i) => {
            const side = i % 2 ? 1 : -1, sp = 80 + Math.random() * 380 * (0.3 + k);
            return { x: ev.x, y: feetY(ev.y), vx: tx * sp * side + p.vx * 0.2, vy: ty * sp * side - Math.random() * 120 * k, life: 0.45, max: 0.45, size: 3 + Math.random() * 4, grow: 18, color: '#8d96a1', drag: 4 };
          });
          if (ev.v > 650) this.cam.addTrauma(Math.min(0.55, (ev.v - 650) / 2200));
          this.cam.kick(Math.min(900, ev.v * 0.55));
          break;
        }
        case 'launch':
          this.setSquash(1 - 0.12 * sq, 1 + 0.18 * sq);
          break;
        case 'slide':
          this.setSquash(1 + 0.3 * sq, 1 - 0.2 * sq);
          P.burst(10, () => ({ x: ev.x, y: feetY(ev.y), vx: -p.vx * 0.3 + (Math.random() - 0.5) * 200, vy: -Math.random() * 200, life: 0.3, max: 0.3, size: 2, color: '#ffd36b', kind: 1, g: 900, drag: 1 }));
          break;
        case 'bump':
          this.cam.addTrauma(Math.min(0.45, ev.v / 2000));
          this.setSquash(1 - 0.25 * sq, 1 + 0.12 * sq);
          P.burst(8, () => ({ x: ev.x + p.facing * R, y: ev.y - 20, vx: -p.facing * Math.random() * 200, vy: (Math.random() - 0.5) * 200, life: 0.3, max: 0.3, size: 3, color: '#c8d0da', kind: 2, vr: 10 }));
          break;
        case 'bonk':
          this.cam.addTrauma(0.15);
          this.setSquash(1 + 0.2 * sq, 1 - 0.2 * sq);
          break;
        case 'death':
          this.cam.addTrauma(0.7);
          this.flash = 1;
          P.burst(36, () => {
            const a = Math.random() * Math.PI * 2, sp = 150 + Math.random() * 600;
            return { x: ev.x, y: ev.y - 20, vx: Math.cos(a) * sp + p.vx * 0.3, vy: Math.sin(a) * sp - 200, life: 0.9, max: 0.9, size: 4 + Math.random() * 5, color: Math.random() < 0.7 ? COL.body : COL.head, kind: 2, g: 1400, drag: 1.5, vr: (Math.random() - 0.5) * 20 };
          });
          break;
        case 'respawn':
          this.scarf.reset(p.x, p.y - 40);
          this.after.length = 0;
          this.setSquash(0.6, 1.5);
          break;
        case 'checkpoint':
          P.burst(18, (i) => {
            const a = (i / 18) * Math.PI * 2;
            return { x: ev.x, y: ev.y - 28, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260, life: 0.5, max: 0.5, size: 3, color: COL.cpDone, drag: 5 };
          });
          break;
        case 'finish':
          this.finishFlash = 1;
          P.burst(60, () => ({ x: ev.x, y: ev.y - 30, vx: (Math.random() - 0.3) * 700, vy: -200 - Math.random() * 700, life: 1.4, max: 1.4, size: 5, color: ['#ff7a3d', '#3fe0d0', '#ffd36b', '#ffffff'][Math.floor(Math.random() * 4)], kind: 2, g: 1200, drag: 1.2, vr: 12 }));
          break;
      }
    }
  }

  private setSquash(sx: number, sy: number) {
    this.sx = sx; this.sy = sy; this.svx = 0; this.svy = 0;
  }

  // ------------------------------------------------------------------------------------------
  draw(w: World, x: number, y: number, dt: number, frozen: boolean, ghost: GhostView | null) {
    const ctx = this.ctx, V = this.view, p = w.p;
    const W = this.W, H = this.H;
    const speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
    const fdt = frozen ? 0 : dt;

    // --- état visuel du personnage
    const k = 520, c = 18;
    this.svx += (-(this.sx - 1) * k - this.svx * c) * dt; this.sx += this.svx * dt;
    this.svy += (-(this.sy - 1) * k - this.svy * c) * dt; this.sy += this.svy * dt;
    let leanT = 0;
    const grounded = p.mode === MODE.GROUND;
    if (grounded) {
      const e = w.level.edges[p.edge];
      leanT = Math.atan2(e.ty, e.tx) * 0.55 + Math.max(-1, Math.min(1, p.gsp / 1800)) * 0.22;
    } else if (p.mode === MODE.AIR) {
      leanT = Math.max(-0.35, Math.min(0.35, p.vx / 2600)) + Math.max(-0.2, Math.min(0.2, p.vy / 4000)) * p.facing;
    }
    this.lean += (leanT - this.lean) * (1 - Math.exp(-dt * 14));
    const moved = Math.sqrt((x - this.lastX) ** 2 + (y - this.lastY) ** 2);
    this.lastX = x; this.lastY = y;
    if (moved < 200) this.phase += moved / 26;

    // --- particules continues
    if (!frozen && grounded && p.mode !== MODE.DEAD) {
      const e = w.level.edges[p.edge];
      if (p.sliding && Math.abs(p.gsp) > 120) {
        const n = Math.min(4, Math.abs(p.gsp) / 350) * this.particles.mult;
        for (let i = 0; i < n; i++) if (Math.random() < n / Math.ceil(n)) {
          this.particles.spawn({ x: x - p.facing * 8, y: y + R, vx: -p.vx * (0.2 + Math.random() * 0.3) + (Math.random() - 0.5) * 80, vy: -e.nx * 0 - 60 - Math.random() * 220, life: 0.25, max: 0.25, size: 1.5, color: Math.random() < 0.5 ? '#ffd36b' : '#ff9d5c', kind: 1, g: 1100, drag: 1 });
        }
      }
      this.dustAcc += moved;
      const stride = p.skid ? 10 : 46;
      if (this.dustAcc > stride && (Math.abs(p.gsp) > 160 || p.skid)) {
        this.dustAcc = 0;
        const n = p.skid ? 2 : 1;
        for (let i = 0; i < n; i++)
          this.particles.spawn({ x: x - p.facing * 6, y: y + R - 2, vx: -p.vx * 0.15 + (Math.random() - 0.5) * 50, vy: -20 - Math.random() * 50, life: 0.4, max: 0.4, size: 2 + Math.random() * 3, grow: 10, color: '#7d8691' });
      }
    }
    this.particles.update(fdt);

    // --- traînée (images rémanentes)
    for (const a of this.after) a.age += fdt;
    while (this.after.length && this.after[0].age > 0.16) this.after.shift();
    if (!frozen && speed > V.trailMin && p.mode !== MODE.DEAD) {
      this.afterAcc += dt;
      if (this.afterAcc > 1 / 60) {
        this.afterAcc = 0;
        this.after.push({ x, y: y + R, lean: this.lean, sx: this.sx, sy: this.sy, crouch: p.crouch, face: p.facing, age: 0 });
      }
    }

    // --- caméra
    this.cam.update(dt, x, y, p.mode === MODE.DEAD ? 0 : p.vx, p.mode === MODE.DEAD ? 0 : p.vy, p.mode === MODE.DEAD ? 0 : speed);
    const s = this.scale * this.cam.zoom;
    const camX = this.cam.x + this.cam.shakeX, camY = this.cam.y + this.cam.shakeY + this.cam.kickY * 0.05;

    // --- fond
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, COL.skyTop); g.addColorStop(1, COL.skyBot);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    this.layer(camX, camY, 0.12, COL.far, 260, 300, 900, 11, 0.62);
    this.layer(camX, camY, 0.35, COL.mid, 190, 150, 520, 23, 0.78);

    // --- monde
    ctx.setTransform(s, 0, 0, s, W / 2, H / 2);
    ctx.rotate(this.cam.shakeRot);
    ctx.translate(-camX, -camY);

    this.grid(camX, camY, s);

    ctx.fillStyle = COL.ground;
    ctx.fill(this.solidPath);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = COL.groundEdge;
    ctx.lineWidth = 2;
    ctx.stroke(this.edgePath);
    ctx.strokeStyle = COL.groundTop;
    ctx.lineWidth = 3;
    ctx.stroke(this.floorPath);
    ctx.fillStyle = COL.hazard;
    ctx.fill(this.hazardPath);

    this.markers(w);

    // fantôme
    if (ghost && ghost.visible) {
      ctx.globalAlpha = 0.28;
      this.figure(ghost.x, ghost.y + R, 0, 1, 1, ghost.crouch, ghost.facing, 0, false, '#cfe8ff', '#cfe8ff', '#cfe8ff', true);
      ctx.globalAlpha = 1;
    }

    // traînée
    for (const a of this.after) {
      ctx.globalAlpha = 0.22 * (1 - a.age / 0.16);
      this.figure(a.x, a.y, a.lean, a.sx, a.sy, a.crouch, a.face, this.phase, grounded, COL.scarf, COL.scarf, COL.scarf, true);
    }
    ctx.globalAlpha = 1;

    // personnage
    if (p.mode !== MODE.DEAD) {
      const neck = this.neckPos(x, y + R, p.crouch, p.facing);
      this.scarf.update(fdt || 0.0001, neck.x, neck.y, p.vx, p.vy);
      this.scarf.draw(ctx, COL.scarf);
      const hit = w.freeze > 0;
      this.figure(x, y + R, this.lean, this.sx, this.sy, p.crouch, p.facing, this.phase, grounded, hit ? '#ffffff' : COL.body, hit ? '#ffffff' : COL.limb, COL.head, false, speed, p.vy);
    }
    this.particles.draw(ctx);

    // --- écran : lignes de vitesse, vignette, flash
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const li = Math.max(0, Math.min(1.4, (speed - V.speedLinesMin) / 1400)) * V.speedLines;
    this.lines.draw(ctx, W, H, p.vx, p.vy, p.mode === MODE.DEAD ? 0 : li, fdt);
    const vig = Math.max(0, Math.min(0.55, (speed - 900) / 3000));
    if (vig > 0.01) {
      const rg = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
      rg.addColorStop(0, 'rgba(0,0,0,0)'); rg.addColorStop(1, `rgba(0,0,0,${vig})`);
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,77,94,${this.flash * 0.35})`;
      ctx.fillRect(0, 0, W, H);
      this.flash = Math.max(0, this.flash - dt * 3);
    }
    if (this.finishFlash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${this.finishFlash * 0.4})`;
      ctx.fillRect(0, 0, W, H);
      this.finishFlash = Math.max(0, this.finishFlash - dt * 2);
    }
  }

  private layer(camX: number, camY: number, f: number, color: string, spacing: number, hmin: number, hmax: number, seed: number, base: number) {
    const ctx = this.ctx, W = this.W, H = this.H;
    const s = this.scale * (0.55 + 0.45 * f) * (0.75 + 0.25 * this.cam.zoom);
    const left = camX * f - W / 2 / s, right = camX * f + W / 2 / s;
    const i0 = Math.floor(left / spacing) - 2, i1 = Math.floor(right / spacing) + 1;
    const yb = H * base - camY * f * 0.18 * s;
    ctx.fillStyle = color;
    for (let i = i0; i <= i1; i++) {
      const r1 = hash(i * 3 + seed), r2 = hash(i * 7 + seed * 13);
      const w = spacing * (0.45 + 0.5 * r1);
      const h = hmin + (hmax - hmin) * r2;
      const sx = (i * spacing - camX * f) * s + W / 2;
      ctx.fillRect(sx, yb - h * s, w * s, H);
      if (r1 > 0.6) ctx.fillRect(sx + w * s * 0.3, yb - (h + 60) * s, w * s * 0.15, 60 * s); // antennes
    }
  }

  private grid(camX: number, camY: number, s: number) {
    const ctx = this.ctx;
    const halfW = this.W / 2 / s + 200, halfH = this.H / 2 / s + 200;
    const step = 128;
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1 / s;
    ctx.beginPath();
    for (let gx = Math.floor((camX - halfW) / step) * step; gx < camX + halfW; gx += step) { ctx.moveTo(gx, camY - halfH); ctx.lineTo(gx, camY + halfH); }
    for (let gy = Math.floor((camY - halfH) / step) * step; gy < camY + halfH; gy += step) { ctx.moveTo(camX - halfW, gy); ctx.lineTo(camX + halfW, gy); }
    ctx.stroke();
  }

  private markers(w: World) {
    const ctx = this.ctx, L = w.level;
    L.checkpoints.forEach((cp, i) => {
      const done = w.checkpoint >= i;
      ctx.strokeStyle = done ? COL.cpDone : COL.cp;
      ctx.globalAlpha = done ? 0.5 : 0.8;
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(cp.x, cp.sy + R);
      ctx.lineTo(cp.x, cp.sy + R - 180);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fillRect(cp.x, cp.sy + R - 180, 26, 16);
    });
    ctx.globalAlpha = 1;
    // arrivée : damier
    const fx = L.finishX;
    let top = 1700;
    for (const e of L.edges) if (e.ny < -0.5 && fx >= Math.min(e.ax, e.bx) && fx <= Math.max(e.ax, e.bx)) top = Math.min(top, e.ay + ((fx - e.ax) / (e.bx - e.ax)) * (e.by - e.ay));
    const sq = 14;
    for (let j = 0; j < 18; j++) for (let i = 0; i < 2; i++) {
      ctx.fillStyle = (i + j) % 2 ? '#ffffff' : '#1b1f27';
      ctx.fillRect(fx + i * sq - sq, top - (j + 1) * sq, sq, sq);
    }
  }

  private neckPos(fx: number, fy: number, crouch: boolean, face: number) {
    const sx = this.sx, sy = this.sy, a = this.lean;
    const lx = crouch ? -22 * face : 0, ly = crouch ? -20 : -46;
    const cs = Math.cos(a), sn = Math.sin(a);
    const px = lx * sx, py = ly * sy;
    return { x: fx + px * cs - py * sn, y: fy + px * sn + py * cs };
  }

  /** Personnage stylisé, pieds en (fx, fy). */
  private figure(fx: number, fy: number, lean: number, sx: number, sy: number, crouch: boolean, face: number, phase: number,
    grounded: boolean, bodyCol: string, limbCol: string, headCol: string, flat: boolean, speed = 0, vy = 0) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(lean);
    ctx.scale(sx * face, sy);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (crouch) {
      // glissade : corps couché vers l'arrière, jambes devant
      ctx.strokeStyle = limbCol; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(-4, -8); ctx.lineTo(10, -5); ctx.lineTo(22, -3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-4, -8); ctx.lineTo(8, -11); ctx.lineTo(18, -7); ctx.stroke();
      ctx.strokeStyle = bodyCol; ctx.lineWidth = 12;
      ctx.beginPath(); ctx.moveTo(-4, -9); ctx.lineTo(-20, -17); ctx.stroke();
      ctx.strokeStyle = limbCol; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(-16, -16); ctx.lineTo(-26, -6); ctx.stroke(); // bras qui frotte le sol
      ctx.fillStyle = headCol;
      ctx.beginPath(); ctx.arc(-26, -22, 8, 0, Math.PI * 2); ctx.fill();
      if (!flat) { ctx.fillStyle = COL.visor; ctx.fillRect(-24, -25, 8, 4); }
    } else {
      const hipY = -24, shY = -44;
      let a1: number, a2: number, k1 = 0.3, k2 = 0.3;
      if (grounded) {
        const amp = Math.min(1, Math.abs(speed) / 400) * 0.85;
        a1 = Math.sin(phase) * amp; a2 = -a1;
        k1 = 0.2 + Math.max(0, -Math.cos(phase)) * 0.9 * amp; k2 = 0.2 + Math.max(0, Math.cos(phase)) * 0.9 * amp;
      } else if (vy < 0) { a1 = 0.7; a2 = -0.25; k1 = 1.3; k2 = 0.5; }
      else { a1 = 0.35; a2 = -0.45; k1 = 0.6; k2 = 0.2; }
      const leg = (a: number, kb: number) => {
        const kx = Math.sin(a) * 12, ky = hipY + Math.cos(a) * 12;
        const b = a - kb;
        ctx.beginPath(); ctx.moveTo(0, hipY); ctx.lineTo(kx, ky); ctx.lineTo(kx + Math.sin(b) * 12, ky + Math.cos(b) * 12); ctx.stroke();
      };
      ctx.strokeStyle = limbCol; ctx.lineWidth = 6;
      leg(a2, k2);
      // bras arrière
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(2, shY + 2); ctx.lineTo(2 - Math.sin(a1) * 10, shY + 12); ctx.lineTo(6 - Math.sin(a1) * 14, shY + 20); ctx.stroke();
      ctx.strokeStyle = bodyCol; ctx.lineWidth = 13;
      ctx.beginPath(); ctx.moveTo(0, hipY); ctx.lineTo(3, shY); ctx.stroke();
      ctx.strokeStyle = limbCol; ctx.lineWidth = 6;
      leg(a1, k1);
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(4, shY + 2); ctx.lineTo(4 + Math.sin(a1) * 10, shY + 12); ctx.lineTo(10 + Math.sin(a1) * 12, shY + 18); ctx.stroke();
      ctx.fillStyle = headCol;
      ctx.beginPath(); ctx.arc(5, -53, 8, 0, Math.PI * 2); ctx.fill();
      if (!flat) { ctx.fillStyle = COL.visor; ctx.fillRect(7, -56, 7, 4); }
    }
    ctx.restore();
  }
}
