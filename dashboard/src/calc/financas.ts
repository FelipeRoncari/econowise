import type { Ativo, Dados, Lancamento } from '@/dados/carregar'
import { chavePeriodo, type Agrupamento, type Periodo } from '@/lib/periodos'

export const noPeriodo = (data: string, p: Periodo) => data >= p.inicio && data <= p.fim

/** Receita ou despesa (movimentações e investimentos ficam fora de receitas, despesas e balanço). */
export const ehReceita = (l: Lancamento) => l.tipo === 'receita'
export const ehDespesa = (l: Lancamento) => l.tipo === 'despesa'

/** Valor positivo de uma receita ou despesa (despesa vem negativa no CSV). */
export const valorAbs = (l: Lancamento) => (l.tipo === 'despesa' ? -l.valor : l.valor)

export const ehFixa = (l: Lancamento) => l.periodicidade === 'Fixa'
export const ehReserva = (a: Ativo) => a.finalidade === 'Reserva'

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

export type Patrimonio = {
  caixa: (d: string) => number
  investido: (d: string) => number
  dividas: number // saldo devedor cadastrado hoje (dividas.csv)
  pl: (d: string) => number
  rendimento: (ini: string, fim: string) => number
  aportes: (ini: string, fim: string) => number
  resgates: (ini: string, fim: string) => number
  rentabilidade: (ini: string, fim: string) => number
  referenciaAcumulada: (ini: string, fim: string) => number
}

/**
 * Caixa = saldo inicial das contas + lançamentos de extrato (sem os derivados).
 * Investido = saldo da carteira (dados/mercado/rentabilidade_diaria.csv).
 * Patrimônio líquido hoje = caixa + investido − dívidas; para trás, varia com receitas − despesas + rendimentos.
 */
export function patrimonio(d: Dados): Patrimonio {
  const contas = new Map(d.contas.map((c) => [c.id, c]))
  const movCaixa: { data: string; valor: number }[] = []
  for (const c of d.contas) movCaixa.push({ data: c.data_saldo_inicial, valor: Number(c.saldo_inicial) || 0 })
  for (const l of d.lancamentos) {
    const c = contas.get(l.conta)
    if (!c || l.derivado || l.data <= c.data_saldo_inicial) continue
    movCaixa.push({ data: l.data, valor: l.valor })
  }
  const caixa = acumulador(movCaixa)

  const cart = d.carteira.filter((x) => x.ativo === 'carteira')
  const saldoDatas = cart.map((x) => x.data)
  const investido = (dia: string) => {
    let lo = 0
    let hi = saldoDatas.length - 1
    let r = -1
    while (lo <= hi) {
      const m = (lo + hi) >> 1
      if (saldoDatas[m] <= dia) {
        r = m
        lo = m + 1
      } else hi = m - 1
    }
    return r < 0 ? 0 : cart[r].saldo
  }
  const rend = acumulador(cart.map((x) => ({ data: x.data, valor: x.rendimento })))
  const apo = acumulador(cart.map((x) => ({ data: x.data, valor: x.aporte })))
  const res = acumulador(cart.map((x) => ({ data: x.data, valor: x.resgate })))
  const entre = (f: (d: string) => number) => (ini: string, fim: string) => f(fim) - f(antes(ini))

  const dividas = d.dividas.filter((x) => x.status === 'ativo').reduce((s, x) => s + (Number(x.saldo_devedor) || 0), 0)

  const fluxo = acumulador(
    d.lancamentos.filter((l) => l.tipo === 'receita' || l.tipo === 'despesa').map((l) => ({ data: l.data, valor: l.valor })),
  )
  const ref = d.ultimaData
  const plRef = caixa(ref) + investido(ref) - dividas
  const pl = (dia: string) => plRef - (fluxo(ref) - fluxo(dia)) - (rend(ref) - rend(dia))

  const rentabilidade = (ini: string, fim: string) => {
    let p = 1
    for (const x of cart) if (x.data >= ini && x.data <= fim) p *= 1 + x.retorno
    return p - 1
  }
  const referenciaAcumulada = (ini: string, fim: string) => {
    let p = 1
    for (const [dia, t] of d.referencia.taxas) if (dia >= ini && dia <= fim) p *= 1 + t
    return p - 1
  }

  return {
    caixa,
    investido,
    dividas,
    pl,
    rendimento: entre(rend),
    aportes: entre(apo),
    resgates: entre(res),
    rentabilidade,
    referenciaAcumulada,
  }
}

/** Dia anterior (ISO). */
export function antes(iso: string): string {
  const d = new Date(`${iso}T12:00:00`)
  d.setDate(d.getDate() - 1)
  return d.toISOString().slice(0, 10)
}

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
