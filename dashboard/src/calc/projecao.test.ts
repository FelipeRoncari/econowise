import { expect, it } from 'vitest'
import { compromissos, contasAPagar } from './compromissos'
import { dados, divida, lanc, todoMes } from './ficticio.test-util'
import { chaveDespesa, recorrentes } from './fluxos'
import { projecaoDoMes } from './projecao'

it('projeção do mês: variáveis no ritmo diário e conta fixa que ainda não caiu', () => {
  const ls = [
    ...todoMes('2026-09', '2026-12', { valor: -1000 }, '05'),
    ...todoMes('2026-09', '2026-11', { valor: -200, subcategoria: 'Condomínio' }, '20'),
    lanc({ data: '2026-12-10', valor: -310, categoria: 'Alimentação', subcategoria: 'Delivery', periodicidade: 'Variável' }),
    lanc({ data: '2026-12-28', valor: -999 }), // depois de `ref`: ainda não aconteceu
  ]
  const ref = '2026-12-10'
  const fixas = recorrentes(ls, 'despesa', ref, chaveDespesa, (l) => l.instituicao, 1.5)
  const p = projecaoDoMes(ls, ref, fixas)
  expect(p).toEqual({ gasto: 1310, porDia: 31, restantes: 21, aLancar: 200, projecao: 1310 + 31 * 21 + 200 })
  // as categorias somadas dão o mês inteiro
  const da = (c: string) => projecaoDoMes(ls.filter((l) => l.categoria === c), ref, fixas.filter((r) => r.categoria === c)).projecao
  expect(da('Moradia') + da('Alimentação')).toBeCloseTo(p.projecao)
})

it('projeção do mês: parcela entra uma vez, sem virar ritmo diário', () => {
  const compra = (data: string, parcela: string, valor: number, descricao: string) => lanc({ data, valor, parcela, descricao, subcategoria: 'Móveis e utilidades do lar', periodicidade: 'Variável' })
  const ls = [
    compra('2026-10-08', '3/10', -300, 'Sofá'), compra('2026-11-08', '4/10', -300, 'Sofá'), compra('2026-12-08', '5/10', -300, 'Sofá'),
    compra('2026-11-20', '2/6', -90, 'Fogão'), compra('2026-11-20', '6/6', -70, 'Mesa'), // a 3/6 cai no dia 20; a mesa acabou
    lanc({ data: '2026-12-02', valor: -50, categoria: 'Alimentação', subcategoria: 'Delivery', periodicidade: 'Variável' }),
  ]
  expect(projecaoDoMes(ls, '2026-12-10', [])).toEqual({ gasto: 350, porDia: 5, restantes: 21, aLancar: 90, projecao: 350 + 5 * 21 + 90 })
  expect(projecaoDoMes(ls, '2026-12-05', []).aLancar).toBe(390) // a do sofá também ainda vai cair
})

it('a pagar: parcela de dívida vem do cadastro, sem contar de novo o lançamento repetido', () => {
  const emprestimo = { categoria: 'Dívidas', subcategoria: 'Empréstimo pessoal', segmento: 'Dívidas' }
  const lancamentos = [...todoMes('2026-08', '2026-11', { valor: -500, ...emprestimo }, '20'), ...todoMes('2026-08', '2026-12', { valor: -1000, subcategoria: 'Aluguel' }, '05')]
  const cadastro = divida({ nome: 'Empréstimo', parcela_valor: '500', saldo_devedor: '1000', parcelas_total: '10', parcelas_pagas: '8', dia_vencimento: '20', data_saldo: '2026-12-10' })
  const com = contasAPagar(dados({ lancamentos, dividas: [cadastro], ultimaData: '2026-12-10' }))
  expect(com.map((r) => [r.nome, r.valorMensal, Math.round(r.porAno ?? 0), r.proximas.map((p) => p.data)])).toEqual([
    ['Aluguel', 1000, 0, ['2027-01-05']],
    ['Empréstimo', 500, 1000, ['2026-12-20']], // faltam duas parcelas: o ano soma só elas
  ])
  // sem cadastro, vale o lançamento que se repete, e ele também compromete a renda
  const sem = dados({ lancamentos, ultimaData: '2026-12-10' })
  expect(contasAPagar(sem).map((r) => [r.nome, r.proximas.map((p) => p.data)])).toEqual([['Aluguel', ['2027-01-05']], ['Empréstimo pessoal', ['2026-12-20']]])
  expect(compromissos(sem).proximo).toMatchObject({ fixas: 1000, dividas: 500 })
})
