import type { Ativo, Dados, Meta } from '@/dados/carregar'
import { mesDe, mesesAntes, mesesEntre, somarMeses } from '@/lib/datas'
import { aporteMensal, carteira, type Serie } from './carteira'
import { ehDespesa, ehReceita, ehReserva, soma, valorAbs } from './financas'
import { orcamentos, vigentes } from './orcamento'

const par = (categoria: string, subcategoria: string) => `${categoria}|${subcategoria}`
const somar = <T>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0)

/** Os `n` meses fechados mais recentes antes de `ref` que têm lançamento. */
export function mesesComDados(d: Dados, ref: string, n: number): string[] {
  const com = new Set(d.lancamentos.map((l) => mesDe(l.data)))
  return mesesAntes(mesDe(ref), n).filter((m) => com.has(m))
}

// ---------- custo essencial ----------

export type CustoEssencial = { valor: number; origem: 'orcado' | 'media' }

/**
 * Quanto custa viver um mês, só com o essencial (subcategorias com custo_essencial = sim). Com orçamento cadastrado, vale o orçado; sem ele, a
 * média dos 3 últimos meses fechados. Mesma regra de extracao/sugestoes.py.
 */
export function custoEssencial(d: Dados, ref: string = d.ultimaData): CustoEssencial {
  const essenciais = new Set(d.subcategorias.filter((s) => s.tipo === 'despesa' && s.custo_essencial === 'sim').map((s) => par(s.categoria, s.subcategoria)))
  const ehEssencial = (x: { categoria: string; subcategoria: string }) => essenciais.has(par(x.categoria, x.subcategoria))
  const mes = mesDe(ref)
  const orcadas = vigentes(d.orcamento, mes).filter((o) => o.tipo === 'despesa')
  const ano = new Set(mesesAntes(mes, 12))
  let orcado = 0
  for (const categoria of new Set(orcadas.map((o) => o.categoria))) {
    const subs = orcadas.filter((o) => o.categoria === categoria && o.subcategoria)
    orcado += somar(subs.filter(ehEssencial), (o) => o.valor)
    const resto = (orcadas.find((o) => o.categoria === categoria && !o.subcategoria)?.valor ?? 0) - somar(subs, (o) => o.valor)
    if (resto <= 0) continue
    // o orçado para a categoria inteira se divide como o gasto dos últimos 12 meses; sem gasto, pelo número de subcategorias
    const fora = new Set(subs.map((o) => o.subcategoria))
    const gastos = d.lancamentos.filter((l) => ehDespesa(l) && l.categoria === categoria && !fora.has(l.subcategoria) && ano.has(mesDe(l.data)))
    const demais = d.subcategorias.filter((s) => s.tipo === 'despesa' && s.categoria === categoria && !fora.has(s.subcategoria))
    const total = soma(gastos)
    orcado += resto * (total > 0 ? soma(gastos.filter(ehEssencial)) / total : demais.length ? demais.filter(ehEssencial).length / demais.length : 0)
  }
  if (orcado > 0) return { valor: orcado, origem: 'orcado' }
  const meses = new Set(mesesComDados(d, ref, 3))
  return { valor: meses.size ? soma(d.lancamentos.filter((l) => ehDespesa(l) && ehEssencial(l) && meses.has(mesDe(l.data)))) / meses.size : 0, origem: 'media' }
}

// ---------- reserva de emergência ----------

/** Escolhas da pessoa em "Configurar Reserva". null: automático. */
export type ConfigReserva = { meses: number; custo: number | null; ativos: string[] | null }
export const RESERVA_PADRAO: ConfigReserva = { meses: 6, custo: null, ativos: null }

export type Reserva = ReturnType<typeof reserva>

