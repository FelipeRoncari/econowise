import type { Dados } from '@/dados/carregar'
import { mesDe, mesesDoIntervalo, somarDias, somarMeses } from '@/lib/datas'
import { nome } from '@/lib/idioma'
import { cartoes } from './cartoes'
import { dividas, type Dividas } from './dividas'
import { chaveDespesa, recorrentes, type Recorrente } from './fluxos'
import { orcamentos } from './orcamento'

const DIVIDAS = nome('Dívidas')

/** Contas que se repetem todo mês. Parcela de dívida cadastrada fica de fora: ela vem do cadastro, com a data e o fim certos. */
function contasRepetidas(d: Dados, ref: string, v: Dividas): Recorrente[] {
  const cadastradas = new Set(v.todas.map((x) => x.tipo))
  return recorrentes(
    d.lancamentos.filter((l) => l.data <= ref && !(l.categoria === DIVIDAS && cadastradas.has(l.subcategoria))),
    'despesa',
    ref,
    chaveDespesa,
    (l) => l.instituicao,
    1.5,
  )
}

/** O que sai todo mês, com o que vence nos próximos 30 dias: contas que se repetem e parcelas das dívidas. */
export function contasAPagar(d: Dados, ref: string = d.ultimaData): Recorrente[] {
  const v = dividas(d, ref)
  const parcelas = v.abertas
    .filter((x) => x.proxima)
    .map((x): Recorrente => {
      const ate = (fim: string) => x.vencimentos.filter((p) => p.data > ref && p.data <= fim)
      const cadastro = d.dividas.find((y) => y.id === x.id)!
      return {
        chave: `divida|${x.id}`, nome: x.nome, categoria: cadastro.categoria || DIVIDAS, subcategoria: x.tipo, forma: '', instituicao: x.credor, valorMensal: x.parcela,
        porAno: ate(somarDias(ref, 365)).reduce((s, p) => s + p.valor, 0), dia: x.temDia ? Number(x.proxima!.data.slice(8, 10)) : null, proximas: ate(somarDias(ref, 30)).map((p) => ({ data: p.data, valor: p.valor })),
      }
    })
  return [...contasRepetidas(d, ref, v), ...parcelas].sort((a, b) => b.valorMensal - a.valorMensal)
}

export type MesComprometido = { mes: string; fixas: number; dividas: number; parcelas: number; receita: number }

/**
 * O que já está comprometido nos próximos meses: contas fixas que se repetem, parcelas das dívidas e parcelas do cartão, contra a receita
 * prevista. As contas fixas e a receita são as de hoje, repetidas.
 */
export function compromissos(d: Dados, ref: string = d.ultimaData) {
  const c = cartoes(d, ref)
  const v = dividas(d, ref)
  const orc = orcamentos(d)
  const repetidas = contasRepetidas(d, ref, v)
  const somar = (dividas: boolean) => repetidas.reduce((s, x) => ((x.categoria === DIVIDAS) === dividas ? s + x.valorMensal : s), 0)
  const [fixas, semCadastro] = [somar(false), somar(true)] // dívida sem cadastro também compromete a renda
  const plano = orc.doMes(mesDe(ref)) ?? orc.sugerido()
  const proximo = somarMeses(mesDe(ref), 1)
  const doMes = (mes: string): MesComprometido => ({ mes, fixas, dividas: v.doMes(mes).valor + semCadastro, parcelas: c.doMes(mes), receita: orc.doMes(mes)?.receita ?? plano.receita })
  const fim = [c.ate, v.livreEm ?? '', somarMeses(proximo, 11)].reduce((a, b) => (b > a ? b : a))
  return { proximo: doMes(proximo), meses: mesesDoIntervalo(proximo, fim).map(doMes), cartoes: c, dividas: v, receitaCadastrada: plano.receitaCadastrada }
}

/** Mês em que a parcela deixa de sair, com o que acabou no mês anterior. */
export type Alivio = { mes: string; itens: { nome: string; valor: number }[]; valor: number; acumulado: number }

export function quandoFicaLivre(d: Dados, ref: string = d.ultimaData): Alivio[] {
  const c = cartoes(d, ref)
  const v = dividas(d, ref)
  const fins = [
    ...c.parceladas.map((p) => ({ nome: p.nome, valor: p.valor, ultima: p.ultima })),
    ...v.abertas.filter((x) => x.ultima && x.proxima).map((x) => ({ nome: x.nome, valor: x.parcela, ultima: x.ultima! })),
  ]
  let acumulado = 0
  return [...new Set(fins.map((x) => x.ultima))].sort().map((ultima) => {
    const itens = fins
      .filter((x) => x.ultima === ultima)
      .map((x) => ({ nome: x.nome, valor: x.valor }))
      .sort((a, b) => b.valor - a.valor)
    const valor = itens.reduce((s, x) => s + x.valor, 0)
    acumulado += valor
    return { mes: somarMeses(ultima, 1), itens, valor, acumulado }
  })
}
