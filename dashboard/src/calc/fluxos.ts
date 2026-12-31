import { addDays, format, getDaysInMonth, parseISO } from 'date-fns'
import type { Lancamento } from '@/dados/carregar'
import { nome, t } from '@/lib/idioma'
import type { Periodo } from '@/lib/periodos'
import { mesAnterior, valorAbs } from './financas'

/** Nome curto do banco de origem a partir do texto do extrato ("... - ITAÚ UNIBANCO S.A. (0341) Agência ..."). */
export function bancoCurto(nome: string): string {
  const n = nome.toUpperCase()
  if (n.includes('ITA')) return 'Itaú'
  if (/\bC6\b/.test(n)) return 'C6 Bank'
  if (n.includes('NU PAGAMENTOS') || n.includes('NUBANK')) return 'Nubank'
  if (n.includes('INTER')) return 'Banco Inter'
  if (n.includes('STARK')) return 'Stark Bank'
  if (n.includes('VOTORANTIM')) return 'Banco BV'
  if (n.includes('MERCADO PAGO')) return 'Mercado Pago'
  if (n.includes('BRADESCO')) return 'Bradesco'
  if (n.includes('SANTANDER')) return 'Santander'
  if (n.includes('CAIXA')) return 'Caixa'
  if (n.includes('BRASIL')) return 'Banco do Brasil'
  return nome
    .replace(/\b(S\.?A\.?|LTDA|IP|BCO|BANCO)\b\.?/gi, '')
    .replace(/\s+-\s*$/, '')
    .trim()
}

const RE_BANCO = /-\s([^-()]+?(?:\s-\s[A-Z]{1,3})?)\s\(\d{3,4}\)\s*Ag[eê]ncia/i

/** Instituição por onde a receita chegou: banco de origem do Pix/TED, folha de pagamento ou a conta. */
export function origemReceita(l: Lancamento): string {
  if (l.forma === 'desconto_em_folha') return t('Folha de pagamento')
  const m = RE_BANCO.exec(l.descricaoOriginal)
  return m ? bancoCurto(m[1]) : l.instituicao
}

/** Nome curto de cada categoria de receita. A categoria já chega com o nome da tela. */
const FONTES: Record<string, string> = {
  [nome('Salário e Trabalho')]: t('CLT'),
  [nome('Autônomo e PJ')]: t('PJ'),
  [nome('Empresa Própria')]: t('Empresa própria'),
  [nome('Rendimentos de Investimentos')]: t('Investimentos'),
  [nome('Aluguéis e Direitos')]: t('Aluguéis'),
  [nome('Benefícios')]: t('Benefícios'),
  [nome('Família e Pensão')]: t('Família'),
  [nome('Entradas Extraordinárias')]: t('Extraordinárias'),
  [nome('Outras Receitas')]: t('Outras'),
}
export const fonteReceita = (l: Lancamento) => FONTES[l.categoria] ?? l.categoria

export const FORMAS: Record<string, string> = {
  credito: t('Cartão de crédito'),
  debito: t('Cartão de débito'),
  pix: 'Pix',
  boleto: 'Boleto',
  transferencia: t('Transferência'),
  desconto_em_folha: t('Desconto em folha'),
  debito_automatico: t('Débito automático'),
  estorno: t('Estorno'),
  dinheiro: t('Dinheiro'),
  outra: t('Outra'),
}
export const nomeForma = (f: string) => FORMAS[f] ?? f

/** Meses (AAAA-MM) inteiros dentro do período e anteriores ao mês dos últimos dados (que ainda está aberto). */
export function mesesFechados(p: Periodo, ultimaData: string): string[] {
  const meses: string[] = []
  let m = p.inicio.slice(0, 7)
  const atual = ultimaData.slice(0, 7)
  while (m <= p.fim.slice(0, 7)) {
    const fimMes = format(new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0), 'yyyy-MM-dd')
    if (`${m}-01` >= p.inicio && fimMes <= p.fim && m < atual) meses.push(m)
    const [a, mm] = m.split('-').map(Number)
    m = mm === 12 ? `${a + 1}-01` : `${a}-${String(mm + 1).padStart(2, '0')}`
  }
  return meses
}

export type Estatisticas = { meses: number; media: number; maior?: [string, number]; menor?: [string, number]; desvio: number }

export function estatisticasMensais(ls: Lancamento[], meses: string[]): Estatisticas {
  const por = new Map(meses.map((m) => [m, 0]))
  for (const l of ls) {
    const m = l.data.slice(0, 7)
    if (por.has(m)) por.set(m, por.get(m)! + valorAbs(l))
  }
  const v = [...por.entries()]
  if (!v.length) return { meses: 0, media: 0, desvio: 0 }
  const media = v.reduce((s, [, x]) => s + x, 0) / v.length
  const desvio = Math.sqrt(v.reduce((s, [, x]) => s + (x - media) ** 2, 0) / v.length)
  const ord = [...v].sort((a, b) => b[1] - a[1])
  return { meses: v.length, media, maior: ord[0], menor: ord[ord.length - 1], desvio }
}

