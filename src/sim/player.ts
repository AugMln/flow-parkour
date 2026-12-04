// Physique du personnage, modèle « plateforme de précision » :
// - boîte de collision 8 × 11 px (8 × 6 accroupi) contre une grille de tuiles ;
// - déplacement pixel par pixel avec reste sous-pixel (aucun traversement, positions entières) ;
// - accélération quasi instantanée, saut à hauteur variable par maintien, sommet adouci.
import { DT, DUCK_H, PH, PW } from './constants';
import { solidIn } from './level';
import type { World } from './world';
import { emit } from './world';

export const MODE = { AIR: 0, GROUND: 1, DEAD: 2 } as const;

const approach = (v: number, target: number, amount: number) =>
  v < target ? Math.min(v + amount, target) : Math.max(v - amount, target);
const sign = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0);

export const heightOf = (duck: boolean) => (duck ? DUCK_H : PH);

/** Collision du corps si ses pieds (centre bas) étaient en (x, y). */
export function collideAt(w: World, x: number, y: number, duck: boolean): boolean {
  const h = heightOf(duck);
  return solidIn(w.level, x - PW / 2, y - h, PW, h);
}

export function onGround(w: World): boolean {
  const p = w.p;
  return collideAt(w, p.x, p.y + 1, p.duck);
}

/** Un mur à moins de `wallJumpDist` px du côté `s` (1 = droite, -1 = gauche) ? */
function wallNear(w: World, s: number): boolean {
  const p = w.p;
  for (let d = 1; d <= w.params.wallJumpDist; d++) if (collideAt(w, p.x + s * d, p.y, p.duck)) return true;
  return false;
}

/** Rebond mural si un mur est proche ; renvoie vrai s'il a eu lieu. */
function tryWallJump(w: World, dir: number): boolean {
  const p = w.p, P = w.params;
  const wr = wallNear(w, 1), wl = wallNear(w, -1);
  const wall = wr && wl ? (dir !== 0 ? dir : p.facing) : wr ? 1 : wl ? -1 : 0;
  if (!wall) return false;
  p.jumpBuffer = 0;
  p.vx = -wall * P.wallJumpH;
  p.vy = -P.jumpSpeed;
  p.jumpHold = 1;
  p.forceDir = -wall;
  p.forceTimer = P.wallJumpForce;
  p.facing = -wall;
  p.wallSlide = 0;
  emit(w, 'walljump', -wall);
  return true;
}

const DIAG = 0.70710678118654752; // 1/√2 (constante : pas de fonction transcendante dans la simulation)

