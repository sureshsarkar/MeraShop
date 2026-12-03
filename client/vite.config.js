import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // In development the browser talks to Vite, which forwards /api and /uploads to the Express server (same origin: no CORS).
  const target = env.VITE_PROXY_TARGET || 'http://localhost:5000';
  return {
    plugins: [react()],
    server: { port: 5173, proxy: { '/api': target, '/uploads': target } },
    build: {
      chunkSizeWarningLimit: 700,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return 'react-vendor';
            if (/node_modules\/(recharts|d3-|victory-vendor)/.test(id)) return 'charts-vendor';
            if (/node_modules\/(jspdf|html2canvas|canvg|core-js|fflate)/.test(id)) return 'pdf-vendor';
            if (/node_modules\/(@reduxjs|redux|react-redux|immer|reselect)/.test(id)) return 'state-vendor';
            return undefined;
          },
        },
      },
    },
  };
});
