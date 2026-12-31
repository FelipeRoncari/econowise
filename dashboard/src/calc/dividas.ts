import type { Dados, Divida } from '@/dados/carregar'
import { diaNoMes, mesDe, mesesDoIntervalo, mesesEntre, somarMeses } from '@/lib/datas'
import { parcelaPrice, parcelasAteQuitar, taxaDaParcela, taxaQueIguala, valorPresente } from './credito'

/**
 * Cronograma de cada dívida, a partir do cadastro: saldo na data informada, parcela, quantas faltam e o fim do contrato.
 * O saldo é o valor de hoje das parcelas que faltam; a taxa usada nas contas é a que faz os dois baterem, então o saldo termina em zero.
 */
export type Vencimento = { mes: string; data: string; valor: number; juros: number; amortizacao: number; saldo: number }

export type DividaCalculada = {
  id: string
  nome: string
  credor: string
  tipo: string // subcategoria, com o nome da tela
  aberta: boolean // na data de referência
  contratado: number | null
  original: number // contratado ou, sem ele, o saldo reconstruído do começo
  parcela: number
  taxa: number // ao mês, embutida no saldo e nas parcelas
  jurosMes: number | null // ao mês, do cadastro ou, sem ele, do contrato
  cetAno: number | null // ao ano: o do contrato ou, sem ele, o calculado pelo valor contratado e pelas parcelas, nunca menor que os juros
  cetDoContrato: boolean
  total: number | null
  pagas: number
  restantes: number | null // null: sem prazo (cheque especial, rotativo)
  saldo: number
  jurosRestantes: number
  totalPago: number
  proxima: Vencimento | null
  ultima: string | null // mês da última parcela
  temDia: boolean // sem o dia de vencimento, só o mês é certo
  vencimentos: Vencimento[]
  nasceu: string // dia em que a dívida passa a existir
  quitacao: { data: string; valor: number; parcelas: number } | null // pagamento de uma vez do que faltava
  saldoEm: (data: string) => number
}

const num = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? null : Number(v))
const mesDoCadastro = (v: string) => (/^\d{4}-\d{2}/.test(v) ? v.slice(0, 7) : null)
const maior = (a: string, b: string) => (a > b ? a : b)