export function reserva(d: Dados, ref: string, cfg: ConfigReserva) {
  const automatico = custoEssencial(d, ref)
  const custo = cfg.custo ?? automatico.valor
  const ativos = d.ativos.filter((a) => (cfg.ativos ? cfg.ativos.includes(a.id) : ehReserva(a)))
  const serie = carteira(d).grupo(ativos.map((a) => a.id))
  const saldo = serie.saldo(ref)
  const alvo = custo * cfg.meses
  const aporte = Math.max(0, aporteMensal(serie, ref))
  const falta = Math.max(0, alvo - saldo)
  return {
    custo, automatico, manual: cfg.custo !== null, meses: cfg.meses, alvo, ativos, serie, saldo, aporte, falta,
    protecao: custo ? saldo / custo : 0, // em meses
    chegaEm: alvo > 0 ? quandoChega(ref, falta, aporte) : null,
  }
}

/** Mês em que o que falta fica pronto no ritmo do aporte, sem contar o rendimento. null: nunca, sem aporte. */
export const quandoChega = (ref: string, falta: number, aporte: number) => (falta <= 0 ? mesDe(ref) : aporte > 0 ? somarMeses(mesDe(ref), Math.ceil(falta / aporte - 1e-9)) : null)

// ---------- metas ----------

export type SituacaoMeta = 'alcancada' | 'adiantada' | 'no_ritmo' | 'atrasada' | 'sem_prazo' | 'pausada' | 'realizada' | 'cancelada'
export type MetaCalculada = {
  id: string
  nome: string
  tipo: string
  porque: string
  alvo: number
  guardado: number
  falta: number
  prazo: string | null // AAAA-MM
  ativo: Ativo | null
  serie: Serie | null // histórico, quando um investimento é só desta meta
  aporte: number // por mês, de verdade: média dos 3 últimos meses fechados do investimento, ou o do cadastro
  precisa: number | null // por mês, para chegar no prazo; null sem prazo
  conclusao: string | null // no ritmo do aporte
  situacao: SituacaoMeta
  realizadaEm: string
}

const FECHADAS: Record<string, SituacaoMeta> = { concluida: 'realizada', concluída: 'realizada', cancelada: 'cancelada' }
const num = (v: string | undefined) => Number(v) || 0

export type Metas = ReturnType<typeof metas>

export function metas(d: Dados, ref: string = d.ultimaData) {
  const abertasNoCadastro = d.metas.filter((m) => !FECHADAS[m.status.toLowerCase()])
  const donas = (id: string) => abertasNoCadastro.filter((m) => m.ativo_vinculado === id).length
  const calcular = (m: Meta): MetaCalculada => {
    const fechada = FECHADAS[m.status.toLowerCase()]
    const ativo = d.ativos.find((a) => a.id === m.ativo_vinculado) ?? null
    const doAtivo = ativo ? carteira(d).ativo(ativo.id) : null
    const serie = doAtivo?.primeiro && (fechada || donas(ativo!.id) === 1) ? doAtivo : null
    const alvo = num(m.valor_alvo)
    // o saldo do investimento anda sozinho; o valor do cadastro para no dia em que foi informado
    const guardado = fechada ? num(m.valor_atual) : serie ? serie.saldo(ref) : num(m.valor_atual)
    const falta = Math.max(0, alvo - guardado)
    const prazo = /^\d{4}-\d{2}/.test(m.data_alvo) ? mesDe(m.data_alvo) : null
    const aporte = serie && !fechada ? Math.max(0, aporteMensal(serie, ref)) : num(m.aporte_mensal)
    const precisa = prazo ? falta / Math.max(1, mesesEntre(mesDe(ref), prazo)) : null
    const situacao: SituacaoMeta =
      fechada ?? (m.status.toLowerCase() === 'pausada' ? 'pausada' : falta <= 0 ? 'alcancada' : precisa === null ? 'sem_prazo' : aporte >= precisa * 1.2 ? 'adiantada' : aporte >= precisa * 0.999 ? 'no_ritmo' : 'atrasada')
    return {
      id: m.id, nome: m.nome, tipo: m.tipo, porque: m.observacao ?? '', alvo, guardado, falta, prazo, ativo, serie, aporte, precisa, situacao, realizadaEm: m.realizada_em ?? '',
      conclusao: fechada || situacao === 'pausada' ? null : quandoChega(ref, falta, aporte),
    }
  }
  const todas = d.metas.map((m) => ({ m, x: calcular(m) })).sort((a, b) => (num(a.m.prioridade) || 99) - (num(b.m.prioridade) || 99) || (a.x.prazo ?? '9999').localeCompare(b.x.prazo ?? '9999')).map(({ x }) => x)
  const abertas = todas.filter((x) => x.situacao !== 'realizada' && x.situacao !== 'cancelada')
  const andando = abertas.filter((x) => x.situacao !== 'pausada')
  const proximas = andando.filter((x) => x.situacao !== 'alcancada' && x.conclusao).sort((a, b) => a.conclusao!.localeCompare(b.conclusao!))
  return {
    todas,
    abertas,
    realizadas: todas.filter((x) => x.situacao === 'realizada'),
    guardado: somar(abertas, (x) => x.guardado),
    alvo: somar(abertas, (x) => x.alvo),
    aporte: somar(andando, (x) => x.aporte),
    precisa: somar(andando, (x) => x.precisa ?? 0),
    noPrazo: andando.filter((x) => ['alcancada', 'adiantada', 'no_ritmo'].includes(x.situacao)).length,
    comPrazo: andando.filter((x) => x.situacao !== 'sem_prazo').length,
    proxima: proximas[0] ?? null,
  }
}

