/** A tela em cada idioma e moeda. Os formatos são constantes de módulo: cada caso configura e importa de novo, como main.tsx faz. */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'

const dicionario = (i: string) => (i === 'pt-BR' ? { nomes: {}, tela: {} } : JSON.parse(readFileSync(fileURLToPath(new URL(`../../../idiomas/${i}.json`, import.meta.url)), 'utf-8')))

async function tela(idioma: string, moeda: string, arquivos = idioma) {
  vi.resetModules()
  const i = await import('./idioma')
  const { nomes, tela } = dicionario(idioma)
  i.configurar({ idioma, arquivos, moeda, pais: moeda === 'BRL' ? 'BR' : '', nomes, tela })
  return { ...i, ...(await import('./formato')), ...(await import('./periodos')) }
}
const comum = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ')

describe('formato por idioma e moeda', () => {
  it.each([
    ['pt-BR', 'BRL', 'R$ 1.234,50', 'R$ 12,1 mil', '9,6%', '16/11/2026', 'Nov/26'],
    ['pt-PT', 'EUR', '1 234,50 €', '12,1 mil €', '9,6%', '16/11/2026', 'Nov/26'],
    ['en', 'USD', '$1,234.50', '$12.1K', '9.6%', 'Nov 16, 2026', 'Nov ’26'],
    ['en', 'GBP', '£1,234.50', '£12.1K', '9.6%', '16 Nov 2026', 'Nov ’26'],
    ['es', 'EUR', '1.234,50 €', '12,1 mil €', '9,6 %', '16/11/2026', 'Nov/26'],
    ['es', 'MXN', '$1,234.50', '$12.1 mil', '9.6 %', '16/11/2026', 'Nov/26'],
    ['fr', 'EUR', '1 234,50 €', '12,1 k €', '9,6 %', '16/11/2026', 'Nov/26'],
  ])('%s em %s', async (idioma, moeda, valor, compacto, pct, data, mes) => {
    const f = await tela(idioma, moeda)
    expect([f.formatarValor(1234.5), f.formatarCompactoValor(12_100), f.formatarPct(0.096), f.dataLonga('2026-11-16'), f.mesCurto('2026-11')].map(comum)).toEqual([
      valor,
      compacto,
      pct,
      data,
      mes,
    ])
  })

  it('valor negativo tem o sinal antes de tudo', async () => {
    for (const [i, m] of [['pt-BR', 'BRL'], ['en', 'USD'], ['es', 'EUR'], ['fr', 'EUR'], ['pt-PT', 'EUR']]) expect((await tela(i, m)).formatarValor(-5)).toMatch(/^−/)
  })
})

describe('textos e nomes', () => {
  it('singular e plural; em francês, zero é singular', async () => {
    const texto = async (i: string, n: number) => (await tela(i, 'EUR')).tn(n, '{n} lançamento', '{n} lançamentos')
    expect(await texto('en', 0)).not.toBe((await texto('en', 1)).replace('1', '0'))
    expect(await texto('fr', 0)).toBe((await texto('fr', 1)).replace('1', '0'))
    expect(await texto('fr', 2)).not.toBe((await texto('fr', 1)).replace('1', '2'))
  })

  it('frase sem tradução aparece em português, com os campos preenchidos', async () => {
    expect((await tela('en', 'USD')).t('Frase nova de {mes}', { mes: 'maio' })).toBe('Frase nova de maio')
  })

  it('nome do programa é traduzido; o da pessoa, não, e nunca se mistura com ele', async () => {
    const en = await tela('en', 'USD')
    expect([en.nome('Delivery'), en.nome('Food Delivery'), en.nome('Meu clube')]).toEqual(['Food Delivery', 'Food Delivery (2)', 'Meu clube'])
    // arquivos em francês, tela em português: "=Delivery" é um nome da pessoa
    const pt = await tela('pt-BR', 'EUR', 'fr')
    expect([pt.nome('Delivery'), pt.nome('=Delivery')]).toEqual(['Delivery', 'Delivery (2)'])
    expect((await tela('pt-BR', 'BRL')).nome('=x')).toBe('=x')
  })
})
