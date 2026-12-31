import type { Dados } from '@/dados/carregar'
import { mesDe, somarMeses } from '@/lib/datas'
import { aporteMensal, carteira } from './carteira'
import { custoEssencial } from './metas'
import { orcamentos } from './orcamento'

/** Escolhas da pessoa em "Configurar Meta". null: automático. Tudo em valores de hoje, e a rentabilidade é acima da inflação. */
export type ConfigIndependencia = { custo: number | null; meta: number | null; aporte: number | null; real: number }
export const INDEPENDENCIA_PADRAO: ConfigIndependencia = { custo: null, meta: null, aporte: null, real: 0.045 }

/** Retirar 4% ao ano do patrimônio: por isso a meta é 25 vezes o custo do ano. */
export const RETIRADA = 0.04
const DISTANCIA = 0.015 // dos cenários conservador e otimista para o base
const ANOS_MAX = 100

const aoMes = (ano: number) => (1 + ano) ** (1 / 12) - 1
/** Saldo depois de `n` meses, com o aporte no fim de cada mês. */
export const saldoFuturo = (hoje: number, aporte: number, taxaAno: number, n: number) => {
  const i = aoMes(taxaAno)
  return i ? hoje * (1 + i) ** n + (aporte * ((1 + i) ** n - 1)) / i : hoje + aporte * n
}
/** Em quantos meses o saldo chega à meta. null: não chega em 100 anos. */
export function mesesAte(meta: number, hoje: number, aporte: number, taxaAno: number): number | null {
  if (hoje >= meta) return 0
  const i = aoMes(taxaAno)
  let saldo = hoje
  for (let n = 1; n <= ANOS_MAX * 12; n++) {
    saldo = saldo * (1 + i) + aporte
    if (saldo >= meta) return n
  }
  return null
}
/** Aporte mensal que chega à meta em `n` meses. */
export const aportePara = (meta: number, hoje: number, taxaAno: number, n: number) => {
  const i = aoMes(taxaAno)
  return Math.max(0, i ? ((meta - hoje * (1 + i) ** n) * i) / ((1 + i) ** n - 1) : (meta - hoje) / n)
}

export type Independencia = ReturnType<typeof independencia>

export function independencia(d: Dados, ref: string, cfg: ConfigIndependencia) {
  const total = carteira(d).total
  const automatico = custoEssencial(d, ref)
  const plano = orcamentos(d).doMes(mesDe(ref))
  const custo = cfg.custo ?? automatico.valor
  const meta = cfg.meta ?? (custo * 12) / RETIRADA
  const investido = total.saldo(ref)
  const aportePlanejado = plano !== null && plano.totalFuturo > 0
  const aporteAutomatico = aportePlanejado ? plano.totalFuturo : Math.max(0, aporteMensal(total, ref))
  const aporte = cfg.aporte ?? aporteAutomatico
  const cenario = (id: 'conservador' | 'base' | 'otimista', taxa: number) => {
    const n = meta > 0 ? mesesAte(meta, investido, aporte, taxa) : null
    return { id, taxa, meses: n, chegaEm: n === null ? null : somarMeses(mesDe(ref), n), saldo: (meses: number) => saldoFuturo(investido, aporte, taxa, meses) }
  }
  return {
    custo, automatico, meta, investido, aporte, aporteAutomatico, aportePlanejado,
    atingido: meta ? investido / meta : 0,
    rendaHoje: (investido * RETIRADA) / 12,
    cenarios: [cenario('conservador', Math.max(0, cfg.real - DISTANCIA)), cenario('base', cfg.real), cenario('otimista', cfg.real + DISTANCIA)] as const,
    aporteEm: (anos: number) => aportePara(meta, investido, cfg.real, anos * 12),
  }
}
