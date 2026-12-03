// Réglages de présentation (caméra, effets, son, tactile). Ils n'influencent pas la simulation :
// on peut les changer sans casser les replays.
import type { ParamDef } from '../sim/constants';

export const VIEW_PARAM_DEFS = {
  // Caméra
  viewHeight: { v: 184, min: 120, max: 320, step: 2, group: 'Caméra', label: 'Hauteur de vue (px monde)' },
  camSmooth: { v: 0.08, min: 0.01, max: 0.5, step: 0.01, group: 'Caméra', label: 'Lissage (s)' },
  lookAhead: { v: 0.15, min: 0, max: 0.6, step: 0.01, group: 'Caméra', label: 'Anticipation (s de vitesse)' },

  // Effets
  shake: { v: 1, min: 0, max: 3, step: 0.05, group: 'Effets', label: "Tremblement d'écran ×" },
  squash: { v: 1, min: 0, max: 2.5, step: 0.05, group: 'Effets', label: 'Squash & stretch ×' },
  particles: { v: 1, min: 0, max: 3, step: 0.05, group: 'Effets', label: 'Particules ×' },
  vibration: { v: 1, min: 0, max: 1, step: 1, group: 'Effets', label: 'Vibration mobile (Android)' },

  // Son
  volume: { v: 0.7, min: 0, max: 1, step: 0.01, group: 'Son', label: 'Volume général' },
  wind: { v: 0.4, min: 0, max: 1.5, step: 0.01, group: 'Son', label: 'Souffle de vitesse' },
  speedTone: { v: 0, min: 0, max: 1.5, step: 0.01, group: 'Son', label: 'Ton qui monte avec la vitesse' },
  sfx: { v: 0.8, min: 0, max: 1.5, step: 0.01, group: 'Son', label: 'Bruitages' },

  // Tactile
  touchScheme: { v: 0, min: 0, max: 1, step: 1, group: 'Tactile', label: 'Schéma : 0 = pad 2 pouces, 1 = course auto' },
  padDeadzone: { v: 14, min: 4, max: 40, step: 1, group: 'Tactile', label: 'Pad : zone morte (px)' },
  padDown: { v: 26, min: 8, max: 60, step: 1, group: 'Tactile', label: 'Pad : seuil vers le bas (px)' },
  touchDelay: { v: 70, min: 0, max: 200, step: 5, group: 'Tactile', label: 'Course auto : délai du geste (ms)' },
  swipeDist: { v: 26, min: 8, max: 80, step: 1, group: 'Tactile', label: 'Course auto : distance de glissement' },
} satisfies Record<string, ParamDef>;

export type ViewParams = { [K in keyof typeof VIEW_PARAM_DEFS]: number };

export function defaultViewParams(): ViewParams {
  const out = {} as ViewParams;
  for (const k of Object.keys(VIEW_PARAM_DEFS) as (keyof ViewParams)[]) out[k] = VIEW_PARAM_DEFS[k].v;
  return out;
}
