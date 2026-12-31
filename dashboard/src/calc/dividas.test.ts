import { describe, expect, it } from 'vitest'
import { parcelaPrice, valorPresente } from './credito'
import { anteciparOuInvestir, calcularDivida, dividas, ordenar, retornoDaAntecipacao, SEM_ANTECIPAR, simular } from './dividas'
import { dados, divida, lanc } from './ficticio.test-util'

// R$ 10.000 a 2% ao mês em 10 parcelas de R$ 1.113,27; 4 pagas até o dia do saldo
const P = 1113.2653
const saldo = (n: number) => valorPresente(P, 0.02, n)
const comum = { valor_contratado: '10000', parcela_valor: String(P), parcelas_total: '10', parcelas_pagas: '4', dia_vencimento: '10', taxa_mensal: '2', saldo_devedor: String(saldo(6)), data_saldo: '2026-12-16', inicio: '2026-09', fim: '2027-06' }

describe('cronograma', () => {
  const x = calcularDivida(divida(comum), '2026-12-16')
  it('posição de hoje', () => {
    expect([x.pagas, x.restantes, x.ultima, x.proxima!.data]).toEqual([4, 6, '2027-06', '2027-01-10'])
    expect(x.saldo).toBeCloseTo(6235.88, 2)
    expect([x.taxa, x.jurosMes, x.cetAno].map((v) => Number(v!.toFixed(4)))).toEqual([0.02, 0.02, 0.2682])
    expect(x.jurosRestantes).toBeCloseTo(6 * P - saldo(6), 2)
    expect(x.totalPago).toBeCloseTo(4 * P, 2)
  })
  it('primeira parcela tem 2% de 10.000 de juros; a última zera o saldo', () => {
    expect(x.vencimentos).toHaveLength(10)
    expect([x.vencimentos[0].mes, Math.round(x.vencimentos[0].juros), Math.round(x.vencimentos[0].amortizacao)]).toEqual(['2026-09', 200, 913])
    expect(x.vencimentos.at(-1)!.saldo).toBeCloseTo(0, 6)
  })
  it('saldo em cada data: antes do contrato é zero, depois segue as parcelas', () => {
    expect(x.saldoEm('2026-08-09')).toBe(0)
    expect(x.saldoEm('2026-08-10')).toBe(10000)
    expect(x.saldoEm('2026-09-10')).toBeCloseTo(9086.73, 1)
    expect(x.saldoEm('2027-01-09')).toBeCloseTo(saldo(6), 2)
    expect(x.saldoEm('2027-01-10')).toBeCloseTo(saldo(5), 2)
  })
  it('saldo antigo no cadastro anda sozinho até hoje', () => {
    const y = calcularDivida(divida(comum), '2027-02-20')
    expect([y.pagas, y.restantes]).toEqual([6, 4])
    expect(y.saldo).toBeCloseTo(saldo(4), 2)
  })
  it('filtro no passado volta as parcelas', () => {
    const y = calcularDivida(divida(comum), '2026-10-31')
    expect([y.pagas, y.restantes]).toEqual([2, 8])
    expect(y.saldo).toBeCloseTo(saldo(8), 2)
    expect(calcularDivida(divida(comum), '2026-05-01').aberta).toBe(false)
  })
})

describe('saldo do dia, com parcela adiantada', () => {
  // 5 pagas em dezembro: a de janeiro foi adiantada, e a próxima vence em 10/02, daqui a 56 dias
  const meses = 56 / (365 / 12)
  const hoje = saldo(5) * 1.02 ** (1 - meses)
  const x = calcularDivida(divida({ ...comum, parcelas_pagas: '5', saldo_devedor: String(hoje) }), '2026-12-16')
  it('os juros são os do contrato, e o cronograma fecha', () => {
    expect(x.taxa).toBeCloseTo(0.02, 8)
    expect([x.proxima!.data, x.ultima, x.restantes]).toEqual(['2027-02-10', '2027-06', 5])
    expect(x.saldo).toBeCloseTo(hoje, 4)
    expect(x.jurosRestantes).toBeCloseTo(5 * P - hoje, 4)
    expect(x.vencimentos.at(-1)!.saldo).toBeCloseTo(0, 6)
  })
  it('a simulação dá os mesmos juros e a mesma última parcela', () => {
    const sem = simular(ordenar([x], 'juros'), SEM_ANTECIPAR)
    expect(sem.juros).toBeCloseTo(x.jurosRestantes, 4)
    expect(sem.meses.at(-1)!.pago).toBeCloseTo(P, 4)
  })
  it('reduzir a parcela: as cinco ficam iguais', () => {
    const com = simular(ordenar([x], 'juros'), { ...SEM_ANTECIPAR, agora: 1000, reduzir: 'parcela' })
    const nova = parcelaPrice((hoje - 1000) * 1.02 ** (meses - 1), 0.02, 5)
    expect(com.meses).toHaveLength(5)
    for (const m of com.meses) expect(m.pago).toBeCloseTo(nova, 4)
  })
  it('sem os juros do contrato, conta um mês até a próxima', () => {
    expect(calcularDivida(divida({ ...comum, taxa_mensal: '', parcelas_pagas: '5', saldo_devedor: String(hoje) }), '2026-12-16').taxa).toBeGreaterThan(0.025)
  })
})

