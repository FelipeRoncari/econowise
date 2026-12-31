import { getISOWeek, getISOWeekYear } from 'date-fns'
import { idiomaDaTela, localidade, moeda, t } from './idioma'

const LOCAL = localidade()
// 'always': em espanhol e português de Portugal, o padrão é não separar o milhar em 1234, e as colunas ficariam desencontradas
const formatador = (opcoes: Intl.NumberFormatOptions) => new Intl.NumberFormat(LOCAL, { useGrouping: 'always', ...opcoes })
const dinheiro = formatador({ style: 'currency', currency: moeda() })
const dinheiroInteiro = formatador({ style: 'currency', currency: moeda(), maximumFractionDigits: 0 })
const num1 = formatador({ minimumFractionDigits: 1, maximumFractionDigits: 1 })
const num2 = formatador({ minimumFractionDigits: 2, maximumFractionDigits: 2 })
const numInteiro = formatador({ maximumFractionDigits: 0 })
const numEixo = formatador({ maximumFractionDigits: 1 })

/** "R$", "€", "US$": para o cabeçalho das colunas. */
export const SIMBOLO = dinheiro.formatToParts(1).find((p) => p.type === 'currency')!.value

const MENOS = '−' // sinal de menos tipográfico

/** "R$ 1.234,56" (com centavos, na moeda da pessoa), com o sinal de menos tipográfico. */
export const formatarValor = (v: number) => dinheiro.format(v).replace('-', MENOS)
/** "R$ 1.235" (sem centavos), com o sinal de menos tipográfico. */
export const formatarValorInteiro = (v: number) => dinheiroInteiro.format(arredondar(v, 0) || 0).replace('-', MENOS)
export const formatarInteiro = (v: number) => numInteiro.format(v)

/** Arredonda para cima a partir de 5 (meio para longe de zero), com `casas` casas. */
function arredondar(v: number, casas: number): number {
  const f = 10 ** casas
  return (Math.sign(v) * Math.round(Math.abs(v) * f + 1e-9)) / f
}

/** Rótulo de dados: "12,1 mil", "1,3 mi", "2,0 bi"; abaixo de mil, inteiro. */
export function formatarCompacto(v: number): string {
  const a = Math.abs(v)
  const sinal = v < 0 ? MENOS : ''
  if (a >= 1e9) return sinal + t('{n} bi', { n: num1.format(arredondar(a / 1e9, 1)) })
  if (a >= 1e6) return sinal + t('{n} mi', { n: num1.format(arredondar(a / 1e6, 1)) })
  if (a >= 1e3) {
    const m = arredondar(a / 1e3, 1)
    return sinal + (m >= 1000 ? t('{n} mi', { n: num1.format(arredondar(a / 1e6, 1)) }) : t('{n} mil', { n: num1.format(m) }))
  }
  return `${sinal}${numInteiro.format(arredondar(a, 0))}`
}

/** "R$ 12,1 mil": o símbolo fica do lado que o idioma pede. */
export const formatarCompactoValor = (v: number) => dinheiroInteiro.format(1).replace('1', formatarCompacto(v))

/** Valores do eixo Y: "5 mil", "12,5 mil", "1,5 mi", "0". */
export function formatarEixo(v: number): string {
  const a = Math.abs(v)
  const sinal = v < 0 ? MENOS : ''
  if (a >= 1e6) return sinal + t('{n} mi', { n: numEixo.format(a / 1e6) })
  if (a >= 1e3) return sinal + t('{n} mil', { n: numEixo.format(a / 1e3) })
  return `${sinal}${numEixo.format(a)}`
}

/** 0,1234 -> "12,3%" (uma casa por padrão). */
export function formatarPct(fracao: number, casas = 1, sinal = false): string {
  const fmt = casas === 2 ? num2 : casas === 0 ? numInteiro : num1
  const s = fmt.format(Math.abs(fracao * 100))
  const pre = fracao < 0 ? MENOS : sinal && fracao > 0 ? '+' : ''
  return t('{n}%', { n: pre + s })
}

const LISTA = new Intl.ListFormat(LOCAL, { type: 'conjunction' })
/** "Moradia, Saúde e Transporte". */
export const emLista = (nomes: string[]) => LISTA.format(nomes)

/** "(12,3%)": a parte de `base`, para depois do valor. */
export const comPct = (parte: number, base: number) => `(${formatarPct(base ? parte / base : 0)})`

/** Variação "−R$ 1.900 (−20,5%)" ou "+R$ 500 (+14,1%)"; % omitido se a base for zero. */
export function formatarVariacao(atual: number, anterior: number): { valor: string; pct: string | null; delta: number } {
  const delta = atual - anterior
  const valor = `${delta > 0 ? '+' : delta < 0 ? MENOS : ''}${formatarValorInteiro(Math.abs(delta))}`
  const pct = anterior !== 0 ? `(${formatarPct(delta / Math.abs(anterior), 1, true)})` : null
  return { valor, pct, delta }
}

const DECIMAL = num2.formatToParts(1.5).find((p) => p.type === 'decimal')!.value

/** Número digitado pela pessoa, no formato dela: "1.234,5" em português, "1,234.5" em inglês. "1.5" também vale em português. null = não é número. */
export function lerNumero(texto: string): number | null {
  const outro = DECIMAL === ',' ? '.' : ','
  let s = texto.replace(/[^\d.,−-]/g, '').replace('−', '-')
  if (!s.includes(DECIMAL) && new RegExp(`^-?\\d*\\${outro}\\d{1,2}$`).test(s)) s = s.replace(outro, DECIMAL)
  s = s.replaceAll(outro, '').replace(DECIMAL, '.')
  return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : null
}

const numLivre = formatador({ maximumFractionDigits: 2 })
/** Número para um campo de formulário: até duas casas, sem zeros à toa. */
export const formatarNumero = (v: number) => numLivre.format(v).replace('-', MENOS)

/** Número com uma casa, no formato da pessoa: "2,5". */
export const formatarDecimal = (v: number) => num1.format(v)

/** Semana ISO no formato "26 Sem 42" (ano com dois dígitos + número da semana). */
export const rotuloSemanaIso = (d: Date) => t('{aa} Sem {n}', { aa: String(getISOWeekYear(d)).slice(-2), n: getISOWeek(d) })

const MESES = t('Jan Fev Mar Abr Mai Jun Jul Ago Set Out Nov Dez').split(' ')
export const nomeMes = (iso: string) => MESES[Number(iso.slice(5, 7)) - 1]

// 05/11 é novembro no Reino Unido e maio nos Estados Unidos: em inglês o mês vai por extenso
const emIngles = (opcoes: Intl.DateTimeFormatOptions) => {
  if (idiomaDaTela() !== 'en') return null
  const f = new Intl.DateTimeFormat(LOCAL, { ...opcoes, timeZone: 'UTC' })
  return (iso: string) => f.format(new Date(`${iso}T00:00:00Z`))
}
/** "2026-11-16" -> "16/11/2026"; em inglês, "Nov 16, 2026" ou "16 Nov 2026" */
export const dataLonga = emIngles({ day: 'numeric', month: 'short', year: 'numeric' }) ?? ((iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`)
/** "2026-11-16" -> "16/11/26" */
export const dataCurta = idiomaDaTela() === 'en' ? dataLonga : (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`
/** "2026-11-16" -> "16/11" */
export const diaEMes = emIngles({ day: 'numeric', month: 'short' }) ?? ((iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`)
/** "2026-11" -> "Nov/26" */
export const mesCurto = (mes: string) => t('{mes}/{aa}', { mes: nomeMes(mes), aa: mes.slice(2, 4) })
