/** Contas de crédito e de rendimento dos simuladores. Taxas sempre em fração: 0.02 = 2%. */
import type { Dados } from '@/dados/carregar'
import { moeda } from '@/lib/idioma'

/** Valor de hoje de `n` parcelas iguais, a primeira daqui a um mês. */
export const valorPresente = (parcela: number, i: number, n: number) => (i ? (parcela * (1 - (1 + i) ** -n)) / i : parcela * n)

/** Parcela da Tabela Price. */
export const parcelaPrice = (valor: number, i: number, n: number) => (n <= 0 ? 0 : i ? (valor * i) / (1 - (1 + i) ** -n) : valor / n)

/** Taxa que iguala `valor` a um fluxo que cai quando a taxa sobe. 0 se nem sem juros o fluxo chega ao valor. */
export function taxaQueIguala(valor: number, fluxo: (i: number) => number): number {
  if (!(valor > 0) || fluxo(0) <= valor * 1.000001) return 0
  let [de, ate] = [0, 10]
  for (let k = 0; k < 100; k++) {
    const meio = (de + ate) / 2
    if (fluxo(meio) > valor) de = meio
    else ate = meio
  }
  return (de + ate) / 2
}

/** Juros ao mês embutidos em `n` parcelas iguais que quitam `valor`, a primeira daqui a `ate` meses. */
export const taxaDaParcela = (valor: number, parcela: number, n: number, ate = 1) => taxaQueIguala(valor, (i) => valorPresente(parcela, i, n) * (1 + i) ** (1 - ate))

/** Quantas parcelas quitam o saldo; Infinity se a parcela não cobre nem os juros. */
export function parcelasAteQuitar(saldo: number, parcela: number, i: number): number {
  if (!(parcela > 0) || parcela <= saldo * i) return Infinity
  return Math.ceil((i ? -Math.log(1 - (saldo * i) / parcela) / Math.log(1 + i) : saldo / parcela) - 1e-6)
}

export const aoAno = (mes: number) => (1 + mes) ** 12 - 1
export const aoMes = (ano: number) => (1 + ano) ** (1 / 12) - 1

/** IR regressivo da renda fixa no Brasil, pelos dias de aplicação. */
export const irRegressivo = (dias: number) => (dias <= 180 ? 0.225 : dias <= 360 ? 0.2 : dias <= 720 ? 0.175 : 0.15)

/** IOF do crédito para pessoa física no Brasil: 0,38% mais 0,0082% ao dia sobre cada amortização, até 365 dias. */
export function iofDoCredito(valor: number, i: number, n: number): number {
  const parcela = parcelaPrice(valor, i, n)
  let saldo = valor
  let total = valor * 0.0038
  for (let k = 1; k <= n; k++) {
    const amortiza = parcela - saldo * i
    total += amortiza * 0.000082 * Math.min(365, 30 * k)
    saldo -= amortiza
  }
  return total
}

/** Rendimento ao ano da taxa de referência (CDI, €STR, SONIA...) pelo último valor baixado. null sem dado de mercado. */
export function referenciaAoAno(d: Dados): { nome: string; ano: number } | null {
  const ultima = [...d.referencia.taxas].at(-1)
  // o CDI só rende em dia útil; as outras séries têm uma taxa por dia corrido
  return ultima ? { nome: d.referencia.nome, ano: (1 + ultima[1]) ** (moeda() === 'BRL' ? 252 : 365) - 1 } : null
}
