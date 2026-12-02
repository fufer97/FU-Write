import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fuwriteSrc = path.resolve(__dirname, '../03-产品开发阶段/FuWrite/frontend/src');
const isSingle = process.env.SINGLE_FILE === '1';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    ...(isSingle ? [viteSingleFile()] : []),
  ],
  resolve: {
    alias: {
      '@fuwrite': fuwriteSrc,
      '@tauri-apps/api/core': path.resolve(__dirname, 'src/shims/tauriCore.ts'),
      '@tauri-apps/api/event': path.resolve(__dirname, 'src/shims/tauriEvent.ts'),
      // Force single React instance across website/ and FuWrite/frontend/src
      react: path.resolve(__dirname, 'node_modules/react'),
      'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
      'lucide-react': path.resolve(__dirname, 'node_modules/lucide-react'),
    },
    dedupe: ['react', 'react-dom', 'lucide-react'],
  },
  server: {
    fs: {
      allow: [path.resolve(__dirname, '..')],
    },
  },
  build: {
    outDir: isSingle ? 'dist-single' : 'dist',
    emptyOutDir: true,
    target: 'es2022',
    assetsInlineLimit: isSingle ? 100_000_000 : 4096,
  },
});
