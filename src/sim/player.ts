// Physique du personnage. Le corps = 3 cercles empilés (debout) ou 1 cercle (accroupi / glissade).
// Au sol, le personnage « marche » le long de la chaîne d'arêtes du polygone (vitesse gsp le long du sol),
// ce qui donne des pentes exactes et un décollage naturel en haut des bosses.
import { CIRCLE_SPACING as SP, DT, RADIUS as R } from './constants';
import { circleContact, findFloorBelow, type Contact, type Edge } from './geometry';
import type { World } from './world';
import { emit } from './world';

export const MODE = { AIR: 0, GROUND: 1, DEAD: 2 } as const;

const C: Contact = { depth: 0, nx: 0, ny: 0, edge: 0, vertex: 0, px: 0, py: 0 };
const C2: Contact = { depth: 0, nx: 0, ny: 0, edge: 0, vertex: 0, px: 0, py: 0 };

const sign = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0);

// ---------------------------------------------------------------------------------------------
// Requêtes sur le corps

/** Contact le plus profond de tout le corps. Retourne l'indice du cercle (0 = bas) ou -1. */
function bodyContact(w: World, x: number, y: number, crouch: boolean, out: Contact, skipFloorNy = 0, minCircle = 0): number {
  const L = w.level;
  const n = crouch ? 1 : 3;
  let best = -1;
  let bestDepth = 0;
  for (let k = minCircle; k < n; k++) {
    if (circleContact(L.edges, L.grid, x, y - k * SP, R, C2, skipFloorNy) && C2.depth > bestDepth) {
      bestDepth = C2.depth;
      best = k;
      out.depth = C2.depth; out.nx = C2.nx; out.ny = C2.ny; out.edge = C2.edge; out.vertex = C2.vertex;
      out.px = C2.px; out.py = C2.py;
    }
  }
  return best;
}

function bodyFree(w: World, x: number, y: number, crouch: boolean, minCircle = 0, tol = 0.25): boolean {
  const k = bodyContact(w, x, y, crouch, C2, 0, minCircle);
  return k < 0 || C2.depth <= tol;
}

/** Peut-on se relever ici ? (cercles 1 et 2 libres) */
function canStand(w: World, x: number, y: number) {
  return bodyFree(w, x, y, false, 1, 0.5);
}

export function checkHazards(w: World): boolean {
  const L = w.level, p = w.p;
  if (L.hazards.length === 0) return false;
  const r = R - w.params.hazardLeniency;
  const n = p.crouch ? 1 : 3;
  for (let k = 0; k < n; k++) if (circleContact(L.hazards, L.hazardGrid, p.x, p.y - k * SP, r, C2)) return true;
  return false;
}

// ---------------------------------------------------------------------------------------------
// Sol

function setGroundPos(w: World) {
  const p = w.p, e = w.level.edges[p.edge];
  p.x = e.ax + e.tx * p.s + e.nx * R;
  p.y = e.ay + e.ty * p.s + e.ny * R;
}

function attach(w: World, edgeIndex: number, s: number) {
  const p = w.p, e = w.level.edges[edgeIndex];
  p.edge = edgeIndex;
  p.s = s < 0 ? 0 : s > e.len ? e.len : s;
}

/** Quitte le sol avec la vitesse tangentielle actuelle. */
function launch(w: World, e: Edge) {
  const p = w.p;
  setGroundPos(w);
  p.vx = e.tx * p.gsp;
  p.vy = e.ty * p.gsp;
  p.mode = MODE.AIR;
  p.sliding = false;
  p.jumpRise = false;
  p.lastNx = e.nx; p.lastNy = e.ny;
  emit(w, 'launch', Math.abs(p.gsp));
}

const T_CONTINUE = 0, T_SWITCHED = 1, T_STOP = 2;

