import type { Cartao, Dados, Lancamento } from '@/dados/carregar'
import { diaNoMes, diasEntre, fimDoMes, mesDe, mesesDoIntervalo, somarDias, somarMeses } from '@/lib/datas'
import { nome } from '@/lib/idioma'
import { ehDespesa, ehFixa, foraDosTotais, noPeriodo, soma, valorAbs } from './financas'
import type { Periodo } from '@/lib/periodos'

const DIVIDAS = nome('Dívidas')
/** Paga a fatura anterior: não faz parte do total da fatura em que aparece. */
const PAGAMENTOS = new Set(['Pagamento da fatura', 'Pagamento parcial da fatura'].map(nome))
const quitaAnterior = (l: Lancamento) => l.tipo === 'movimentacao' && l.valor > 0 && PAGAMENTOS.has(l.subcategoria)
const ENCARGOS = new Set(['Juros e rotativo do cartão', 'Juros e multas por atraso'].map(nome))
const TARIFA = nome('Tarifas bancárias')
const CASHBACK = new Set(['Cashback de compra', 'Cashback sem compra'].map(nome))

export const naFatura = (l: Lancamento) => !l.derivado && l.arquivo.includes('_fatura')
/** O arquivo da fatura tem no nome o mês do vencimento. */
export const mesDaFatura = (l: Lancamento) => l.arquivo.slice(0, 7)

/** Compra parcelada que ainda tem parcela para cair. */
export type Parcelada = {
  id: string
  nome: string
  cartao: string
  categoria: string
  paga: number // última parcela de fatura já fechada
  total: number
  valor: number
  mes: string // fatura dessa parcela
  ultima: string // fatura da última parcela
  primeira: string
  resta: number
  lancada: boolean // a próxima parcela já está na fatura aberta
  emDividas: boolean // parcelamento com contrato: aparece na página Dívidas
}

/** Parcelas que ainda vão ser pagas, uma por mês. */
export const parcelasQueFaltam = (p: Parcelada) => Array.from({ length: p.total - p.paga }, (_, i) => ({ mes: somarMeses(p.mes, i + 1), valor: p.valor }))

type Linha = { l: Lancamento; n: number; total: number }
const lerParcela = (l: Lancamento): Linha | null => {
  const m = /^(\d+)\/(\d+)$/.exec(l.parcela)
  return m && l.valor < 0 ? { l, n: Number(m[1]), total: Number(m[2]) } : null
}

/**
 * Compras parceladas de uma fatura. Cada linha é uma compra, menos quando a pessoa adiantou parcelas: aí a mesma compra tem 3/10, 4/10 e
 * 5/10 juntas, e só a primeira delas continua uma parcela da fatura anterior.
 */
function comprasDaFatura(linhas: Lancamento[], anterior: Lancamento[], cartao: string, mes: string): Parcelada[] {
  const chave = (x: Linha) => `${x.l.descricao}|${x.total}|${Math.round(x.l.valor)}`
  const antes = new Set(anterior.map(lerParcela).filter((x) => x !== null).map((x) => `${chave(x)}|${x.n}`))
  const grupos = new Map<string, Linha[]>()
  for (const l of linhas) {
    const x = lerParcela(l)
    if (x) grupos.set(chave(x), [...(grupos.get(chave(x)) ?? []), x])
  }
  const r: Parcelada[] = []
  for (const [k, xs] of grupos) {
    const abertas: Linha[] = []
    for (const x of xs.sort((a, b) => a.n - b.n)) {
      const i = x.n === 1 || antes.has(`${k}|${x.n - 1}`) ? -1 : abertas.findIndex((a) => a.n === x.n - 1)
      if (i < 0) abertas.push(x)
      else abertas[i] = x
    }
    for (const { l, n, total } of abertas)
      r.push({
        id: l.id, nome: l.descricao, cartao, categoria: l.categoria, paga: n, total, valor: -l.valor, mes, ultima: somarMeses(mes, total - n), primeira: somarMeses(mes, 1 - n), resta: -l.valor * (total - n), lancada: false,
        emDividas: l.categoria === DIVIDAS || (!foraDosTotais(l) && !ehDespesa(l)),
      })
  }
  return r
}

/** As compras de `antes` cuja parcela seguinte ainda não está em `depois`. */
function semSeguinte(antes: Parcelada[], depois: Parcelada[]): Parcelada[] {
  const nela = [...depois]
  return antes.filter((p) => {
    const i = nela.findIndex((x) => x.nome === p.nome && x.total === p.total && x.paga > p.paga && Math.abs(x.valor - p.valor) < 1)
    if (i >= 0) nela.splice(i, 1)
    return i < 0
  })
}

