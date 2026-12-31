import { describe, expect, it } from 'vitest'
import { cartoes, custos } from './cartoes'
import { comparar, type Compra } from './compra'
import { compromissos, quandoFicaLivre } from './compromissos'
import { dados, divida, lanc, todoMes } from './ficticio.test-util'

const cartao = (c: Partial<Record<'id' | 'instituicao' | 'apelido' | 'ativo' | 'dia_fechamento' | 'dia_vencimento' | 'limite', string>> = {}) => ({ id: 'c1', instituicao: 'Banco Exemplo', apelido: '', ativo: 'sim', dia_fechamento: '12', dia_vencimento: '22', limite: '10000', ...c })
/** Linha de fatura: `mes` é o do vencimento. */
const naFatura = (mes: string, data: string, valor: number, extra = {}, conta = 'c1') =>
  lanc({ data, valor, conta, forma: 'credito', periodicidade: 'Variável', categoria: 'Alimentação', subcategoria: 'Delivery', descricao: 'Loja', arquivo: `${mes}_banco_${conta}_fatura.csv`, ...extra })
const parcela = (mes: string, data: string, p: string, valor = -100, descricao = 'Geladeira') => naFatura(mes, data, valor, { parcela: p, descricao })
const pagamento = (mes: string, data: string, valor: number) => naFatura(mes, data, valor, { tipo: 'movimentacao', categoria: 'Cartões', subcategoria: 'Pagamento da fatura', segmento: '' })
const estorno = (mes: string, data: string, valor: number) => naFatura(mes, data, valor, { tipo: 'movimentacao', categoria: 'Cartões', subcategoria: 'Estorno no cartão', segmento: '' })
const um = (lancamentos: ReturnType<typeof lanc>[], ref: string, c = cartao()) => cartoes(dados({ lancamentos, cartoes: [c], ultimaData: ref })).ativos[0]

describe('faturas', () => {
  const ls = [naFatura('2026-10', '2026-10-01', -800), naFatura('2026-11', '2026-10-20', -1000), estorno('2026-11', '2026-10-25', 50), pagamento('2026-11', '2026-10-22', 800), naFatura('2026-12', '2026-11-14', -300)]
  it('entre o fechamento e o vencimento: uma fechada para pagar e outra aberta', () => {
    const c = um(ls, '2026-11-16')
    expect(c.aPagar).toEqual({ mes: '2026-11', vence: '2026-11-22', total: 950, anterior: 800 })
    expect(c.fechada).toEqual({ mes: '2026-11', vence: '2026-11-22', total: 950 })
    expect([c.aberta.mes, c.aberta.fecha, c.aberta.total]).toEqual(['2026-12', '2026-12-12', 300])
    expect(c.usado).toBe(1250)
  })
  it('depois do vencimento, a próxima a pagar é a aberta, e a vencida sai do limite', () => {
    const c = um(ls, '2026-11-25')
    expect([c.fechada, c.aPagar.mes, c.aPagar.total, c.usado]).toEqual([null, '2026-12', 300, 300])
  })
  it('no dia do vencimento ainda é para pagar; no do fechamento ainda está aberta', () => {
    expect(um(ls, '2026-11-22').aPagar.mes).toBe('2026-11')
    expect(um(ls, '2026-11-12').aberta.mes).toBe('2026-11')
  })
  it('cartão que fecha depois do dia do vencimento: fecha no mês anterior', () => {
    const c = um(ls, '2026-11-26', cartao({ dia_fechamento: '28', dia_vencimento: '5' }))
    expect([c.aberta.mes, c.aberta.fecha, c.aPagar.vence]).toEqual(['2026-12', '2026-11-28', '2026-12-05'])
  })
  it('projeção: o que já caiu, mais a parcela do mês, mais a média diária das compras avulsas', () => {
    const tres = ['2026-09', '2026-10', '2026-11'].map((m) => naFatura(m, `${m}-05`, -900))
    const c = um([...tres, parcela('2026-11', '2026-11-08', '2/5'), naFatura('2026-12', '2026-11-14', -300)], '2026-11-22')
    // 20 dias até fechar, a 2.700 / 90 dias
    expect(c.aberta.projecao).toBeCloseTo(300 + 100 + 30 * 20, 6)
  })
  it('compra ainda sem classificação já está na fatura, na projeção e nas parcelas', () => {
    const semTipo = { tipo: '', categoria: '', subcategoria: '', segmento: '', periodicidade: '', status: 'para_classificar' }
    const c = um([naFatura('2026-11', '2026-11-05', -900, semTipo), naFatura('2026-11', '2026-11-08', -100, { ...semTipo, parcela: '2/5' }), naFatura('2026-12', '2026-11-14', -300, semTipo)], '2026-11-22')
    expect([c.aberta.total, c.parceladas.map((p) => p.paga), c.futuras]).toEqual([300, [2], 300])
    expect(c.aberta.projecao).toBeCloseTo(300 + 100 + 30 * 20, 6)
  })
  it('sem dias no cadastro e sem cadastro nenhum, ainda calcula', () => {
    expect(um(ls, '2026-11-16', cartao({ dia_fechamento: '', dia_vencimento: '', limite: '' }))).toMatchObject({ limite: null, vencimento: null, aPagar: { mes: '2026-11', vence: '2026-11-30' } })
    expect(cartoes(dados({ lancamentos: ls, ultimaData: '2026-11-16' })).ativos.map((c) => [c.id, c.nome])).toEqual([['c1', 'Banco Exemplo']])
  })
  it('cartão cancelado sai da posição, mas continua com nome nos gastos', () => {
    const r = cartoes(dados({ lancamentos: ls, cartoes: [cartao({ ativo: 'nao', apelido: 'Antigo' })], ultimaData: '2026-11-16' }))
    expect([r.ativos.length, r.nomes.get('c1')]).toEqual([0, 'Antigo'])
  })
})

