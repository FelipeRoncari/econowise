import type { Dados } from '@/dados/carregar'
import { somarDias } from '@/lib/datas'
import { nome } from '@/lib/idioma'
import { carteira } from './carteira'
import { cartoes } from './cartoes'
import { dividas } from './dividas'
import { acumulador, antes, ehAporte, ehDespesa, ehReceita } from './financas'

const AMORTIZACAO = nome('Amortização extra de dívida')

export type Patrimonio = ReturnType<typeof montar>
const guardados = new WeakMap<Dados, Patrimonio>()

/**
 * Patrimônio líquido no último dia com dados = caixa + investimentos − dívidas − cartões (faturas em aberto e parcelas que faltam).
 * Para trás, varia com receitas − despesas + rendimentos + a parte das parcelas que abateu dívida: ela sai do caixa, mas diminui o que se deve.
 */
export function patrimonio(d: Dados): Patrimonio {
  let p = guardados.get(d)
  if (!p) guardados.set(d, (p = montar(d)))
  return p
}

function montar(d: Dados) {
  const hoje = d.ultimaData
  const contas = new Map(d.contas.map((c) => [c.id, c]))
  const caixa = acumulador([
    ...d.contas.map((c) => ({ data: c.data_saldo_inicial, valor: Number(c.saldo_inicial) || 0 })),
    ...d.lancamentos.filter((l) => !l.derivado && contas.has(l.conta) && l.data > contas.get(l.conta)!.data_saldo_inicial).map((l) => ({ data: l.data, valor: l.valor })),
  ])
  const investimentos = carteira(d).total
  const v = dividas(d)
  const composicao = { investido: investimentos.saldo(hoje), caixa: caixa(hoje), dividas: v.saldo, cartoes: cartoes(d).ativos.reduce((s, c) => s + c.usado, 0) }
  const plHoje = composicao.investido + composicao.caixa - composicao.dividas - composicao.cartoes

  const receitas = acumulador(d.lancamentos.filter(ehReceita).map((l) => ({ data: l.data, valor: l.valor })))
  const despesas = acumulador(d.lancamentos.filter(ehDespesa).map((l) => ({ data: l.data, valor: -l.valor })))
  const abatido = acumulador([
    ...v.todas.flatMap((x) => [...x.vencimentos.map((p) => ({ data: p.data, valor: p.amortizacao })), ...(x.quitacao ? [{ data: x.quitacao.data, valor: x.quitacao.valor }] : [])]),
    // a amortização extra é movimentação: não entrou nas despesas, então não há o que devolver
    ...d.lancamentos.filter((l) => ehAporte(l) && l.subcategoria === AMORTIZACAO).map((l) => ({ data: l.data, valor: l.valor })),
  ])
  /** O que mudou o patrimônio entre dois dias, os dois inclusive. */
  const entre = (ini: string, fim: string) => {
    const [de, ate] = [antes(ini), fim < hoje ? fim : hoje]
    if (ate <= de) return { receitas: 0, despesas: 0, rendimento: 0, abatido: 0, total: 0 }
    const r = { receitas: receitas(ate) - receitas(de), despesas: despesas(ate) - despesas(de), rendimento: investimentos.rendimento(ini, ate), abatido: abatido(ate) - abatido(de) }
    return { ...r, total: r.receitas - r.despesas + r.rendimento + r.abatido }
  }
  return {
    caixa,
    investimentos,
    composicao,
    entre,
    pl: (dia: string) => (dia >= hoje ? plHoje : plHoje - entre(somarDias(dia, 1), hoje).total),
  }
}
