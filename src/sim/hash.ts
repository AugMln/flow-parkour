// Empreinte de l'état (FNV-1a 32 bits sur les octets exacts des nombres) : deux parties identiques
// au bit près donnent la même empreinte. Sert aux tests de déterminisme et à vérifier les replays.
import type { World } from './world';

const buf = new DataView(new ArrayBuffer(8));

export function hashWorld(w: World): string {
  const p = w.p;
  const nums = [
    p.x, p.y, p.rx, p.ry, p.vx, p.vy, p.mode, p.duck ? 1 : 0, p.facing, p.coyote, p.jumpBuffer,
    p.jumpHold, p.forceDir, p.forceTimer, p.wallSlide, p.dashes, p.dashBuffer, p.dashPending, p.dashTimer, p.dashCooldown, p.dashDX, p.dashDY, p.hook, p.ropeLen, p.hookLock, p.maxFallCur, p.deathTimer,
    w.frame, w.time, w.room, w.freeze, w.deaths, w.finished ? 1 : 0, w.spawn.x, w.spawn.y,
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
