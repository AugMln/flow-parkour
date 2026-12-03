import { defineConfig } from 'vite';

// base relative : le build fonctionne à la racine d'un domaine comme dans un sous-dossier (GitHub Pages).
export default defineConfig({
  base: './',
  build: { target: 'es2022', sourcemap: true },
  test: { include: ['tests/**/*.test.ts'] },
} as any);
