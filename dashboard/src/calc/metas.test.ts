import { describe, expect, it } from 'vitest'
import type { DiaCarteira, Orcamento } from '@/dados/carregar'
import { SUBS, ativo, dados, lanc, meta, sub, todoMes } from './ficticio.test-util'
import { RESERVA_PADRAO, custoEssencial, folga, metas, projetarMeta, reserva, simularMeta } from './metas'

const orc = (o: Partial<Orcamento>): Orcamento => ({ tipo: 'despesa', categoria: '', subcategoria: '', valor_mensal: '', vigencia_inicio: '2026-01-01', ...o })
/** Aporte no dia 5 de cada mês, sem rendimento. */
const guardar = (id: string, valores: number[]): DiaCarteira[] => {
  let saldo = 0
  return valores.map((v, i) => ({ data: `2026-${String(i + 1).padStart(2, '0')}-05`, ativo: id, aporte: v, resgate: 0, saldo: (saldo += v), rendimento: 0, retorno: 0 }))
}
const despesas = [
  ...todoMes('2026-08', '2026-11', { valor: -2_000 }),
  ...todoMes('2026-08', '2026-11', { valor: -900, categoria: 'Alimentação', subcategoria: 'Supermercado e Açougue' }),
  ...todoMes('2026-08', '2026-11', { valor: -300, categoria: 'Alimentação', subcategoria: 'Delivery', segmento: 'Supérfluos' }),
  lanc({ data: '2026-12-10', valor: -5_000 }),
]

describe('custo essencial', () => {
  it('sem orçamento: média dos 3 últimos meses fechados, só do que é essencial', () => {
    expect(custoEssencial(dados({ lancamentos: despesas, ultimaData: '2026-12-16' }))).toEqual({ valor: 2_900, origem: 'media' })
  })

  it('com orçamento: o orçado da subcategoria, e a parte essencial do orçado para a categoria inteira', () => {
    const d = dados({ lancamentos: despesas, ultimaData: '2026-12-16', orcamento: [orc({ categoria: 'Moradia', subcategoria: 'Aluguel', valor_mensal: '2100' }), orc({ categoria: 'Alimentação', valor_mensal: '1000' })] })
    const c = custoEssencial(d)
    expect(c.origem).toBe('orcado')
    expect(c.valor).toBeCloseTo(2_100 + 1_000 * (900 / 1_200), 6)
  })

  it('orçado numa categoria sem gasto: divide pelo número de subcategorias', () => {
    const d = dados({ subcategorias: [...SUBS, sub('despesa', 'Saúde', 'Farmácia', { custo_essencial: 'sim' }), sub('despesa', 'Saúde', 'Estética')], lancamentos: despesas, orcamento: [orc({ categoria: 'Saúde', valor_mensal: '200' })] })
    expect(custoEssencial(d).valor).toBeCloseTo(100, 6)
  })
})

describe('reserva', () => {
  const d = dados({ lancamentos: despesas, ultimaData: '2026-12-16', ativos: [ativo({ id: 'r' }), ativo({ id: 'x', finalidade: 'Longo prazo' })], carteira: [...guardar('r', [0, 0, 0, 0, 0, 0, 3_000, 1_000, 600, 600, 600]), ...guardar('x', [500])] })

  it('meses de proteção, meta e quando chega', () => {
    const r = reserva(d, '2026-12-16', RESERVA_PADRAO)
    expect([r.custo, r.alvo, r.saldo, r.aporte]).toEqual([2_900, 17_400, 5_800, 600])
    expect(r.protecao).toBeCloseTo(2, 6)
    expect(r.chegaEm).toBe('2028-08') // 11.600 / 600 = 20 meses
  })

  it('segue o que a pessoa configurou', () => {
    const r = reserva(d, '2026-12-16', { meses: 3, custo: 1_000, ativos: ['r', 'x'] })
    expect([r.custo, r.alvo, r.saldo, r.falta, r.chegaEm]).toEqual([1_000, 3_000, 6_300, 0, '2026-12'])
    expect(reserva(dados({}), '2026-12-16', RESERVA_PADRAO).chegaEm).toBeNull()
  })
})

