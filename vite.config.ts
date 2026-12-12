import { defineConfig } from 'vite';

// Base sensible à la casse : nom exact du dépôt GitHub (Pages sert /FORGE/).
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/FORGE/' : '/',
}));