describe('compras parceladas', () => {
  it('faltam as parcelas depois da última lançada', () => {
    const r = cartoes(dados({ lancamentos: [parcela('2026-10', '2026-10-08', '2/5'), parcela('2026-11', '2026-11-08', '3/5')], cartoes: [cartao()], ultimaData: '2026-11-16' }))
    expect(r.parceladas).toMatchObject([{ nome: 'Geladeira', paga: 3, total: 5, resta: 200, primeira: '2026-09', ultima: '2027-01' }])
    expect([r.doMes('2026-12'), r.doMes('2027-01'), r.doMes('2027-02'), r.ate]).toEqual([100, 100, 0, '2027-01'])
  })
  it('duas compras iguais no mesmo dia são duas', () => {
    expect(um([parcela('2026-11', '2026-11-08', '1/3'), parcela('2026-11', '2026-11-08', '1/3')], '2026-11-16').futuras).toBe(400)
  })
  it('parcelas adiantadas são a mesma compra; compras de meses diferentes na mesma loja, não', () => {
    const antes = parcela('2026-10', '2026-10-08', '2/6')
    expect(um([antes, parcela('2026-11', '2026-11-08', '3/6'), parcela('2026-11', '2026-11-08', '4/6')], '2026-11-16').parceladas.map((p) => p.paga)).toEqual([4])
    expect(um([antes, parcela('2026-10', '2026-10-09', '3/6'), parcela('2026-11', '2026-11-08', '3/6'), parcela('2026-11', '2026-11-09', '4/6')], '2026-11-16').parceladas.map((p) => p.paga).sort()).toEqual([3, 4])
  })
  it('fatura aberta sem a parcela do mês: ela ainda vai cair', () => {
    const c = um([parcela('2026-11', '2026-11-08', '3/5'), naFatura('2026-12', '2026-11-14', -30)], '2026-11-16')
    expect([c.parceladas.map((p) => p.paga), c.futuras]).toEqual([[3], 200])
  })
  it('parcela já lançada na fatura aberta ainda não foi paga, e ocupa o limite uma vez só', () => {
    const c = um([parcela('2026-11', '2026-11-08', '3/5'), parcela('2026-12', '2026-11-13', '4/5')], '2026-11-16')
    expect([c.parceladas.map((p) => p.paga), c.futuras, c.aberta.total, c.usado]).toEqual([[3], 200, 100, 300])
    expect(c.aberta.projecao).toBeLessThan(200)
  })
  it('compra nova, 1ª parcela na fatura aberta: nenhuma paga', () => {
    expect(um([parcela('2026-12', '2026-11-14', '1/3')], '2026-11-16').parceladas).toMatchObject([{ paga: 0, resta: 300, primeira: '2026-12', ultima: '2027-02' }])
  })
  it('compra que sumiu da fatura fechada acabou antes (adiantada ou cancelada)', () => {
    expect(um([parcela('2026-10', '2026-10-08', '3/5'), naFatura('2026-11', '2026-11-08', -30)], '2026-11-16').parceladas).toEqual([])
  })
  it('parcelamento de contrato fica nas dívidas, mas ocupa o limite', () => {
    const c = um([naFatura('2026-11', '2026-11-08', -200, { parcela: '1/4', categoria: 'Dívidas', subcategoria: 'Empréstimo pessoal' })], '2026-11-16')
    expect([c.futuras, c.usado]).toEqual([0, 800])
  })
  it('filtro no passado mostra o que faltava naquele dia', () => {
    const ls = [parcela('2026-10', '2026-10-08', '2/5'), parcela('2026-11', '2026-11-08', '3/5')]
    expect(cartoes(dados({ lancamentos: ls, cartoes: [cartao()], ultimaData: '2026-11-16' }), '2026-10-15').parceladas[0]).toMatchObject({ paga: 2, resta: 300 })
  })
})

