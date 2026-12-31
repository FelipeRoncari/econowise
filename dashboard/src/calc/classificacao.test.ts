import { describe, expect, it } from 'vitest'
import type { Regra } from '@/dados/carregar'
import { dados, lanc } from './ficticio.test-util'
import { loja, pendentes } from './pendentes'
import { porRegra } from './regras'

const regra = (r: Partial<Regra>): Regra => ({ contem: 'mercado', valor: '', tipo: 'despesa', categoria: 'Alimentação', subcategoria: 'Supermercado e Açougue', prioridade: '5', criada_em: '', observacao: '', ...r })
const mercado = (descricaoOriginal: string, valor: number, x = {}) => lanc({ data: '2026-12-01', valor, descricao: descricaoOriginal, descricaoOriginal, categoria: 'Alimentação', subcategoria: 'Supermercado e Açougue', ...x })
const contar = (regras: Regra[], ls: ReturnType<typeof lanc>[]) => [...porRegra(dados({ regras, lancamentos: ls })).values()].map((x) => x.length)

describe('lançamentos de cada regra', () => {
  it('compara sem acento e sem maiúscula, e exige todos os textos', () => {
    const ls = [mercado('MERCADO São José 12', -10), mercado('Mercado Azul', -10)]
    expect(contar([regra({ contem: 'sao jose + mercado' })], ls)).toEqual([1])
  })

  it('valor exato, faixa e sentido do dinheiro', () => {
    const ls = [mercado('mercado', -10), mercado('mercado', -19.5), mercado('mercado', 10)]
    expect(contar([regra({ valor: '10.00' })], ls)).toEqual([1])
    expect(contar([regra({ valor: '10.00-19.50' })], ls)).toEqual([2])
  })

  it('vale a de maior prioridade, e o que foi confirmado de outro jeito não conta', () => {
    const geral = regra({ prioridade: '1' })
    const certa = regra({ contem: 'mercado livre', categoria: 'Moradia', subcategoria: 'Móveis e utilidades do lar', prioridade: '9' })
    const ls = [mercado('mercado livre', -1, { categoria: 'Moradia', subcategoria: 'Móveis e utilidades do lar' }), mercado('mercado livre', -1), mercado('mercado azul', -1)]
    expect(contar([geral, certa], ls)).toEqual([1, 1])
  })
})

describe('itens para confirmar', () => {
  it('junta a mesma loja escrita de jeitos diferentes', () => {
    expect(loja('Débito · CASA STARK 01')).toBe(loja('Casa Stark'))
    expect(loja('Fulano - Agência: 1 Conta: 2')).toBe('fulano')
    expect(loja('12 34')).toBe('12 34')
  })

  it('soma por loja e sentido, sugere pelo histórico e começa pelo maior', () => {
    const p = { status: 'para_classificar' as const, categoria: '', subcategoria: '' }
    const d = dados({
      lancamentos: [
        mercado('Padaria Sol 1', -10), mercado('Padaria Sol 2', -10), mercado('Padaria Sol 3', -10, { subcategoria: 'Delivery' }),
        mercado('PADARIA SOL', -7, p), mercado('Padaria Sol', -3, p), mercado('Padaria Sol', 5, p), mercado('Loja Nova', -90, p),
      ],
    })
    const g = pendentes(d)
    expect(g.map((x) => [x.chave, x.linhas.length, x.soma])).toEqual([['-lojanova', 1, -90], ['-padariasol', 2, -10], ['+padariasol', 1, 5]])
    expect(g[1].sugestoes.map((s) => [s.subcategoria, s.vezes])).toEqual([['Supermercado e Açougue', 2], ['Delivery', 1]])
    expect(g[0].sugestoes).toEqual([])
    expect(g[2].sugestoes).toEqual([])
  })

  it('sem pendência, lista vazia', () => expect(pendentes(dados({ lancamentos: [mercado('x', -1)] }))).toEqual([]))
})
