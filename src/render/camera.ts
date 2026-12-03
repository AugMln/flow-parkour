// Caméra : suit le personnage à l'intérieur de la salle courante (jamais au-delà de ses bords),
// légère anticipation, recul et tremblement. Tourne en temps réel : purement visuel.
import type { Room } from '../sim/level';
import type { ViewParams } from './presentation';

export class Camera {
  x = 0; y = 0;
  trauma = 0;
  shakeX = 0; shakeY = 0;
  private look = 0;
  private t = 0;

  constructor(private view: ViewParams) {}

  private target(room: Room, px: number, py: number, vw: number, vh: number) {
    const clamp = (v: number, a: number, size: number, view: number) =>
      size <= view ? a + size / 2 : Math.max(a + view / 2, Math.min(a + size - view / 2, v));
    return { x: clamp(px + this.look, room.x, room.w, vw), y: clamp(py, room.y, room.h, vh) };
  }

  snap(room: Room, px: number, py: number, vw: number, vh: number) {
    this.look = 0;
    const t = this.target(room, px, py, vw, vh);
    this.x = t.x; this.y = t.y;
  }

  addTrauma(a: number) { this.trauma = Math.min(1, this.trauma + a * this.view.shake); }

  update(dt: number, room: Room, px: number, py: number, vx: number, vw: number, vh: number) {
    this.t += dt;
    this.look += (vx * this.view.lookAhead - this.look) * (1 - Math.exp(-dt / 0.3));
    const t = this.target(room, px, py, vw, vh);
    const k = 1 - Math.exp(-dt / Math.max(0.005, this.view.camSmooth));
    this.x += (t.x - this.x) * k;
    this.y += (t.y - this.y) * k;
    this.trauma = Math.max(0, this.trauma - dt * 2.2);
    const s = this.trauma * this.trauma;
    const n = (a: number, b: number) => Math.sin(this.t * a) * 0.6 + Math.sin(this.t * b + 1.7) * 0.4;
    this.shakeX = s * 4 * n(53, 91);
    this.shakeY = s * 4 * n(61, 79);
  }
}
