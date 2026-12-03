// Caméra : anticipe la vitesse, dézoome quand on accélère, recul à l'atterrissage, tremblement.
// Tourne en temps réel (pas en pas fixe) : purement visuel.
import type { ViewParams } from './presentation';

function smoothDamp(cur: number, target: number, vel: { v: number }, smoothTime: number, dt: number) {
  // ressort critique (pas d'oscillation)
  const omega = 2 / Math.max(0.0001, smoothTime);
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = cur - target;
  const temp = (vel.v + omega * change) * dt;
  vel.v = (vel.v - omega * temp) * exp;
  return target + (change + temp) * exp;
}

export class Camera {
  x = 0; y = 0; zoom = 1;
  private vx = { v: 0 }; private vy = { v: 0 };
  private lookX = 0; private lookY = 0;
  trauma = 0;
  kickY = 0; private kickV = 0;
  shakeX = 0; shakeY = 0; shakeRot = 0;
  private t = 0;

  constructor(private view: ViewParams) {}

  snap(x: number, y: number) {
    this.x = x; this.y = y + this.view.yOffset; this.vx.v = 0; this.vy.v = 0; this.lookX = 0; this.lookY = 0;
  }

  addTrauma(a: number) { this.trauma = Math.min(1, this.trauma + a * this.view.shake); }
  kick(v: number) { this.kickV += v * this.view.landKick; }

  update(dt: number, px: number, py: number, vx: number, vy: number, speed: number) {
    const V = this.view;
    this.t += dt;
    // anticipation lissée séparément (évite les à-coups quand la vitesse change brutalement)
    const lxT = Math.max(-V.lookMax, Math.min(V.lookMax, vx * V.lookAhead));
    const lyT = Math.max(-220, Math.min(260, vy * V.lookY));
    const k = 1 - Math.exp(-dt / 0.35);
    this.lookX += (lxT - this.lookX) * k;
    this.lookY += (lyT - this.lookY) * k;
    this.x = smoothDamp(this.x, px + this.lookX, this.vx, V.smoothX, dt);
    this.y = smoothDamp(this.y, py + V.yOffset + this.lookY, this.vy, V.smoothY, dt);

    const f = Math.max(0, Math.min(1, (speed - V.zoomSpeedMin) / Math.max(1, V.zoomSpeedMax - V.zoomSpeedMin)));
    const ease = f * f * (3 - 2 * f);
    const zT = 1 - V.zoomOut * ease;
    this.zoom += (zT - this.zoom) * (1 - Math.exp(-dt / Math.max(0.01, V.zoomSmooth)));

    // ressort de recul vertical
    this.kickV += (-this.kickY * 260 - this.kickV * 22) * dt;
    this.kickY += this.kickV * dt;

    // tremblement : trauma² × bruit lisse
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    const s = this.trauma * this.trauma;
    const n = (a: number, b: number) => Math.sin(this.t * a) * 0.6 + Math.sin(this.t * b + 1.7) * 0.4;
    this.shakeX = s * 16 * n(53, 91);
    this.shakeY = s * 16 * n(61, 79);
    this.shakeRot = s * 0.03 * n(37, 47);
  }
}