export function calcularDivida(x: Divida, ref: string): DividaCalculada {
  const ativa = x.status === 'ativo'
  const parcela = num(x.parcela_valor) ?? 0
  const contratado = num(x.valor_contratado)
  const total = num(x.parcelas_total)
  const pagasNoCadastro = num(x.parcelas_pagas)
  const taxaCadastro = num(x.taxa_mensal) === null ? null : num(x.taxa_mensal)! / 100
  const cet = num(x.cet_anual ?? '')
  const dia = num(x.dia_vencimento)
  const [inicio, fim] = [mesDoCadastro(x.inicio), mesDoCadastro(x.fim)]
  const vence = (mes: string) => diaNoMes(mes, dia ?? 28)
  const taxaContrato = contratado && parcela && total ? taxaDaParcela(contratado, parcela, total) : null
  const vencimento = (mes: string, taxa: number, antes: number, depois: number): Vencimento => {
    const juros = valorPresente(parcela, taxa, antes) * taxa
    return { mes, data: vence(mes), valor: parcela, juros, amortizacao: parcela - juros, saldo: valorPresente(parcela, taxa, depois) }
  }

  const vencimentos: Vencimento[] = []
  let taxa: number
  let primeira: string
  let ultima: string | null
  let quitacao: DividaCalculada['quitacao'] = null
  let saldoInicial: number
  let faltamNoCadastro: number | null = null
  let fechou = '' // dia em que uma dívida encerrada zerou

  if (ativa) {
    const saldo = num(x.saldo_devedor) ?? 0
    const dataSaldo = x.data_saldo || ref
    // primeiro mês com vencimento depois do dia do saldo
    const seguinte = vence(mesDe(dataSaldo)) > dataSaldo ? mesDe(dataSaldo) : somarMeses(mesDe(dataSaldo), 1)
    let faltam = !saldo ? 0 : !parcela ? null : total !== null && pagasNoCadastro !== null ? Math.max(0, total - pagasNoCadastro) : fim ? Math.max(0, mesesEntre(seguinte, fim) + 1) : parcelasAteQuitar(saldo, parcela, taxaCadastro ?? 0)
    taxa = faltam && Number.isFinite(faltam) ? taxaDaParcela(saldo, parcela, faltam) : (taxaCadastro ?? 0)
    if (faltam === 0 && saldo) faltam = null
    let fecha = true
    if (faltam !== null && saldo && parcela * faltam < saldo * 0.999) {
      // as parcelas que faltam não somam nem o saldo: o prazo do cadastro não fecha, então ele sai da taxa
      taxa = taxaCadastro ?? 0
      faltam = parcelasAteQuitar(saldo, parcela, taxa)
      fecha = false
    }
    if (faltam !== null && !Number.isFinite(faltam)) faltam = null
    faltamNoCadastro = faltam
    primeira = inicio ?? somarMeses(seguinte, -(pagasNoCadastro ?? 0))
    ultima = faltam === null ? null : faltam === 0 ? (fim ?? somarMeses(seguinte, -1)) : fecha && fim && fim >= seguinte ? fim : somarMeses(maior(seguinte, inicio && pagasNoCadastro ? somarMeses(inicio, pagasNoCadastro) : seguinte), faltam - 1)
    if (faltam !== null && parcela) {
      const teto = total ?? Infinity
      const passados = mesesEntre(primeira, seguinte)
      for (let m = passados; m >= 1; m--) vencimentos.push(vencimento(somarMeses(seguinte, -m), taxa, Math.min(teto, faltam + m), Math.min(teto, faltam + m - 1)))
      if (faltam > 0) {
        // o banco pode contar menos parcelas pagas do que os meses já descontados (repasse atrasado): elas entram junto com a próxima
        const proxima = maior(seguinte, somarMeses(ultima!, 1 - faltam))
        const k = mesesEntre(proxima, ultima!) + 1
        let resta = Math.min(saldo, valorPresente(parcela, taxa, k))
        for (let e = 1; e <= k; e++) {
          const juros = resta * taxa
          const valor = e === k ? resta + juros : Math.min(parcela, resta + juros)
          resta = e === k ? 0 : resta + juros - valor
          vencimentos.push({ mes: somarMeses(proxima, e - 1), data: vence(somarMeses(proxima, e - 1)), valor, juros, amortizacao: valor - juros, saldo: resta })
        }
      }
    }
    saldoInicial = contratado ?? (faltam === null ? saldo : valorPresente(parcela, taxa, Math.min(total ?? Infinity, faltam + Math.max(0, mesesEntre(primeira, seguinte)))))
    if (faltam === null) primeira = inicio ?? somarMeses(mesDe(dataSaldo), 1)
  } else {
    fechou = x.data_saldo || (fim ? vence(fim) : ref)
    taxa = taxaContrato ?? taxaCadastro ?? 0
    const n = total ?? pagasNoCadastro ?? 0
    const pagas = Math.min(n, pagasNoCadastro ?? n)
    ultima = pagas ? (vence(mesDe(fechou)) <= fechou ? mesDe(fechou) : somarMeses(mesDe(fechou), -1)) : mesDe(fechou)
    primeira = pagas ? somarMeses(ultima, 1 - pagas) : (inicio ?? mesDe(fechou))
    if (parcela) for (let p = 1; p <= pagas; p++) vencimentos.push(vencimento(somarMeses(primeira, p - 1), taxa, n - p + 1, n - p))
    if (parcela && pagas < n) quitacao = { data: fechou, valor: valorPresente(parcela, taxa, n - pagas), parcelas: n - pagas }
    saldoInicial = contratado ?? valorPresente(parcela, taxa, n)
  }

  const nasceu = vence(somarMeses(primeira, -1))
  const saldoEm = (data: string) => {
    if (data < nasceu || (fechou && data >= fechou)) return 0
    let s = saldoInicial
    for (const v of vencimentos) {
      if (v.data > data) break
      s = v.saldo
    }
    return s
  }

  const pagasAte = vencimentos.filter((v) => v.data <= ref).length
  const depois = vencimentos.slice(pagasAte)
  // no cadastro atualizado depois de `ref`, ou sem parcela nova desde ele, vale a contagem do banco
  const antesDoCadastro = ativa ? vencimentos.filter((v) => v.data <= (x.data_saldo || ref)).length : 0
  const teto = total ?? Infinity
  const restantes = !ativa ? (total ?? vencimentos.length) - pagasAte : faltamNoCadastro === null ? null : pagasAte > antesDoCadastro ? depois.length : Math.min(teto, faltamNoCadastro + antesDoCadastro - pagasAte)
  const aberta = ref >= nasceu && (ativa || ref < fechou)
  const pagas = !aberta && !ativa ? pagasAte : total !== null && restantes !== null ? total - restantes : (pagasNoCadastro ?? pagasAte)
  const saldo = saldoEm(ref)
  return {
    id: x.id, nome: x.nome, credor: x.credor, tipo: x.subcategoria, aberta, contratado, original: saldoInicial, parcela, taxa, total, pagas, restantes, saldo, vencimentos, nasceu, quitacao, saldoEm, ultima,
    jurosMes: taxaCadastro ?? taxaContrato,
    cetDoContrato: cet !== null,
    // o CET inclui os juros: a estimativa nunca fica abaixo da taxa informada
    cetAno: cet !== null ? cet / 100 : taxaContrato || taxaCadastro !== null ? (1 + Math.max(taxaContrato ?? 0, taxaCadastro ?? 0)) ** 12 - 1 : null,
    jurosRestantes: aberta ? depois.reduce((s, v) => s + v.juros, 0) : 0,
    totalPago: parcela * pagas + (!ativa && ref >= fechou ? (quitacao?.valor ?? 0) : 0),
    proxima: depois[0] ?? null,
    temDia: dia !== null,
  }
}