/** Passage d'une arête à la suivante (sens de marche fwd). */
function transition(w: World, e: Edge, ne: Edge, fwd: boolean): number {
  const p = w.p, P = w.params, L = w.level;
  // convexité géométrique (indépendante du sens) : produit vectoriel des tangentes dans l'ordre de la boucle
  const first = fwd ? e : ne, second = fwd ? ne : e;
  const cross = first.tx * second.ty - first.ty * second.tx;
  const vx = fwd ? e.bx : e.ax, vy = fwd ? e.by : e.ay; // sommet franchi
  const dirSign = fwd ? 1 : -1; // les sols ont tx > 0 : avancer dans la boucle = aller à droite

  if (ne.ny < -P.floorNy) {
    if (cross > 1e-9) {
      // bosse : faut-il plus de force centripète que la gravité n'en fournit ?
      const len = Math.min(48, (e.len + ne.len) * 0.5);
      const need = (p.gsp * p.gsp * cross) / len;
      if (need > P.gravity * -ne.ny * P.stickiness) { launch(w, e); return T_STOP; }
    }
    return T_CONTINUE;
  }
  if (cross > 0) {
    // rebord : le sol se dérobe. Raccord avec un autre polygone juste à côté ?
    const hit = findFloorBelow(L, vx + dirSign * 2, vy - P.stepUp, P.stepUp + 6, P.floorNy);
    if (hit && hit.edge !== L.edges.indexOf(e)) { attach(w, hit.edge, hit.s); return T_SWITCHED; }
    launch(w, e);
    return T_STOP;
  }
  // mur montant : petite marche franchissable ?
  if (P.stepUp > 0) {
    const hit = findFloorBelow(L, vx + dirSign * R * 0.75, vy - P.stepUp, P.stepUp, P.floorNy);
    if (hit) { attach(w, hit.edge, hit.s); return T_SWITCHED; }
  }
  return T_STOP; // bloqué : la résolution du corps nous repousse contre le mur
}

/** Avance de dist le long du sol (peut faire décoller). */
function walk(w: World, dist: number) {
  const p = w.p, L = w.level;
  let rem = dist;
  for (let guard = 0; guard < 64 && rem !== 0 && p.mode === MODE.GROUND; guard++) {
    const e = L.edges[p.edge];
    if (rem > 0) {
      const room = e.len - p.s;
      if (rem <= room) { p.s += rem; rem = 0; break; }
      p.s = e.len; rem -= room;
      const r = transition(w, e, L.edges[e.next], true);
      if (r === T_STOP) break;
      if (r === T_CONTINUE) { p.edge = e.next; p.s = 0; }
    } else {
      const room = p.s;
      if (-rem <= room) { p.s += rem; rem = 0; break; }
      p.s = 0; rem += room;
      const r = transition(w, e, L.edges[e.prev], false);
      if (r === T_STOP) break;
      if (r === T_CONTINUE) { p.edge = e.prev; p.s = L.edges[e.prev].len; }
    }
  }
  if (p.mode === MODE.GROUND) setGroundPos(w);
}

/** Murs et plafonds pendant qu'on est au sol : on recule le long du sol. */
function resolveGroundBody(w: World) {
  const p = w.p, P = w.params, L = w.level;
  for (let iter = 0; iter < 4 && p.mode === MODE.GROUND; iter++) {
    const k = bodyContact(w, p.x, p.y, p.crouch, C, P.floorNy);
    if (k < 0 || C.depth < 0.01) return;
    if (!p.crouch && k > 0 && C.ny > 0.3 && bodyFree(w, p.x, p.y, true)) {
      // plafond bas sur la tête : on se baisse automatiquement
      p.crouch = true; p.sliding = true;
      continue;
    }
    const e = L.edges[p.edge];
    const tn = e.tx * C.nx + e.ty * C.ny;
    if (Math.abs(tn) < 0.15) return; // on ne peut pas s'en sortir en glissant le long du sol
    let d = C.depth / tn;
    if (d > 32) d = 32; else if (d < -32) d = -32;
    if (p.gsp * tn < 0) {
      const impact = Math.abs(p.gsp * tn);
      p.gsp = 0;
      if (impact > 250) emit(w, 'bump', impact);
    }
    walk(w, d + sign(d) * 0.01);
  }
}