describe('custos e benefícios', () => {
  it('tarifa e encargos custam; cashback devolve', () => {
    const c = custos(
      dados({ lancamentos: [naFatura('2026-11', '2026-11-02', -30, { categoria: 'Impostos e Taxas', subcategoria: 'Tarifas bancárias' }), naFatura('2026-11', '2026-11-03', -12, { categoria: 'Dívidas', subcategoria: 'Juros e rotativo do cartão' }),
        naFatura('2026-11', '2026-11-04', 8, { tipo: 'movimentacao', categoria: 'Ajustes', subcategoria: 'Cashback de compra' }), naFatura('2026-11', '2026-10-04', -99, { subcategoria: 'Tarifas bancárias' })] }),
      { inicio: '2026-11-01', fim: '2026-11-30' },
    )
    expect(c.get('c1')).toEqual({ tarifas: 30, encargos: 12, cashback: 8 })
  })
})

describe('renda comprometida', () => {
  const d = dados({
    lancamentos: [...todoMes('2026-08', '2026-11', { valor: 5000 }), ...todoMes('2026-08', '2026-11', { valor: -1500 }), parcela('2026-11', '2026-11-08', '3/5')],
    cartoes: [cartao()],
    dividas: [divida({ nome: 'Carro', parcela_valor: '400', parcelas_total: '6', parcelas_pagas: '4', saldo_devedor: '780', data_saldo: '2026-11-15', dia_vencimento: '10' })],
    ultimaData: '2026-11-30',
  })
  it('soma contas fixas, dívidas e parcelas do próximo mês contra a receita prevista', () => {
    expect(compromissos(d).proximo).toEqual({ mes: '2026-12', fixas: 1500, dividas: 400, parcelas: 100, receita: 5000 })
    expect(compromissos(d).meses).toHaveLength(12)
    expect(compromissos(d).meses[3]).toMatchObject({ mes: '2027-03', dividas: 0, parcelas: 0 })
  })
  it('a parcela que acaba libera dinheiro no mês seguinte', () => {
    expect(quandoFicaLivre(d)).toEqual([{ mes: '2027-02', itens: [{ nome: 'Carro', valor: 400 }, { nome: 'Geladeira', valor: 100 }], valor: 500, acumulado: 500 }])
  })
})

describe('à vista ou parcelado', () => {
  const base: Compra = { comJuros: false, pelaParcela: false, valor: 2000, parcela: 0, vezes: 10, jurosMes: 0, desconto: 0.05, rendimentoAno: 0.1365, cashback: 0 }
  it('sem juros, com 5% de desconto: exemplo do documento de telas', () => {
    const r = comparar(base, true)
    expect([r.parcela, r.total, r.aVista, r.juros, r.iof]).toEqual([200, 2000, 1900, 0, 0])
    expect(r.custoReal).toBeCloseTo(0.0094, 4)
    // cada parcela de 200 é guardada com o IR do seu prazo: 22,5% até o 6º mês, 20% depois
    const y = 1.1365 ** (1 / 12)
    const guardar = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].reduce((s, k) => s + 200 / (1 + (y ** k - 1) * (k <= 6 ? 0.775 : 0.8)), 0)
    expect(r.guardar).toBeCloseTo(guardar, 6)
    expect(r.descontoMinimo).toBeCloseTo(0.0453, 3)
    expect(r.guardar - r.aVista).toBeGreaterThan(9)
  })
  it('fora do Brasil não há IR nem IOF', () => {
    expect(comparar(base, false).rendimentoMes).toBeGreaterThan(comparar(base, true).rendimentoMes)
    expect(comparar({ ...base, comJuros: true, jurosMes: 0.02 }, false).iof).toBe(0)
  })
  it('com juros: Price sobre o valor mais IOF', () => {
    const r = comparar({ ...base, comJuros: true, jurosMes: 0.0299, desconto: 0 }, true)
    expect(r.iof).toBeGreaterThan(2000 * 0.0038)
    expect(r.parcela).toBeCloseTo((2000 + r.iof) * (0.0299 / (1 - 1.0299 ** -10)), 6)
    expect(r.juros + r.iof + 2000).toBeCloseTo(r.total, 6)
    expect(r.custoReal).toBeGreaterThan(0.0299)
  })
  it('pela parcela: descobre o preço sem juros ou a taxa', () => {
    expect(comparar({ ...base, pelaParcela: true, parcela: 150, vezes: 4 }, true).valor).toBe(600)
    expect(comparar({ ...base, comJuros: true, pelaParcela: true, valor: 1000, parcela: 111.3265, desconto: 0 }, true).jurosMes).toBeCloseTo(0.02, 5)
  })
  it('cashback abate; sem rendimento é preciso guardar tudo', () => {
    expect(comparar({ ...base, rendimentoAno: 0, desconto: 0 }, true)).toMatchObject({ guardar: 2000, custoReal: 0, descontoMinimo: 0 })
    expect(comparar({ ...base, rendimentoAno: 0, desconto: 0, cashback: 0.02 }, true).guardar).toBe(1960)
  })
})
