import { describe, expect, it } from 'vitest'
import type { Dados } from '@/dados/carregar'
import { ativo, dados, divida, lanc, sub, SUBS, todoMes } from './ficticio.test-util'
import { INDEPENDENCIA_PADRAO, independencia } from './independencia'
import { RESERVA_PADRAO, reserva } from './metas'
import { orcamentos } from './orcamento'
import { saude, type Respostas } from './saude'

const REF = '2026-12-16'
const calcular = (d: Dados, respostas: Respostas = {}) => saude(d, REF, reserva(d, REF, RESERVA_PADRAO), independencia(d, REF, INDEPENDENCIA_PADRAO), respostas)
const status = (d: Dados, id: string, respostas: Respostas = {}) => calcular(d, respostas).passagens.flat().find((m) => m.id === id)!.status
const TIPOS = [{ classe: 'Renda Fixa', tipo: 'CDB pós-fixado', indexador: 'Pós · CDI', liquidez_tipica: '', risco: 'Baixo', pode_compor_reserva: 'Sim', tributacao: '', garantia: '', bloqueado: '', descricao: '' }]
/** Uma linha da carteira por mês, com o saldo no fim dele. */
const saldos = (id: string, valores: number[]) => valores.map((saldo, i) => ({ data: `2026-${String(i + 1).padStart(2, '0')}-10`, ativo: id, aporte: i ? saldo - valores[i - 1] : saldo, resgate: 0, saldo, rendimento: 0, retorno: 0 }))
const doze = (de: number, passo: number) => Array.from({ length: 12 }, (_, i) => de + i * passo)

const mercado = { categoria: 'Alimentação', subcategoria: 'Supermercado e Açougue' }
const base = {
  lancamentos: [...todoMes('2026-01', '2026-11', { valor: 10000 }, '05'), ...todoMes('2026-01', '2026-11', { valor: -3000 }), ...todoMes('2026-01', '2026-11', { valor: -1000, ...mercado })],
  ultimaData: REF, tipos: TIPOS,
}
const comReserva = { ...base, ativos: [ativo({ id: 'r' })], carteira: saldos('r', doze(24000, 0)) }

describe('nível de saúde financeira', () => {
  it('só com um mês fechado de lançamentos', () => {
    expect(calcular(dados({ lancamentos: [lanc({ data: '2026-12-02', valor: 100 })], ultimaData: REF })).nivel).toBeNull()
    expect(calcular(dados(base)).nivel).toBe(2)
  })
  it('a confirmar não segura; um não segura', () => {
    expect(status(dados(base), 'nome_limpo')).toBe('confirmar')
    expect(calcular(dados(base), { nome_limpo: true }).nivel).toBe(2)
    expect(calcular(dados(base), { nome_limpo: false }).nivel).toBe(1)
  })
  it('com a reserva completa e sobra, passa para o 3; o que falta é da passagem seguinte', () => {
    const r = calcular(dados(comReserva))
    expect(r.passagens[1].map((m) => m.status)).toEqual(['concluido', 'concluido', 'concluido', 'concluido', 'concluido', 'confirmar'])
    expect(r.nivel).toBe(3)
    expect(r.faltam.map((m) => m.id)).toEqual(['aporte', 'politica', 'diversificacao'])
  })
  it('gastar mais do que ganha é nível 1, mesmo com reserva', () => {
    const d = dados({ ...comReserva, lancamentos: [...base.lancamentos, ...todoMes('2026-09', '2026-11', { valor: -9000 }, '12')] })
    expect([status(d, 'caixa'), calcular(d).nivel]).toEqual(['pendente', 1])
  })
})

