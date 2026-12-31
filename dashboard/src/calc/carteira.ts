import type { Dados, DiaCarteira } from '@/dados/carregar'
import { diasEntre, diasNoMes, fimDoMes, mesDe, mesesDoIntervalo } from '@/lib/datas'
import { antes } from './financas'

/**
 * Carteira de investimentos, a partir de mercado/rentabilidade_diaria.csv: uma linha por ativo e dia, com o rendimento já calculado.
 * Um grupo de ativos rende como um só. No dia em que um deles não tem linha (aporte de outro num feriado), vale o último saldo dele.
 */
export type Serie = {
  primeiro: string // primeiro dia com dinheiro aplicado; '' se nunca teve
  saldo: (dia: string) => number
  aportes: (ini: string, fim: string) => number
  resgates: (ini: string, fim: string) => number
  rendimento: (ini: string, fim: string) => number
  rentabilidade: (ini: string, fim: string) => number
  /** Taxa de referência nos mesmos dias em que havia dinheiro aplicado. */
  referencia: (ini: string, fim: string) => number
}

function serie(ativos: DiaCarteira[][], taxas: Map<string, number>): Serie {
  const datas = [...new Set(ativos.flatMap((ls) => ls.map((l) => l.data)))].sort()
  const proxima = ativos.map(() => 0)
  const ultimo = ativos.map(() => 0)
  const acumulado = { saldo: [] as number[], aportes: [] as number[], resgates: [] as number[], rendimento: [] as number[], retorno: [] as number[], referencia: [] as number[] }
  const soma = { aportes: 0, resgates: 0, rendimento: 0, retorno: 0, referencia: 0 } // retornos em logaritmo: somar é o mesmo que multiplicar
  let primeiro = ''
  for (const data of datas) {
    let base = 0
    let rendimento = 0
    ativos.forEach((ls, i) => {
      const l = ls[proxima[i]]
      if (l?.data !== data) {
        base += ultimo[i]
        return
      }
      proxima[i]++
      ultimo[i] = l.saldo
      base += l.retorno ? l.rendimento / l.retorno : Math.max(0, l.saldo - l.rendimento)
      rendimento += l.rendimento
      soma.aportes += l.aporte
      soma.resgates += l.resgate
    })
    soma.rendimento += rendimento
    if (base > 0.005) {
      primeiro ||= data
      soma.retorno += Math.log1p(Math.max(-0.999999, rendimento / base))
      soma.referencia += Math.log1p(taxas.get(data) ?? 0)
    }
    acumulado.saldo.push(ultimo.reduce((a, b) => a + b, 0))
    for (const k of ['aportes', 'resgates', 'rendimento', 'retorno', 'referencia'] as const) acumulado[k].push(soma[k])
  }

  /** Valor de `v` no último dia com dado até `dia`. */
  const em = (v: number[], dia: string) => {
    let [de, ate] = [0, datas.length]
    while (de < ate) {
      const meio = (de + ate) >> 1
      if (datas[meio] <= dia) de = meio + 1
      else ate = meio
    }
    return de ? v[de - 1] : 0
  }
  const entre = (v: number[]) => (ini: string, fim: string) => em(v, fim) - em(v, antes(ini))
  const [retorno, referencia] = [entre(acumulado.retorno), entre(acumulado.referencia)]
  return {
    primeiro,
    saldo: (dia) => em(acumulado.saldo, dia),
    aportes: entre(acumulado.aportes),
    resgates: entre(acumulado.resgates),
    rendimento: entre(acumulado.rendimento),
    rentabilidade: (ini, fim) => Math.expm1(retorno(ini, fim)),
    referencia: (ini, fim) => Math.expm1(referencia(ini, fim)),
  }
}

export type Carteira = { total: Serie; ativo: (id: string) => Serie; grupo: (ids: string[]) => Serie }

const guardadas = new WeakMap<Dados, Carteira>()

export function carteira(d: Dados): Carteira {
  let c = guardadas.get(d)
  if (!c) guardadas.set(d, (c = montar(d)))
  return c
}

function montar(d: Dados): Carteira {
  const linhas = new Map<string, DiaCarteira[]>()
  for (const l of d.carteira) {
    if (l.ativo === 'carteira') continue
    if (!linhas.has(l.ativo)) linhas.set(l.ativo, [])
    linhas.get(l.ativo)!.push(l)
  }
  const prontos = new Map<string, Serie>()
  const grupo = (ids: string[]) => {
    const k = [...new Set(ids)].sort().join('|')
    if (!prontos.has(k)) prontos.set(k, serie(ids.map((id) => linhas.get(id) ?? []), d.referencia.taxas))
    return prontos.get(k)!
  }
  return { total: grupo([...linhas.keys()]), ativo: (id) => grupo([id]), grupo }
}

/** Inflação de um intervalo de dias. No mês cortado, entra a parte dos dias. null se falta algum mês. */
export function inflacaoEntre(d: Dados, ini: string, fim: string): number | null {
  let p = 1
  for (const mes of mesesDoIntervalo(ini, fim)) {
    const m = d.inflacao.mensal.get(mes)
    if (m === undefined) return null
    const de = ini > `${mes}-01` ? ini : `${mes}-01`
    const ate = fim < fimDoMes(mes) ? fim : fimDoMes(mes)
    p *= (1 + m) ** ((diasEntre(de, ate) + 1) / diasNoMes(mes))
  }
  return p - 1
}

/** Rentabilidade acima da inflação, até o último mês com o índice publicado. null sem índice ou sem dinheiro aplicado. */
export function rentabilidadeReal(d: Dados, s: Serie, ini: string, fim: string): { valor: number; inflacao: number; ate: string } | null {
  const ultimo = [...d.inflacao.mensal.keys()].at(-1)
  if (!s.primeiro || !ultimo) return null
  const de = ini > s.primeiro ? ini : s.primeiro
  const ate = fim < fimDoMes(ultimo) ? fim : fimDoMes(ultimo)
  if (ate < de || diasEntre(de, ate) < 27) return null // menos de um mês: a inflação de poucos dias não diz nada
  const inflacao = inflacaoEntre(d, de, ate)
  return inflacao === null ? null : { valor: (1 + s.rentabilidade(de, ate)) / (1 + inflacao) - 1, inflacao, ate }
}

/** Média do que entrou menos o que saiu nos últimos `n` meses fechados antes de `ref`, contando só os meses em que já havia aplicação. */
export function aporteMensal(s: Serie, ref: string, n = 3): number {
  const fechados = mesesDoIntervalo(s.primeiro || ref, ref).filter((m) => m < mesDe(ref)).slice(-n)
  if (!s.primeiro || !fechados.length) return 0
  const [ini, fim] = [`${fechados[0]}-01`, fimDoMes(fechados.at(-1)!)]
  return (s.aportes(ini, fim) - s.resgates(ini, fim)) / fechados.length
}