export function updatePlayer(w: World, dir: number, vdir: number, down: boolean, jumpHeld: boolean) {
  const p = w.p, P = w.params;
  const grounded = onGround(w);

  if (grounded) p.coyote = P.coyoteFrames;
  else if (p.coyote > 0) p.coyote--;

  // --- dash : recharge au sol, déclenchement (arrêt sur image), dash en cours
  if (p.dashCooldown > 0) p.dashCooldown--;
  // (aussi pendant un dash au sol, une fois le délai passé : c'est ce qui permet super saut + dash)
  if (grounded && p.dashes < 1 && !p.dashPending && p.dashCooldown === 0) {
    p.dashes = 1;
    emit(w, 'refill');
  }
  if (p.dashPending) {
    // fin de l'arrêt sur image : la direction tenue maintenant donne celle du dash
    p.dashPending = 0;
    let dx = dir, dy = vdir;
    if (dx === 0 && dy === 0) dx = p.facing;
    const k = dx !== 0 && dy !== 0 ? DIAG : 1;
    const nvx = dx * P.dashSpeed * k;
    p.vx = dx !== 0 && sign(p.vx) === dx && Math.abs(p.vx) > Math.abs(nvx) ? p.vx : nvx; // on ne perd pas un élan plus fort
    p.vy = dy * P.dashSpeed * k;
    p.dashDX = dx; p.dashDY = dy;
    p.dashTimer = P.dashFrames;
    p.jumpHold = 0; p.forceTimer = 0; p.wallSlide = 0;
    if (dx !== 0) p.facing = dx;
    if (p.duck && dy <= 0 && !collideAt(w, p.x, p.y, false)) p.duck = false;
    emit(w, 'dash', (dx + 1) * 3 + (dy + 1));
  } else if (p.dashBuffer > 0 && p.dashes > 0 && p.dashTimer === 0) {
    p.dashBuffer = 0;
    p.dashes--;
    p.dashPending = 1;
    p.dashCooldown = P.dashCooldown;
    p.wallSlide = 0;
    w.freeze = P.dashFreeze;
    return;
  }
  if (p.dashTimer > 0) { updateDash(w, dir, grounded); return; }

  // après un rebond mural, la direction est imposée quelques images (sinon on se recolle au mur)
  if (p.forceTimer > 0) {
    p.forceTimer--;
    if (!grounded) dir = p.forceDir; else p.forceTimer = 0;
  }

  // --- accroupi / glissade
  if (grounded && down && !p.duck) {
    p.duck = true;
    if (Math.abs(p.vx) >= P.slideMinSpeed) emit(w, 'slide', Math.abs(p.vx));
  } else if (p.duck && (!down || !grounded) && !collideAt(w, p.x, p.y, false)) {
    p.duck = false;
  }

  // --- horizontal
  if (p.duck && grounded) {
    const sp = Math.abs(p.vx);
    if (sp > P.slideMinSpeed) p.vx = approach(p.vx, 0, P.slideFriction * DT); // glissade : garde l'élan
    else if (dir !== 0) p.vx = approach(p.vx, dir * P.crawlSpeed, P.runAccel * DT); // ramper
    else p.vx = approach(p.vx, 0, P.duckFriction * DT);
  } else {
    const mult = grounded ? 1 : P.airMult;
    if (Math.abs(p.vx) > P.maxRun && sign(p.vx) === dir) p.vx = approach(p.vx, P.maxRun * dir, P.runReduce * mult * DT);
    else p.vx = approach(p.vx, P.maxRun * dir, P.runAccel * mult * DT);
  }
  if (dir !== 0 && !(p.duck && grounded && Math.abs(p.vx) > P.slideMinSpeed)) p.facing = dir;

  // --- vertical : saut variable (gravité réduite tant qu'on maintient en montée, vitesse coupée au relâcher)
  if (p.jumpHold) {
    if (p.vy >= 0) p.jumpHold = 0;
    else if (!jumpHeld) { p.jumpHold = 0; p.vy *= P.jumpCut; }
  }
  if (down && p.vy >= P.maxFall) p.maxFallCur = approach(p.maxFallCur, P.fastMaxFall, P.fastMaxAccel * DT);
  else p.maxFallCur = approach(p.maxFallCur, P.maxFall, P.fastMaxAccel * DT);
  // glissade contre un mur : en chute, en poussant vers un mur collé
  const slideDir = !grounded && !p.duck && dir !== 0 && p.vy >= 0 && collideAt(w, p.x + dir, p.y, false) ? dir : 0;
  if (slideDir && !p.wallSlide) emit(w, 'wallslide', slideDir);
  p.wallSlide = slideDir;
  if (!grounded) {
    let g = p.jumpHold ? P.holdGravity : P.gravity;
    if (Math.abs(p.vy) < P.halfGravThreshold && jumpHeld) g *= 0.5; // sommet adouci
    const cap = p.wallSlide ? Math.min(P.wallSlideMax, p.maxFallCur) : p.maxFallCur;
    p.vy = approach(p.vy, cap, g * DT);
  }

  // --- saut (immédiat, mémorisé ou coyote)
  if (p.jumpBuffer > 0 && (grounded || p.coyote > 0)) {
    const slideJump = p.duck && grounded && Math.abs(p.vx) >= P.slideMinSpeed;
    p.jumpBuffer = 0;
    p.coyote = 0;
    if (slideJump) {
      if (Math.abs(p.vx) < P.slideJumpCap) p.vx = sign(p.vx) * Math.min(P.slideJumpCap, Math.abs(p.vx) + P.slideJumpBoost);
      p.vy = -P.jumpSpeed * P.slideJumpMult;
    } else {
      p.vx += P.jumpHBoost * dir;
      p.vy = -P.jumpSpeed;
    }
    p.jumpHold = 1;
    if (!collideAt(w, p.x, p.y, false)) p.duck = false;
    emit(w, slideJump ? 'slidejump' : 'jump', Math.abs(p.vx));
  } else if (p.jumpBuffer > 0) {
    // rebond mural : mur proche d'un côté → on part de l'autre (entre deux murs, on quitte celui qu'on pousse)
    tryWallJump(w, dir);
  }

  // --- déplacement
  moveX(w, p.vx * DT);
  moveY(w, p.vy * DT);
}

