import type { Ativo, Dados, TipoInvestimento } from '@/dados/carregar'
import { diasEntre } from '@/lib/datas'
import { noBrasil } from '@/lib/idioma'
import { carteira, type Serie } from './carteira'
import { irRegressivo } from './credito'
import { antes } from './financas'

/** Dinheiro que entrou num dia, com o que ele vale hoje. O resgate tira primeiro do mais antigo. */
export type Lote = { data: string; aplicado: number; valor: number }

export type Posicao = {
  ativo: Ativo
  tipo: TipoInvestimento | undefined
  aplicado: number // do dinheiro que continua aplicado
  saldo: number
  rendimento: number
  rentabilidade: number // desde a primeira aplicação
  referencia: number // nos mesmos dias
  imposto: number | null // se tudo fosse resgatado em `dia`; null: fora do Brasil, ou sem como estimar
  prazo: Prazo
  lotes: Lote[]
}

export function lotesDe(d: Dados, id: string, serie: Serie, dia: string): Lote[] {
  const movs = d.movimentos.filter((m) => m.ativo === id && m.data <= dia).sort((a, b) => (a.data === b.data ? Number(b.entrada) - Number(a.entrada) : a.data < b.data ? -1 : 1))
  let lotes: Lote[] = []
  let desde = ''
  const render = (ate: string) => {
    if (!lotes.length || ate < desde) return
    const fator = 1 + serie.rentabilidade(desde, ate)
    for (const l of lotes) l.valor *= fator
  }
  for (const m of movs) {
    render(antes(m.data))
    desde = m.data
    if (m.entrada) lotes.push({ data: m.data, aplicado: m.valor, valor: m.valor })
    else {
      let tira = m.valor
      for (const l of lotes) {
        const v = Math.min(tira, l.valor)
        l.aplicado *= l.valor ? 1 - v / l.valor : 0
        l.valor -= v
        tira -= v
      }
      lotes = lotes.filter((l) => l.valor > 0.005)
    }
  }
  render(dia)
  // os centavos arredondados de cada dia não se acumulam: os lotes somam o saldo
  const total = lotes.reduce((s, l) => s + l.valor, 0)
  const saldo = serie.saldo(dia)
  return total > 0 ? lotes.map((l) => ({ ...l, valor: (l.valor * saldo) / total })) : []
}

// ---------- imposto no resgate (só Brasil) ----------

type Regra = 'regressivo' | 'isento' | 'letra' | 'ganho15' | 'acoes' | 'cripto' | 'fii' | 'vgbl' | 'pgbl' | 'sem_estimativa'
const POR_TIPO: Record<string, Regra> = {
  Poupança: 'isento', LCD: 'isento', 'Debênture incentivada': 'isento', LCI: 'letra', LCA: 'letra', LIG: 'letra', CRI: 'letra', CRA: 'letra', Ações: 'acoes', 'FII de tijolo': 'fii', 'FII de papel': 'fii',
  Fiagro: 'fii', PGBL: 'pgbl', VGBL: 'vgbl', 'Fundo de ações': 'ganho15', 'ETF de renda fixa': 'ganho15', Criptoativos: 'cripto', 'Imóvel para alugar': 'sem_estimativa',
}
const POR_CLASSE: Record<string, Regra> = { 'Renda Variável': 'ganho15', Exterior: 'ganho15', 'Cripto e Ouro': 'ganho15', Previdência: 'vgbl' }
const regraDe = (a: Ativo): Regra => POR_TIPO[a.tipo] ?? POR_CLASSE[a.classe] ?? 'regressivo'

/** IOF sobre o rendimento de quem resgata antes de 30 dias, em %: do 1º ao 29º dia (Decreto 6.306/2007). */
const IOF = [96, 93, 90, 86, 83, 80, 76, 73, 70, 66, 63, 60, 56, 53, 50, 46, 43, 40, 36, 33, 30, 26, 23, 20, 16, 13, 10, 6, 3]
/** Tabela regressiva da previdência: 35% até 2 anos, caindo 5 pontos a cada 2 anos, até 10%. */
const irPrevidencia = (dias: number) => Math.max(0.1, 0.35 - 0.05 * Math.floor(Math.max(0, dias - 1) / 730))
/** LCI, LCA, LIG, CRI e CRA emitidos a partir desta data pagam 5% (Lei 15.588/2026). A data da aplicação faz as vezes da emissão. */
const LETRAS_PAGAM_DESDE = '2027-01-01'
/** Venda no mês até este valor não paga imposto sobre o ganho. */
const VENDA_ISENTA: Partial<Record<Regra, number>> = { acoes: 20_000, cripto: 35_000 }