/** Retourne true si le personnage a sauté (il faut alors le déplacer en l'air dans la même image). */
export function groundStep(w: World, dir: number, slideHeld: boolean): boolean {
  const p = w.p, P = w.params, L = w.level;
  let e = L.edges[p.edge];

  // --- glissade
  if (slideHeld && !p.sliding && Math.abs(p.gsp) >= P.slideMinSpeed) {
    p.sliding = true;
    p.crouch = true;
    if (p.slideCooldown === 0 && Math.abs(p.gsp) >= P.slideBoostMinSpeed && P.slideBoost > 0) {
      p.gsp += sign(p.gsp) * P.slideBoost;
      p.slideCooldown = P.slideBoostCooldown;
    }
    emit(w, 'slide', Math.abs(p.gsp));
  }
  if (p.sliding && (!slideHeld || Math.abs(p.gsp) < P.slideMinSpeed * 0.5)) {
    if (canStand(w, p.x, p.y)) { p.sliding = false; p.crouch = false; }
  }
  if (!p.sliding && p.crouch && canStand(w, p.x, p.y)) p.crouch = false;
  if (p.crouch) p.sliding = true; // coincé sous un plafond : on reste en glissade
  const forced = p.sliding && !slideHeld;

  // --- pente
  const gt = P.gravity * e.ty;
  const downhill = gt * p.gsp > 0 || p.gsp === 0;
  const factor = p.sliding ? (downhill ? P.slideSlopeDown : P.slideSlopeUp) : (downhill ? P.runSlopeDown : P.runSlopeUp);
  if (!p.sliding && dir === 0 && Math.abs(p.gsp) < 20 && Math.abs(e.ty) < 0.5) p.gsp = 0; // adhérence statique
  else p.gsp += gt * factor * DT;

  // --- appui / frottements
  const rs = P.runSpeed;
  p.skid = false;
  if (p.sliding) {
    const sp = Math.abs(p.gsp);
    p.gsp -= sign(p.gsp) * Math.min(sp, P.slideFriction * DT);
    if ((forced || sp < P.crawlSpeed) && dir !== 0 && p.gsp * dir < P.crawlSpeed) {
      p.gsp += dir * P.runAccel * DT; // ramper
      if (p.gsp * dir > P.crawlSpeed) p.gsp = dir * P.crawlSpeed;
    }
  } else if (dir !== 0) {
    const along = p.gsp * dir;
    if (along < 0) {
      p.gsp += dir * P.turnDecel * DT;
      p.skid = along < -150;
    } else if (along < rs) {
      p.gsp += dir * P.runAccel * DT;
      if (p.gsp * dir > rs) p.gsp = dir * rs;
    } else {
      p.gsp -= dir * Math.min(along - rs, P.overspeedDrag * DT);
    }
    p.facing = dir;
  } else {
    const sp = Math.abs(p.gsp);
    if (sp <= rs) p.gsp -= sign(p.gsp) * Math.min(sp, P.friction * DT);
    else p.gsp -= sign(p.gsp) * Math.min(sp - rs, P.overspeedDrag * DT);
  }
  if (p.gsp > P.maxSpeed) p.gsp = P.maxSpeed; else if (p.gsp < -P.maxSpeed) p.gsp = -P.maxSpeed;
  if (p.gsp !== 0 && dir === 0) p.facing = sign(p.gsp);

  // --- saut (mémorisé ou immédiat)
  if (p.jumpBuffer > 0) {
    doJump(w, e.nx, e.ny, e.tx * p.gsp, e.ty * p.gsp);
    return true;
  }

  // --- déplacement
  walk(w, p.gsp * DT);
  if (p.mode !== MODE.GROUND) return false;
  resolveGroundBody(w);
  if (p.mode !== MODE.GROUND) return false;
  e = L.edges[p.edge];
  p.vx = e.tx * p.gsp;
  p.vy = e.ty * p.gsp;
  p.coyote = P.coyoteFrames;
  p.lastNx = e.nx; p.lastNy = e.ny;
  return false;
}

