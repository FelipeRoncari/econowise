import { describe, expect, it } from 'vitest'
import { formatarCompacto, formatarEixo, formatarPct, formatarValorInteiro, formatarVariacao } from './formato'
import { chavePeriodo, chavesDoPeriodo, rotuloPeriodo } from './periodos'

describe('formato (docs/econowise-dashboard-estado.md)', () => {
  it('rótulos de dados com uma casa, arredondando para cima a partir de 5', () => {
    expect(formatarCompacto(9450)).toBe('9,5 mil')
    expect(formatarCompacto(12_100)).toBe('12,1 mil')
    expect(formatarCompacto(1_300_000)).toBe('1,3 mi')
    expect(formatarCompacto(2_000_000_000)).toBe('2,0 bi')
    expect(formatarCompacto(857)).toBe('857')
    expect(formatarCompacto(-2100)).toBe('−2,1 mil')
  })
  it('meio real arredonda igual com e sem sinal', () => {
    const semEspaco = (x: string) => x.replace(/\s/g, ' ')
    expect(semEspaco(formatarValorInteiro(12.5))).toBe('R$ 13')
    expect(semEspaco(formatarValorInteiro(-12.5))).toBe('−R$ 13')
    expect(semEspaco(formatarVariacao(147.5, 160).valor)).toBe('−R$ 13')
    expect(semEspaco(formatarValorInteiro(-0.4))).toBe('R$ 0')
  })
  it('eixo Y sem casa obrigatória', () => {
    expect(formatarEixo(5000)).toBe('5 mil')
    expect(formatarEixo(12_500)).toBe('12,5 mil')
    expect(formatarEixo(1_500_000)).toBe('1,5 mi')
  })
  it('percentuais', () => {
    expect(formatarPct(0.106)).toBe('10,6%')
    expect(formatarPct(-0.205, 1, true)).toBe('−20,5%')
    expect(formatarPct(0.141, 1, true)).toBe('+14,1%')
  })
})

describe('períodos', () => {
  it('rótulos por agrupamento', () => {
    expect(rotuloPeriodo(chavePeriodo('2026-08-15', 'trimestre'), 'trimestre')).toBe('3 Tri/26')
    expect(rotuloPeriodo(chavePeriodo('2026-01-16', 'mes'), 'mes')).toBe('Jan/26')
    expect(rotuloPeriodo(chavePeriodo('2026-10-14', 'semana'), 'semana')).toBe('26 Sem 42')
    expect(rotuloPeriodo('2026-01-16', 'dia')).toBe('16/Jan/26')
  })
  it('chaves incluem períodos sem dados', () => {
    expect(chavesDoPeriodo({ inicio: '2026-01-01', fim: '2026-11-28' }, 'mes')).toHaveLength(11)
  })
})