export function impostoDoLote(a: Ativo, l: Lote, dia: string): number {
  const dias = diasEntre(l.data, dia)
  const ganho = Math.max(0, l.valor - l.aplicado)
  switch (regraDe(a)) {
    case 'regressivo': {
      const iof = dias < 30 ? (ganho * IOF[Math.max(0, dias - 1)]) / 100 : 0
      return iof + (ganho - iof) * irRegressivo(dias)
    }
    case 'letra':
      return l.data < LETRAS_PAGAM_DESDE ? 0 : ganho * 0.05
    case 'fii':
      return ganho * 0.2
    case 'vgbl':
      return ganho * irPrevidencia(dias)
    case 'pgbl':
      return l.valor * irPrevidencia(dias)
    case 'ganho15':
    case 'acoes':
    case 'cripto':
      return ganho * 0.15
    default:
      return 0
  }
}

// ---------- prazo para resgatar ----------

/** Em quantos dias o dinheiro volta: um número, no vencimento, ou não informado no cadastro. */
export type Prazo = number | 'vencimento' | 'sem'
/** O texto é livre no cadastro: "D+0", "D+0 ou D+1" (vale o maior), "Diária", "No vencimento". */
export function prazoDe(a: Ativo): Prazo {
  const dias = [...a.liquidez.matchAll(/D\s*\+\s*(\d+)/gi)].map((m) => Number(m[1]))
  if (dias.length) return Math.max(...dias)
  if (/di[áa]ri|imediat|daily|immediat|instant|quotidien|inmediat/i.test(a.liquidez)) return 0
  if (/venc|matur|éch[ée]an/i.test(a.liquidez) || (!a.liquidez && a.vencimento)) return 'vencimento'
  return 'sem'
}
/** Dá para usar numa urgência: cai na conta no mesmo dia ou no dia útil seguinte. */
export const ehImediato = (p: Prazo) => typeof p === 'number' && p <= 1

/** O que está aplicado em `dia`, do maior saldo para o menor. */
export function posicoes(d: Dados, dia: string): Posicao[] {
  const c = carteira(d)
  const tipos = new Map(d.tipos.map((t) => [t.tipo, t]))
  const abertas = d.ativos
    .map((ativo) => ({ ativo, serie: c.ativo(ativo.id) }))
    .filter((x) => x.serie.saldo(dia) > 0.005)
    .map(({ ativo, serie }): Posicao => {
      const lotes = lotesDe(d, ativo.id, serie, dia)
      const saldo = serie.saldo(dia)
      const aplicado = lotes.reduce((s, l) => s + l.aplicado, 0)
      return {
        ativo, tipo: tipos.get(ativo.tipo), lotes, saldo, aplicado, rendimento: saldo - aplicado, rentabilidade: serie.rentabilidade(serie.primeiro, dia), referencia: serie.referencia(serie.primeiro, dia), prazo: prazoDe(ativo),
        imposto: noBrasil() && regraDe(ativo) !== 'sem_estimativa' ? lotes.reduce((s, l) => s + impostoDoLote(ativo, l, dia), 0) : null,
      }
    })
    .sort((a, b) => b.saldo - a.saldo)
  for (const [regra, limite] of Object.entries(VENDA_ISENTA)) {
    const dela = abertas.filter((p) => regraDe(p.ativo) === regra && p.imposto !== null)
    if (dela.reduce((s, p) => s + p.saldo, 0) <= limite) for (const p of dela) p.imposto = 0
  }
  return abertas
}

/** Os ativos de cada classe rendendo como um só, na ordem do cadastro das classes. */
export function porClasse(d: Dados): { classe: string; cor: string | undefined; ativos: Ativo[]; serie: Serie }[] {
  const nomes = [...new Set([...d.classes.map((c) => c.classe), ...d.ativos.map((a) => a.classe)])]
  return nomes
    .map((classe) => ({ classe, cor: d.classes.find((c) => c.classe === classe)?.cor, ativos: d.ativos.filter((a) => a.classe === classe) }))
    .map((x) => ({ ...x, serie: carteira(d).grupo(x.ativos.map((a) => a.id)) }))
    .filter((x) => x.serie.primeiro)
}