describe('metas', () => {
  const ref = '2026-11-16'
  const uma = (m: Parameters<typeof meta>[0], extra = {}) => metas(dados({ metas: [meta(m)], ...extra }), ref).todas[0]

  it('precisa por mês, conclusão no ritmo e situação', () => {
    const viagem = uma({ valor_alvo: '18000', valor_atual: '9800', data_alvo: '2027-10-16', aporte_mensal: '750' })
    expect(viagem.precisa).toBeCloseTo(745.45, 1)
    expect([viagem.situacao, viagem.conclusao]).toEqual(['no_ritmo', '2027-10'])
    const casa = uma({ valor_alvo: '40000', valor_atual: '7500', data_alvo: '2030-12-16', aporte_mensal: '500' })
    expect([Math.round(casa.precisa!), casa.situacao, casa.conclusao]).toEqual([663, 'atrasada', '2032-04'])
    const notebook = uma({ valor_alvo: '6500', valor_atual: '4900', data_alvo: '2027-03-16', aporte_mensal: '550' })
    expect([Math.round(notebook.precisa!), notebook.situacao, notebook.conclusao]).toEqual([400, 'adiantada', '2027-02'])
  })

  it('sem prazo, sem aporte, pausada, já alcançada e com prazo vencido', () => {
    expect(uma({ valor_alvo: '1000', aporte_mensal: '100' }).situacao).toBe('sem_prazo')
    expect(uma({ valor_alvo: '1000', data_alvo: '2027-01-01' })).toMatchObject({ situacao: 'atrasada', conclusao: null })
    expect(uma({ valor_alvo: '1000', status: 'pausada', aporte_mensal: '50' })).toMatchObject({ situacao: 'pausada', conclusao: null })
    expect(uma({ valor_alvo: '1000', valor_atual: '1200', data_alvo: '2027-01-01' })).toMatchObject({ situacao: 'alcancada', falta: 0 })
    expect(uma({ valor_alvo: '1000', valor_atual: '400', data_alvo: '2026-05-01' }).precisa).toBe(600)
  })

  it('investimento só desta meta: vale o saldo e o aporte dele; dividido entre duas, vale o cadastro', () => {
    const carteira = guardar('a', [0, 0, 0, 0, 0, 0, 0, 300, 300, 600])
    const ligada = { valor_alvo: '5000', valor_atual: '99', aporte_mensal: '10', data_alvo: '2027-10-01', ativo_vinculado: 'a' }
    expect(uma(ligada, { ativos: [ativo({ id: 'a', finalidade: 'Meta' })], carteira })).toMatchObject({ guardado: 1_200, aporte: 400 })
    const duas = metas(dados({ metas: [meta({ ...ligada, id: '1' }), meta({ ...ligada, id: '2' })], ativos: [ativo({ id: 'a' })], carteira }), ref)
    expect(duas.todas.map((x) => [x.guardado, x.aporte, x.serie])).toEqual([[99, 10, null], [99, 10, null]])
  })

  it('totais só das abertas, e a próxima a concluir', () => {
    const m = metas(
      dados({
        metas: [
          meta({ id: 'a', valor_alvo: '1000', valor_atual: '500', aporte_mensal: '100', data_alvo: '2027-12-01', prioridade: '2' }),
          meta({ id: 'b', valor_alvo: '2000', valor_atual: '1900', aporte_mensal: '50', data_alvo: '2026-12-01', prioridade: '1' }),
          meta({ id: 'c', valor_alvo: '700', valor_atual: '700', status: 'concluida' }),
        ],
      }),
      ref,
    )
    expect([m.guardado, m.alvo, m.aporte, m.noPrazo, m.comPrazo]).toEqual([2_400, 3_000, 150, 1, 2])
    expect(m.abertas.map((x) => x.id)).toEqual(['b', 'a'])
    expect(m.proxima?.id).toBe('b')
    expect(m.realizadas.map((x) => x.id)).toEqual(['c'])
    expect(projetarMeta(m.abertas[1], ref, '2027-02')).toBe(800)
    expect(projetarMeta(m.abertas[1], ref, '2030-02')).toBe(1_000)
  })
})

it('folga: balanço médio menos o que já vai para o futuro', () => {
  const lancamentos = [...todoMes('2026-08', '2026-11', { valor: 5_000 }, '05'), ...despesas, ...todoMes('2026-09', '2026-11', { valor: -400, tipo: 'movimentacao', categoria: 'Futuro · Aportes', subcategoria: 'Aporte em metas e sonhos' })]
  const f = folga(dados({ lancamentos, ultimaData: '2026-12-16' }))
  expect([f.balanco, Math.round(f.futuro), Math.round(f.valor), f.meses]).toEqual([1_800, 400, 1_400, 4])
  // meta que não entrou no orçamento nem tem investimento: o aporte cadastrado ocupa a folga; a pausada, não
  const comMetas = (aporte: string) => folga(dados({ lancamentos, ultimaData: '2026-12-16', metas: [meta({ valor_alvo: '9000', aporte_mensal: aporte }), meta({ id: 'p', valor_alvo: '9000', aporte_mensal: '700', status: 'pausada' })] })).futuro
  expect([comMetas('900'), Math.round(comMetas('250'))]).toEqual([900, 400])
})

describe('simulador de meta nova', () => {
  it('sem rendimento, divide o que falta', () => {
    const r = simularMeta({ valor: 12_000, meses: 10, guardado: 2_000, taxaAno: 0, juros: 'compostos' })
    expect(r.aporte).toBeCloseTo(1_000, 6)
    expect(r.meses).toHaveLength(11)
  })

  it('com juros compostos e simples, os dois chegam ao valor', () => {
    const base = { valor: 20_000, meses: 24, guardado: 1_000, taxaAno: 0.1 }
    for (const juros of ['compostos', 'simples'] as const) {
      const r = simularMeta({ ...base, juros })
      expect(r.total).toBeCloseTo(20_000, 6)
      expect(r.rendimento).toBeGreaterThan(0)
      expect(r.aportado + r.rendimento).toBeCloseTo(20_000, 6)
    }
    expect(simularMeta({ ...base, juros: 'compostos' }).aporte).toBeLessThan(simularMeta({ ...base, juros: 'simples' }).aporte)
  })

  it('quem já tem o bastante não precisa guardar', () => {
    expect(simularMeta({ valor: 1_000, meses: 12, guardado: 1_000, taxaAno: 0.1, juros: 'compostos' }).aporte).toBe(0)
  })
})
