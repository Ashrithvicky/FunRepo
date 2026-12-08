import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dependencies come from the root install; run via the root scripts.
export default defineConfig({
  root: __dirname,
  plugins: [react()],
  build: { outDir: '../../dist-saas', emptyOutDir: true },
  server: {
    port: 5174,
    proxy: { '/api': { target: 'http://localhost:5000', changeOrigin: true } },
  },
});
