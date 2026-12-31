import { describe, expect, it } from 'vitest'
import { dados } from './ficticio.test-util'
import { aoAno, aoMes, iofDoCredito, irRegressivo, parcelaPrice, parcelasAteQuitar, referenciaAoAno, taxaDaParcela, taxaQueIguala, valorPresente } from './credito'

describe('contas de crédito', () => {
  // R$ 10.000 a 2% ao mês em 10 parcelas: exemplo das explicações da página Dívidas
  it('Tabela Price: parcela, valor presente e taxa se confirmam', () => {
    expect(parcelaPrice(10000, 0.02, 10)).toBeCloseTo(1113.27, 2)
    expect(valorPresente(1113.2653, 0.02, 10)).toBeCloseTo(10000, 1)
    expect(taxaDaParcela(10000, 1113.2653, 10)).toBeCloseTo(0.02, 6)
    expect([parcelaPrice(1200, 0, 12), valorPresente(100, 0, 12), parcelaPrice(100, 0.02, 0)]).toEqual([100, 1200, 0])
  })
  it('parcelas que não passam do valor não têm juros', () => {
    expect(taxaDaParcela(1000, 100, 10)).toBe(0)
    expect(taxaDaParcela(1000, 90, 10)).toBe(0)
    expect(taxaQueIguala(0, () => 10)).toBe(0)
  })
  it('CET do exemplo: R$ 500 de tarifas sobem 26,8% para 40,0% ao ano', () => {
    expect(aoAno(taxaDaParcela(10000, 945.6, 12))).toBeCloseTo(0.268, 3)
    expect(aoAno(taxaDaParcela(9500, 945.6, 12))).toBeCloseTo(0.4, 3)
  })
  it('quantas parcelas faltam; parcela que não cobre os juros nunca quita', () => {
    expect(parcelasAteQuitar(10000, 1113.27, 0.02)).toBe(10)
    expect(parcelasAteQuitar(1000, 250, 0)).toBe(4)
    expect(parcelasAteQuitar(10000, 200, 0.02)).toBe(Infinity)
    expect(parcelasAteQuitar(10000, 0, 0.02)).toBe(Infinity)
  })
  it('taxa ao mês e ao ano são a mesma', () => expect(aoAno(aoMes(0.1365))).toBeCloseTo(0.1365, 9))
  it('IR regressivo muda depois de 180, 360 e 720 dias', () => {
    expect([1, 180, 181, 360, 361, 720, 721].map(irRegressivo)).toEqual([0.225, 0.225, 0.2, 0.2, 0.175, 0.175, 0.15])
  })
  it('IOF: 0,38% mais 0,0082% ao dia sobre cada amortização, com teto de um ano', () => {
    expect(iofDoCredito(1000, 0, 1)).toBeCloseTo(3.8 + 1000 * 0.000082 * 30, 6)
    expect(iofDoCredito(1000, 0.02, 60)).toBeLessThan(1000 * 0.0338)
  })
  it('referência ao ano sai da última taxa diária', () => {
    expect(referenciaAoAno(dados({ referencia: { nome: 'CDI', taxas: new Map([['2026-12-15', 0.0004], ['2026-12-16', 0.000508]]) } }))).toMatchObject({ nome: 'CDI' })
    expect(referenciaAoAno(dados({ referencia: { nome: 'CDI', taxas: new Map([['2026-12-16', 0.000508]]) } }))!.ano).toBeCloseTo(0.1366, 3)
    expect(referenciaAoAno(dados({}))).toBeNull()
  })
})
