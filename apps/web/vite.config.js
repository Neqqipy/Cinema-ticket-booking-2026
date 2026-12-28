import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Đăng nhập thử theo vai trò không bao giờ được bật trên bản Production của Vercel, kể cả khi lỡ đặt biến môi trường.
const productionDefines =
  process.env.VERCEL_ENV === 'production' ? { 'import.meta.env.VITE_ENABLE_DEV_LOGIN': JSON.stringify('false') } : {};

export default defineConfig({
  define: productionDefines,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@cinema/shared-schemas/seat-rules': path.resolve(__dirname, '../../packages/shared-schemas/src/seat-rules.js'),
    },
  },
  // Không pre-bundle @cinema/shared-schemas qua esbuild để tránh tách 2 bản `zod` làm mất `.openapi()`.
  optimizeDeps: {
    exclude: ['@cinema/shared-schemas'],
  },
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET || 'http://localhost:3000',
        changeOrigin: true,
        ws: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) {
            return undefined;
          }
          if (id.includes('/recharts/') || id.includes('/d3-') || id.includes('/victory-vendor/')) {
            return 'vendor-recharts';
          }
          if (id.includes('/react-router/')) {
            return 'vendor-router';
          }
          if (id.includes('/@tanstack/')) {
            return 'vendor-query';
          }
          if (id.includes('/react-dom/') || id.includes('/react/') || id.includes('/scheduler/')) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.{test,spec}.{js,jsx}'],
    coverage: {
      include: ['src/**/*.{js,jsx}'],
      exclude: ['src/test/**', 'src/**/__tests__/**'],
      reporter: ['text-summary', 'html', 'json-summary'],
    },
  },
});
