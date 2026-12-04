// Rendu Canvas 2D : salles en tuiles grises, personnage stylisé (squash & stretch, écharpe),
// particules, contrôles tactiles. Lit l'état de la simulation, ne le modifie jamais.
import { PAD_DASH, PAD_HOOK, PAD_JUMP, type TouchUi } from '../input/input';
import { DUCK_H, PH, TILE } from '../sim/constants';
import { T, tileAt, type Level } from '../sim/level';
import { MODE, findAnchor } from '../sim/player';
import type { SimEvent, World } from '../sim/world';
import { Camera } from './camera';
import { Particles, Scarf } from './fx';
import type { ViewParams } from './presentation';

const COL = {
  skyTop: '#161a21', skyBot: '#262c36', far: '#1d2229', mid: '#222831',
  tile: '#3d444f', tileTop: '#a7b2bf', tileEdge: '#2c323b', outside: '#0f1216',
  spike: '#ff4d5e',
  body: '#ff7a3d', limb: '#d9572a', head: '#ffe3cf', visor: '#1b1f27', scarf: '#3fe0d0', scarfEmpty: '#5d6f96',
};

const hash = (i: number) => {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

export interface GhostView { x: number; y: number; duck: boolean; facing: number; visible: boolean }

const FIG = 0.2; // le dessin du personnage fait ~60 unités → 12 px

export class Renderer {
  ctx: CanvasRenderingContext2D;
  cam: Camera;
  particles = new Particles();
  scarf = new Scarf(7, 1.6);
  W = 0; H = 0; dpr = 1; scale = 1;
  private level!: Level;
  private sx = 1; private sy = 1; private svx = 0; private svy = 0;
  private phase = 0;
  private dustAcc = 0;
  private flash = 0;
  private finishFlash = 0;
  private respawnT = 0;
  private refillT = 0;
  private trail: { x: number; y: number; duck: boolean; facing: number; life: number }[] = [];
  private trailAcc = 0;

  constructor(public canvas: HTMLCanvasElement, private view: ViewParams) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.cam = new Camera(view);
  }

  setLevel(level: Level) { this.level = level; }

  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(innerWidth * this.dpr), h = Math.round(innerHeight * this.dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.W = w; this.H = h;
    // toute la hauteur de vue est visible ; en portrait on garde au moins 10 tuiles de large
    this.scale = Math.min(h / this.view.viewHeight, w / (TILE * 10));
  }

  get viewW() { return this.W / this.scale; }
  get viewH() { return this.H / this.scale; }

  snapTo(w: World) {
    this.cam.snap(this.level.rooms[w.room], w.p.x, w.p.y - PH / 2, this.viewW, this.viewH);
    this.scarf.reset(w.p.x, w.p.y - 9);
  }

  // ------------------------------------------------------------------------------------------
  onEvents(events: SimEvent[], w: World) {
    const P = this.particles, sq = this.view.squash, p = w.p;
    P.mult = this.view.particles;
    for (const ev of events) {
      switch (ev.type) {
        case 'jump': case 'slidejump':
          this.setSquash(1 - 0.22 * sq, 1 + 0.28 * sq);
          P.burst(5, (i) => ({ x: ev.x + (i - 2) * 1.5, y: ev.y, vx: (i - 2) * 12 - p.vx * 0.1, vy: -Math.random() * 10, life: 0.3, max: 0.3, size: 1 + Math.random(), grow: 2, color: '#8d96a1', drag: 4 }));
          if (ev.type === 'slidejump') P.burst(6, () => ({ x: ev.x, y: ev.y, vx: -p.facing * (20 + Math.random() * 40), vy: -Math.random() * 30, life: 0.25, max: 0.25, size: 0.6, color: '#ffd36b', kind: 1, g: 200, drag: 1 }));
          break;
        case 'land': {
          const k = Math.min(1, ev.v / 240);
          this.setSquash(1 + 0.4 * k * sq, 1 - 0.35 * k * sq);
          P.burst(2 + k * 6, (i) => ({ x: ev.x, y: ev.y, vx: (i % 2 ? 1 : -1) * (10 + Math.random() * 30 * k), vy: -Math.random() * 8, life: 0.35, max: 0.35, size: 1 + Math.random(), grow: 3, color: '#8d96a1', drag: 5 }));
          break;
        }
        case 'walljump': {
          this.setSquash(1 - 0.2 * sq, 1 + 0.25 * sq);
          const wx = ev.x - ev.v * 4;
          P.burst(7, (i) => ({ x: wx, y: ev.y - 4 - i, vx: ev.v * (15 + Math.random() * 35), vy: (Math.random() - 0.6) * 40, life: 0.3, max: 0.3, size: 1 + Math.random(), grow: 2, color: '#8d96a1', drag: 4 }));
          P.burst(4, () => ({ x: wx, y: ev.y - 6, vx: ev.v * (30 + Math.random() * 40), vy: -Math.random() * 40, life: 0.2, max: 0.2, size: 0.6, color: '#ffd36b', kind: 1, g: 200, drag: 1 }));
          break;
        }
        case 'wallslide':
          this.setSquash(1 - 0.12 * sq, 1 + 0.08 * sq);
          break;
        case 'dash': {
          const dx = Math.floor(ev.v / 3) - 1, dy = (ev.v % 3) - 1;
          this.cam.addTrauma(0.12);
          this.setSquash(dx !== 0 && dy === 0 ? 1.3 : 0.8, dx !== 0 && dy === 0 ? 0.8 : 1.25);
          P.burst(10, (i) => {
            const a = (i / 10) * Math.PI * 2, sp = 40 + Math.random() * 30;
            return { x: ev.x, y: ev.y - 6, vx: Math.cos(a) * sp - dx * 30, vy: Math.sin(a) * sp - dy * 30, life: 0.25, max: 0.25, size: 1.2, color: '#e8f6ff', drag: 6 };
          });
          break;
        }
        case 'superjump': case 'superwalljump':
          this.cam.addTrauma(0.25);
          this.setSquash(1.35, 0.75);
          P.burst(14, () => ({ x: ev.x, y: ev.y - 2, vx: -p.vx * (0.2 + Math.random() * 0.4), vy: -Math.random() * 50, life: 0.35, max: 0.35, size: 0.7, color: Math.random() < 0.5 ? '#ffd36b' : '#3fe0d0', kind: 1, g: 200, drag: 1 }));
          break;
        case 'hook': {
          const a = this.level.anchors[ev.v];
          this.setSquash(0.85, 1.15);
          P.burst(8, (i) => {
            const ang = (i / 8) * Math.PI * 2;
            return { x: a.x, y: a.y, vx: Math.cos(ang) * 40, vy: Math.sin(ang) * 40, life: 0.2, max: 0.2, size: 0.7, color: '#ffd36b', kind: 1, drag: 4 };
          });
          break;
        }
        case 'refill':
          this.refillT = 0.2;
          break;
        case 'slide':
          this.setSquash(1 + 0.25 * sq, 1 - 0.15 * sq);
          break;
        case 'bump':
          this.cam.addTrauma(0.15);
          this.setSquash(1 - 0.25 * sq, 1 + 0.1 * sq);
          break;
        case 'bonk':
          this.setSquash(1 + 0.2 * sq, 1 - 0.2 * sq);
          break;
        case 'death':
          this.cam.addTrauma(0.6);
          this.flash = 1;
          P.burst(16, (i) => {
            const a = (i / 16) * Math.PI * 2, sp = 60 + Math.random() * 30;
            return { x: ev.x, y: ev.y - 6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.5, max: 0.5, size: 2, color: i % 2 ? COL.body : COL.head, kind: 2, drag: 3, vr: 6 };
          });
          break;
        case 'respawn':
          this.scarf.reset(p.x, p.y - 9);
          this.respawnT = 0.25;
          this.setSquash(0.6, 1.4);
          break;
        case 'room':
          break;
        case 'finish':
          this.finishFlash = 1;
          P.burst(50, () => ({ x: ev.x, y: ev.y - 8, vx: (Math.random() - 0.5) * 160, vy: -40 - Math.random() * 140, life: 1.3, max: 1.3, size: 1.5, color: ['#ff7a3d', '#3fe0d0', '#ffd36b', '#ffffff'][Math.floor(Math.random() * 4)], kind: 2, g: 220, drag: 1, vr: 12 }));
          break;
      }
    }
  }

  private setSquash(sx: number, sy: number) { this.sx = sx; this.sy = sy; this.svx = 0; this.svy = 0; }

  // ------------------------------------------------------------------------------------------
  draw(w: World, x: number, y: number, dt: number, ghost: GhostView | null, touch: TouchUi | null) {
    const ctx = this.ctx, p = w.p, L = this.level;
    const W = this.W, H = this.H;
    const grounded = p.mode === MODE.GROUND;
    const room = L.rooms[w.room];

    // ressorts du squash & stretch
    const k = 500, c = 40; // ressort sans rebond (amortissement ≈ 0,9)
    this.svx += (-(this.sx - 1) * k - this.svx * c) * dt; this.sx += this.svx * dt;
    this.svy += (-(this.sy - 1) * k - this.svy * c) * dt; this.sy += this.svy * dt;
    if (grounded) this.phase += (Math.abs(p.vx) * dt) / 4.5; // une foulée ≈ 28 px

    // poussière de course et étincelles de glissade
    if (grounded && p.mode !== MODE.DEAD) {
      this.dustAcc += Math.abs(p.vx) * dt;
      const sliding = p.duck && Math.abs(p.vx) > w.params.slideMinSpeed;
      if (sliding) {
        if (Math.random() < 0.7 * this.particles.mult) this.particles.spawn({ x: x - p.facing * 3, y, vx: -p.vx * 0.3 + (Math.random() - 0.5) * 20, vy: -10 - Math.random() * 30, life: 0.2, max: 0.2, size: 0.6, color: Math.random() < 0.5 ? '#ffd36b' : '#ff9d5c', kind: 1, g: 200, drag: 1 });
      } else if (this.dustAcc > 12 && Math.abs(p.vx) > 40) {
        this.dustAcc = 0;
        this.particles.spawn({ x: x - p.facing * 2, y, vx: -p.vx * 0.15, vy: -4 - Math.random() * 6, life: 0.3, max: 0.3, size: 0.8 + Math.random() * 0.6, grow: 2, color: '#7d8691' });
      }
    }
    // poussière qui s'arrache du mur pendant la glissade
    if (p.wallSlide && p.mode !== MODE.DEAD && Math.random() < 0.4 * this.particles.mult)
      this.particles.spawn({ x: x + p.wallSlide * 4, y: y - 9 + Math.random() * 4, vx: -p.wallSlide * (5 + Math.random() * 10), vy: -10 - Math.random() * 10, life: 0.3, max: 0.3, size: 0.6 + Math.random() * 0.5, grow: 2, color: '#8d96a1', drag: 3 });
    this.particles.update(dt);

    // images rémanentes pendant le dash
    this.trailAcc += dt;
    if (p.dashTimer > 0 && p.mode !== MODE.DEAD && this.trailAcc > 0.025) {
      this.trailAcc = 0;
      this.trail.push({ x, y, duck: p.duck, facing: p.facing, life: 0.22 });
    }
    for (const t of this.trail) t.life -= dt;
    this.trail = this.trail.filter((t) => t.life > 0);
    if (this.refillT > 0) this.refillT -= dt;

    // caméra
    const vw = this.viewW, vh = this.viewH;
    this.cam.update(dt, room, x, y - PH / 2, p.mode === MODE.DEAD ? 0 : p.vx, vw, vh);
    const s = this.scale;
    const camX = this.cam.x + this.cam.shakeX, camY = this.cam.y + this.cam.shakeY;

    // fond
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, COL.skyTop); g.addColorStop(1, COL.skyBot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    this.layer(camX, camY, 0.15, COL.far, 46, 40, 150, 11, 0.8);
    this.layer(camX, camY, 0.35, COL.mid, 34, 20, 90, 23, 0.95);

    // monde
    ctx.setTransform(s, 0, 0, s, W / 2 - camX * s, H / 2 - camY * s);
    this.tiles(camX, camY, vw, vh);

    // fantôme
    if (ghost && ghost.visible) {
      ctx.globalAlpha = 0.3;
      this.figure(ghost.x, ghost.y, 1, 1, ghost.duck, ghost.facing, 0, false, '#cfe8ff', '#cfe8ff', '#cfe8ff', true);
      ctx.globalAlpha = 1;
    }

    // anneaux de grappin (repère sur celui qui serait visé)
    const target = p.mode === MODE.AIR && !p.hook ? findAnchor(w) : -1;
    L.anchors.forEach((a, i) => {
      if (Math.abs(a.x - camX) > vw / 2 + 16 || Math.abs(a.y - camY) > vh / 2 + 16) return;
      const hooked = p.hook === i + 1;
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = hooked ? '#ffd36b' : '#c3cad3';
      ctx.beginPath(); ctx.arc(a.x, a.y, 2.5, 0, Math.PI * 2); ctx.stroke();
      if (i === target) {
        ctx.lineWidth = 0.75;
        ctx.strokeStyle = 'rgba(255,211,107,0.8)';
        const r = 5 + Math.sin(performance.now() / 90) * 0.8;
        ctx.beginPath(); ctx.arc(a.x, a.y, r, 0, Math.PI * 2); ctx.stroke();
      }
    });
    // corde
    if (p.hook && p.mode !== MODE.DEAD) {
      const a = L.anchors[p.hook - 1];
      ctx.strokeStyle = '#e8eef5';
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(x, y - (p.duck ? DUCK_H : PH) + 3); ctx.lineTo(a.x, a.y); ctx.stroke();
    }

    // traînée du dash
    for (const t of this.trail) {
      ctx.globalAlpha = (t.life / 0.22) * 0.45;
      this.figure(t.x, t.y, 1, 1, t.duck, t.facing, 0, false, COL.scarf, COL.scarf, COL.scarf, true);
    }
    ctx.globalAlpha = 1;

    // personnage
    if (p.mode !== MODE.DEAD) {
      const h = p.duck ? DUCK_H : PH;
      this.scarf.update(dt, x - p.facing * 1, y - h + 2, p.vx, p.vy);
      // couleur de l'écharpe = dash disponible ou non (éclair blanc à la recharge)
      this.scarf.draw(ctx, this.refillT > 0 ? '#ffffff' : p.dashes > 0 ? COL.scarf : COL.scarfEmpty, 0.35);
      if (this.respawnT > 0) { this.respawnT -= dt; ctx.globalAlpha = 1 - this.respawnT * 3; }
      this.figure(x, y, this.sx, this.sy, p.duck, p.facing, this.phase, grounded, COL.body, COL.limb, COL.head, false, p.vx, p.vy, p.wallSlide !== 0);
      ctx.globalAlpha = 1;
    }
    this.particles.draw(ctx);

    // écran
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,77,94,${this.flash * 0.25})`;
      ctx.fillRect(0, 0, W, H);
      this.flash = Math.max(0, this.flash - dt * 4);
    }
    if (this.finishFlash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${this.finishFlash * 0.4})`;
      ctx.fillRect(0, 0, W, H);
      this.finishFlash = Math.max(0, this.finishFlash - dt * 2);
    }
    if (touch) this.touchOverlay(touch);
  }

  private tiles(camX: number, camY: number, vw: number, vh: number) {
    const ctx = this.ctx, L = this.level;
    const x0 = Math.floor((camX - vw / 2) / TILE) - 1, x1 = Math.floor((camX + vw / 2) / TILE) + 1;
    const y0 = Math.floor((camY - vh / 2) / TILE) - 1, y1 = Math.floor((camY + vh / 2) / TILE) + 1;
    const solid = (i: number, j: number) => tileAt(L, i, j) === T.SOLID;
    // hors du monde : sombre
    ctx.fillStyle = COL.outside;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const ii = i - L.tx0, jj = j - L.ty0;
      if (ii < 0 || jj < 0 || ii >= L.tw || jj >= L.th) ctx.fillRect(i * TILE, j * TILE, TILE, TILE);
    }
    // tuiles pleines en bandes horizontales continues (pas de coutures), qui débordent d'un pixel écran vers le bas
    ctx.fillStyle = COL.tile;
    const px = 1 / this.scale;
    for (let j = y0; j <= y1; j++) {
      let run = -1;
      for (let i = x0; i <= x1 + 1; i++) {
        const sld = i <= x1 && solid(i, j);
        if (sld && run < 0) run = i;
        else if (!sld && run >= 0) { ctx.fillRect(run * TILE, j * TILE, (i - run) * TILE, TILE + px); run = -1; }
      }
    }
    // arêtes : dessus clair, côtés et dessous sombres
    ctx.fillStyle = COL.tileTop;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) if (solid(i, j) && !solid(i, j - 1)) ctx.fillRect(i * TILE, j * TILE, TILE, 1);
    ctx.fillStyle = COL.tileEdge;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      if (!solid(i, j)) continue;
      const top = solid(i, j - 1) ? 0 : 1;
      if (!solid(i - 1, j)) ctx.fillRect(i * TILE, j * TILE + top, 1, TILE - top + px);
      if (!solid(i + 1, j)) ctx.fillRect(i * TILE + TILE - 1, j * TILE + top, 1, TILE - top + px);
      if (!solid(i, j + 1)) ctx.fillRect(i * TILE, j * TILE + TILE - 1, TILE, 1);
    }
    // pics et arrivée
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const t = tileAt(L, i, j);
      if (t === T.SPIKE_UP || t === T.SPIKE_DOWN) {
        ctx.fillStyle = COL.spike;
        ctx.beginPath();
        for (let k = 0; k < 2; k++) {
          const bx = i * TILE + k * 4;
          if (t === T.SPIKE_UP) { const by = j * TILE + TILE; ctx.moveTo(bx, by); ctx.lineTo(bx + 2, by - 4); ctx.lineTo(bx + 4, by); }
          else { const by = j * TILE; ctx.moveTo(bx, by); ctx.lineTo(bx + 2, by + 4); ctx.lineTo(bx + 4, by); }
        }
        ctx.fill();
      } else if (t === T.FINISH) {
        for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
          ctx.fillStyle = (a + b) % 2 ? '#ffffff' : '#1b1f27';
          ctx.fillRect(i * TILE + a * 4, j * TILE + b * 4, 4, 4);
        }
      }
    }
  }

  private layer(camX: number, camY: number, f: number, color: string, spacing: number, hmin: number, hmax: number, seed: number, base: number) {
    const ctx = this.ctx, W = this.W, H = this.H, s = this.scale;
    const left = camX * f - W / 2 / s, right = camX * f + W / 2 / s;
    const i0 = Math.floor(left / spacing) - 2, i1 = Math.floor(right / spacing) + 1;
    const yb = H * base - camY * f * 0.2 * s;
    ctx.fillStyle = color;
    for (let i = i0; i <= i1; i++) {
      const r1 = hash(i * 3 + seed), r2 = hash(i * 7 + seed * 13);
      const w = spacing * (0.45 + 0.5 * r1);
      const h = hmin + (hmax - hmin) * r2;
      const sx = (i * spacing - camX * f) * s + W / 2;
      ctx.fillRect(sx, yb - h * s, w * s, H);
    }
  }

  private touchOverlay(t: TouchUi) {
    const ctx = this.ctx, d = this.dpr;
    if (t.scheme !== 0) return;
    ctx.lineWidth = 2 * d;
    if (t.stick) {
      ctx.strokeStyle = 'rgba(232,238,245,0.35)';
      ctx.beginPath(); ctx.arc(t.stick.x0 * d, t.stick.y0 * d, 42 * d, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(232,238,245,0.35)';
      ctx.beginPath(); ctx.arc(t.stick.x * d, t.stick.y * d, 18 * d, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(232,238,245,0.18)';
      ctx.font = `${13 * d}px system-ui`;
      ctx.textAlign = 'center';
      ctx.fillText('glisser : bouger', this.W * 0.18, this.H - 18 * d);
    }
    const btn = (b: { dx: number; dy: number; r: number }, on: boolean, col: string, label: string) => {
      ctx.fillStyle = on ? col : 'rgba(232,238,245,0.12)';
      ctx.beginPath(); ctx.arc(this.W - b.dx * d, this.H - b.dy * d, b.r * d, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(232,238,245,0.5)';
      ctx.font = `600 ${13 * d}px system-ui`;
      ctx.textAlign = 'center';
      ctx.fillText(label, this.W - b.dx * d, this.H - b.dy * d + 4 * d);
    };
    btn(PAD_JUMP, t.jump, 'rgba(255,122,61,0.35)', 'SAUT');
    btn(PAD_DASH, t.dash, 'rgba(63,224,208,0.35)', 'DASH');
    btn(PAD_HOOK, t.hook, 'rgba(255,211,107,0.35)', 'GRAPPIN');
  }

  /** Personnage stylisé, pieds en (fx, fy). */
  private figure(fx: number, fy: number, sx: number, sy: number, duck: boolean, face: number, phase: number,
    grounded: boolean, bodyCol: string, limbCol: string, headCol: string, flat: boolean, vx = 0, vy = 0, wall = false) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(fx, fy);
    ctx.scale(sx * face * FIG, sy * FIG);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (duck) {
      const sliding = Math.abs(vx) > 60;
      if (sliding) {
        ctx.strokeStyle = limbCol; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(-4, -8); ctx.lineTo(10, -5); ctx.lineTo(20, -3); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-4, -8); ctx.lineTo(8, -11); ctx.lineTo(17, -7); ctx.stroke();
        ctx.strokeStyle = bodyCol; ctx.lineWidth = 14;
        ctx.beginPath(); ctx.moveTo(-4, -10); ctx.lineTo(-17, -19); ctx.stroke();
        ctx.fillStyle = headCol;
        ctx.beginPath(); ctx.arc(-21, -25, 8, 0, Math.PI * 2); ctx.fill();
        if (!flat) { ctx.fillStyle = COL.visor; ctx.fillRect(-19, -28, 7, 4); }
      } else {
        // accroupi
        ctx.strokeStyle = limbCol; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(-3, -12); ctx.lineTo(6, -6); ctx.lineTo(2, 0); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-3, -12); ctx.lineTo(-8, -5); ctx.lineTo(-6, 0); ctx.stroke();
        ctx.strokeStyle = bodyCol; ctx.lineWidth = 14;
        ctx.beginPath(); ctx.moveTo(-3, -12); ctx.lineTo(1, -22); ctx.stroke();
        ctx.fillStyle = headCol;
        ctx.beginPath(); ctx.arc(4, -28, 8, 0, Math.PI * 2); ctx.fill();
        if (!flat) { ctx.fillStyle = COL.visor; ctx.fillRect(6, -31, 7, 4); }
      }
    } else if (wall) {
      // contre un mur (le mur est devant, en +x) : main et pied posés dessus
      const hipY = -24, shY = -42;
      ctx.strokeStyle = limbCol; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(0, hipY); ctx.lineTo(-3, -12); ctx.lineTo(2, 0); ctx.stroke();
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(2, shY + 2); ctx.lineTo(-4, shY + 12); ctx.lineTo(-2, shY + 20); ctx.stroke();
      ctx.strokeStyle = bodyCol; ctx.lineWidth = 15;
      ctx.beginPath(); ctx.moveTo(0, hipY); ctx.lineTo(3, shY); ctx.stroke();
      ctx.strokeStyle = limbCol; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(0, hipY); ctx.lineTo(10, -16); ctx.lineTo(18, -10); ctx.stroke();
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(4, shY + 2); ctx.lineTo(12, shY - 4); ctx.lineTo(19, shY - 9); ctx.stroke();
      ctx.fillStyle = headCol;
      ctx.beginPath(); ctx.arc(3, -50, 9, 0, Math.PI * 2); ctx.fill();
      if (!flat) { ctx.fillStyle = COL.visor; ctx.fillRect(5, -53, 8, 4); }
    } else {
      const hipY = -24, shY = -42;
      let a1: number, a2: number, k1 = 0.3, k2 = 0.3;
      if (grounded) {
        const amp = Math.min(1, Math.abs(vx) / 80) * 0.85;
        a1 = Math.sin(phase) * amp; a2 = -a1;
        k1 = 0.2 + Math.max(0, -Math.cos(phase)) * 0.9 * amp; k2 = 0.2 + Math.max(0, Math.cos(phase)) * 0.9 * amp;
      } else {
        // pose aérienne fondue en continu de la montée (vy < 0) à la chute (vy > 0)
        const t = Math.min(1, Math.max(0, (vy + 80) / 160));
        const mix = (a: number, b: number) => a + (b - a) * t;
        a1 = mix(0.7, 0.35); a2 = mix(-0.25, -0.45); k1 = mix(1.3, 0.6); k2 = mix(0.5, 0.2);
      }
      const leg = (a: number, kb: number) => {
        const kx = Math.sin(a) * 12, ky = hipY + Math.cos(a) * 12;
        const b = a - kb;
        ctx.beginPath(); ctx.moveTo(0, hipY); ctx.lineTo(kx, ky); ctx.lineTo(kx + Math.sin(b) * 12, ky + Math.cos(b) * 12); ctx.stroke();
      };
      ctx.strokeStyle = limbCol; ctx.lineWidth = 7;
      leg(a2, k2);
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(2, shY + 2); ctx.lineTo(2 - Math.sin(a1) * 10, shY + 12); ctx.lineTo(6 - Math.sin(a1) * 14, shY + 20); ctx.stroke();
      ctx.strokeStyle = bodyCol; ctx.lineWidth = 15;
      ctx.beginPath(); ctx.moveTo(0, hipY); ctx.lineTo(2, shY); ctx.stroke();
      ctx.strokeStyle = limbCol; ctx.lineWidth = 7;
      leg(a1, k1);
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(4, shY + 2); ctx.lineTo(4 + Math.sin(a1) * 10, shY + 12); ctx.lineTo(10 + Math.sin(a1) * 12, shY + 18); ctx.stroke();
      ctx.fillStyle = headCol;
      ctx.beginPath(); ctx.arc(4, -50, 9, 0, Math.PI * 2); ctx.fill();
      if (!flat) { ctx.fillStyle = COL.visor; ctx.fillRect(6, -53, 8, 4); }
    }
    ctx.restore();
  }
}
