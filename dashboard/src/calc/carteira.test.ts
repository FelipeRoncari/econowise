import { describe, expect, it } from 'vitest'
import type { DiaCarteira } from '@/dados/carregar'
import { diasEntre, somarDias } from '@/lib/datas'
import { aporteMensal, carteira, inflacaoEntre, rentabilidadeReal } from './carteira'
import { ativo, dados, divida, lanc, todoMes } from './ficticio.test-util'
import { patrimonio } from './patrimonio'
import { ehImediato, impostoDoLote, posicoes, prazoDe } from './posicoes'

/** Linhas diárias de um ativo, como o Python grava: o dia rende sobre o saldo já com o aporte ou o resgate dele. */
function render(id: string, de: string, ate: string, taxa: number, fluxos: Record<string, number>, pular: string[] = []): DiaCarteira[] {
  const linhas: DiaCarteira[] = []
  let saldo = 0
  for (let i = 0; i <= diasEntre(de, ate); i++) {
    const data = somarDias(de, i)
    if (pular.includes(data)) continue
    const f = fluxos[data] ?? 0
    const base = saldo + f
    saldo = base * (1 + taxa)
    linhas.push({ data, ativo: id, aporte: Math.max(0, f), resgate: Math.max(0, -f), saldo, rendimento: base * taxa, retorno: base > 0 ? taxa : 0 })
  }
  return linhas
}

describe('carteira', () => {
  it('um dia rende 1%, entram 5.000 e o outro rende 1%: 2,01%, não 52,5%', () => {
    const s = carteira(dados({ carteira: render('a', '2026-01-01', '2026-01-02', 0.01, { '2026-01-01': 10_000, '2026-01-02': 5_000 }) })).total
    expect(s.rentabilidade('2026-01-01', '2026-01-02')).toBeCloseTo(0.0201, 6)
    expect(s.saldo('2026-01-02')).toBeCloseTo((10_100 + 5_000) * 1.01, 6)
    expect(s.aportes('2026-01-01', '2026-01-31')).toBe(15_000)
    expect(s.rendimento('2026-01-02', '2026-01-02')).toBeCloseTo(151, 6)
  })

  it('no dia em que só um ativo tem linha, o outro vale o último saldo', () => {
    const a = render('a', '2026-01-01', '2026-01-05', 0, { '2026-01-01': 1_000 }, ['2026-01-03', '2026-01-04'])
    const b = render('b', '2026-01-01', '2026-01-05', 0.01, { '2026-01-01': 1_000 })
    const s = carteira(dados({ carteira: [...a, ...b] })).total
    expect(s.saldo('2026-01-03')).toBeCloseTo(1_000 + 1_000 * 1.01 ** 3, 6)
    expect(s.rentabilidade('2026-01-03', '2026-01-03')).toBeCloseTo((1_000 * 1.01 ** 2 * 0.01) / (1_000 + 1_000 * 1.01 ** 2), 8)
  })

  it('a taxa de referência só conta os dias com dinheiro aplicado', () => {
    const taxas = new Map(Array.from({ length: 10 }, (_, i) => [somarDias('2026-01-01', i), 0.001]))
    const d = dados({ carteira: render('a', '2026-01-06', '2026-01-10', 0.002, { '2026-01-06': 100 }), referencia: { nome: 'CDI', taxas } })
    const s = carteira(d).total
    expect(s.primeiro).toBe('2026-01-06')
    expect(s.referencia('2026-01-01', '2026-01-10')).toBeCloseTo(1.001 ** 5 - 1, 9)
  })

  it('resgate total: o saldo zera, a rentabilidade para e o ativo sai das posições', () => {
    const linhas = render('a', '2026-01-01', '2026-01-04', 0.01, { '2026-01-01': 1_000, '2026-01-04': -1_030.301 })
    linhas[3] = { ...linhas[3], saldo: 0 }
    const d = dados({ carteira: linhas, ativos: [ativo({ id: 'a' })], movimentos: [{ data: '2026-01-01', ativo: 'a', entrada: true, valor: 1_000 }, { data: '2026-01-04', ativo: 'a', entrada: false, valor: 1_030.301 }] })
    expect(carteira(d).total.rentabilidade('2026-01-01', '2026-12-31')).toBeCloseTo(1.01 ** 3 - 1, 6)
    expect(posicoes(d, '2026-01-03')).toHaveLength(1)
    expect(posicoes(d, '2026-01-04')).toHaveLength(0)
  })

  it('rentabilidade real: desconta a inflação até o último mês publicado', () => {
    const d = dados({ carteira: render('a', '2026-01-01', '2026-03-20', 0.0005, { '2026-01-01': 1_000 }), inflacao: { nome: 'IPCA', mensal: new Map([['2026-01', 0.004], ['2026-02', 0.006]]) } })
    const r = rentabilidadeReal(d, carteira(d).total, '2026-01-01', '2026-03-20')!
    expect(r.ate).toBe('2026-02-28')
    expect(r.inflacao).toBeCloseTo(1.004 * 1.006 - 1, 9)
    expect(r.valor).toBeCloseTo(1.0005 ** 59 / (1.004 * 1.006) - 1, 6)
    expect(inflacaoEntre(d, '2026-01-01', '2026-03-20')).toBeNull()
    expect(rentabilidadeReal(d, carteira(d).total, '2026-03-01', '2026-03-20')).toBeNull()
  })

  it('aporte mensal: média dos meses fechados, com os resgates descontados', () => {
    const d = dados({ carteira: render('a', '2026-01-05', '2026-04-10', 0, { '2026-01-05': 900, '2026-02-05': 300, '2026-03-05': -150, '2026-04-05': 999 }) })
    expect(aporteMensal(carteira(d).total, '2026-04-10')).toBeCloseTo((900 + 300 - 150) / 3, 6)
    expect(aporteMensal(carteira(dados({})).total, '2026-04-10')).toBe(0)
  })
})

