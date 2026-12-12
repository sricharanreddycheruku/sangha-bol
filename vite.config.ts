import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// React and the seven added language packs change rarely, so they ship as their own cached files
const PACKS = /\/src\/lang\/(bn|mr|ta|kn|od|ml|gu)\.ts$/;

export default defineConfig({
  plugins: [react()],
  // the offline speech worker loads its runtime as a module
  worker: { format: 'es' },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react';
          if (PACKS.test(id)) return 'langs';
        },
      },
    },
  },
  test: { environment: 'node', testTimeout: 30000, exclude: ['**/node_modules/**', '**/dist/**', '.build/**'] },
} as any);
