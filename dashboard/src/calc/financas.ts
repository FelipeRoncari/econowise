import type { Ativo, Lancamento } from '@/dados/carregar'
import { somarDias } from '@/lib/datas'
import { nome } from '@/lib/idioma'
import { chavePeriodo, type Agrupamento, type Periodo } from '@/lib/periodos'

export const noPeriodo = (data: string, p: Periodo) => data >= p.inicio && data <= p.fim

/** Receita ou despesa (movimentações e investimentos ficam fora de receitas, despesas e balanço). */
export const ehReceita = (l: Lancamento) => l.tipo === 'receita'
export const ehDespesa = (l: Lancamento) => l.tipo === 'despesa'
/** Falta classificar: sem tipo, não é receita nem despesa. Pode ser uma transferência ou o pagamento de uma fatura, que contariam duas vezes. */
export const foraDosTotais = (l: Lancamento) => !l.tipo

/** Valor positivo de uma receita ou despesa (despesa vem negativa no CSV). */
export const valorAbs = (l: Lancamento) => (l.tipo === 'despesa' ? -l.valor : l.valor)

export const ehFixa = (l: Lancamento) => l.periodicidade === 'Fixa'
/** Cai uma vez no mês, em valor já conhecido: conta fixa ou parcela. Não segue o ritmo dos dias. */
export const caiDeUmaVez = (l: Lancamento) => ehFixa(l) || l.parcela !== ''
export const ehReserva = (a: Ativo) => a.finalidade === 'Reserva'

const FUTURO = nome('Futuro · Aportes')
/** Dinheiro separado para o futuro (reserva, metas, investimentos): sai da conta, mas não é despesa. */
export const ehAporte = (l: Lancamento) => l.tipo === 'movimentacao' && l.categoria === FUTURO

/** Soma `valor(l)` por chave de período. */
export function somaPorPeriodo(ls: Lancamento[], agr: Agrupamento, valor: (l: Lancamento) => number = valorAbs) {
  const m = new Map<string, number>()
  for (const l of ls) {
    const k = chavePeriodo(l.data, agr)
    m.set(k, (m.get(k) ?? 0) + valor(l))
  }
  return m
}

export function soma(ls: Lancamento[], valor: (l: Lancamento) => number = valorAbs) {
  let s = 0
  for (const l of ls) s += valor(l)
  return s
}

/** Mês (AAAA-MM) anterior. */
export function mesAnterior(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`
}

/** Função acumulada: f(d) = soma dos valores com data <= d. */
export function acumulador(pontos: { data: string; valor: number }[]): (d: string) => number {
  const ord = [...pontos].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0))
  const datas: string[] = []
  const somas: number[] = []
  let s = 0
  for (const p of ord) {
    s += p.valor
    if (datas.length && datas[datas.length - 1] === p.data) somas[somas.length - 1] = s
    else {
      datas.push(p.data)
      somas.push(s)
    }
  }
  return (d: string) => {
    let lo = 0
    let hi = datas.length - 1
    let r = -1
    while (lo <= hi) {
      const m = (lo + hi) >> 1
      if (datas[m] <= d) {
        r = m
        lo = m + 1
      } else hi = m - 1
    }
    return r < 0 ? 0 : somas[r]
  }
}

/** Dia anterior (ISO). */
export const antes = (iso: string) => somarDias(iso, -1)

/** Primeiro dia da chave de período (para limitar ao início do filtro). */
export function inicioDaChave(chave: string, agr: Agrupamento): string {
  switch (agr) {
    case 'ano':
      return `${chave}-01-01`
    case 'trimestre':
      return `${chave.slice(0, 4)}-${String((Number(chave.slice(6)) - 1) * 3 + 1).padStart(2, '0')}-01`
    case 'mes':
      return `${chave}-01`
    default:
      return chave
  }
}