function doJump(w: World, nx: number, ny: number, vx0: number, vy0: number) {
  const p = w.p, P = w.params;
  const m = P.jumpNormalMix;
  let jx = nx * m, jy = -(1 - m) + ny * m;
  const l = Math.sqrt(jx * jx + jy * jy);
  jx /= l; jy /= l;
  p.vx = vx0 + jx * P.jumpSpeed;
  p.vy = vy0 + jy * P.jumpSpeed;
  p.mode = MODE.AIR;
  p.jumpRise = true;
  p.jumpBuffer = 0;
  p.coyote = 0;
  p.sliding = false;
  emit(w, 'jump', Math.sqrt(p.vx * p.vx + p.vy * p.vy));
}

// ---------------------------------------------------------------------------------------------
// Air

export function airStep(w: World, dir: number, slideHeld: boolean, jumpHeld: boolean, justJumped: boolean) {
  const p = w.p, P = w.params;

  // coyote time : saut accordé peu après avoir quitté le sol
  if (!justJumped && p.jumpBuffer > 0 && p.coyote > 0 && !p.jumpRise) {
    doJump(w, p.lastNx, p.lastNy, p.vx, Math.min(p.vy, 0));
    justJumped = true;
  }
  if (p.coyote > 0) p.coyote--;

  if (!justJumped) {
    // contrôle horizontal
    const rs = P.runSpeed;
    if (dir !== 0) {
      const along = p.vx * dir;
      if (along < 0) p.vx += dir * P.airTurnAccel * DT;
      else if (along < rs) { p.vx += dir * P.airAccel * DT; if (p.vx * dir > rs) p.vx = dir * rs; }
      else p.vx -= dir * Math.min(along - rs, P.airOverDrag * DT);
      p.facing = dir;
    } else {
      const sp = Math.abs(p.vx);
      if (sp <= rs) p.vx -= sign(p.vx) * Math.min(sp, P.airFriction * DT);
      else p.vx -= sign(p.vx) * Math.min(sp - rs, P.airOverDrag * DT);
    }
  }

  // gravité : plus forte si on relâche le saut, plus douce au sommet, plus forte en chute
  let g = P.gravity, maxFall = P.maxFall;
  const nearApex = p.vy > -P.apexThreshold && p.vy < P.apexThreshold;
  if (p.vy < 0) {
    if (p.jumpRise && !jumpHeld) g *= P.jumpReleaseGravMult;
    else if (jumpHeld && nearApex) g *= P.apexGravMult;
  } else {
    g *= P.fallGravMult;
    if (jumpHeld && nearApex) g = P.gravity * P.apexGravMult;
  }
  if (slideHeld && p.vy > -200) { g *= P.fastFallMult; maxFall = P.fastFallMax; }
  if (p.vy < maxFall) { p.vy += g * DT; if (p.vy > maxFall) p.vy = maxFall; }
  else p.vy -= Math.min(p.vy - maxFall, 4000 * DT);
  if (p.vy >= 0) p.jumpRise = false;

  const sp = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
  if (sp > P.maxSpeed) { p.vx *= P.maxSpeed / sp; p.vy *= P.maxSpeed / sp; }

  // hitbox : accroupi en l'air si on tient bas
  if (slideHeld) p.crouch = true;
  else if (p.crouch && canStand(w, p.x, p.y)) p.crouch = false;

  moveAir(w);
}

function moveAir(w: World) {
  const p = w.p;
  const sp = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
  let n = Math.ceil((sp * DT) / (R * 0.5));
  if (n < 1) n = 1; else if (n > 24) n = 24;
  for (let i = 0; i < n; i++) {
    p.x += (p.vx * DT) / n;
    p.y += (p.vy * DT) / n;
    if (resolveAir(w)) {
      // saut mémorisé : il part dès l'atterrissage, sans arrêt sur image (récompense le timing)
      if (p.jumpBuffer > 0) {
        const e = w.level.edges[p.edge];
        w.freeze = 0;
        doJump(w, e.nx, e.ny, e.tx * p.gsp, e.ty * p.gsp);
        return;
      }
      // atterri : le reste du déplacement de cette image se fait le long du sol
      const frac = (n - i - 1) / n;
      if (frac > 0) walk(w, p.gsp * DT * frac);
      if (p.mode === MODE.GROUND) {
        resolveGroundBody(w);
        if (p.mode === MODE.GROUND) {
          const e = w.level.edges[p.edge];
          p.vx = e.tx * p.gsp; p.vy = e.ty * p.gsp;
          p.coyote = w.params.coyoteFrames;
          p.lastNx = e.nx; p.lastNy = e.ny;
        }
      }
      return;
    }
  }
}