describe('dia em que a dívida começou', () => {
  const credito = (data: string, valor: number) => lanc({ data, valor, tipo: 'movimentacao', categoria: 'Dívidas', subcategoria: 'Empréstimo recebido' })
  const nasceu = (...ls: ReturnType<typeof lanc>[]) => dividas(dados({ dividas: [divida(comum)], lancamentos: ls, ultimaData: '2026-12-16' })).todas[0]
  it('é o dia em que o dinheiro entrou, se o extrato mostra', () => {
    const x = nasceu(credito('2026-08-28', 9700))
    expect([x.nasceu, x.saldoEm('2026-08-27'), x.saldoEm('2026-08-28')]).toEqual(['2026-08-28', 0, 10000])
  })
  it('sem entrada que combine, um mês antes da primeira parcela', () => {
    expect([nasceu(), nasceu(credito('2026-08-28', 5000)), nasceu(credito('2026-04-28', 9700)), nasceu(credito('2026-10-28', 9700))].map((x) => x.nasceu)).toEqual(Array(4).fill('2026-08-10'))
  })
  it('dois contratos iguais: uma entrada para cada um', () => {
    const d = dados({ dividas: [divida(comum), divida({ ...comum, id: 'b' })], lancamentos: [credito('2026-08-20', 9700), credito('2026-08-28', 9700)], ultimaData: '2026-12-16' })
    expect(dividas(d).todas.map((x) => x.nasceu).sort()).toEqual(['2026-08-20', '2026-08-28'])
  })
})

describe('CET estimado', () => {
  const cet = (valor_contratado: string, mais = {}) => calcularDivida(divida({ ...comum, valor_contratado, ...mais }), '2026-12-16').cetAno!
  it('valor contratado menor que o das parcelas: o CET fica acima dos juros', () => {
    expect(cet('9500')).toBeGreaterThan(0.35)
  })
  it('valor contratado que daria menos que os juros informados: valem os juros, que o CET inclui', () => {
    expect(cet('10900')).toBeCloseTo(1.02 ** 12 - 1, 10)
    expect(cet('')).toBeCloseTo(1.02 ** 12 - 1, 10)
  })
  it('o do contrato vale sempre', () => {
    expect(cet('10900', { cet_anual: '31.5' })).toBeCloseTo(0.315, 10)
  })
})