export type Dividas = ReturnType<typeof dividas>

export function dividas(d: Dados, ref: string = d.ultimaData) {
  const todas = d.dividas.map((x) => calcularDivida(x, ref))
  const abertas = todas.filter((x) => x.aberta).sort((a, b) => b.saldo - a.saldo)
  /** Parcelas de um intervalo de dias, de todas as dívidas que existiam ou existirão nele. */
  const entre = (ini: string, fim: string) => {
    const r = { valor: 0, juros: 0, amortizacao: 0 }
    for (const x of todas)
      for (const v of x.vencimentos)
        if (v.data >= ini && v.data <= fim) {
          r.valor += v.valor
          r.juros += v.juros
          r.amortizacao += v.amortizacao
        }
    return r
  }
  const prazos = abertas.map((x) => x.ultima).filter((m): m is string => m !== null)
  return {
    todas,
    abertas,
    /** Já terminadas em `ref`, da mais recente para a mais antiga. */
    quitadas: todas.filter((x) => !x.aberta && x.nasceu <= ref).sort((a, b) => ((a.ultima ?? '') < (b.ultima ?? '') ? 1 : -1)),
    saldo: abertas.reduce((s, x) => s + x.saldo, 0),
    saldoEm: (data: string) => todas.reduce((s, x) => s + x.saldoEm(data), 0),
    entre,
    /** Parcelas previstas num mês (AAAA-MM). */
    doMes: (mes: string) => entre(`${mes}-01`, `${mes}-31`),
    livreEm: prazos.length ? prazos.reduce(maior) : null,
  }
}

export type Estrategia = { extra: number; agora: number; ordem: 'juros' | 'saldo'; reduzir: 'prazo' | 'parcela'; rolar: boolean }
type Situacao = { id: string; nome: string; taxa: number; saldo: number; parcela: number; restantes: number; proxima: string }
export type Simulacao = {
  meses: { mes: string; saldo: number; pago: number; juros: number }[] // `pago`: parcelas mais antecipação; o que se paga hoje entra em `hoje`
  hoje: number
  juros: number
  antecipado: number
  parcelaDepois: number // soma das parcelas logo depois do que se antecipa hoje
  fim: Map<string, string | null> // dívida -> mês em que acaba; null: quitada hoje
}

/** Dívidas que entram na simulação, na ordem de antecipar. As que não têm prazo ficam fora: sem parcela, não há com o que comparar. */
export function ordenar(abertas: DividaCalculada[], ordem: Estrategia['ordem']): Situacao[] {
  return abertas
    .filter((x) => x.restantes && x.proxima)
    .map((x) => {
      const futuras = x.vencimentos.filter((v) => v.data >= x.proxima!.data).length
      return { id: x.id, nome: x.nome, taxa: x.taxa, saldo: Math.min(x.saldo, valorPresente(x.parcela, x.taxa, futuras)), parcela: x.parcela, restantes: futuras, proxima: x.proxima!.mes }
    })
    .sort((a, b) => (ordem === 'juros' ? b.taxa - a.taxa || a.saldo - b.saldo : a.saldo - b.saldo || b.taxa - a.taxa))
}