/** Dash en cours : vitesse fixe, pas de gravité ; un saut pendant le dash donne les sauts « techniques ». */
function updateDash(w: World, dir: number, grounded: boolean) {
  const p = w.p, P = w.params;
  // diagonale vers le bas qui touche le sol : on glisse accroupi en gardant (et gonflant) l'élan
  if (p.dashDY > 0 && p.dashDX !== 0 && grounded) {
    p.dashDY = 0; p.vy = 0;
    p.vx *= P.dashSlideMult;
    p.duck = true;
  }
  if (p.jumpBuffer > 0) {
    if ((grounded || p.coyote > 0) && p.dashDX !== 0 && p.dashDY >= 0) {
      // super saut (dash horizontal au sol + saut) ; hyper saut si accroupi : plus long, plus bas
      const hyper = p.duck;
      p.vx = p.dashDX * P.superJumpH * (hyper ? P.hyperMult : 1);
      p.vy = -P.jumpSpeed * (hyper ? P.hyperHeight : 1);
      p.jumpHold = 1;
      p.jumpBuffer = 0; p.coyote = 0; p.dashTimer = 0;
      if (!collideAt(w, p.x, p.y, false)) p.duck = false;
      emit(w, 'superjump', hyper ? 1 : 0);
      // au sol, le super saut rend le dash quel que soit le moment (sinon fenêtre de ~4 images : injouable à la manette)
      if (grounded && P.superRefill && p.dashes < 1) { p.dashes = 1; emit(w, 'refill'); }
    } else if (p.dashDX === 0 && p.dashDY < 0 && (wallNear(w, 1) || wallNear(w, -1))) {
      // super rebond mural (dash vers le haut le long d'un mur + saut)
      const wall = wallNear(w, p.facing) ? p.facing : wallNear(w, 1) ? 1 : -1;
      p.vx = -wall * P.superWallJumpH;
      p.vy = -P.superWallJumpV;
      p.jumpHold = 1;
      p.forceDir = -wall; p.forceTimer = P.wallJumpForce;
      p.facing = -wall;
      p.jumpBuffer = 0; p.dashTimer = 0;
      emit(w, 'superwalljump', -wall);
    } else if (!grounded && tryWallJump(w, dir)) {
      p.dashTimer = 0;
    }
  }
  if (p.dashTimer > 0 && --p.dashTimer === 0) {
    // fin du dash : on garde une partie de la vitesse
    const k = p.dashDX !== 0 && p.dashDY !== 0 ? DIAG : 1;
    if (p.dashDY <= 0) { p.vx = p.dashDX * P.endDashSpeed * k; p.vy = p.dashDY * P.endDashSpeed * k; }
    if (p.vy < 0) p.vy *= P.endDashUpMult;
  }
  moveX(w, p.vx * DT);
  moveY(w, p.vy * DT);
}

function moveX(w: World, amount: number) {
  const p = w.p, P = w.params;
  p.rx += amount;
  let move = Math.round(p.rx);
  if (move === 0) return;
  p.rx -= move;
  const s = sign(move);
  while (move !== 0) {
    if (!collideAt(w, p.x + s, p.y, p.duck)) { p.x += s; move -= s; continue; }
    // montée auto : on bute de peu contre un rebord en l'air → on passe par-dessus
    let hopped = false;
    if (!onGround(w) && p.vy >= -P.halfGravThreshold) {
      for (let d = 1; d <= P.ledgeAssist; d++) {
        if (!collideAt(w, p.x + s, p.y - d, p.duck)) { p.y -= d; p.x += s; move -= s; hopped = true; emit(w, 'corner'); break; }
      }
    }
    if (hopped) continue;
    if (Math.abs(p.vx) > 140) emit(w, 'bump', Math.abs(p.vx));
    p.vx = 0;
    p.rx = 0;
    break;
  }
}

function moveY(w: World, amount: number) {
  const p = w.p, P = w.params;
  p.ry += amount;
  let move = Math.round(p.ry);
  if (move === 0) return;
  p.ry -= move;
  const s = sign(move);
  while (move !== 0) {
    if (!collideAt(w, p.x, p.y + s, p.duck)) { p.y += s; move -= s; continue; }
    if (s < 0) {
      // correction de coin : la tête frôle un rebord → on glisse de quelques px sur le côté
      const pref = p.vx !== 0 ? sign(p.vx) : p.facing;
      let fixed = false;
      for (let d = 1; d <= P.cornerCorrect && !fixed; d++)
        for (const k of [pref, -pref])
          if (!collideAt(w, p.x + k * d, p.y - 1, p.duck)) { p.x += k * d; fixed = true; emit(w, 'corner'); break; }
      if (fixed) continue;
      if (p.vy < -20) emit(w, 'bonk', -p.vy);
      p.vy = 0;
      p.jumpHold = 0;
    } else {
      emit(w, 'land', p.vy);
      p.vy = 0;
    }
    p.ry = 0;
    break;
  }
}
