import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // Kravmatrisen genererar tusentals fall; varje fil får gott om tid.
    testTimeout: 1_800_000,
    hookTimeout: 120_000,
  },
});
