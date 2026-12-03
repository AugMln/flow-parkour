// Tous les réglages physiques de la simulation. Unités : pixels, secondes (px/s, px/s²), images (60 par seconde).
// Échelle : 32 px = 1 m (le personnage debout fait 56 px ≈ 1,75 m).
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
  // --- Sol
  runSpeed: { v: 480, min: 200, max: 1200, step: 10, group: 'Sol', label: 'Vitesse de course (px/s)' },
  runAccel: { v: 1500, min: 200, max: 6000, step: 50, group: 'Sol', label: 'Accélération' },
  turnDecel: { v: 3200, min: 500, max: 9000, step: 100, group: 'Sol', label: 'Freinage en demi-tour' },
  friction: { v: 1800, min: 0, max: 6000, step: 50, group: 'Sol', label: 'Frottement sans appui (≤ course)' },
  overspeedDrag: { v: 60, min: 0, max: 1500, step: 10, group: 'Sol', label: 'Perte au-dessus de la course' },
  runSlopeDown: { v: 0.55, min: 0, max: 2, step: 0.05, group: 'Sol', label: 'Pente en descente (course)' },
  runSlopeUp: { v: 0.5, min: 0, max: 2, step: 0.05, group: 'Sol', label: 'Pente en montée (course)' },
  stickiness: { v: 1.0, min: 0.3, max: 4, step: 0.05, group: 'Sol', label: 'Adhérence aux bosses (1 = physique)' },
  floorNy: { v: 0.55, min: 0.3, max: 0.95, step: 0.01, group: 'Sol', label: 'Sol max : normale y (0,5 = 60°)' },
  stepUp: { v: 8, min: 0, max: 24, step: 1, group: 'Sol', label: 'Marche franchie auto (px)' },

  // --- Glissade
  slideSlopeDown: { v: 1.0, min: 0, max: 3, step: 0.05, group: 'Glissade', label: 'Pente en descente' },
  slideSlopeUp: { v: 0.8, min: 0, max: 3, step: 0.05, group: 'Glissade', label: 'Pente en montée' },
  slideFriction: { v: 90, min: 0, max: 2000, step: 10, group: 'Glissade', label: 'Frottement' },
  slideMinSpeed: { v: 140, min: 0, max: 600, step: 10, group: 'Glissade', label: 'Vitesse min. pour glisser' },
  slideBoost: { v: 60, min: 0, max: 600, step: 10, group: 'Glissade', label: "Coup d'élan au départ" },
  slideBoostMinSpeed: { v: 250, min: 0, max: 1000, step: 10, group: 'Glissade', label: "Vitesse min. pour l'élan" },
  slideBoostCooldown: { v: 40, min: 0, max: 180, step: 1, group: 'Glissade', label: "Recharge de l'élan (images)" },
  crawlSpeed: { v: 140, min: 0, max: 400, step: 10, group: 'Glissade', label: 'Vitesse ramper (coincé)' },

  // --- Saut / air
  gravity: { v: 2600, min: 500, max: 7000, step: 50, group: 'Air', label: 'Gravité' },
  jumpSpeed: { v: 860, min: 300, max: 2000, step: 10, group: 'Air', label: 'Impulsion de saut' },
  jumpNormalMix: { v: 0.5, min: 0, max: 1, step: 0.05, group: 'Air', label: 'Saut ⟂ au sol (0 = vertical)' },
  jumpReleaseGravMult: { v: 3.0, min: 1, max: 8, step: 0.1, group: 'Air', label: 'Gravité si saut relâché' },
  apexThreshold: { v: 120, min: 0, max: 400, step: 5, group: 'Air', label: 'Zone de sommet (px/s)' },
  apexGravMult: { v: 0.55, min: 0.1, max: 1, step: 0.05, group: 'Air', label: 'Gravité au sommet (maintenu)' },
  fallGravMult: { v: 1.5, min: 1, max: 4, step: 0.05, group: 'Air', label: 'Gravité en chute' },
  maxFall: { v: 1300, min: 400, max: 4000, step: 50, group: 'Air', label: 'Chute max' },
  fastFallMult: { v: 1.8, min: 1, max: 4, step: 0.1, group: 'Air', label: 'Chute rapide (bas) ×' },
  fastFallMax: { v: 1900, min: 400, max: 4000, step: 50, group: 'Air', label: 'Chute rapide max' },
  airAccel: { v: 1700, min: 0, max: 6000, step: 50, group: 'Air', label: 'Contrôle en l\'air' },
  airTurnAccel: { v: 2600, min: 0, max: 8000, step: 50, group: 'Air', label: 'Contre-braquage en l\'air' },
  airFriction: { v: 400, min: 0, max: 4000, step: 25, group: 'Air', label: 'Frein en l\'air sans appui' },
  airOverDrag: { v: 20, min: 0, max: 1000, step: 5, group: 'Air', label: 'Perte en l\'air > course' },
  maxSpeed: { v: 3200, min: 1000, max: 8000, step: 100, group: 'Air', label: 'Vitesse max absolue' },

  // --- Assistances
  coyoteFrames: { v: 6, min: 0, max: 20, step: 1, group: 'Assistances', label: 'Coyote time (images)' },
  bufferFrames: { v: 6, min: 0, max: 20, step: 1, group: 'Assistances', label: 'Saut mémorisé (images)' },
  cornerCorrect: { v: 10, min: 0, max: 24, step: 1, group: 'Assistances', label: 'Correction coin tête (px)' },
  ledgeAssist: { v: 14, min: 0, max: 30, step: 1, group: 'Assistances', label: 'Montée auto rebord (px)' },
  hazardLeniency: { v: 4, min: 0, max: 12, step: 1, group: 'Assistances', label: 'Tolérance des pics (px)' },

  // --- Impacts
  hitstopImpact: { v: 1100, min: 300, max: 4000, step: 50, group: 'Impacts', label: "Choc mini pour l'arrêt sur image" },
  hitstopMax: { v: 4, min: 0, max: 10, step: 1, group: 'Impacts', label: 'Arrêt sur image max (images)' },
  deathFrames: { v: 40, min: 5, max: 120, step: 1, group: 'Impacts', label: 'Durée de la mort (images)' },
} satisfies Record<string, ParamDef>;

export type SimParams = { [K in keyof typeof SIM_PARAM_DEFS]: number };

export function defaultSimParams(): SimParams {
  const out = {} as SimParams;
  for (const k of Object.keys(SIM_PARAM_DEFS) as (keyof SimParams)[]) out[k] = SIM_PARAM_DEFS[k].v;
  return out;
}

// Géométrie du personnage (fixe).
export const RADIUS = 14; // rayon des cercles de collision
export const STAND_HEIGHT = 56;
export const CIRCLE_SPACING = (STAND_HEIGHT - 2 * RADIUS) / 2; // 3 cercles debout, 1 accroupi
export const DT = 1 / 60;
