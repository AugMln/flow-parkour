// Réglages de présentation (caméra, effets, son, tactile). Ils n'influencent pas la simulation :
// on peut les changer sans casser les replays.
import type { ParamDef } from '../sim/constants';

export const VIEW_PARAM_DEFS = {
  // Caméra
  viewHeight: { v: 760, min: 400, max: 1600, step: 10, group: 'Caméra', label: 'Hauteur de vue (px monde)' },
  lookAhead: { v: 0.38, min: 0, max: 1.2, step: 0.01, group: 'Caméra', label: 'Anticipation (s de vitesse)' },
  lookMax: { v: 520, min: 0, max: 1200, step: 10, group: 'Caméra', label: 'Anticipation max (px)' },
  lookY: { v: 0.14, min: 0, max: 0.6, step: 0.01, group: 'Caméra', label: 'Anticipation verticale' },
  yOffset: { v: -70, min: -300, max: 200, step: 5, group: 'Caméra', label: 'Décalage vertical' },
  smoothX: { v: 0.1, min: 0.01, max: 0.6, step: 0.01, group: 'Caméra', label: 'Lissage X (s)' },
  smoothY: { v: 0.2, min: 0.01, max: 0.8, step: 0.01, group: 'Caméra', label: 'Lissage Y (s)' },
  zoomOut: { v: 0.38, min: 0, max: 0.7, step: 0.01, group: 'Caméra', label: 'Dézoom à pleine vitesse' },
  zoomSpeedMin: { v: 520, min: 0, max: 2000, step: 10, group: 'Caméra', label: 'Dézoom : début (px/s)' },
  zoomSpeedMax: { v: 2000, min: 500, max: 4000, step: 50, group: 'Caméra', label: 'Dézoom : maximum (px/s)' },
  zoomSmooth: { v: 0.7, min: 0.05, max: 3, step: 0.05, group: 'Caméra', label: 'Lissage du zoom (s)' },

  // Effets
  shake: { v: 1, min: 0, max: 3, step: 0.05, group: 'Effets', label: "Tremblement d'écran ×" },
  landKick: { v: 1, min: 0, max: 3, step: 0.05, group: 'Effets', label: 'Recul caméra à l\'atterrissage ×' },
  squash: { v: 1, min: 0, max: 2.5, step: 0.05, group: 'Effets', label: 'Squash & stretch ×' },
  particles: { v: 1, min: 0, max: 3, step: 0.05, group: 'Effets', label: 'Particules ×' },
  speedLines: { v: 1, min: 0, max: 3, step: 0.05, group: 'Effets', label: 'Lignes de vitesse ×' },
  speedLinesMin: { v: 820, min: 200, max: 3000, step: 10, group: 'Effets', label: 'Lignes : vitesse mini' },
  trailMin: { v: 700, min: 0, max: 3000, step: 10, group: 'Effets', label: 'Traînée : vitesse mini' },
  vibration: { v: 1, min: 0, max: 1, step: 1, group: 'Effets', label: 'Vibration mobile (Android)' },

  // Son
  volume: { v: 0.7, min: 0, max: 1, step: 0.01, group: 'Son', label: 'Volume général' },
  wind: { v: 0.6, min: 0, max: 1.5, step: 0.01, group: 'Son', label: 'Souffle de vitesse' },
  speedTone: { v: 0.25, min: 0, max: 1.5, step: 0.01, group: 'Son', label: 'Ton qui monte avec la vitesse' },
  sfx: { v: 0.8, min: 0, max: 1.5, step: 0.01, group: 'Son', label: 'Bruitages' },

  // Tactile
  touchDelay: { v: 70, min: 0, max: 200, step: 5, group: 'Tactile', label: 'Délai de décision du geste (ms)' },
  swipeDist: { v: 26, min: 8, max: 80, step: 1, group: 'Tactile', label: 'Distance de glissement (px)' },
} satisfies Record<string, ParamDef>;

export type ViewParams = { [K in keyof typeof VIEW_PARAM_DEFS]: number };

export function defaultViewParams(): ViewParams {
  const out = {} as ViewParams;
  for (const k of Object.keys(VIEW_PARAM_DEFS) as (keyof ViewParams)[]) out[k] = VIEW_PARAM_DEFS[k].v;
  return out;
}

// conversion d'affichage : 32 px = 1 m
export const toKmh = (pxPerS: number) => (pxPerS / 32) * 3.6;
