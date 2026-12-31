import { describe, expect, it } from 'vitest'
import type { Ativo, DiaCarteira } from '@/dados/carregar'
import { atencoes, alocacao } from './atencao'
import { ativo, dados, lanc, todoMes } from './ficticio.test-util'
import { INDEPENDENCIA_PADRAO, aportePara, independencia, mesesAte, saldoFuturo } from './independencia'
import { metas } from './metas'
import { posicoes } from './posicoes'

const parado = (id: string, valor: number, data = '2026-01-05'): DiaCarteira => ({ data, ativo: id, aporte: valor, resgate: 0, saldo: valor, rendimento: 0, retorno: 0 })
const com = (xs: { a: Partial<Ativo>; valor: number }[], extra = {}) =>
  dados({ ultimaData: '2026-12-16', ativos: xs.map(({ a }, i) => ativo({ id: String(i), nome: `Ativo ${i}`, finalidade: 'Longo prazo', ...a })), carteira: xs.map(({ valor }, i) => parado(String(i), valor)), movimentos: xs.map(({ valor }, i) => ({ data: '2026-01-05', ativo: String(i), entrada: true, valor })), ...extra })
const pontos = (d: ReturnType<typeof dados>, reserva: string[] = []) => atencoes(d, posicoes(d, d.ultimaData), new Set(reserva), metas(d).abertas, d.ultimaData)

describe('independência financeira', () => {
  // exemplo da explicação: custo de 4.000 por mês, 150.000 investidos, 3.000 por mês, 4,5% ao ano acima da inflação
  it('confere com o exemplo da página', () => {
    expect(mesesAte(1_200_000, 150_000, 3_000, 0.045)).toBe(201)
    expect(aportePara(1_200_000, 150_000, 0.045, 240)).toBeCloseTo(2_182, 0)
    expect(saldoFuturo(150_000, 3_000, 0.045, 1)).toBeCloseTo(153_551, 0)
    expect(saldoFuturo(100, 10, 0, 5)).toBe(150)
  })

  it('meta automática: 25 vezes o custo essencial do ano, com três cenários', () => {
    const lancamentos = [...todoMes('2026-08', '2026-11', { valor: -4_000 }), lanc({ data: '2026-12-16', valor: 1 })]
    const d = com([{ a: {}, valor: 150_000 }], { lancamentos })
    const i = independencia(d, '2026-12-16', { ...INDEPENDENCIA_PADRAO, aporte: 3_000 })
    expect([i.meta, i.atingido, i.rendaHoje]).toEqual([1_200_000, 0.125, 500])
    expect(i.cenarios.map((c) => c.taxa).map((x) => Math.round(x * 1000))).toEqual([30, 45, 60])
    expect(i.cenarios[1].chegaEm).toBe('2043-09')
    expect(i.cenarios[0].meses!).toBeGreaterThan(i.cenarios[1].meses!)
    expect(independencia(d, '2026-12-16', { custo: null, meta: 100_000, aporte: null, real: 0.045 })).toMatchObject({ meta: 100_000, aporte: 0, cenarios: [{ meses: 0 }, { meses: 0 }, { meses: 0 }] })
  })

  it('sem aporte e sem rendimento, não chega', () => {
    expect(mesesAte(1_000, 10, 0, 0)).toBeNull()
  })
})

describe('pontos de atenção', () => {
  it('título da meta vence depois do prazo dela', () => {
    const d = com([{ a: { tipo: 'LCI', liquidez: '', vencimento: '2028-03-16' }, valor: 1_000 }], { metas: [{ id: 'm', nome: 'Viagem', tipo: '', valor_alvo: '5000', valor_atual: '', data_alvo: '2027-08-16', aporte_mensal: '', ativo_vinculado: '0', prioridade: '1', status: 'ativo' }] })
    expect(pontos(d).find((x) => x.tipo === 'vence_depois')).toMatchObject({ meta: 'Viagem', prazo: '2027-08', vencimento: '2028-03-16' })
  })

  it('reserva que não dá para resgatar na hora; sem liquidez no cadastro é outro aviso', () => {
    expect(pontos(com([{ a: { liquidez: 'D+30' }, valor: 10 }]), ['0']).map((x) => x.tipo)).toEqual(['reserva_presa'])
    expect(pontos(com([{ a: { liquidez: 'D+1' }, valor: 10 }]), ['0'])).toEqual([])
    expect(pontos(com([{ a: { liquidez: '' }, valor: 10 }]), ['0']).map((x) => x.tipo)).toEqual(['sem_liquidez'])
  })

  it('FGC: soma o que é coberto na mesma instituição', () => {
    const cdb = { a: { tipo: 'CDB prefixado', instituicao: 'Banco A' }, valor: 150_000 }
    expect(pontos(com([cdb, cdb, { a: { tipo: 'Tesouro Selic', instituicao: 'Banco A' }, valor: 1 }]))).toEqual([{ tipo: 'fgc', instituicao: 'Banco A', saldo: 300_000 }])
    expect(pontos(com([cdb, { ...cdb, a: { ...cdb.a, instituicao: 'Banco B' } }]))).toEqual([])
  })

  it('crédito sem garantia acima de 20%, vencimento próximo e LCI comparada com CDB', () => {
    const d = com([
      { a: { tipo: 'Debênture' }, valor: 300 },
      { a: { tipo: 'CDB prefixado', vencimento: '2027-01-15' }, valor: 400 },
      { a: { tipo: 'LCI', taxa_contrato: '93% CDI', data_inicio: '2026-01-05', vencimento: '2028-03-16' }, valor: 300 },
    ])
    const p = pontos(d)
    expect(p.map((x) => x.tipo)).toEqual(['credito', 'vence_logo', 'isento'])
    expect(p[1]).toMatchObject({ dias: 30 })
    expect(p[2]).toMatchObject({ pct: 0.93, ir: 0.15 })
    expect((p[2] as { equivale: number }).equivale).toBeCloseTo(0.93 / 0.85, 6)
  })

  it('classe longe do alvo, inclusive a que ainda não tem nada', () => {
    const classes = [{ classe: 'Renda Fixa', alocacao_alvo: '80' }, { classe: 'Renda Variável', alocacao_alvo: '20' }, { classe: 'Fundos', alocacao_alvo: '' }].map((c) => ({ cor: '', bloqueada: '', descricao: '', ...c }))
    const d = com([{ a: {}, valor: 1_000 }], { classes })
    expect(alocacao(d, posicoes(d, d.ultimaData))).toEqual([{ classe: 'Renda Fixa', saldo: 1_000, parte: 1, alvo: 0.8 }, { classe: 'Renda Variável', saldo: 0, parte: 0, alvo: 0.2 }])
    expect(pontos(d).map((x) => x.tipo)).toEqual(['fora_do_alvo', 'fora_do_alvo'])
    expect(alocacao(com([{ a: {}, valor: 1 }]), posicoes(com([{ a: {}, valor: 1 }]), '2026-12-16'))[0].alvo).toBeNull()
  })
})
