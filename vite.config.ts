import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so the build works under any GitHub Pages sub-path.
  base: './',
  build: {
    rollupOptions: {
      // the data browser is public too, so players can check an answer
      input: { main: 'index.html', db: 'db.html' },
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
