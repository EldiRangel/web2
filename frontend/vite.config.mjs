import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const root = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(root, '..');
const backend = 'http://127.0.0.1:3000';

export default defineConfig({
    root,
    plugins: [react()],
    base: '/',
    build: {
        outDir: 'dist',
        emptyOutDir: true,
        sourcemap: false
    },
    server: {
        port: 5173,
        strictPort: true,
        fs: {
            allow: [projectRoot]
        },
        proxy: {
            '/api': { target: backend, changeOrigin: false },
            '/mi-cuenta': { target: backend, changeOrigin: false }
        }
    }
});
