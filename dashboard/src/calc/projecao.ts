import type { Lancamento } from '@/dados/carregar'
import { diasNoMes, fimDoMes, mesDe } from '@/lib/datas'
import { parcelasALancar } from './cartoes'
import { caiDeUmaVez, soma } from './financas'
import type { Recorrente } from './fluxos'

export type Projecao = { gasto: number; porDia: number; restantes: number; aLancar: number; projecao: number }

/**
 * Fim do mês aberto: o gasto até o dia `ref`, mais o que é variável no ritmo diário, mais as contas fixas e as parcelas que ainda não
 * caíram. A soma das categorias dá a projeção do mês inteiro.
 */
export function projecaoDoMes(despesas: Lancamento[], ref: string, pendentes: Recorrente[]): Projecao {
  const mes = mesDe(ref)
  const doMes = despesas.filter((l) => mesDe(l.data) === mes && l.data <= ref)
  const gasto = soma(doMes)
  const decorridos = Number(ref.slice(8, 10))
  const restantes = diasNoMes(mes) - decorridos
  const porDia = soma(doMes.filter((l) => !caiDeUmaVez(l))) / decorridos
  const fixas = pendentes.flatMap((r) => r.proximas).reduce((s, p) => s + (p.data <= fimDoMes(mes) ? p.valor : 0), 0)
  const aLancar = fixas + parcelasALancar(despesas, ref).reduce((s, p) => s + p.valor, 0)
  return { gasto, porDia, restantes, aLancar, projecao: gasto + porDia * restantes + aLancar }
}