export type Recorrente = {
  chave: string
  nome: string
  categoria: string
  subcategoria: string
  forma: string
  instituicao: string
  valorMensal: number
  porAno?: number // nos próximos 12 meses, quando acaba antes disso (parcela de dívida)
  dia: number | null
  proximas: { data: string; valor: number }[]
}

const mediana = (xs: number[]) => {
  const o = [...xs].sort((a, b) => a - b)
  const m = o.length >> 1
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2
}

const limpar = (s: string) =>
  s
    .toLowerCase()
    .replace(/\d+\s*\/\s*\d+/g, '')
    .replace(/[0-9]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/**
 * Recorrentes: lançamentos de periodicidade Fixa presentes em pelo menos 2 dos 3 meses fechados antes de `ref`.
 * Valor = mediana do total mensal; dia = dia da última ocorrência. Próximas = ocorrências previstas em (ref, ref + 30 dias].
 * Receitas agrupam por subcategoria + origem; despesas por descrição (até `maxPorMes` cobranças por mês, em média).
 */
export function recorrentes(
  todos: Lancamento[],
  tipo: 'receita' | 'despesa',
  ref: string,
  chaveDe: (l: Lancamento) => string,
  instDe: (l: Lancamento) => string,
  maxPorMes = Infinity, // despesas: contas cobram ~1 vez por mês (mercado e feira semanais ficam de fora)
): Recorrente[] {
  const mesAt = ref.slice(0, 7)
  const m1 = mesAnterior(mesAt)
  const m2 = mesAnterior(m1)
  const m3 = mesAnterior(m2)
  const janela = new Set([m1, m2, m3])
  const grupos = new Map<string, Lancamento[]>()
  for (const l of todos) {
    if (l.tipo !== tipo || l.periodicidade !== 'Fixa' || l.parcela) continue
    const m = l.data.slice(0, 7)
    if (!janela.has(m) && m !== mesAt) continue
    const k = chaveDe(l)
    if (!grupos.has(k)) grupos.set(k, [])
    grupos.get(k)!.push(l)
  }
  const fim30 = format(addDays(parseISO(ref), 30), 'yyyy-MM-dd')
  const res: Recorrente[] = []
  for (const [k, ls] of grupos) {
    const porMes = new Map<string, number>()
    for (const l of ls) porMes.set(l.data.slice(0, 7), (porMes.get(l.data.slice(0, 7)) ?? 0) + valorAbs(l))
    const presentes = [...janela].filter((m) => porMes.has(m))
    if (presentes.length < 2) continue
    const vezes = ls.filter((l) => janela.has(l.data.slice(0, 7))).length
    if (vezes / presentes.length > maxPorMes) continue
    const valorMensal = mediana(presentes.map((m) => porMes.get(m)!))
    const ultima = ls.reduce((a, b) => (b.data > a.data ? b : a))
    const dia = Number(ultima.data.slice(8, 10))
    const proximas: { data: string; valor: number }[] = []
    for (const mes of [mesAt, proximoMes(mesAt), proximoMes(proximoMes(mesAt))]) {
      if (mes === mesAt && porMes.has(mesAt)) continue // já caiu neste mês
      const d = `${mes}-${String(Math.min(dia, getDaysInMonth(parseISO(`${mes}-01`)))).padStart(2, '0')}`
      if (d > ref && d <= fim30) proximas.push({ data: d, valor: valorMensal })
    }
    res.push({
      chave: k,
      nome: ultima.descricao,
      categoria: ultima.categoria,
      subcategoria: ultima.subcategoria,
      forma: ultima.forma,
      instituicao: instDe(ultima),
      valorMensal,
      dia,
      proximas,
    })
  }
  return res.sort((a, b) => b.valorMensal - a.valorMensal)
}

export const chaveDespesa = (l: Lancamento) => limpar(l.descricao)

function proximoMes(m: string) {
  const [a, mm] = m.split('-').map(Number)
  return mm === 12 ? `${a + 1}-01` : `${a}-${String(mm + 1).padStart(2, '0')}`
}

/** Última data com compra de cartão importada (fatura). Antes de ultimaData = fatura seguinte ainda não importada. */
export function ultimaCompraCartao(todos: Lancamento[]): string {
  let mx = ''
  for (const l of todos) if (l.arquivo.includes('_fatura') && l.data > mx) mx = l.data
  return mx
}
