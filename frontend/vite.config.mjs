// Configuración de Vite para el frontend del portal.
// Define rutas, compilación y servidor de desarrollo.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Rutas del proyecto y del backend.
const root = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(root, '..');
const backend = 'http://127.0.0.1:3000';

// Configuración principal de Vite.
export default defineConfig({
    root,
    plugins: [react()],
    base: '/',
    // Opciones de compilación.
    build: {
        outDir: 'dist',
        emptyOutDir: true,
        sourcemap: false
    },
    // Configura el servidor de desarrollo.
    server: {
        port: 5173,
        strictPort: true,
        fs: {
            allow: [projectRoot]
        },
        // Redirige las peticiones al backend.
        proxy: {
            '/api': { target: backend, changeOrigin: false },
            '/mi-cuenta': { target: backend, changeOrigin: false }
        }
    }
});
