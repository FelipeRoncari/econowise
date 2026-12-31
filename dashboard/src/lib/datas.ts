/** Contas com dias (AAAA-MM-DD) e meses (AAAA-MM), sempre em UTC: o fuso e o horário de verão do computador não mudam o dia. */
const utc = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10) || 1))
const DIA = 86_400_000

export const somarDias = (iso: string, n: number) => new Date(utc(iso) + n * DIA).toISOString().slice(0, 10)
/** De `a` até `b`, em dias (negativo se `b` vem antes). */
export const diasEntre = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DIA)

export const mesDe = (iso: string) => iso.slice(0, 7)
const ordinal = (mes: string) => Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1
export function somarMeses(mes: string, n: number): string {
  const o = ordinal(mes) + n
  return `${Math.floor(o / 12)}-${String((o % 12) + 1).padStart(2, '0')}`
}
/** De `a` até `b`, em meses. Aceita dia ou mês. */
export const mesesEntre = (a: string, b: string) => ordinal(b) - ordinal(a)

export const diasNoMes = (mes: string) => diasEntre(`${mes}-01`, `${somarMeses(mes, 1)}-01`)
export const fimDoMes = (mes: string) => `${mes}-${diasNoMes(mes)}`
/** Dia 31 num mês de 30 vira 30. */
export const diaNoMes = (mes: string, dia: number) => `${mes}-${String(Math.min(Math.max(1, dia), diasNoMes(mes))).padStart(2, '0')}`

/** Meses de `inicio` a `fim`, inclusive os dois. */
export function mesesDoIntervalo(inicio: string, fim: string): string[] {
  const n = mesesEntre(inicio, fim)
  return n < 0 ? [] : Array.from({ length: n + 1 }, (_, i) => somarMeses(inicio, i))
}
/** Os `n` meses antes de `mes`, do mais antigo ao mais novo. */
export const mesesAntes = (mes: string, n: number) => mesesDoIntervalo(somarMeses(mes, -n), somarMeses(mes, -1))
