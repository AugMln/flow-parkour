// Empreinte de l'état (FNV-1a 32 bits sur les octets exacts des nombres) : deux parties identiques
// au bit près donnent la même empreinte. Sert aux tests de déterminisme et à vérifier les replays.
import type { World } from './world';

const buf = new DataView(new ArrayBuffer(8));

export function hashWorld(w: World): string {
  const p = w.p;
  const nums = [
    p.x, p.y, p.vx, p.vy, p.mode, p.edge, p.s, p.gsp, p.sliding ? 1 : 0, p.crouch ? 1 : 0, p.facing,
    p.coyote, p.jumpBuffer, p.jumpRise ? 1 : 0, p.slideCooldown, p.deathTimer,
    w.frame, w.time, w.checkpoint, w.deaths, w.freeze, w.finished ? 1 : 0,
  ];
  let h = 0x811c9dc5;
  for (const n of nums) {
    buf.setFloat64(0, n);
    for (let i = 0; i < 8; i++) {
      h ^= buf.getUint8(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return h.toString(16).padStart(8, '0');
}