export function simular(lista: Situacao[], e: Estrategia): Simulacao {
  const ds = lista.map((x) => ({ ...x, original: x.parcela }))
  const r: Simulacao = { meses: [], hoje: 0, juros: 0, antecipado: 0, parcelaDepois: 0, fim: new Map() }
  const antecipar = (valor: number, mes: string | null) => {
    let resta = valor
    for (const x of ds) {
      if (resta <= 0.005) break
      if (x.saldo <= 0) continue
      const v = Math.min(resta, x.saldo)
      x.saldo -= v
      resta -= v
      if (x.saldo < 0.005) {
        x.saldo = 0
        r.fim.set(x.id, mes)
      } else if (e.reduzir === 'parcela') x.parcela = parcelaPrice(x.saldo, x.taxa, x.restantes)
    }
    r.antecipado += valor - resta
    return valor - resta
  }
  if (!ds.length) return r
  r.hoje = antecipar(e.agora, null)
  r.parcelaDepois = ds.reduce((s, x) => s + (x.saldo ? x.parcela : 0), 0)
  let mes = ds.reduce((m, x) => (x.proxima < m ? x.proxima : m), '9999-12')
  for (let n = 0; n < 600 && ds.some((x) => x.saldo > 0); n++, mes = somarMeses(mes, 1)) {
    const livres = e.rolar ? ds.reduce((s, x) => s + (x.saldo ? 0 : x.original), 0) : 0
    let pago = 0
    let juros = 0
    for (const x of ds) {
      if (!x.saldo || mes < x.proxima) continue
      const j = x.saldo * x.taxa
      // na última parcela do contrato vai o que sobrou: o repasse atrasado e os arredondamentos do banco terminam aqui
      const p = x.restantes <= 1 ? x.saldo + j : Math.min(x.parcela, x.saldo + j)
      x.saldo += j - p
      x.restantes--
      pago += p
      juros += j
      if (x.saldo < 0.005) {
        x.saldo = 0
        r.fim.set(x.id, mes)
      }
    }
    pago += antecipar(e.extra + livres, mes)
    r.juros += juros
    r.meses.push({ mes, saldo: ds.reduce((s, x) => s + x.saldo, 0), pago, juros })
  }
  return r
}

export const SEM_ANTECIPAR: Estrategia = { extra: 0, agora: 0, ordem: 'juros', reduzir: 'prazo', rolar: false }

/** Quanto sobra a mais no fim do prazo original por antecipar, contra aplicar o mesmo dinheiro a `rendimento` (ao mês, já sem imposto). */
export function anteciparOuInvestir(sem: Simulacao, com: Simulacao, rendimento: number): number {
  const n = Math.max(sem.meses.length, com.meses.length)
  let investido = com.hoje
  for (let i = 0; i < n; i++) investido = investido * (1 + rendimento) + (com.meses[i]?.pago ?? 0) - (sem.meses[i]?.pago ?? 0)
  return -investido
}

/** Taxa ao mês que o dinheiro antecipado rende ao evitar juros. */
export function retornoDaAntecipacao(sem: Simulacao, com: Simulacao): number {
  const n = Math.max(sem.meses.length, com.meses.length)
  const extra = Array.from({ length: n }, (_, i) => (com.meses[i]?.pago ?? 0) - (sem.meses[i]?.pago ?? 0))
  // o que se põe a mais, trazido a hoje, contra o que se deixa de pagar depois
  const aportes = (i: number) => extra.reduce((s, v, k) => (v > 0 ? s + v / (1 + i) ** (k + 1) : s), com.hoje)
  return taxaQueIguala(1, (i) => extra.reduce((s, v, k) => (v < 0 ? s - v / (1 + i) ** (k + 1) : s), 0) / (aportes(i) || Infinity))
}

/** Meses de hoje até o fim, para o eixo dos gráficos de projeção. */
export const mesesAteAcabar = (ref: string, livreEm: string | null) => (livreEm && livreEm > mesDe(ref) ? mesesDoIntervalo(somarMeses(mesDe(ref), 1), livreEm) : [])