describe('marcos', () => {
  const com = (extra: ReturnType<typeof lanc>[], d: Partial<Dados> = {}) => dados({ ...base, ...d, lancamentos: [...base.lancamentos, ...extra] })
  const juros = (data: string) => lanc({ data, valor: -80, categoria: 'Dívidas', subcategoria: 'Juros e rotativo do cartão', segmento: 'Dívidas' })
  it('juros do cartão: no último mês fechado ou depois, pendente; só antes, em andamento', () => {
    expect([status(com([juros('2026-11-10')]), 'juros'), status(com([juros('2026-09-10')]), 'juros'), status(com([juros('2026-05-10')]), 'juros')]).toEqual(['pendente', 'andamento', 'concluido'])
  })
  it('dívida sem credor não está mapeada; gasto em dívida sem cadastro também não', () => {
    const cheia = divida({ saldo_devedor: '5000', parcela_valor: '500', parcelas_total: '24', parcelas_pagas: '12', taxa_mensal: '2', dia_vencimento: '15', inicio: '2025-12' })
    const pagas = todoMes('2026-01', '2026-11', { valor: -500, categoria: 'Dívidas', subcategoria: 'Empréstimo pessoal', segmento: 'Dívidas' }, '15')
    expect(status(com(pagas, { dividas: [cheia] }), 'mapeadas')).toBe('concluido')
    expect(status(com(pagas, { dividas: [{ ...cheia, credor: '' }] }), 'mapeadas')).toBe('andamento')
    expect(status(com(pagas), 'mapeadas')).toBe('andamento')
    // parcela prevista que não aparece nos lançamentos: pergunta em vez de acusar atraso
    expect([status(com(pagas, { dividas: [cheia] }), 'em_dia'), status(com([], { dividas: [cheia] }), 'em_dia'), status(com([], { dividas: [cheia] }), 'em_dia', { em_dia: false })]).toEqual(['concluido', 'confirmar', 'pendente'])
  })
  it('dívida nova: cara reprova, barata não', () => {
    const nova = (taxa: string) => com([], { dividas: [divida({ saldo_devedor: '5000', taxa_mensal: taxa, inicio: '2026-11', dia_vencimento: '15' })] })
    expect([status(nova('6'), 'sem_divida_cara'), status(nova('1.8'), 'sem_divida_cara')]).toEqual(['pendente', 'concluido'])
  })
  it('reserva presa ou em ativo arriscado não está bem aplicada', () => {
    expect(status(dados({ ...comReserva, ativos: [ativo({ id: 'r', liquidez: 'No vencimento' })] }), 'reserva_bem')).toBe('andamento')
    expect(status(dados({ ...comReserva, tipos: [{ ...TIPOS[0], risco: 'Alto' }] }), 'reserva_bem')).toBe('andamento')
  })
  it('aporte fora da reserva conta para o longo prazo, venha do extrato ou da carteira', () => {
    const doExtrato = todoMes('2026-09', '2026-11', { valor: -300, tipo: 'movimentacao', categoria: 'Futuro · Aportes', subcategoria: 'Aporte em investimentos' })
    const naReserva = todoMes('2026-09', '2026-11', { valor: -300, tipo: 'movimentacao', categoria: 'Futuro · Aportes', subcategoria: 'Aporte na reserva de emergência' })
    expect([status(com(doExtrato), 'aporte'), status(com(naReserva), 'aporte'), status(com(doExtrato.slice(1)), 'aporte')]).toEqual(['concluido', 'pendente', 'andamento'])
    expect(status(dados({ ...base, ativos: [ativo({ id: 'x', finalidade: 'Longo prazo' })], carteira: saldos('x', doze(1000, 200)) }), 'aporte')).toBe('concluido')
  })
  it('renda passiva soma os aluguéis; a do trabalho cai na mesma medida', () => {
    const alugueis = todoMes('2026-01', '2026-11', { valor: 5000, categoria: 'Aluguéis e Direitos', subcategoria: 'Aluguel recebido' }, '06')
    const subs = [...SUBS.map((s) => (s.subcategoria === 'Salário' ? { ...s, tipo_renda: 'Ativa' } : s)), sub('receita', 'Aluguéis e Direitos', 'Aluguel recebido', { tipo_renda: 'Passiva', renda_passiva: 'Sim' })]
    const r = calcular(com(alugueis, { subcategorias: subs }))
    expect(r.indicadores.passiva).toBeCloseTo(5000 / 4000, 6)
    expect(status(com(alugueis, { subcategorias: subs }), 'renda_ativa')).toBe('pendente') // 2/3 ainda vêm do trabalho
  })
})

describe('receita e gastos cadastrados num intervalo', () => {
  it('só os meses que têm valor entram, e o mês aberto conta inteiro', () => {
    const linha = (tipo: string, valor_mensal: string, vigencia_inicio: string) => ({ tipo, categoria: tipo === 'receita' ? 'Salário e Trabalho' : 'Moradia', subcategoria: '', valor_mensal, vigencia_inicio })
    const o = orcamentos(dados({ ...base, orcamento: [linha('despesa', '3000', '2026-11'), linha('receita', '10000', '2026-10')] }))
    expect(o.cadastradoEntre('despesa', '2026-01-01', REF)).toEqual({ valor: 6000, meses: new Set(['2026-11', '2026-12']) })
    expect(o.cadastradoEntre('receita', '2026-01-01', REF)).toEqual({ valor: 30000, meses: new Set(['2026-10', '2026-11', '2026-12']) })
    expect(o.cadastradoEntre('despesa', '2026-11-01', '2026-11-15').valor).toBeCloseTo(1500, 6)
  })
})
