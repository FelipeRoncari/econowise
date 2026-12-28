import { addDays, format, parseISO, startOfISOWeek } from 'date-fns'
import { dataLonga, mesCurto, nomeMes, rotuloSemanaIso } from './formato'
import { t } from './idioma'

export type Agrupamento = 'ano' | 'trimestre' | 'mes' | 'semana' | 'dia'

export const AGRUPAMENTOS: { valor: Agrupamento; rotulo: string }[] = [
  { valor: 'ano', rotulo: t('Anual') },
  { valor: 'trimestre', rotulo: t('Trimestral') },
  { valor: 'mes', rotulo: t('Mensal') },
  { valor: 'semana', rotulo: t('Semanal') },
  { valor: 'dia', rotulo: t('Diário') },
]

export const nomeAgrupamento = (a: Agrupamento) => AGRUPAMENTOS.find((x) => x.valor === a)!.rotulo

export type Periodo = { inicio: string; fim: string } // ISO AAAA-MM-DD, inclusivo

const cacheSemana = new Map<string, string>()

/** Chave ordenável do período que contém a data ISO. Semana = segunda-feira ISO da semana. */
export function chavePeriodo(iso: string, agr: Agrupamento): string {
  switch (agr) {
    case 'ano':
      return iso.slice(0, 4)
    case 'trimestre':
      return `${iso.slice(0, 4)}-T${Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1}`
    case 'mes':
      return iso.slice(0, 7)
    case 'dia':
      return iso
    case 'semana': {
      let k = cacheSemana.get(iso)
      if (!k) {
        k = format(startOfISOWeek(parseISO(iso)), 'yyyy-MM-dd')
        cacheSemana.set(iso, k)
      }
      return k
    }
  }
}

/** Rótulo do eixo e das tabelas: "2026", "3 Tri/26", "Jan/26", "26 Sem 42", "16/Jan/26". */
export function rotuloPeriodo(chave: string, agr: Agrupamento): string {
  switch (agr) {
    case 'ano':
      return chave
    case 'trimestre':
      return t('{n} Tri/{aa}', { n: chave.slice(6), aa: chave.slice(2, 4) })
    case 'mes':
      return mesCurto(chave)
    case 'semana':
      return rotuloSemanaIso(parseISO(chave))
    case 'dia':
      return t('{dia}/{mes}/{aa}', { dia: chave.slice(8, 10), mes: nomeMes(chave), aa: chave.slice(2, 4) })
  }
}

/** Todas as chaves do período, em ordem, inclusive as sem dados. */
export function chavesDoPeriodo(p: Periodo, agr: Agrupamento): string[] {
  const chaves: string[] = []
  let d = parseISO(p.inicio)
  const fim = parseISO(p.fim)
  let ultima = ''
  while (d <= fim) {
    const k = chavePeriodo(format(d, 'yyyy-MM-dd'), agr)
    if (k !== ultima) {
      chaves.push(k)
      ultima = k
    }
    d = addDays(d, 1)
  }
  return chaves
}

/** Último dia (ISO) do período da chave, limitado a `teto`. */
export function fimDaChave(chave: string, agr: Agrupamento, teto: string): string {
  let fim: string
  switch (agr) {
    case 'ano':
      fim = `${chave}-12-31`
      break
    case 'trimestre':
      fim = format(new Date(Number(chave.slice(0, 4)), Number(chave.slice(6)) * 3, 0), 'yyyy-MM-dd')
      break
    case 'mes': {
      const [a, m] = chave.split('-').map(Number)
      fim = format(new Date(a, m, 0), 'yyyy-MM-dd')
      break
    }
    case 'semana':
      fim = format(addDays(parseISO(chave), 6), 'yyyy-MM-dd')
      break
    case 'dia':
      fim = chave
  }
  return fim < teto ? fim : teto
}

/** "Mensal · De 01/01/2026 Até 16/11/2026" */
export const subtituloGrafico = (agr: Agrupamento, p: Periodo) => `${nomeAgrupamento(agr)} · ${intervalo(p.inicio, p.fim)}`

/** "De 01/01/2026 Até 16/11/2026" */
export const intervalo = (inicio: string, fim: string) => t('De {inicio} Até {fim}', { inicio: dataLonga(inicio), fim: dataLonga(fim) })
