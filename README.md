# Flow — prototype de parkour 2D

Phase 1 : sensations de mouvement d'abord, sur un niveau gris. Construit par couches validées une à une :
1. course, saut, glissade — v0.2, logique « plateforme de précision » (la v0.1 à pentes et inertie a été écartée)
2. murs (glisser contre un mur, rebond mural) — v0.3
3. dash 8 directions, super / hyper sauts, super rebond mural — v0.4
4. grappin (anneaux, visée automatique, balancier) — v0.5

## Lancer en local

```powershell
npm install
npm run dev        # http://localhost:5173 (accessible aussi depuis le téléphone sur le même Wi-Fi)
npm test           # tests de la simulation (Node)
npm run e2e        # tests navigateur headless + captures dans shots/
npm run build      # build statique dans dist/
```

## Architecture

- `src/sim/` : simulation pure à 60 Hz, déterministe (aucun DOM, aucune horloge, pas de `Math.sin`/`random`).
  Mêmes constantes + mêmes entrées = même partie, au bit près (replays, fantômes, validation des scores).
- `src/input/` : clavier, manette, gestes tactiles → un entier de bits par image.
- `src/render/`, `src/audio/` : rendu Canvas 2D et son procédural, purement présentatifs.
- `src/debug/` : panneau de réglage (F1), enregistrement des tentatives.
- `src/levels/` : niveaux en tuiles, découpés en salles.