describe('posições', () => {
  const linhas = render('a', '2025-01-01', '2026-01-01', 0.0004, { '2025-01-01': 1_000, '2025-07-01': 1_000, '2025-10-01': -500 })
  const movimentos = [
    { data: '2025-10-01', ativo: 'a', entrada: false, valor: 500 },
    { data: '2025-01-01', ativo: 'a', entrada: true, valor: 1_000 },
    { data: '2025-07-01', ativo: 'a', entrada: true, valor: 1_000 },
  ]
  const p = posicoes(dados({ carteira: linhas, movimentos, ativos: [ativo({ id: 'a' })] }), '2026-01-01')[0]

  it('o resgate sai do dinheiro mais antigo, e os lotes somam o saldo', () => {
    expect(p.lotes.map((l) => l.data)).toEqual(['2025-01-01', '2025-07-01'])
    expect(p.lotes[0].aplicado).toBeCloseTo(1_000 * (1 - 500 / (1_000 * 1.0004 ** 273)), 6)
    expect(p.lotes[1].aplicado).toBe(1_000)
    expect(p.lotes.reduce((s, l) => s + l.valor, 0)).toBeCloseTo(p.saldo, 6)
    expect(p.rendimento).toBeCloseTo(p.saldo - p.aplicado, 6)
  })

  it('imposto de cada lote pelo próprio prazo', () => {
    const [velho, novo] = p.lotes
    expect(p.imposto).toBeCloseTo((velho.valor - velho.aplicado) * 0.175 + (novo.valor - novo.aplicado) * 0.2, 6)
  })

  const lote = (data: string, valor = 1_100) => ({ data, aplicado: 1_000, valor })
  it('imposto por tipo de investimento', () => {
    const dia = '2027-06-30'
    const de = (tipo: string, data: string, classe = 'Renda Fixa') => impostoDoLote(ativo({ tipo, classe }), lote(data), dia)
    expect(de('CDB pós-fixado', '2025-01-01')).toBeCloseTo(15, 6)
    expect(de('Tipo que a pessoa criou', '2025-01-01')).toBeCloseTo(15, 6)
    expect(de('LCI', '2026-12-31')).toBe(0)
    expect(de('LCI', '2027-01-01')).toBeCloseTo(5, 6)
    expect(de('Debênture incentivada', '2027-01-01')).toBe(0)
    expect(de('FII de tijolo', '2026-01-01', 'Renda Variável')).toBeCloseTo(20, 6)
    expect(de('BDR', '2026-01-01', 'Renda Variável')).toBeCloseTo(15, 6)
    expect(de('PGBL', '2026-01-01', 'Previdência')).toBeCloseTo(1_100 * 0.35, 6)
    expect(de('VGBL', '2016-01-01', 'Previdência')).toBeCloseTo(10, 6)
    // 10 dias: IOF de 66% do rendimento e 22,5% sobre o que sobra
    expect(de('CDB pós-fixado', '2027-06-20')).toBeCloseTo(66 + 34 * 0.225, 6)
    expect(impostoDoLote(ativo({}), lote('2025-01-01', 900), dia)).toBe(0)
  })

  it('ações até R$ 20 mil no mês não pagam imposto', () => {
    const acao = (valor: number) => {
      const l = render('x', '2026-01-01', '2026-02-01', 0.001, { '2026-01-01': valor })
      return posicoes(dados({ carteira: l, ativos: [ativo({ id: 'x', tipo: 'Ações', classe: 'Renda Variável' })], movimentos: [{ data: '2026-01-01', ativo: 'x', entrada: true, valor }] }), '2026-02-01')[0].imposto
    }
    expect(acao(10_000)).toBe(0)
    expect(acao(30_000)).toBeGreaterThan(0)
  })

  it('prazo de resgate escrito de vários jeitos', () => {
    const prazo = (liquidez: string, vencimento = '') => prazoDe(ativo({ liquidez, vencimento }))
    expect(['D+0', 'D+0 ou D+1', 'd + 30', 'Diária', 'No vencimento', ''].map((x) => prazo(x))).toEqual([0, 1, 30, 0, 'vencimento', 'sem'])
    expect(prazo('', '2028-01-01')).toBe('vencimento')
    expect([0, 1, 2, 'vencimento', 'sem'].map((x) => ehImediato(x as never))).toEqual([true, true, false, false, false])
  })
})

