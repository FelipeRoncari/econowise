import type { Dados, Lancamento, Orcamento } from '@/dados/carregar'
import { diasEntre, diasNoMes, fimDoMes, mesDe, mesesAntes, mesesDoIntervalo } from '@/lib/datas'
import { nome } from '@/lib/idioma'
import { caiDeUmaVez, ehAporte, ehDespesa, ehReceita, valorAbs } from './financas'

/**
 * Orçamento base zero: a receita prevista do mês dividida em gastos (por segmento e categoria) e futuro (aportes).
 * orcamento.csv tem uma linha por categoria ou subcategoria, com o mês em que o valor passa a valer.
 */
export type ItemPlano = { segmento: string; categoria: string; valor: number; subs: Map<string, number> }
export type Plano = {
  itens: ItemPlano[]
  futuro: Map<string, number> // movimentação de aporte -> valor
  gastos: number // soma dos itens
  totalFuturo: number
  receitas: Map<string, number> // categoria -> valor previsto; cadastrado, ou a média quando não há
  receita: number // soma delas
  receitaCadastrada: boolean
}

const DIVIDAS = nome('Dívidas')
export const SEM_SEGMENTO = 'Sem classificação'
export const segmentoDe = (l: Lancamento) => l.segmento || SEM_SEGMENTO

/** Valores de entra_receita_prevista que contam como renda de todo mês. "Não" e "Sim, à parte" (13º) ficam de fora. */
const PREVISIVEL = new Set(['Sim', 'Pela média', 'Se recorrente', 'Como estimativa', 'Se contratual', 'Durante o período'])
const par = (categoria: string, subcategoria: string) => `${categoria}|${subcategoria}`

/** Linhas que valem no mês: de cada item, a mais recente que já começou. Mesma regra de extracao/sugestoes.py. */
export function vigentes(orcamento: Orcamento[], mes: string): (Orcamento & { valor: number })[] {
  const atual = new Map<string, Orcamento>()
  for (const o of orcamento) {
    if (o.valor_mensal.trim() === '' || o.vigencia_inicio.slice(0, 7) > mes) continue
    const k = `${o.tipo}|${par(o.categoria, o.subcategoria)}`
    const a = atual.get(k)
    if (!a || a.vigencia_inicio <= o.vigencia_inicio) atual.set(k, o)
  }
  return [...atual.values()].map((o) => ({ ...o, valor: Number(o.valor_mensal) })).filter((o) => o.valor > 0)
}

const somar = (v: Iterable<number>) => [...v].reduce((a, b) => a + b, 0)

export type Orcamentos = ReturnType<typeof orcamentos>