/** Parcelas de compra que ainda vão cair no mês de `ref`: a 4/10, quando a última foi a 3/10 do mês anterior. */
export function parcelasALancar(despesas: Lancamento[], ref: string): Parcelada[] {
  const compras = despesas.filter((l) => l.parcela && !ehFixa(l) && l.categoria !== DIVIDAS && l.data <= ref)
  const [mes, anterior, antes] = [0, -1, -2].map((n) => somarMeses(mesDe(ref), n))
  const de = (m: string) => compras.filter((l) => mesDe(l.data) === m)
  return semSeguinte(comprasDaFatura(de(anterior), de(antes), '', anterior).filter((p) => p.paga < p.total), comprasDaFatura(de(mes), de(anterior), '', mes))
}

export type SituacaoCartao = {
  id: string
  nome: string
  instituicao: string
  limite: number | null
  fechamento: number | null // dia do mês
  vencimento: number | null
  aPagar: { mes: string; vence: string; total: number; anterior: number } // próxima fatura a vencer; `anterior`: total da fatura do mês antes
  fechada: { mes: string; vence: string; total: number } | null // fechada e ainda não vencida
  aberta: { mes: string; fecha: string; total: number; projecao: number }
  parceladas: Parcelada[]
  usado: number // do limite: faturas ainda não vencidas e parcelas que faltam
  futuras: number // parcelas da fatura aberta em diante, sem as de contrato
}

export type Cartoes = ReturnType<typeof cartoes>