describe('cadastros que não fecham', () => {
  it('banco conta menos parcelas pagas que os meses descontados: o fim do contrato manda', () => {
    // desconto em folha de set a jun; o banco só repassou 2 das 4 parcelas até dezembro
    const x = calcularDivida(divida({ ...comum, parcelas_pagas: '2', saldo_devedor: String(saldo(8)) }), '2026-12-16')
    expect([x.pagas, x.restantes, x.ultima]).toEqual([2, 8, '2027-06'])
    expect(x.saldo).toBeCloseTo(saldo(8), 2)
    expect(x.vencimentos.filter((v) => v.data > '2026-12-16')).toHaveLength(6)
    expect(x.saldoEm('2027-01-10')).toBeCloseTo(saldo(5), 1)
    expect(simular(ordenar([x], 'juros'), SEM_ANTECIPAR).meses.at(-1)!.pago).toBeCloseTo(P, 1)
  })
  it('parcela adiantada: a próxima é só no mês que falta', () => {
    const x = calcularDivida(divida({ ...comum, parcelas_pagas: '5', saldo_devedor: String(saldo(5)) }), '2026-12-16')
    expect([x.restantes, x.proxima!.mes, x.ultima]).toEqual([5, '2027-02', '2027-06'])
  })
  it('sem dia, início e fim: conta a partir do saldo', () => {
    const x = calcularDivida(divida({ ...comum, dia_vencimento: '', inicio: '', fim: '' }), '2026-12-16')
    expect([x.temDia, x.vencimentos[0].mes, x.ultima, x.vencimentos.length]).toEqual([false, '2026-08', '2027-05', 10])
  })
  it('a taxa mostrada é a do contrato quando combina com a das contas; quando não, é a que fecha', () => {
    const mostrada = (saldo_devedor: number) => ordenar([calcularDivida(divida({ ...comum, saldo_devedor: String(saldo_devedor) }), '2026-12-16')], 'juros')[0]
    const [perto, longe] = [mostrada(saldo(6) + 5), mostrada(saldo(6) - 200)]
    expect(perto.taxa).not.toBe(0.02)
    expect(perto.juros).toBe(0.02)
    expect(longe.juros).toBe(longe.taxa)
    expect(longe.taxa).toBeGreaterThan(0.025)
  })
  it('sem número de parcelas: o prazo sai da taxa', () => {
    const x = calcularDivida(divida({ ...comum, parcelas_total: '', parcelas_pagas: '', inicio: '', fim: '' }), '2026-12-16')
    expect([x.restantes, x.ultima]).toEqual([6, '2027-06'])
  })
  it('parcelas que não somam o saldo: vale a taxa do cadastro', () => {
    const x = calcularDivida(divida({ ...comum, saldo_devedor: '9000' }), '2026-12-16')
    expect(x.taxa).toBe(0.02)
    expect(x.restantes).toBe(9)
    // a última parcela é só o que sobrou
    expect(x.vencimentos.at(-1)!.valor).toBeLessThan(P)
    expect(x.vencimentos.filter((v) => v.data > '2026-12-16').reduce((s, v) => s + v.amortizacao, 0)).toBeCloseTo(9000, 4)
  })
  it('cheque especial não tem prazo', () => {
    const x = calcularDivida(divida({ saldo_devedor: '1500', taxa_mensal: '8', data_saldo: '2026-11-20' }), '2026-12-16')
    expect([x.restantes, x.ultima, x.saldo, x.vencimentos.length, x.aberta]).toEqual([null, null, 1500, 0, true])
    expect(dividas(dados({ dividas: [divida({ saldo_devedor: '1500', taxa_mensal: '8' })] })).livreEm).toBeNull()
  })
})

describe('dívidas encerradas', () => {
  const quitada = divida({ ...comum, id: 'q', status: 'quitado', saldo_devedor: '0', parcelas_pagas: '7', data_saldo: '2026-06-20', inicio: '', fim: '' })
  it('antecipada: o que faltava entra pelo valor de hoje das parcelas', () => {
    const x = calcularDivida(quitada, '2026-12-16')
    expect([x.aberta, x.pagas, x.quitacao!.parcelas, x.ultima, x.vencimentos[0].mes]).toEqual([false, 7, 3, '2026-06', '2025-12'])
    expect(x.totalPago).toBeCloseTo(7 * P + saldo(3), 1)
    expect([x.saldoEm('2026-06-19') > 0, x.saldoEm('2026-06-20'), x.saldo]).toEqual([true, 0, 0])
  })
  it('num filtro antes da quitação, ela ainda estava aberta', () => {
    const d = dividas(dados({ dividas: [quitada], ultimaData: '2026-12-16' }), '2026-03-31')
    expect([d.abertas.length, d.quitadas.length, d.abertas[0].pagas]).toEqual([1, 0, 4])
  })
  it('no prazo não tem quitação à parte', () => expect(calcularDivida(divida({ ...comum, status: 'quitado', parcelas_pagas: '10', data_saldo: '2026-06-10', inicio: '', fim: '' }), '2026-12-16').quitacao).toBeNull())
})

describe('totais', () => {
  const d = dividas(dados({ dividas: [divida(comum), divida({ ...comum, id: 'b', nome: 'B', saldo_devedor: '3000', parcela_valor: '1050', parcelas_total: '10', parcelas_pagas: '7', fim: '2027-03', inicio: '2026-06' })], ultimaData: '2026-12-16' }))
  it('soma do mês e do intervalo, com juros e amortização', () => {
    expect(d.doMes('2027-01').valor).toBeCloseTo(P + 1050, 2)
    expect(d.doMes('2027-04').valor).toBeCloseTo(P, 2)
    const t = d.entre('2027-01-01', '2027-12-31')
    expect(t.juros + t.amortizacao).toBeCloseTo(t.valor, 6)
    expect(t.amortizacao).toBeCloseTo(d.saldo, 1)
    expect(d.livreEm).toBe('2027-06')
  })
})