export function orcamentos(d: Dados) {
  const aberto = mesDe(d.ultimaData)
  const segmentoDaSub = new Map(d.subcategorias.filter((s) => s.tipo === 'despesa').map((s) => [par(s.categoria, s.subcategoria), s.segmento]))
  const previsivel = new Set(d.subcategorias.filter((s) => s.tipo === 'receita' && PREVISIVEL.has(s.entra_receita_prevista)).map((s) => par(s.categoria, s.subcategoria)))
  const cadastrado = d.orcamento.some((o) => Number(o.valor_mensal) > 0)

  // quanto cada subcategoria pesou nos últimos 12 meses fechados: divide entre os segmentos o orçamento feito para a categoria inteira
  const ano = new Set(mesesAntes(aberto, 12))
  const tres = new Set(mesesAntes(aberto, 3))
  const pesoSub = new Map<string, number>()
  const media3 = new Map<string, number>()
  const receita3 = new Map<string, number>()
  const aportes3 = new Map<string, number>()
  const comDados = new Set<string>()
  const mais = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v)
  for (const l of d.lancamentos) {
    const mes = mesDe(l.data)
    if (!ano.has(mes)) continue
    if (tres.has(mes)) comDados.add(mes)
    if (ehDespesa(l) && l.categoria) {
      mais(pesoSub, par(l.categoria, l.subcategoria), valorAbs(l))
      if (tres.has(mes)) mais(media3, l.categoria, valorAbs(l))
    } else if (ehReceita(l) && tres.has(mes) && previsivel.has(par(l.categoria, l.subcategoria))) mais(receita3, l.categoria, l.valor)
    else if (ehAporte(l) && tres.has(mes)) mais(aportes3, l.subcategoria, -l.valor)
  }
  const n = comDados.size || 1

  function dividir(categoria: string, valor: number, fora: Set<string>): Map<string, number> {
    const peso = new Map<string, number>()
    const quantas = new Map<string, number>()
    for (const [k, segmento] of segmentoDaSub) {
      const [c, s] = k.split('|')
      if (c !== categoria || fora.has(s)) continue
      mais(quantas, segmento, 1)
      const p = pesoSub.get(k) ?? 0
      if (p > 0) mais(peso, segmento, p)
    }
    const base = peso.size ? peso : quantas // sem gasto nos últimos 12 meses: pelo número de subcategorias
    const total = somar(base.values())
    return total ? new Map([...base].map(([s, p]) => [s, (valor * p) / total])) : new Map([[categoria === DIVIDAS ? 'Dívidas' : 'Necessários', valor]])
  }

  function montar(linhas: { tipo: string; categoria: string; subcategoria: string; valor: number }[]): Plano {
    const itens = new Map<string, ItemPlano>()
    const item = (segmento: string, categoria: string) => {
      const k = par(segmento, categoria)
      if (!itens.has(k)) itens.set(k, { segmento, categoria, valor: 0, subs: new Map() })
      return itens.get(k)!
    }
    const despesas = linhas.filter((l) => l.tipo === 'despesa')
    for (const categoria of new Set(despesas.map((l) => l.categoria))) {
      const subs = despesas.filter((l) => l.categoria === categoria && l.subcategoria)
      for (const s of subs) {
        const i = item(segmentoDaSub.get(par(categoria, s.subcategoria)) ?? 'Necessários', categoria)
        i.valor += s.valor
        i.subs.set(s.subcategoria, s.valor)
      }
      // com valor para a categoria inteira, ele é o total; o que passa das subcategorias se divide entre os segmentos
      const resto = (despesas.find((l) => l.categoria === categoria && !l.subcategoria)?.valor ?? 0) - somar(subs.map((s) => s.valor))
      if (resto > 0) for (const [segmento, v] of dividir(categoria, resto, new Set(subs.map((s) => s.subcategoria)))) item(segmento, categoria).valor += v
    }
    const futuro = new Map(linhas.filter((l) => l.tipo === 'movimentacao').map((l) => [l.subcategoria || l.categoria, l.valor]))
    const cadastradas = linhas.filter((l) => l.tipo === 'receita')
    const receitas = new Map<string, number>()
    if (!cadastradas.length) for (const [categoria, v] of receita3) receitas.set(categoria, v / n)
    for (const categoria of new Set(cadastradas.map((l) => l.categoria))) {
      const dela = cadastradas.filter((l) => l.categoria === categoria)
      // como nas despesas, o valor da categoria inteira já inclui o das subcategorias
      receitas.set(categoria, Math.max(dela.find((l) => !l.subcategoria)?.valor ?? 0, somar(dela.filter((l) => l.subcategoria).map((l) => l.valor))))
    }
    return {
      itens: [...itens.values()].sort((a, b) => b.valor - a.valor),
      futuro,
      gastos: somar([...itens.values()].map((i) => i.valor)),
      totalFuturo: somar(futuro.values()),
      receitas,
      receita: somar(receitas.values()),
      receitaCadastrada: cadastradas.length > 0,
    }
  }

  const guardados = new Map<string, Plano | null>()
  /** Plano cadastrado do mês; null antes de o orçamento começar. */
  function doMes(mes: string): Plano | null {
    if (!guardados.has(mes)) {
      const v = vigentes(d.orcamento, mes)
      guardados.set(mes, v.some((o) => o.tipo !== 'receita') ? montar(v) : null)
    }
    return guardados.get(mes)!
  }

  /** Ponto de partida para quem não cadastrou: média dos 3 últimos meses fechados; dívidas, pelas parcelas. */
  function sugerido(): Plano {
    const parcelas = somar(d.dividas.filter((x) => x.status === 'ativo').map((x) => Number(x.parcela_valor) || 0))
    const linhas = [...media3].filter(([c]) => c !== DIVIDAS).map(([categoria, v]) => ({ tipo: 'despesa', categoria, subcategoria: '', valor: v / n }))
    const dividas = parcelas || (media3.get(DIVIDAS) ?? 0) / n
    if (dividas) linhas.push({ tipo: 'despesa', categoria: DIVIDAS, subcategoria: '', valor: dividas })
    for (const [m, v] of aportes3) if (v > 0) linhas.push({ tipo: 'movimentacao', categoria: '', subcategoria: m, valor: v / n })
    return montar(linhas)
  }

  /** Receita do mês que conta contra a prevista, e a que veio por fora (13º, venda, reembolso). */
  function recebido(ate: string): { previsto: number; extra: number } {
    const linhas = new Set(vigentes(d.orcamento, mesDe(ate)).filter((o) => o.tipo === 'receita').map((o) => par(o.categoria, o.subcategoria)))
    const r = { previsto: 0, extra: 0 }
    for (const l of d.lancamentos) {
      if (!ehReceita(l) || mesDe(l.data) !== mesDe(ate) || l.data > ate) continue
      const conta = linhas.size ? linhas.has(par(l.categoria, l.subcategoria)) || linhas.has(par(l.categoria, '')) : previsivel.has(par(l.categoria, l.subcategoria))
      r[conta ? 'previsto' : 'extra'] += l.valor
    }
    return r
  }

  /** Meses do intervalo, com a parte de cada um que está dentro dele. */
  const partes = (ini: string, fim: string, inteiro: boolean) =>
    mesesDoIntervalo(ini, fim).map((mes) => {
      const de = ini > `${mes}-01` ? ini : `${mes}-01`
      const ate = fim >= fimDoMes(mes) || (inteiro && mes === aberto && fim >= d.ultimaData) ? fimDoMes(mes) : fim
      return { mes, parte: (diasEntre(de, ate) + 1) / diasNoMes(mes) }
    })

  /** Cadastrado para o intervalo (receita prevista, ou gastos orçados), só nos meses que têm valor. Mês aberto e mês cortado: como em `entre`. */
  function cadastradoEntre(tipo: 'receita' | 'despesa', ini: string, fim: string, inteiro = true): { valor: number; meses: Set<string> } {
    const r = { valor: 0, meses: new Set<string>() }
    for (const { mes, parte } of partes(ini, fim, inteiro)) {
      const valor = tipo === 'despesa' ? (doMes(mes)?.gastos ?? 0) : somar(vigentes(d.orcamento, mes).filter((o) => o.tipo === 'receita').map((o) => o.valor))
      if (!valor) continue
      r.valor += valor * parte
      r.meses.add(mes)
    }
    return r
  }

  /** O mesmo, mas 0 se algum mês do intervalo não tem valor: comparar com o realizado inteiro enganaria. */
  function cadastradoInteiro(tipo: 'receita' | 'despesa', ini: string, fim: string): number {
    const { valor, meses } = cadastradoEntre(tipo, ini, fim)
    return meses.size === mesesDoIntervalo(ini, fim).length ? valor : 0
  }

  /**
   * Orçado de um intervalo, por "segmento|categoria", e dos aportes. O mês aberto conta inteiro quando o intervalo vai até os últimos dados
   * (`inteiro`); mês cortado pelo filtro, semana e dia contam na proporção dos dias.
   */
  function entre(ini: string, fim: string, inteiro = true): { itens: Map<string, number>; futuro: Map<string, number>; gastos: number; totalFuturo: number } {
    const r = { itens: new Map<string, number>(), futuro: new Map<string, number>(), gastos: 0, totalFuturo: 0 }
    for (const { mes, parte } of partes(ini, fim, inteiro)) {
      const plano = doMes(mes)
      if (!plano) continue
      for (const i of plano.itens) mais(r.itens, par(i.segmento, i.categoria), i.valor * parte)
      for (const [m, v] of plano.futuro) mais(r.futuro, m, v * parte)
      r.gastos += plano.gastos * parte
      r.totalFuturo += plano.totalFuturo * parte
    }
    return r
  }

  return { cadastrado, doMes, sugerido, recebido, entre, cadastradoEntre, cadastradoInteiro }
}