export function cartoes(d: Dados, ref: string = d.ultimaData) {
  const linhas = new Map<string, Map<string, Lancamento[]>>() // cartão -> fatura -> linhas até `ref`
  const instituicao = new Map<string, string>()
  for (const l of d.lancamentos) {
    if (!naFatura(l)) continue
    instituicao.set(l.conta, l.instituicao)
    if (l.data > ref) continue
    const c = linhas.get(l.conta) ?? new Map<string, Lancamento[]>()
    linhas.set(l.conta, c)
    c.set(mesDaFatura(l), [...(c.get(mesDaFatura(l)) ?? []), l])
  }
  const cadastro = new Map(d.cartoes.map((c) => [c.id, c]))
  /** Todo cartão que tem fatura, mesmo sem cadastro ou já cancelado. */
  const nomes = new Map([...new Set([...cadastro.keys(), ...instituicao.keys()])].map((id) => [id, cadastro.get(id)?.apelido || cadastro.get(id)?.instituicao || instituicao.get(id)!]))

  const situacao = (id: string): SituacaoCartao => {
    const c: Partial<Cartao> = cadastro.get(id) ?? {}
    const [fechamento, vencimento, limite] = [c.dia_fechamento, c.dia_vencimento, c.limite].map((v) => Number(v) || null)
    const faturas = linhas.get(id) ?? new Map<string, Lancamento[]>()
    // sem os dias no cadastro: a fatura vence no fim do mês e fecha uma semana antes
    const vence = (mes: string) => (vencimento ? diaNoMes(mes, vencimento) : fimDoMes(mes))
    const fecha = (mes: string) => (fechamento ? diaNoMes(fechamento < (vencimento ?? 32) ? mes : somarMeses(mes, -1), fechamento) : somarDias(vence(mes), -7))
    const total = (mes: string) => soma((faturas.get(mes) ?? []).filter((l) => !quitaAnterior(l)), (l) => -l.valor)
    const primeiro = (dia: (mes: string) => string) => mesesDoIntervalo(somarMeses(mesDe(ref), -1), somarMeses(mesDe(ref), 3)).find((m) => dia(m) >= ref)!
    const [mesAPagar, mesAberta] = [primeiro(vence), primeiro(fecha)]

    const meses = [...faturas.keys()].sort()
    const ultima = meses.at(-1)
    let parceladas: Parcelada[] = []
    if (ultima) {
      const penultima = somarMeses(ultima, -1)
      parceladas = comprasDaFatura(faturas.get(ultima)!, faturas.get(penultima) ?? [], id, ultima)
      // fatura ainda aberta: a parcela deste mês pode não ter sido lançada, e a compra continua valendo pela fatura anterior
      if (ultima >= mesAberta) parceladas.push(...semSeguinte(comprasDaFatura(faturas.get(penultima) ?? [], faturas.get(somarMeses(ultima, -2)) ?? [], id, penultima), parceladas))
      // parcela lançada numa fatura que ainda não fechou não foi paga: conta como a próxima
      parceladas = parceladas.map((p) => (p.mes < mesAberta ? p : { ...p, paga: p.paga - 1, mes: somarMeses(p.mes, -1), resta: p.resta + p.valor, lancada: true })).filter((p) => p.total > p.paga)
    }
    // parcela de um mês que já fechou sem aparecer (fatura não importada) não é mais futura
    const faltam = (p: Parcelada) => parcelasQueFaltam(p).filter((x) => x.mes >= mesAberta)

    const aberta = total(mesAberta)
    const fechadas = meses.filter((m) => m < mesAberta).slice(-3)
    const avulsas = soma(fechadas.flatMap((m) => faturas.get(m)!).filter((l) => (ehDespesa(l) || (foraDosTotais(l) && l.valor < 0)) && !l.parcela), (l) => -l.valor)
    const porDia = fechadas.length ? avulsas / (fechadas.length * 30) : 0
    const naoLancadas = parceladas.reduce((s, p) => s + (!p.lancada && faltam(p)[0]?.mes === mesAberta ? p.valor : 0), 0)
    const jaNaFatura = parceladas.reduce((s, p) => s + (p.lancada ? p.valor : 0), 0)
    const naoVencidas = [...new Set([...meses.filter((m) => m >= mesAPagar)])].reduce((s, m) => s + total(m), 0)
    const resta = (ps: Parcelada[]) => ps.reduce((s, p) => s + faltam(p).reduce((a, x) => a + x.valor, 0), 0)
    const mesFechada = somarMeses(mesAberta, -1)
    return {
      id, nome: nomes.get(id)!, instituicao: c.instituicao || instituicao.get(id) || '', limite, fechamento, vencimento, parceladas: parceladas.filter((p) => faltam(p).length),
      aPagar: { mes: mesAPagar, vence: vence(mesAPagar), total: total(mesAPagar), anterior: total(somarMeses(mesAPagar, -1)) },
      fechada: vence(mesFechada) >= ref ? { mes: mesFechada, vence: vence(mesFechada), total: total(mesFechada) } : null,
      aberta: { mes: mesAberta, fecha: fecha(mesAberta), total: aberta, projecao: aberta + naoLancadas + porDia * Math.max(0, diasEntre(ref, fecha(mesAberta))) },
      usado: Math.max(0, naoVencidas + resta(parceladas) - jaNaFatura),
      futuras: resta(parceladas.filter((p) => !p.emDividas)),
    }
  }

  const ativos = [...nomes.keys()].filter((id) => (cadastro.has(id) ? cadastro.get(id)!.ativo === 'sim' : linhas.has(id))).map(situacao)
  const parceladas = ativos.flatMap((c) => c.parceladas.filter((p) => !p.emDividas)).sort((a, b) => b.resta - a.resta)
  const daCarteira = new Map(ativos.map((c) => [c.id, c]))
  /** Parcelas da fatura aberta em diante, por cartão e mês da fatura. */
  const futuras: { cartao: string; mes: string; valor: number }[] = parceladas.flatMap((p) =>
    parcelasQueFaltam(p)
      .filter((x) => x.mes >= daCarteira.get(p.cartao)!.aberta.mes)
      .map((x) => ({ cartao: p.cartao, ...x })),
  )
  return {
    nomes,
    ativos,
    parceladas,
    futuras,
    doMes: (mes: string) => futuras.reduce((s, x) => (x.mes === mes ? s + x.valor : s), 0),
    ate: futuras.reduce((m, x) => (x.mes > m ? x.mes : m), ''),
  }
}

/** O que cada cartão custou e devolveu no período. */
export function custos(d: Dados, periodo: Periodo) {
  const r = new Map<string, { tarifas: number; encargos: number; cashback: number }>()
  for (const l of d.lancamentos) {
    if (!naFatura(l) || !noPeriodo(l.data, periodo)) continue
    const c = r.get(l.conta) ?? { tarifas: 0, encargos: 0, cashback: 0 }
    r.set(l.conta, c)
    if (ehDespesa(l) && l.subcategoria === TARIFA) c.tarifas += valorAbs(l)
    else if (ehDespesa(l) && ENCARGOS.has(l.subcategoria)) c.encargos += valorAbs(l)
    else if (CASHBACK.has(l.subcategoria)) c.cashback += l.valor
  }
  return r
}
