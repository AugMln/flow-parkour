// Réglages physiques de la simulation (modèle « plateforme de précision »).
// Unités : pixels du monde (1 tuile = 8 px, personnage = 8 × 11 px), secondes, images (60 par seconde).
// Ces valeurs font partie d'un enregistrement (replay / fantôme) : la simulation est déterministe pour
// un même jeu de constantes + mêmes entrées.

export interface ParamDef {
  v: number;
  min: number;
  max: number;
  step: number;
  group: string;
  label: string;
}

export const SIM_PARAM_DEFS = {
  // --- Course
  maxRun: { v: 90, min: 30, max: 250, step: 1, group: 'Course', label: 'Vitesse de course (px/s)' },
  runAccel: { v: 1000, min: 100, max: 4000, step: 10, group: 'Course', label: 'Accélération (≈ instantané)' },
  runReduce: { v: 400, min: 0, max: 2000, step: 10, group: 'Course', label: 'Freinage au-dessus de la course' },
  airMult: { v: 0.65, min: 0.1, max: 1, step: 0.01, group: 'Course', label: 'Contrôle en l\'air (× sol)' },

  // --- Saut
  jumpSpeed: { v: 150, min: 40, max: 300, step: 1, group: 'Saut', label: 'Impulsion de saut' },
  jumpHBoost: { v: 40, min: 0, max: 120, step: 1, group: 'Saut', label: 'Élan horizontal du saut' },
  holdGravity: { v: 500, min: 100, max: 2000, step: 10, group: 'Saut', label: 'Gravité en montée (saut maintenu)' },
  jumpCut: { v: 0.5, min: 0, max: 1, step: 0.01, group: 'Saut', label: 'Vitesse gardée au relâcher (×)' },
  gravity: { v: 900, min: 200, max: 3000, step: 10, group: 'Saut', label: 'Gravité' },
  halfGravThreshold: { v: 40, min: 0, max: 150, step: 1, group: 'Saut', label: 'Sommet adouci (px/s)' },
  maxFall: { v: 160, min: 60, max: 400, step: 1, group: 'Saut', label: 'Chute max' },
  fastMaxFall: { v: 240, min: 60, max: 500, step: 1, group: 'Saut', label: 'Chute rapide max (bas)' },
  fastMaxAccel: { v: 300, min: 0, max: 2000, step: 10, group: 'Saut', label: 'Accél. vers la chute rapide' },

  // --- Glissade / accroupi
  slideMinSpeed: { v: 60, min: 0, max: 200, step: 1, group: 'Glissade', label: 'Vitesse min. de glissade' },
  slideFriction: { v: 30, min: 0, max: 1000, step: 5, group: 'Glissade', label: 'Frottement en glissade' },
  duckFriction: { v: 500, min: 0, max: 3000, step: 10, group: 'Glissade', label: 'Frottement accroupi (lent)' },
  crawlSpeed: { v: 35, min: 0, max: 120, step: 1, group: 'Glissade', label: 'Vitesse en rampant' },
  slideJumpMult: { v: 0.85, min: 0.3, max: 1.2, step: 0.01, group: 'Glissade', label: 'Hauteur du saut glissé (×)' },
  slideJumpBoost: { v: 50, min: 0, max: 200, step: 1, group: 'Glissade', label: 'Élan du saut glissé' },
  slideJumpCap: { v: 200, min: 60, max: 500, step: 5, group: 'Glissade', label: 'Vitesse max. du saut glissé' },

  // --- Murs
  wallSlideMax: { v: 40, min: 0, max: 160, step: 1, group: 'Murs', label: 'Chute max contre un mur (px/s)' },
  wallJumpH: { v: 130, min: 40, max: 300, step: 1, group: 'Murs', label: 'Rebond mural horizontal (px/s)' },
  wallJumpForce: { v: 10, min: 0, max: 30, step: 1, group: 'Murs', label: 'Direction imposée après rebond (images)' },
  wallJumpDist: { v: 3, min: 1, max: 8, step: 1, group: 'Murs', label: 'Distance max. au mur pour rebondir (px)' },

  // --- Dash
  dashSpeed: { v: 240, min: 60, max: 600, step: 5, group: 'Dash', label: 'Vitesse du dash (px/s)' },
  dashFrames: { v: 9, min: 2, max: 30, step: 1, group: 'Dash', label: 'Durée du dash (images)' },
  dashFreeze: { v: 3, min: 0, max: 10, step: 1, group: 'Dash', label: 'Arrêt sur image au départ (images)' },
  endDashSpeed: { v: 160, min: 0, max: 400, step: 5, group: 'Dash', label: 'Vitesse gardée à la fin' },
  endDashUpMult: { v: 0.75, min: 0, max: 1, step: 0.01, group: 'Dash', label: 'Vitesse montante gardée (×)' },
  dashCooldown: { v: 6, min: 0, max: 60, step: 1, group: 'Dash', label: 'Délai avant recharge (images)' },
  dashSlideMult: { v: 1.2, min: 1, max: 2, step: 0.01, group: 'Dash', label: 'Diagonale bas au sol : élan (×)' },
  superJumpH: { v: 260, min: 90, max: 500, step: 5, group: 'Dash', label: 'Super saut : vitesse horizontale' },
  superRefill: { v: 1, min: 0, max: 1, step: 1, group: 'Dash', label: 'Super saut au sol recharge le dash (0/1)' },
  hyperMult: { v: 1.25, min: 1, max: 2, step: 0.01, group: 'Dash', label: 'Hyper saut (accroupi) : élan (×)' },
  hyperHeight: { v: 0.5, min: 0.2, max: 1, step: 0.01, group: 'Dash', label: 'Hyper saut : hauteur (×)' },
  superWallJumpH: { v: 170, min: 60, max: 400, step: 5, group: 'Dash', label: 'Super rebond mural : horizontal' },
  superWallJumpV: { v: 190, min: 100, max: 400, step: 5, group: 'Dash', label: 'Super rebond mural : vertical' },

  // --- Grappin
  grappleRange: { v: 80, min: 24, max: 200, step: 1, group: 'Grappin', label: 'Portée (px)' },
  grappleBehind: { v: 1.6, min: 1, max: 5, step: 0.05, group: 'Grappin', label: 'Visée : pénalité anneau derrière (×)' },
  grappleBelow: { v: 2, min: 1, max: 5, step: 0.05, group: 'Grappin', label: 'Visée : pénalité anneau plus bas (×)' },
  ropeMin: { v: 16, min: 4, max: 80, step: 1, group: 'Grappin', label: 'Corde minimale (px)' },
  reelSpeed: { v: 70, min: 0, max: 300, step: 5, group: 'Grappin', label: 'Enroulement haut / bas (px/s)' },
  swingAccel: { v: 260, min: 0, max: 1500, step: 10, group: 'Grappin', label: 'Élan gauche / droite (px/s²)' },
  swingGravity: { v: 700, min: 100, max: 3000, step: 10, group: 'Grappin', label: 'Gravité au bout de la corde' },
  swingMaxSpeed: { v: 320, min: 60, max: 800, step: 5, group: 'Grappin', label: 'Vitesse max. au balancier' },
  hookJump: { v: 110, min: 0, max: 300, step: 1, group: 'Grappin', label: 'Saut en lâchant : impulsion vers le haut' },
  grappleRefill: { v: 1, min: 0, max: 1, step: 1, group: 'Grappin', label: 'S\'accrocher recharge le dash (0/1)' },

  // --- Assistances
  coyoteFrames: { v: 6, min: 0, max: 20, step: 1, group: 'Assistances', label: 'Coyote time (images)' },
  bufferFrames: { v: 5, min: 0, max: 20, step: 1, group: 'Assistances', label: 'Saut / dash mémorisé (images)' },
  cornerCorrect: { v: 4, min: 0, max: 8, step: 1, group: 'Assistances', label: 'Correction de coin tête (px)' },
  ledgeAssist: { v: 3, min: 0, max: 8, step: 1, group: 'Assistances', label: 'Montée auto de rebord (px)' },

  // --- Mort
  deathFrames: { v: 30, min: 5, max: 120, step: 1, group: 'Mort', label: 'Durée avant réapparition (images)' },
} satisfies Record<string, ParamDef>;

export type SimParams = { [K in keyof typeof SIM_PARAM_DEFS]: number };

export function defaultSimParams(): SimParams {
  const out = {} as SimParams;
  for (const k of Object.keys(SIM_PARAM_DEFS) as (keyof SimParams)[]) out[k] = SIM_PARAM_DEFS[k].v;
  return out;
}

export const TILE = 8;
export const PW = 8; // largeur du personnage
export const PH = 11; // hauteur debout
export const DUCK_H = 6; // hauteur accroupi
export const DT = 1 / 60;