/** Résout les contacts du corps en l'air. Retourne true si on a atterri. */
function resolveAir(w: World): boolean {
  const p = w.p, P = w.params;
  for (let iter = 0; iter < 5; iter++) {
    const k = bodyContact(w, p.x, p.y, p.crouch, C);
    if (k < 0) return false;

    // correction de coin : la tête frôle un rebord en montant → on décale de quelques px
    if (k > 0 && C.ny > 0.3 && p.vy < 0 && P.cornerCorrect > 0) {
      const pref = C.nx >= 0 ? 1 : -1;
      let fixed = false;
      for (let d = 1; d <= P.cornerCorrect && !fixed; d++) {
        for (let sgn = 0; sgn < 2 && !fixed; sgn++) {
          const dx = (sgn === 0 ? pref : -pref) * d;
          if (bodyFree(w, p.x + dx, p.y, p.crouch, 0, 0.01)) { p.x += dx; fixed = true; }
        }
      }
      if (fixed) { emit(w, 'corner'); continue; }
    }

    // montée auto : seuls les pieds butent contre un rebord → on monte dessus
    if (k === 0 && C.ny > -P.floorNy && C.ny < 0.3 && p.vx * C.nx < 0 && p.vy > -300 && P.ledgeAssist > 0) {
      let lifted = false;
      for (let d = 2; d <= P.ledgeAssist; d += 2) {
        if (bodyFree(w, p.x, p.y - d, p.crouch, 0, 0.01)) { p.y -= d; lifted = true; break; }
      }
      if (lifted) { if (p.vy > 0) p.vy = 0; continue; }
    }

    p.x += C.nx * C.depth;
    p.y += C.ny * C.depth;
    const vn = p.vx * C.nx + p.vy * C.ny;

    if (k === 0 && C.ny < -P.floorNy && vn <= 1) {
      const ei = pickFloorEdge(w, C);
      if (ei >= 0) { land(w, ei, C.px, C.py); return true; }
    }
    if (vn < 0) {
      p.vx -= C.nx * vn;
      p.vy -= C.ny * vn;
      if (C.ny > 0.3) { p.jumpRise = false; if (-vn > 200) emit(w, 'bonk', -vn); }
      else if (-vn > 300) emit(w, 'bump', -vn);
    }
  }
  return false;
}

function pickFloorEdge(w: World, c: Contact): number {
  const L = w.level, P = w.params;
  const e = L.edges[c.edge];
  if (c.vertex === 0) return e.ny < -P.floorNy ? c.edge : -1;
  const other = c.vertex === 1 ? e.prev : e.next;
  let best = -1, bestDot = -2;
  for (const ei of [c.edge, other]) {
    const ee = L.edges[ei];
    if (ee.ny >= -P.floorNy) continue;
    const d = ee.nx * c.nx + ee.ny * c.ny;
    if (d > bestDot) { bestDot = d; best = ei; }
  }
  return best;
}

function land(w: World, ei: number, cx: number, cy: number) {
  const p = w.p, P = w.params, e = w.level.edges[ei];
  const impact = -(p.vx * e.nx + p.vy * e.ny);
  p.gsp = p.vx * e.tx + p.vy * e.ty; // conversion : la vitesse est projetée sur la pente d'arrivée
  attach(w, ei, (cx - e.ax) * e.tx + (cy - e.ay) * e.ty);
  p.mode = MODE.GROUND;
  p.jumpRise = false;
  setGroundPos(w);
  emit(w, 'land', impact > 0 ? impact : 0);
  if (P.hitstopMax > 0 && impact > P.hitstopImpact) {
    const f = Math.floor((impact - P.hitstopImpact) / 300) + 2;
    w.freeze = f > P.hitstopMax ? P.hitstopMax : f;
  }
}