describe('patrimônio', () => {
  const base = {
    contas: [{ id: 'conta', instituicao: 'Banco Exemplo', apelido: '', saldo_inicial: '1000', data_saldo_inicial: '2025-12-31', ativa: 'sim' }],
    lancamentos: [...todoMes('2026-01', '2026-03', { valor: 5_000 }, '05'), ...todoMes('2026-01', '2026-03', { valor: -3_000 }), lanc({ data: '2026-03-20', valor: -1, tipo: 'movimentacao' })],
  }

  it('sem dívida nem cartão, varia com receitas − despesas + rendimentos', () => {
    const d = dados({ ...base, carteira: render('a', '2026-02-01', '2026-03-20', 0.001, { '2026-02-01': 1_000 }) })
    const p = patrimonio(d)
    expect(p.composicao.caixa).toBe(1_000 + 6_000 - 1)
    expect(p.pl('2026-03-20')).toBeCloseTo(6_999 + p.composicao.investido, 6)
    const marco = p.entre('2026-03-01', '2026-03-31')
    expect(p.pl('2026-03-31') - p.pl('2026-02-28')).toBeCloseTo(marco.total, 6)
    expect(marco.total).toBeCloseTo(2_000 + marco.rendimento, 6)
    expect(p.pl('2027-01-01')).toBe(p.pl('2026-03-20'))
  })

  it('a parcela só diminui o patrimônio pelos juros', () => {
    const x = divida({ valor_contratado: '12000', saldo_devedor: '', parcela_valor: '1100', parcelas_total: '12', parcelas_pagas: '2', dia_vencimento: '15', inicio: '2026-02-15', data_saldo: '2026-03-20' })
    x.saldo_devedor = String(12_000 * 0.85)
    const d = dados({ ...base, dividas: [x], lancamentos: [...base.lancamentos, ...todoMes('2026-02', '2026-03', { valor: -1_100, categoria: 'Dívidas', subcategoria: 'Empréstimo pessoal' }, '15')] })
    const m = patrimonio(d).entre('2026-03-01', '2026-03-20')
    expect(m.despesas).toBe(4_100)
    expect(m.abatido).toBeGreaterThan(800)
    expect(m.abatido).toBeLessThan(1_100)
    expect(m.total).toBeCloseTo(5_000 - 4_100 + m.abatido, 6)
  })

  it('amortização extra é movimentação: tira do caixa e da dívida, e o patrimônio fica igual', () => {
    const x = divida({ status: 'quitado', valor_contratado: '1000', parcela_valor: '110', parcelas_total: '10', parcelas_pagas: '1', data_saldo: '2026-03-10', inicio: '2026-02' })
    const semMov = patrimonio(dados({ ...base, dividas: [x] })).entre('2026-03-01', '2026-03-20')
    const quitacao = lanc({ data: '2026-03-10', valor: -semMov.abatido, tipo: 'movimentacao', categoria: 'Futuro · Aportes', subcategoria: 'Amortização extra de dívida' })
    const com = patrimonio(dados({ ...base, dividas: [x], lancamentos: [...base.lancamentos, quitacao] })).entre('2026-03-01', '2026-03-20')
    expect(semMov.abatido).toBeGreaterThan(800)
    expect(com.abatido).toBeCloseTo(0, 6)
  })
})