describe('estratégia de quitação', () => {
  // cara e grande, barata e pequena: as duas ordens dão resultados diferentes
  const A = divida({ id: 'a', nome: 'Cara', parcela_valor: '500', parcelas_total: '24', parcelas_pagas: '0', saldo_devedor: String(valorPresente(500, 0.04, 24)), data_saldo: '2026-12-16', dia_vencimento: '10', inicio: '2027-01' })
  const B = divida({ id: 'b', nome: 'Barata', parcela_valor: '200', parcelas_total: '20', parcelas_pagas: '0', saldo_devedor: String(valorPresente(200, 0.01, 20)), data_saldo: '2026-12-16', dia_vencimento: '10', inicio: '2027-01' })
  const { abertas } = dividas(dados({ dividas: [A, B], ultimaData: '2026-12-16' }))
  const sem = simular(ordenar(abertas, 'juros'), SEM_ANTECIPAR)
  const plano = { ...SEM_ANTECIPAR, extra: 300, rolar: true }
  it('sem antecipar, bate com o cronograma', () => {
    expect([sem.meses.length, sem.fim.get('a'), sem.fim.get('b'), sem.antecipado]).toEqual([24, '2028-12', '2028-08', 0])
    expect(sem.juros).toBeCloseTo(abertas.reduce((s, x) => s + x.jurosRestantes, 0), 1)
    expect(sem.meses.at(-1)!.saldo).toBe(0)
  })
  it('maior juro primeiro paga menos juros; menor saldo primeiro quita uma antes', () => {
    const juros = simular(ordenar(abertas, 'juros'), plano)
    const menor = simular(ordenar(abertas, 'saldo'), { ...plano, ordem: 'saldo' })
    expect(juros.juros).toBeLessThan(menor.juros)
    expect(menor.juros).toBeLessThan(sem.juros)
    expect(menor.fim.get('b')! < juros.fim.get('b')!).toBe(true)
    expect(juros.meses.length).toBeLessThan(sem.meses.length)
  })
  it('usar a parcela liberada acaba antes do que deixar no orçamento', () => {
    const livre = simular(ordenar(abertas, 'juros'), { ...plano, rolar: false })
    expect(simular(ordenar(abertas, 'juros'), plano).meses.length).toBeLessThanOrEqual(livre.meses.length)
  })
  it('reduzir a parcela mantém o prazo', () => {
    const r = simular(ordenar(abertas, 'juros'), { ...SEM_ANTECIPAR, agora: 3000, reduzir: 'parcela' })
    expect(r.fim.get('a')).toBe('2028-12')
    expect(r.parcelaDepois).toBeLessThan(700)
    expect(r.hoje).toBe(3000)
  })
  it('valor que quita tudo hoje', () => {
    const r = simular(ordenar(abertas, 'juros'), { ...SEM_ANTECIPAR, agora: 99999 })
    expect([r.meses.length, r.fim.get('a'), r.juros]).toEqual([0, null, 0])
    expect(r.antecipado).toBeCloseTo(abertas.reduce((s, x) => s + x.saldo, 0), 2)
  })
  it('antecipar uma dívida rende a taxa dela, e só perde para investimento que rende mais', () => {
    const so = simular(ordenar([abertas.find((x) => x.id === 'a')!], 'juros'), { ...SEM_ANTECIPAR, extra: 300 })
    const base = simular(ordenar([abertas.find((x) => x.id === 'a')!], 'juros'), SEM_ANTECIPAR)
    expect(retornoDaAntecipacao(base, so)).toBeCloseTo(0.04, 4)
    expect(anteciparOuInvestir(base, so, 0.01)).toBeGreaterThan(0)
    expect(anteciparOuInvestir(base, so, 0.04)).toBeCloseTo(0, 1)
    expect(anteciparOuInvestir(base, so, 0.06)).toBeLessThan(0)
  })
  it('sem dívida com prazo, a simulação é vazia', () => expect(simular([], plano)).toMatchObject({ meses: [], juros: 0, antecipado: 0 }))
})
