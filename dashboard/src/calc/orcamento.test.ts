import { describe, expect, it } from 'vitest'
import { dados, divida, lanc, todoMes } from './ficticio.test-util'
import { gastoFixo, orcamentos, regua, ritmoDoMes, situacao, vigentes } from './orcamento'

const linha = (tipo: string, categoria: string, subcategoria: string, valor_mensal: string, vigencia_inicio = '2026-01-01') => ({ tipo, categoria, subcategoria, valor_mensal, vigencia_inicio })
const gastos = [
  ...todoMes('2026-09', '2026-11', { valor: -300, categoria: 'Alimentação', subcategoria: 'Supermercado e Açougue' }),
  ...todoMes('2026-09', '2026-11', { valor: -100, categoria: 'Alimentação', subcategoria: 'Delivery', segmento: 'Supérfluos', periodicidade: 'Variável' }),
]

describe('valores que valem no mês', () => {
  it('fica a linha mais recente já começada; vazio e zero não contam', () => {
    const o = [linha('despesa', 'Moradia', '', '1000'), linha('despesa', 'Moradia', '', '1200', '2026-06-01'), linha('despesa', 'Saúde', '', ''), linha('despesa', 'Pets', '', '90'), linha('despesa', 'Pets', '', '0', '2026-03-01')]
    expect(vigentes(o, '2026-05').map((x) => [x.categoria, x.valor])).toEqual([['Moradia', 1000]])
    expect(vigentes(o, '2026-06')[0].valor).toBe(1200)
    expect(vigentes(o, '2025-12')).toEqual([])
  })
})

describe('plano do mês', () => {
  it('orçamento da categoria inteira se divide entre os segmentos pelo que se gastou', () => {
    const p = orcamentos(dados({ lancamentos: gastos, orcamento: [linha('despesa', 'Alimentação', '', '800')], ultimaData: '2026-12-16' })).doMes('2026-12')!
    expect(p.itens.map((i) => [i.segmento, Math.round(i.valor)])).toEqual([['Essenciais', 600], ['Supérfluos', 200]])
    expect(p.gastos).toBeCloseTo(800)
  })
  it('valor por subcategoria é exato, e a categoria é o total', () => {
    const o = [linha('despesa', 'Alimentação', '', '800'), linha('despesa', 'Alimentação', 'Delivery', '250')]
    const p = orcamentos(dados({ lancamentos: gastos, orcamento: o, ultimaData: '2026-12-16' })).doMes('2026-12')!
    expect(p.itens.map((i) => [i.segmento, Math.round(i.valor)])).toEqual([['Essenciais', 550], ['Supérfluos', 250]])
  })
  it('subcategorias acima do total da categoria: vale a soma delas', () => {
    const o = [linha('despesa', 'Alimentação', '', '100'), linha('despesa', 'Alimentação', 'Delivery', '250')]
    expect(orcamentos(dados({ lancamentos: gastos, orcamento: o })).doMes('2026-12')!.gastos).toBe(250)
  })
  it('sem gasto anterior, divide pelo número de subcategorias; dívida é sempre do segmento Dívidas', () => {
    const p = orcamentos(dados({ orcamento: [linha('despesa', 'Moradia', '', '100'), linha('despesa', 'Dívidas', '', '70')] })).doMes('2026-12')!
    expect(p.itens.map((i) => [i.segmento, i.valor]).sort()).toEqual([['Dívidas', 70], ['Essenciais', 50], ['Necessários', 50]])
  })
  it('antes de o orçamento começar não há plano', () => {
    expect(orcamentos(dados({ orcamento: [linha('despesa', 'Moradia', '', '100', '2026-06-01')] })).doMes('2026-05')).toBeNull()
  })
})

describe('receita prevista', () => {
  const salarios = [...todoMes('2026-09', '2026-11', { valor: 5000 }), lanc({ data: '2026-11-30', valor: 3000, subcategoria: '13º salário' }), lanc({ data: '2026-10-02', valor: 900, categoria: 'Entradas Extraordinárias', subcategoria: 'Venda de bens usados' })]
  it('sem cadastro, é a média do que se repete: 13º e venda de bens não entram', () => {
    const p = orcamentos(dados({ lancamentos: salarios, ultimaData: '2026-12-16' })).sugerido()
    expect([p.receita, p.receitaCadastrada]).toEqual([5000, false])
    expect([...p.receitas]).toEqual([['Salário e Trabalho', 5000]])
  })
  it('cadastrada na categoria e na subcategoria: a categoria já inclui, e não soma duas vezes', () => {
    const o = [linha('receita', 'Salário e Trabalho', '', '6000'), linha('receita', 'Salário e Trabalho', 'Salário', '5000'), linha('receita', 'Autônomo e PJ', 'Comissões', '700'), linha('despesa', 'Moradia', '', '100')]
    const p = orcamentos(dados({ orcamento: o })).doMes('2026-12')!
    expect([[...p.receitas], p.receita]).toEqual([[['Salário e Trabalho', 6000], ['Autônomo e PJ', 700]], 6700])
  })
  it('o que chega por fora da previsão é separado', () => {
    const d = dados({ lancamentos: [...salarios, lanc({ data: '2026-12-05', valor: 5000 }), lanc({ data: '2026-12-12', valor: 2500, subcategoria: '13º salário' })], ultimaData: '2026-12-16' })
    expect(orcamentos(d).recebido('2026-12-16')).toEqual({ previsto: 5000, extra: 2500 })
  })
})