export type Situacao = 'no_ritmo' | 'acima' | 'abaixo'

/** Fração do mês que já passou no dia `ref`. */
export const ritmoDoMes = (ref: string) => Number(ref.slice(8, 10)) / diasNoMes(mesDe(ref))

/**
 * Gasto: acima se passou do orçado, ou se anda mais de 5 pontos à frente do esperado. Conta fixa e parcela caem de uma vez, então a parte
 * `fixo` do que se gastou é esperada inteira; o resto segue o ritmo do mês. Futuro: o contrário, abaixo se o aporte está mais de 5 pontos atrás do mês.
 */
export function situacao(planejado: number, realizado: number, ritmo: number, tipo: 'gasto' | 'futuro', fixo = 0): Situacao {
  const uso = planejado ? realizado / planejado : realizado > 0 ? Infinity : 0
  if (tipo === 'futuro') return uso >= Math.min(1, ritmo - 0.05) ? 'no_ritmo' : 'abaixo'
  const parte = planejado ? Math.min(1, fixo / planejado) : 0
  return uso > 1.0001 || uso > parte + (1 - parte) * ritmo + 0.05 ? 'acima' : 'no_ritmo'
}

/** Quanto do gasto é conta fixa ou parcela. */
export const gastoFixo = (ls: Lancamento[]) => somar(ls.filter(caiDeUmaVez).map(valorAbs))

/** Régua 50/30/20 sobre a receita prevista. */
export function regua(plano: Plano): { grupo: 'necessidades' | 'desejos' | 'futuro'; planejado: number; limite: number; fracaoLimite: number }[] {
  const doSegmento = (...s: string[]) => somar(plano.itens.filter((i) => s.includes(i.segmento)).map((i) => i.valor))
  return [
    { grupo: 'necessidades', planejado: doSegmento('Essenciais', 'Necessários', 'Dívidas'), limite: plano.receita * 0.5, fracaoLimite: 0.5 },
    { grupo: 'desejos', planejado: doSegmento('Supérfluos'), limite: plano.receita * 0.3, fracaoLimite: 0.3 },
    { grupo: 'futuro', planejado: plano.totalFuturo, limite: plano.receita * 0.2, fracaoLimite: 0.2 },
  ]
}
