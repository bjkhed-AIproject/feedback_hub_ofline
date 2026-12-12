import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    strictPort: true,
    // Same origin as the built app, where nginx forwards /api.
    proxy: { '/api': process.env.VITE_PROXY_TARGET ?? 'http://localhost:8000' },
  },
  preview: { port: 3000, strictPort: true },
  test: {
    environment: 'jsdom',
    // jsdom applies CORS to mocked responses too, so tests use an API on the page's own origin.
    environmentOptions: { jsdom: { url: 'http://localhost:3000' } },
    env: { VITE_API_URL: 'http://localhost:3000' },
    setupFiles: ['./src/__tests__/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
    testTimeout: 60_000,
    // More parallel files make the UI tests time out on ordinary machines.
    maxWorkers: 2,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/__tests__/**', 'src/types/**', 'src/main.tsx', 'src/**/*.d.ts'],
    },
  },
});
