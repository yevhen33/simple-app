/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

const API_SERVER = `http://localhost:${process.env.PORT ?? 5000}`;

export default defineConfig({
  server: {
    port: 7000,
    proxy: {
      '/api': API_SERVER,
      // Uploaded images are stored as bare file names and served from the site root
      '^/user-[^/]+$': API_SERVER,
      '/socket.io': { target: API_SERVER, ws: true },
      '/peerjs': { target: API_SERVER, ws: true }
    }
  },
  build: { outDir: 'dist' },
  test: {
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts', 'server/**/*.ts'],
      exclude: ['**/*.test.ts', '**/test/**', 'src/main.ts', 'server/index.ts']
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'client',
          environment: 'jsdom',
          include: ['src/**/*.test.ts']
        }
      },
      {
        extends: true,
        test: {
          name: 'server',
          environment: 'node',
          include: ['server/**/*.test.ts'],
          testTimeout: 15_000,
          // The first run downloads a MongoDB binary for mongodb-memory-server
          hookTimeout: 120_000
        }
      }
    ]
  }
});
