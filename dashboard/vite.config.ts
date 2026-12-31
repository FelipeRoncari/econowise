/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { pastaDosDados } from './servidor/arquivos.ts'
import { servirDados } from './servidor/servir.ts'

export default defineConfig({
  plugins: [react(), tailwindcss(), servirDados(pastaDosDados())],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: { port: 5173, strictPort: false },
  // o primeiro teste de cada arquivo carrega as bibliotecas; em computador ocupado, passa dos 5 s de padrão
  test: { testTimeout: 30_000 },
})