describe('sugestão para quem não cadastrou', () => {
  it('média por categoria dos 3 meses fechados; dívida pela parcela', () => {
    const p = orcamentos(dados({ lancamentos: [...gastos, ...todoMes('2026-09', '2026-11', { valor: -999, categoria: 'Dívidas', subcategoria: 'Empréstimo pessoal', segmento: 'Dívidas' })], dividas: [divida({ parcela_valor: '640' })], ultimaData: '2026-12-16' })).sugerido()
    expect(Object.fromEntries(p.itens.map((i) => [`${i.categoria} ${i.segmento}`, Math.round(i.valor)]))).toEqual({ 'Dívidas Dívidas': 640, 'Alimentação Essenciais': 300, 'Alimentação Supérfluos': 100 })
  })
  it('com um mês só de dados, a média é dele', () => {
    expect(orcamentos(dados({ lancamentos: [lanc({ data: '2026-11-10', valor: -900 })], ultimaData: '2026-12-16' })).sugerido().gastos).toBe(900)
  })
})

describe('orçado de um intervalo', () => {
  const o = orcamentos(dados({ orcamento: [linha('despesa', 'Moradia', '', '3100'), linha('movimentacao', 'Futuro · Aportes', 'Aporte em investimentos', '310')], ultimaData: '2026-12-16' }))
  it('mês aberto conta inteiro; mês fechado cortado pelo filtro, em dias', () => {
    expect(o.entre('2026-01-01', '2026-12-16').gastos).toBeCloseTo(3100 * 12)
    expect(o.entre('2026-01-01', '2026-01-10').gastos).toBeCloseTo(1000)
    expect(o.entre('2026-01-01', '2026-01-10').totalFuturo).toBeCloseTo(100)
  })
  it('semana e dia são proporcionais até no mês aberto', () => {
    expect(o.entre('2026-12-16', '2026-12-16', false).gastos).toBeCloseTo(100)
    expect(o.entre('2026-11-30', '2026-12-06', false).gastos).toBeCloseTo(3100 / 30 + 600)
  })
})

describe('situação e régua', () => {
  it('gasto variável segue o ritmo; a parte fixa é esperada inteira; futuro é o contrário', () => {
    expect(ritmoDoMes('2026-11-15')).toBe(0.5)
    expect([situacao(100, 54, 0.5, 'gasto'), situacao(100, 56, 0.5, 'gasto')]).toEqual(['no_ritmo', 'acima'])
    expect([situacao(100, 100, 0.5, 'gasto', 100), situacao(100, 101, 0.5, 'gasto', 101)]).toEqual(['no_ritmo', 'acima'])
    // 60 de aluguel e 40 de mercado: na metade do mês se espera 60 + 20
    expect([situacao(100, 80, 0.5, 'gasto', 60), situacao(100, 90, 0.5, 'gasto', 60)]).toEqual(['no_ritmo', 'acima'])
    expect([situacao(100, 40, 0.5, 'futuro'), situacao(100, 60, 0.5, 'futuro'), situacao(100, 100, 1, 'futuro')]).toEqual(['abaixo', 'no_ritmo', 'no_ritmo'])
    expect([situacao(0, 10, 0.5, 'gasto'), situacao(0, 0, 0.5, 'gasto')]).toEqual(['acima', 'no_ritmo'])
  })
  it('necessidades têm dívidas e necessários; limites sobre a receita prevista', () => {
    const p = orcamentos(dados({ orcamento: [linha('receita', 'Salário e Trabalho', 'Salário', '10000'), linha('despesa', 'Dívidas', '', '1000'), linha('despesa', 'Moradia', 'Aluguel', '3000'), linha('despesa', 'Alimentação', 'Delivery', '500'), linha('movimentacao', 'Futuro · Aportes', 'Aporte em investimentos', '2500')] })).doMes('2026-12')!
    expect(regua(p).map((g) => [g.planejado, g.limite])).toEqual([[4000, 5000], [500, 3000], [2500, 2000]])
  })
  it('gasto fixo soma só as contas fixas', () => {
    const variavel = { valor: -100, periodicidade: 'Variável' }
    expect(gastoFixo([lanc({ data: '2026-12-01', valor: -900 }), lanc({ data: '2026-12-02', ...variavel }), lanc({ data: '2026-12-02', parcela: '2/6', ...variavel })])).toBe(1_000)
  })
})
