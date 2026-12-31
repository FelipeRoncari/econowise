import { aoMes, iofDoCredito, irRegressivo, parcelaPrice, taxaDaParcela, taxaQueIguala, valorPresente } from './credito'

/** Compra à vista ou parcelada no cartão. A primeira parcela vence em 30 dias. */
export type Compra = {
  comJuros: boolean
  pelaParcela: boolean // a pessoa informou a parcela, e não os juros
  valor: number // etiqueta; com juros e pela parcela, o preço à vista
  parcela: number
  vezes: number
  jurosMes: number // fração
  desconto: number // fração, para pagar à vista
  rendimentoAno: number // do dinheiro que fica guardado enquanto se paga
  cashback: number // fração
}

export type Resultado = {
  valor: number // preço da etiqueta
  parcela: number
  total: number
  juros: number
  iof: number
  jurosMes: number
  aVista: number
  rendimentoMes: number // médio, já sem imposto
  guardar: number // hoje, para pagar todas as parcelas, menos o cashback
  cashback: number
  custoReal: number // ao mês, contra o preço à vista
  descontoMinimo: number // fração; negativo: à vista compensa até sem desconto
}

export function comparar(c: Compra, brasil: boolean): Resultado {
  const n = Math.max(1, Math.round(c.vezes))
  const valor = c.pelaParcela && !c.comJuros ? c.parcela * n : c.valor
  const jurosMes = !c.comJuros ? 0 : c.pelaParcela ? taxaDaParcela(valor, c.parcela, n) : c.jurosMes
  const iof = c.comJuros && !c.pelaParcela && brasil ? iofDoCredito(valor, jurosMes, n) : 0
  const parcela = c.pelaParcela ? c.parcela : parcelaPrice(valor + iof, jurosMes, n)
  const total = parcela * n
  const aVista = valor * (1 - c.desconto)
  // o dinheiro da parcela k fica guardado k meses, e paga o IR desse tempo quando sai
  const aoMesBruto = aoMes(c.rendimentoAno)
  const guardado = Array.from({ length: n }, (_, k) => parcela / (1 + ((1 + aoMesBruto) ** (k + 1) - 1) * (1 - (brasil ? irRegressivo(30 * (k + 1)) : 0)))).reduce((a, b) => a + b, 0)
  const rendimentoMes = taxaQueIguala(guardado, (i) => valorPresente(parcela, i, n))
  const cashback = total * c.cashback
  const guardar = guardado - cashback
  return {
    valor, parcela, total, juros: Math.max(0, total - valor - iof), iof, jurosMes, aVista, rendimentoMes, guardar, cashback,
    custoReal: taxaQueIguala(aVista, (i) => valorPresente(parcela, i, n) - cashback),
    descontoMinimo: valor ? 1 - guardar / valor : 0,
  }
}
