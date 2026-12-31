import type { Dados } from '@/dados/carregar'
import { diasEntre, mesDe } from '@/lib/datas'
import { noBrasil } from '@/lib/idioma'
import { irRegressivo } from './credito'
import type { MetaCalculada } from './metas'
import { ehImediato, type Posicao } from './posicoes'

/** O FGC devolve até este valor por pessoa e por instituição. */
export const LIMITE_FGC = 250_000
/** Tipos cobertos pelo FGC. */
const COM_FGC = new Set(['CDB pós-fixado', 'CDB prefixado', 'CDB IPCA+', 'RDB', 'LC', 'LCI', 'LCA', 'Poupança'])
export const temFgc = (p: Posicao) => noBrasil() && COM_FGC.has(p.ativo.tipo)
/** Dívida de uma empresa ou pessoa só, sem fundo garantidor: se ela não paga, o dinheiro se perde. */
const RISCO_DE_CREDITO = new Set(['Debênture', 'Debênture incentivada', 'CRI', 'CRA', 'LF', 'LIG', 'FIDC', 'COE', 'Empréstimo entre pessoas'])

export type Atencao =
  | { tipo: 'vence_depois'; ativo: string; vencimento: string; meta: string; prazo: string }
  | { tipo: 'reserva_presa'; ativo: string; vencimento: string }
  | { tipo: 'fgc'; instituicao: string; saldo: number }
  | { tipo: 'credito'; ativo: string; parte: number }
  | { tipo: 'fora_do_alvo'; classe: string; parte: number; alvo: number }
  | { tipo: 'vence_logo'; ativo: string; vencimento: string; dias: number }
  | { tipo: 'isento'; ativo: string; pct: number; equivale: number; ir: number }
  | { tipo: 'sem_liquidez'; ativos: string[] }

/** O que merece uma decisão na carteira, do mais urgente ao que é só informação. */
export function atencoes(d: Dados, posicoes: Posicao[], reserva: Set<string>, metas: MetaCalculada[], ref: string): Atencao[] {
  const total = posicoes.reduce((s, p) => s + p.saldo, 0)
  if (!total) return []
  const r: Atencao[] = []
  for (const p of posicoes) if (reserva.has(p.ativo.id) && !ehImediato(p.prazo) && p.prazo !== 'sem') r.push({ tipo: 'reserva_presa', ativo: p.ativo.nome, vencimento: p.prazo === 'vencimento' ? p.ativo.vencimento : '' })
  for (const m of metas) {
    const p = posicoes.find((x) => x.ativo.id === m.ativo?.id)
    if (p && m.prazo && p.prazo === 'vencimento' && p.ativo.vencimento && mesDe(p.ativo.vencimento) > m.prazo) r.push({ tipo: 'vence_depois', ativo: p.ativo.nome, vencimento: p.ativo.vencimento, meta: m.nome, prazo: m.prazo })
  }
  for (const instituicao of new Set(posicoes.filter(temFgc).map((p) => p.ativo.instituicao))) {
    const saldo = posicoes.filter((p) => temFgc(p) && p.ativo.instituicao === instituicao).reduce((s, p) => s + p.saldo, 0)
    if (saldo > LIMITE_FGC) r.push({ tipo: 'fgc', instituicao, saldo })
  }
  for (const p of posicoes) if (RISCO_DE_CREDITO.has(p.ativo.tipo) && p.saldo / total > 0.2) r.push({ tipo: 'credito', ativo: p.ativo.nome, parte: p.saldo / total })
  for (const a of alocacao(d, posicoes)) if (a.alvo !== null && Math.abs(a.parte - a.alvo) > 0.05) r.push({ tipo: 'fora_do_alvo', classe: a.classe, parte: a.parte, alvo: a.alvo })
  for (const p of posicoes) {
    const dias = p.ativo.vencimento ? diasEntre(ref, p.ativo.vencimento) : -1
    if (dias >= 0 && dias <= 60) r.push({ tipo: 'vence_logo', ativo: p.ativo.nome, vencimento: p.ativo.vencimento, dias })
  }
  if (noBrasil())
    for (const p of posicoes) {
      const pct = /^\s*([\d.,]+)\s*%/.exec(p.ativo.taxa_contrato)
      if (!['LCI', 'LCA'].includes(p.ativo.tipo) || p.ativo.indexador !== 'CDI' || !pct || p.imposto !== 0) continue
      const ir = irRegressivo(p.ativo.vencimento ? diasEntre(p.ativo.data_inicio, p.ativo.vencimento) : diasEntre(p.ativo.data_inicio, ref))
      const taxa = Number(pct[1].replace(',', '.')) / 100
      r.push({ tipo: 'isento', ativo: p.ativo.nome, pct: taxa, equivale: taxa / (1 - ir), ir })
    }
  const semLiquidez = posicoes.filter((p) => p.prazo === 'sem').map((p) => p.ativo.nome)
  if (semLiquidez.length) r.push({ tipo: 'sem_liquidez', ativos: semLiquidez })
  return r
}

/** Quanto cada classe pesa hoje e o alvo da pessoa (coluna opcional alocacao_alvo, em %). null: sem alvo para a classe. */
export function alocacao(d: Dados, posicoes: Posicao[]): { classe: string; saldo: number; parte: number; alvo: number | null }[] {
  const total = posicoes.reduce((s, p) => s + p.saldo, 0)
  const temAlvo = d.classes.some((c) => Number(c.alocacao_alvo) > 0)
  const nomes = new Set([...d.classes.map((c) => c.classe), ...posicoes.map((p) => p.ativo.classe)])
  return [...nomes]
    .map((classe) => {
      const saldo = posicoes.filter((p) => p.ativo.classe === classe).reduce((s, p) => s + p.saldo, 0)
      return { classe, saldo, parte: total ? saldo / total : 0, alvo: temAlvo ? (Number(d.classes.find((c) => c.classe === classe)?.alocacao_alvo) || 0) / 100 : null }
    })
    .filter((x) => x.saldo > 0 || x.alvo)
    .sort((a, b) => b.saldo - a.saldo)
}
