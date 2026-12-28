import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'
import { pastaDosDados, responder } from './servidor/arquivos.ts'

/** Serve os CSVs da pessoa em /dados/* só no modo dev. Nada vai para o build. */
function servirDados(): Plugin {
  return {
    name: 'econowise-servir-dados',
    configureServer(server) {
      const dados = pastaDosDados()
      server.middlewares.use('/dados', (req, res) => {
        const r = responder(dados, decodeURIComponent((req.url ?? '/').split('?')[0]).slice(1))
        res.setHeader('Cache-Control', 'no-store')
        if (!r || 'erro' in r) {
          // 404 aqui, sem passar adiante: o Vite responderia com o index.html, que seria lido como CSV
          res.statusCode = r ? 500 : 404
          res.end(r?.erro)
          return
        }
        res.setHeader('Content-Type', r.tipo === 'json' ? 'application/json; charset=utf-8' : 'text/csv; charset=utf-8')
        res.end(r.corpo)
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), servirDados()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: { port: 5173, strictPort: false },
})
