import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { atender } from './servir.ts'

const dados = mkdtempSync(join(tmpdir(), 'econowise-'))
for (const p of ['cadastros', 'brutos']) mkdirSync(join(dados, p))
writeFileSync(join(dados, 'cadastros', 'regras.csv'), 'contem\nx\n')
writeFileSync(join(dados, 'brutos', 'extrato.csv'), 'segredo\n')

function pedir(url: string, method = 'GET', headers: Record<string, string> = {}) {
  const r = { codigo: 200, corpo: '', cabecalhos: {} as Record<string, unknown> }
  atender(dados, { url, method, headers }, {
    set statusCode(v: number) { r.codigo = v },
    get statusCode() { return r.codigo },
    setHeader(k: string, v: unknown) { r.cabecalhos[k] = v; return this as never },
    end(t?: unknown) { r.corpo = String(t ?? ''); return this as never },
  })
  return r
}

describe('entrega dos arquivos', () => {
  it('lê o CSV, sem guardar em cache e sem deixar o navegador adivinhar o tipo', () => {
    const r = pedir('/cadastros/regras.csv?x=1', 'GET', { 'sec-fetch-site': 'same-origin' })
    expect([r.codigo, r.corpo, r.cabecalhos['Cache-Control'], r.cabecalhos['X-Content-Type-Options']]).toEqual([200, 'contem\nx\n', 'no-store', 'nosniff'])
  })
  it('outro site aberto no navegador não lê', () => {
    for (const site of ['cross-site', 'same-site']) expect(pedir('/cadastros/regras.csv', 'GET', { 'sec-fetch-site': site })).toMatchObject({ codigo: 403, corpo: '' })
  })
  it('só leitura', () => {
    for (const m of ['POST', 'PUT', 'DELETE']) expect(pedir('/cadastros/regras.csv', m).codigo).toBe(405)
  })
  it('caminho para fora da pasta, arquivo do banco e endereço malfeito são recusados', () => {
    for (const u of ['/brutos/extrato.csv', '/cadastros/..%2Fbrutos%2Fextrato.csv', '/cadastros/..%5Cbrutos%5Cextrato.csv', '/..%2Fx', '/%2e%2e/x', '/cadastros/regras.csv%00', '/nada'])
      expect(pedir(u), u).toMatchObject({ codigo: 404, corpo: '' })
    expect(pedir('/%E0%A4%A').codigo).toBe(400)
  })
})