/** Saldo de uma meta num mês futuro, no ritmo do aporte, até completar o valor. */
export const projetarMeta = (x: MetaCalculada, ref: string, mes: string) => (x.situacao === 'pausada' ? x.guardado : Math.max(x.guardado, Math.min(x.alvo, x.guardado + x.aporte * Math.max(0, mesesEntre(mesDe(ref), mes)))))

/**
 * Quanto sobra por mês para uma meta nova: o balanço médio dos últimos 12 meses fechados menos o que já vai para o futuro. Vale o planejado no
 * orçamento, ou a soma da reserva e das metas em andamento quando ela é maior: meta cadastrada sem entrar no orçamento também ocupa a folga.
 */
export function folga(d: Dados, ref: string = d.ultimaData) {
  const meses = new Set(mesesComDados(d, ref, 12))
  const orc = orcamentos(d)
  const m = metas(d, ref)
  const deMeta = new Set(m.abertas.filter((x) => x.serie).map((x) => x.ativo!.id))
  const daReserva = carteira(d).grupo(d.ativos.filter((a) => ehReserva(a) && !deMeta.has(a.id)).map((a) => a.id))
  const futuro = Math.max((orc.doMes(mesDe(ref)) ?? orc.sugerido()).totalFuturo, m.aporte + Math.max(0, aporteMensal(daReserva, ref)))
  let balanco = 0
  for (const l of d.lancamentos) if (meses.has(mesDe(l.data))) balanco += ehReceita(l) ? valorAbs(l) : ehDespesa(l) ? -valorAbs(l) : 0
  const medio = meses.size ? balanco / meses.size : 0
  return { balanco: medio, futuro, valor: medio - futuro, meses: meses.size }
}

// ---------- simulador de meta nova ----------

export type NovaMeta = { valor: number; meses: number; guardado: number; taxaAno: number; juros: 'compostos' | 'simples' }

/** Aporte mensal igual que chega ao valor no prazo. O primeiro entra daqui a um mês, e o último, no mês da meta. */
export function simularMeta(s: NovaMeta) {
  const n = Math.max(1, Math.round(s.meses))
  const composto = s.juros === 'compostos'
  const i = composto ? (1 + s.taxaAno) ** (1 / 12) - 1 : s.taxaAno / 12
  /** Quanto vira 1 guardado hoje e 1 por mês, depois de `k` meses. */
  const deHoje = (k: number) => (composto ? (1 + i) ** k : 1 + i * k)
  const porMes = (k: number) => (!i ? k : composto ? ((1 + i) ** k - 1) / i : k + (i * k * (k - 1)) / 2)
  const aporte = Math.max(0, (s.valor - s.guardado * deHoje(n)) / porMes(n))
  const meses = Array.from({ length: n + 1 }, (_, k) => ({ k, aportado: s.guardado + aporte * k, total: s.guardado * deHoje(k) + aporte * porMes(k) }))
  const fim = meses[n]
  return { aporte, meses, aportado: fim.aportado, total: fim.total, rendimento: fim.total - fim.aportado }
}
