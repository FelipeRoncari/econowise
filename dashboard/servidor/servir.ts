/** Entrega os arquivos da pessoa ao dashboard, só no `pnpm dev`: nada vai para o build. */
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { responder } from './arquivos.ts'

/**
 * Só leitura, e só para a própria página: site aberto noutra aba não lê os dados. Quem bloqueia nome de servidor estranho é o Vite
 * (allowedHosts); aqui se recusa pedido que o navegador diz vir de outro site.
 */
export function atender(dados: string, req: Pick<IncomingMessage, 'url' | 'method' | 'headers'>, res: Pick<ServerResponse, 'statusCode' | 'setHeader' | 'end'>) {
  const encerrar = (codigo: number, texto = '') => {
    res.statusCode = codigo
    res.end(texto)
  }
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (req.method !== 'GET' && req.method !== 'HEAD') return encerrar(405)
  if (['cross-site', 'same-site'].includes(String(req.headers['sec-fetch-site']))) return encerrar(403)
  let caminho: string
  try {
    caminho = decodeURIComponent((req.url ?? '/').split('?')[0]).slice(1)
  } catch {
    return encerrar(400)
  }
  const r = responder(dados, caminho)
  // 404 aqui, sem passar adiante: o Vite responderia com o index.html, que seria lido como CSV
  if (!r) return encerrar(404)
  if ('erro' in r) return encerrar(500, r.erro)
  res.setHeader('Content-Type', r.tipo === 'json' ? 'application/json; charset=utf-8' : 'text/csv; charset=utf-8')
  encerrar(200, r.corpo)
}

export const servirDados = (dados: string): Plugin => ({
  name: 'econowise-servir-dados',
  configureServer(server) {
    server.middlewares.use('/dados', (req, res) => atender(dados, req, res))
  },
})
