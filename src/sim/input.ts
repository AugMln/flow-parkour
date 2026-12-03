// Une entrée = un entier par image (bits). C'est tout ce qu'il faut enregistrer pour rejouer une partie.
export const BTN = {
  LEFT: 1,
  RIGHT: 2,
  UP: 4,
  DOWN: 8,
  JUMP: 16,
  SLIDE: 32,
  DASH: 64,
  GRAPPLE: 128,
} as const;
