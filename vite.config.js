import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const rootDir = fileURLToPath(new URL('.', import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? (process.env.GITHUB_ACTIONS === 'true' ? '/pdf-to-pgn-fen/' : '/'),
  plugins: [react()],
  server: {
    port: 5174,
    fs: {
      allow: [rootDir, resolve(rootDir, '..')],
    },
  },
  build: {
    target: 'esnext',
    chunkSizeWarningLimit: 6000,
    rollupOptions: {
      input: {
        main: resolve(rootDir, 'index.html'),
        pgnCompiler: resolve(rootDir, 'pgn-compiler.html'),
        importStudies: resolve(rootDir, 'import-studies.html'),
        lichessCallback: resolve(rootDir, 'lichess-callback.html'),
      },
    },
  },
})
