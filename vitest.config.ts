import { defineConfig } from 'vitest/config';

// Environnement node : prouve que la simulation tourne sans DOM.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
