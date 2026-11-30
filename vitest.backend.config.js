import { defineConfig } from 'vitest/config';

export default defineConfig({
  envDir: false,
  test: {
    environment: 'node',
    globals: true,
    include: ['src/server/tests/**/*.test.js'],
    setupFiles: ['./src/server/tests/setup.js'],
    testTimeout: 15000,
    hookTimeout: 30000
  }
});
