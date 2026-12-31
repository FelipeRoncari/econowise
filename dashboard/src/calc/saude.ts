import type { Dados, Lancamento } from '@/dados/carregar'
import { mesDe, somarMeses } from '@/lib/datas'
import { emLista, formatarPct, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { noBrasil, nome, t, tn } from '@/lib/idioma'
import { emMeses } from '@/lib/nomes'
import { alocacao } from './atencao'
import { carteira } from './carteira'
import { compromissos } from './compromissos'
import { ehAporte, ehDespesa, ehReceita, soma } from './financas'
import type { Independencia } from './independencia'
import { mesesComDados, type Reserva } from './metas'
import { ehImediato, posicoes, type Posicao } from './posicoes'

/**
 * Nível de saúde financeira: cinco estágios, com seis marcos em cada passagem. Os marcos saem dos dados; o que o extrato não mostra fica
 * "a confirmar", e a pessoa responde sim ou não na tela.
 */
export type StatusMarco = 'concluido' | 'andamento' | 'confirmar' | 'pendente'
export type Marco = { id: string; titulo: string; descricao: string; dados: string; status: StatusMarco; pergunta?: string }
export type Respostas = Record<string, boolean>
export type Nivel = 1 | 2 | 3 | 4 | 5

const R = formatarValorInteiro
const par = (x: { categoria: string; subcategoria: string }) => `${x.categoria}|${x.subcategoria}`
const faixa = (v: number, feito: number, quase: number): StatusMarco => (v >= feito ? 'concluido' : v >= quase ? 'andamento' : 'pendente')

const COM_IPCA = new Set(['IPCA + taxa', 'Inflação + taxa', 'Aluguel reajustado'])
/** No longo prazo, acompanha ou passa a inflação. */
const protegeDaInflacao = (p: Posicao) =>
  /ipca|infla/i.test(p.ativo.indexador) || COM_IPCA.has(p.tipo?.indexador ?? '') || ['Renda Variável', 'Exterior'].includes(p.ativo.classe) || ['Fundo de ações', 'Ouro'].includes(p.ativo.tipo)

export type Saude = ReturnType<typeof saude>

export function saude(d: Dados, ref: string, r: Reserva, i: Independencia, respostas: Respostas) {
  const tres = mesesComDados(d, ref, 3)
  const doze = mesesComDados(d, ref, 12)
  const dosMeses = (meses: string[]) => {
    const s = new Set(meses)
    return d.lancamentos.filter((l) => s.has(mesDe(l.data)))
  }
  const [ls3, ls12] = [dosMeses(tres), dosMeses(doze)]
  const desde = `${tres[0] ?? mesDe(ref)}-01`
  const recentes = d.lancamentos.filter((l) => l.data >= desde && l.data <= ref)
  const gasto = (ls: Lancamento[], ...subs: string[]) => soma(ls.filter((l) => ehDespesa(l) && subs.includes(l.subcategoria)))
  const periodo = tres.length > 1 ? t('{inicio} a {fim}', { inicio: mesCurto(tres[0]), fim: mesCurto(tres.at(-1)!) }) : tres.length ? mesCurto(tres[0]) : ''
  const inicio = mesCurto(mesDe(desde))
  const semMes = { status: 'pendente' as const, dados: t('Ainda não há um mês fechado com lançamentos.') }

  const receitas = soma(ls3.filter(ehReceita))
  const despesas = soma(ls3.filter(ehDespesa))
  const balanco = receitas - despesas
  const sobra = receitas > 0 ? balanco / receitas : 0
  const positivos = tres.filter((m) => {
    const dele = ls3.filter((l) => mesDe(l.data) === m)
    return soma(dele.filter(ehReceita)) >= soma(dele.filter(ehDespesa))
  }).length

  const c = compromissos(d, ref)
  const { abertas, todas, entre } = c.dividas
  const pct = (v: number) => formatarPct(c.proximo.receita > 0 ? v / c.proximo.receita : 0)
  const credito = c.proximo.receita > 0 ? (c.proximo.dividas + c.proximo.parcelas) / c.proximo.receita : 0

  /** O que só a pessoa sabe. */
  const perguntar = (id: string, pergunta: string, semResposta: string, nao: string): Pick<Marco, 'status' | 'dados' | 'pergunta'> =>
    respostas[id] === undefined ? { pergunta, status: 'confirmar', dados: semResposta } : { pergunta, status: respostas[id] ? 'concluido' : 'pendente', dados: respostas[id] ? t('Confirmado por você.') : nao }

  // ---------- 1 para 2: Sobrevivência ----------

  const DIVIDAS = nome('Dívidas')
  const [ROTATIVO, ESPECIAL, ATRASO] = [nome('Juros e rotativo do cartão'), nome('Cheque especial'), nome('Juros e multas por atraso')]
  const mapeadas = abertas.filter((x) => x.credor && x.saldo > 0 && (x.jurosMes !== null || x.cetAno !== null) && (x.restantes !== null || !x.parcela)).length
  const gastoDividas = soma(ls3.filter((l) => ehDespesa(l) && l.categoria === DIVIDAS))
  const juros = gasto(recentes, ROTATIVO, ESPECIAL)
  const jurosAgora = gasto(recentes.filter((l) => mesDe(l.data) >= (tres.at(-1) ?? mesDe(ref))), ROTATIVO, ESPECIAL)
  const atraso = gasto(recentes, ATRASO)
  const esperado = tres.length ? entre(`${tres[0]}-01`, `${tres.at(-1)!}-31`).valor : 0
  const pago = gastoDividas - gasto(ls3, ROTATIVO, ESPECIAL, ATRASO)
  const caro = noBrasil() ? 0.4 : 0.15 // custo ao ano: acima disto, dívida nova conta como cara
  const seisMeses = somarMeses(mesDe(ref), -6)
  const novaCara = todas.find((x) => x.aberta && mesDe(x.nasceu) >= seisMeses && (x.cetAno ?? 0) > caro)

  const nivel1: Marco[] = [
    {
      id: 'caixa', titulo: t('Fluxo de Caixa Positivo'), descricao: t('Despesas não passam da renda líquida.'),
      ...(tres.length
        ? {
            status: balanco <= 0 ? 'pendente' : positivos * 3 >= tres.length * 2 ? 'concluido' : 'andamento',
            dados: t('Receitas de {receitas} e despesas de {despesas}, {periodo}.', { receitas: R(receitas), despesas: R(despesas), periodo }),
          }
        : semMes),
    },
    {
      id: 'mapeadas', titulo: t('Dívidas Mapeadas'), descricao: t('Credor, saldo, taxa e prazo de cada dívida.'),
      ...(abertas.length
        ? { status: mapeadas === abertas.length ? 'concluido' : 'andamento', dados: tn(abertas.length, '{k} de {n} dívida com credor, saldo, taxa e prazo.', '{k} de {n} dívidas com credor, saldo, taxa e prazo.', { k: mapeadas }) }
        : gastoDividas > 0
          ? { status: 'andamento', dados: t('Há {valor} de gastos em Dívidas, {periodo}, e nenhuma dívida cadastrada.', { valor: R(gastoDividas), periodo }) }
          : { status: 'concluido', dados: t('Nenhuma dívida em aberto.') }),
    },
    {
      id: 'juros', titulo: t('Sem Juros Abusivos'), descricao: t('Sem rotativo do cartão nem cheque especial.'),
      status: juros < 0.5 ? 'concluido' : jurosAgora < 0.5 ? 'andamento' : 'pendente',
      dados: juros < 0.5 ? t('Nenhum juro de cartão ou de cheque especial desde {mes}.', { mes: inicio }) : t('{valor} de juros de cartão e cheque especial desde {mes}.', { valor: R(juros), mes: inicio }),
    },
    {
      id: 'em_dia', titulo: t('Contratos em Dia'), descricao: t('Parcelas que cabem no orçamento, sem atraso.'),
      ...(atraso >= 0.5
        ? { status: 'pendente', dados: t('{valor} de juros e multas por atraso desde {mes}.', { valor: R(atraso), mes: inicio }) }
        : !abertas.length
          ? { status: 'concluido', dados: t('Nenhuma dívida em aberto.') }
          : pago >= esperado * 0.95
            ? { status: 'concluido', dados: t('Nenhuma multa por atraso desde {mes}. As dívidas levam {pct} da renda.', { mes: inicio, pct: pct(c.proximo.dividas) }) }
            : perguntar('em_dia', t('As parcelas das suas dívidas estão em dia?'), t('Parcelas de {esperado} previstas, e {pago} nos lançamentos, {periodo}.', { esperado: R(esperado), pago: R(pago), periodo }), t('Parcelas em atraso. Negocie antes de fazer uma dívida nova.'))),
    },
    {
      id: 'nome_limpo', titulo: t('Nome Limpo'), descricao: noBrasil() ? t('Sem restrição em Serasa, SPC ou Boa Vista.') : t('Sem atraso registrado nos cadastros de crédito.'),
      ...perguntar(
        'nome_limpo',
        t('O seu nome está sem restrição nos cadastros de crédito?'),
        noBrasil() ? t('O extrato não mostra. Consulte o seu CPF na Serasa e no SPC, e as dívidas em bancos no Registrato, do Banco Central.') : t('O extrato não mostra. Consulte o cadastro de crédito do seu país.'),
        t('Há restrição. Negocie a dívida e acompanhe a baixa no cadastro.'),
      ),
    },
    {
      id: 'sem_divida_cara', titulo: t('Sem Dívida Nova e Cara'), descricao: t('Crédito novo só com o caixa estável.'),
      status: novaCara ? 'pendente' : 'concluido',
      dados: novaCara
        ? t('{nome} começou em {mes} e custa {pct} ao ano.', { nome: novaCara.nome, mes: mesCurto(mesDe(novaCara.nasceu)), pct: formatarPct(novaCara.cetAno!) })
        : t('Nenhuma dívida nova acima de {limite} ao ano desde {mes}. Parcelas do cartão em {pct} da renda.', { limite: formatarPct(caro, 0), mes: mesCurto(seisMeses), pct: pct(c.proximo.parcelas) }),
    },
  ]

  // ---------- 2 para 3: Estabilidade ----------

  const ps = posicoes(d, ref)
  const investido = ps.reduce((s, p) => s + p.saldo, 0)
  const idsReserva = new Set(r.ativos.map((a) => a.id))
  const daReserva = ps.filter((p) => idsReserva.has(p.ativo.id))
  const nomes = (lista: Posicao[]) => emLista(lista.map((p) => p.ativo.nome))
  const [presos, semPrazo, arriscados] = [daReserva.filter((p) => !ehImediato(p.prazo) && p.prazo !== 'sem'), daReserva.filter((p) => p.prazo === 'sem'), daReserva.filter((p) => p.tipo && p.tipo.risco !== 'Baixo')]
  const umAno = `${somarMeses(mesDe(ref), -12)}-01`
  const deReferencia = r.serie.referencia(umAno, ref)
  const rende = deReferencia > 0.0005 ? r.serie.rentabilidade(umAno, ref) / deReferencia : null
  const problemas = [
    presos.length > 0 && tn(presos.length, '{nomes} não tem resgate imediato.', '{nomes} não têm resgate imediato.', { nomes: nomes(presos) }),
    arriscados.length > 0 && tn(arriscados.length, '{nomes} tem risco acima de baixo.', '{nomes} têm risco acima de baixo.', { nomes: nomes(arriscados) }),
    semPrazo.length > 0 && t('Falta informar a liquidez de {nomes}.', { nomes: nomes(semPrazo) }),
    rende !== null && rende < 0.95 && t('Rendeu {pct} do {nome} em 12 meses.', { pct: formatarPct(rende, 0), nome: d.referencia.nome }),
  ].filter((x) => x !== false)
  const total12 = soma(ls12.filter(ehReceita))
  const porConta = total12 ? soma(ls12.filter((l) => ehReceita(l) && [nome('Autônomo e PJ'), nome('Empresa Própria')].includes(l.categoria))) / total12 : 0
  const [SAUDE, VIDA] = [nome('Plano de saúde'), nome('Seguro de vida e acidentes')]
  const seguros = [SAUDE, VIDA].filter((s) => gasto(recentes, s) > 0)
  const semReserva = { status: 'pendente' as const, dados: t('Nenhum investimento marcado como reserva.') }

  const nivel2: Marco[] = [
    {
      id: 'sobra', titulo: t('Sobra Mensal Recorrente'), descricao: t('Balanço de 10% a 20% da renda líquida, no mínimo.'),
      ...(tres.length ? { status: sobra >= 0.1 && positivos === tres.length ? 'concluido' : balanco > 0 ? 'andamento' : 'pendente', dados: t('Balanço de {valor}, {periodo}: {pct} das receitas.', { valor: R(balanco), periodo, pct: formatarPct(sobra) }) } : semMes),
    },
    {
      id: 'custo', titulo: t('Custo de Vida Essencial'), descricao: t('Valor mensal de moradia, alimentação, saúde e transporte.'),
      ...(r.custo > 0
        ? {
            status: 'concluido',
            dados: r.manual ? t('{valor} por mês, informado por você.', { valor: R(r.custo) }) : r.automatico.origem === 'orcado' ? t('{valor} por mês, nos gastos essenciais do orçamento.', { valor: R(r.custo) }) : t('{valor} por mês, na média dos 3 últimos meses fechados.', { valor: R(r.custo) }),
          }
        : semMes),
    },
    {
      id: 'reserva', titulo: t('Reserva de Emergência'), descricao: t('De 6 meses do custo essencial, com renda estável, a 12 meses, para autônomo ou empresa.'),
      ...(r.saldo > 0 && r.alvo > 0
        ? {
            status: r.falta <= 0 ? 'concluido' : 'andamento',
            dados: [
              t('{a} de {b}: {meses} de proteção.', { a: R(r.saldo), b: R(r.alvo), meses: emMeses(r.protecao) }),
              r.falta > 0 && r.chegaEm && t('Completa em {mes}.', { mes: mesCurto(r.chegaEm) }),
              porConta > 0.4 && r.meses < 9 && t('Com {pct} da renda como autônomo ou empresa, avalie de 9 a 12 meses.', { pct: formatarPct(porConta, 0) }),
            ].filter(Boolean).join(' '),
          }
        : semReserva),
    },
    {
      id: 'reserva_bem', titulo: t('Reserva Bem Aplicada'),
      descricao: d.referencia.nome ? t('Risco baixo e resgate imediato, rendendo 100% do {nome} ou mais.', { nome: d.referencia.nome }) : t('Risco baixo e resgate imediato.'),
      ...(daReserva.length
        ? {
            status: problemas.length ? 'andamento' : 'concluido',
            dados: problemas.length ? problemas.join(' ') : rende === null ? t('{nomes}: risco baixo e resgate imediato.', { nomes: nomes(daReserva) }) : t('{nomes}: risco baixo, resgate imediato e {pct} do {nome} em 12 meses.', { nomes: nomes(daReserva), pct: formatarPct(rende, 0), nome: d.referencia.nome }),
          }
        : semReserva),
    },
    {
      id: 'reserva_separada', titulo: t('Reserva Separada'), descricao: t('Fora da conta do dia a dia.'),
      ...(daReserva.length ? { status: 'concluido', dados: t('Aplicada em {lugares}, fora do saldo da conta.', { lugares: emLista([...new Set(daReserva.map((p) => p.ativo.instituicao))]) }) } : semReserva),
    },
    {
      id: 'protecao', titulo: t('Proteção contra Riscos'), descricao: t('Plano de saúde e, com dependentes, seguro de vida ou invalidez.'),
      ...perguntar(
        'protecao',
        t('Você tem plano de saúde e, se alguém depende da sua renda, seguro de vida ou invalidez?'),
        seguros.length ? t('Nos lançamentos há {nomes}. Com dependentes, confirme se a proteção está completa.', { nomes: emLista(seguros) }) : t('Nenhum pagamento de plano de saúde ou seguro nos lançamentos. Informe se você tem.'),
        t('Falta plano de saúde ou seguro. Compare preços antes de aumentar os aportes.'),
      ),
    },
  ]

  // ---------- 3 para 4: Acumulação ----------

  const total = carteira(d).total
  const [RESERVA, AMORTIZACAO] = [nome('Aporte na reserva de emergência'), nome('Amortização extra de dívida')]
  const foraDaReserva = carteira(d).grupo(d.ativos.filter((a) => !idsReserva.has(a.id)).map((a) => a.id))
  const longo = (mes: string) => Math.max(-soma(ls3.filter((l) => mesDe(l.data) === mes && ehAporte(l) && l.subcategoria !== RESERVA && l.subcategoria !== AMORTIZACAO)), foraDaReserva.aportes(`${mes}-01`, `${mes}-31`))
  const aportes = tres.map(longo)
  const comAporte = aportes.filter((v) => v > 0.5).length
  const aporteMedio = tres.length ? aportes.reduce((a, b) => a + b, 0) / tres.length : 0
  const alvos = alocacao(d, ps).filter((a) => a.alvo)
  const somaAlvos = alvos.reduce((s, a) => s + a.alvo!, 0)
  const presas = ps.filter((p) => !idsReserva.has(p.ativo.id) && !ehImediato(p.prazo))
  const longe = presas.reduce((s, p) => s + p.saldo, 0)
  const recebido = soma(d.lancamentos.filter((l) => ehReceita(l) && l.categoria === nome('Rendimentos de Investimentos') && l.data >= umAno && l.data <= ref))
  const rendeu = total.rendimento(umAno, ref) + recebido
  const saiu = Math.max(0, total.resgates(umAno, ref) + recebido - total.aportes(umAno, ref))
  const superfluos = soma(ls3.filter((l) => ehDespesa(l) && l.segmento === 'Supérfluos'))
  const parteSuperflua = receitas > 0 ? superfluos / receitas : 0
  const semSaldo = { status: 'pendente' as const, dados: t('Nenhum investimento com saldo.') }

  const nivel3: Marco[] = [
    {
      id: 'reserva_completa', titulo: t('Reserva Completa'), descricao: t('Os aportes deixam de ir para a reserva.'),
      ...(r.saldo > 0 && r.alvo > 0 ? { status: r.falta <= 0 ? 'concluido' : 'andamento', dados: r.falta <= 0 ? t('Meta completa: {valor}.', { valor: R(r.saldo) }) : t('Faltam {valor}: {pct} da meta guardada.', { valor: R(r.falta), pct: formatarPct(r.saldo / r.alvo) }) } : semReserva),
    },
    {
      id: 'aporte', titulo: t('Aporte Regular no Longo Prazo'), descricao: t('Investir logo ao receber a renda.'),
      ...(tres.length
        ? {
            status: comAporte === tres.length ? 'concluido' : comAporte ? 'andamento' : 'pendente',
            dados: comAporte ? t('Aporte em {k} dos {n} últimos meses fechados: {valor} por mês, {pct} da receita.', { k: comAporte, n: tres.length, valor: R(aporteMedio), pct: formatarPct(receitas ? (aporteMedio * tres.length) / receitas : 0) }) : t('Nenhum aporte fora da reserva, {periodo}.', { periodo }),
          }
        : semMes),
    },
    {
      id: 'politica', titulo: t('Política de Investimentos'), descricao: t('Percentuais-alvo por classe de ativo.'),
      ...(alvos.length
        ? { status: Math.abs(somaAlvos - 1) < 0.005 ? 'concluido' : 'andamento', dados: t('Alvo definido: {lista}.', { lista: emLista(alvos.map((a) => `${nome(a.classe)} ${formatarPct(a.alvo!, 0)}`)) }) }
        : { status: 'pendente', dados: t('Sem alvo por classe. Peça ao Claude para cadastrar.') }),
    },
    {
      id: 'diversificacao', titulo: t('Diversificação além da Liquidez Diária'), descricao: t('Excedente em ativos com ganho real no longo prazo.'),
      ...(investido
        ? {
            status: faixa(longe / investido, 0.2, 0.0001),
            dados: longe ? t('{valor} ({pct}) em {tipos}.', { valor: R(longe), pct: formatarPct(longe / investido), tipos: emLista([...new Set(presas.map((p) => nome(p.ativo.tipo)))].slice(0, 4)) }) : t('Tudo está na reserva ou em liquidez diária.'),
          }
        : semSaldo),
    },
    {
      id: 'reinvestimento', titulo: t('Reinvestimento dos Rendimentos'), descricao: t('Reaplicar juros, dividendos e cupons.'),
      ...(investido
        ? {
            status: saiu < 0.5 ? 'concluido' : saiu < rendeu ? 'andamento' : 'pendente',
            dados: saiu < 0.5 ? t('{valor} de rendimento em 12 meses, todo mantido na carteira.', { valor: R(rendeu) }) : t('Em 12 meses, saíram {saiu} da carteira além do que entrou, e o rendimento foi de {rendeu}.', { saiu: R(saiu), rendeu: R(rendeu) }),
          }
        : semSaldo),
    },
    {
      id: 'estilo', titulo: t('Sem Inflação do Estilo de Vida'), descricao: t('Aumento de renda vira aporte, não gasto fixo.'),
      ...(receitas > 0 ? { status: parteSuperflua <= 0.3 ? 'concluido' : parteSuperflua <= 0.35 ? 'andamento' : 'pendente', dados: t('Supérfluos em {pct} da receita, {periodo}. O limite é {limite}.', { pct: formatarPct(parteSuperflua), periodo, limite: formatarPct(0.3, 0) }) } : semMes),
    },
  ]

  // ---------- 4 para 5: Independência ----------

  const passivas = new Set(d.subcategorias.filter((s) => s.tipo === 'receita' && s.renda_passiva === 'Sim').map(par))
  const ativas = new Set(d.subcategorias.filter((s) => s.tipo === 'receita' && s.tipo_renda === 'Ativa').map(par))
  const recebidoPassivo = ls12.filter((l) => ehReceita(l) && passivas.has(par(l)))
  // o rendimento dos investimentos já conta pela regra dos 4%: aqui entram só aluguéis e direitos
  const alugueis = doze.length ? soma(recebidoPassivo.filter((l) => l.categoria !== nome('Rendimentos de Investimentos'))) / doze.length : 0
  const rendaPassiva = i.rendaHoje + alugueis
  const passiva = i.custo > 0 ? rendaPassiva / i.custo : 0
  const doTrabalho = soma(ls12.filter((l) => ehReceita(l) && ativas.has(par(l))))
  const comTipo = doTrabalho + soma(recebidoPassivo)
  const protegido = ps.filter(protegeDaInflacao).reduce((s, p) => s + p.saldo, 0)
  const imediato = ps.filter((p) => ehImediato(p.prazo)).reduce((s, p) => s + p.saldo, 0)
  const meses = r.custo ? imediato / r.custo : 0
  const previdencia = ps.filter((p) => p.ativo.classe === 'Previdência').reduce((s, p) => s + p.saldo, 0)
  const base = i.cenarios[1]

  const nivel4: Marco[] = [
    {
      id: 'patrimonio', titulo: t('Patrimônio-Alvo'), descricao: t('De 25 a 30 vezes o custo de vida anual.'),
      status: faixa(i.atingido, 1, 0.1),
      dados: i.meta ? [t('{a} de {b} ({pct}).', { a: R(i.investido), b: R(i.meta), pct: formatarPct(i.atingido) }), i.atingido < 1 && base.chegaEm && t('No cenário base, em {mes}.', { mes: mesCurto(base.chegaEm) })].filter(Boolean).join(' ') : semMes.dados,
    },
    {
      id: 'renda_passiva', titulo: t('Renda Passiva Cobre o Custo'), descricao: t('Renda recorrente igual a 100% do custo de vida, já sem imposto e inflação.'),
      status: faixa(passiva, 1, 0.1), dados: i.custo ? t('{a} por mês, de {b} ({pct}).', { a: R(rendaPassiva), b: R(i.custo), pct: formatarPct(passiva) }) : semMes.dados,
    },
    {
      id: 'inflacao', titulo: t('Proteção contra a Inflação'), descricao: t('Parte relevante em títulos de inflação, imóveis ou ações.'),
      ...(investido ? { status: faixa(protegido / investido, 0.3, 0.0001), dados: t('{valor} em títulos de inflação, imóveis ou ações ({pct} da carteira).', { valor: R(protegido), pct: formatarPct(protegido / investido) }) } : semSaldo),
    },
    {
      id: 'renda_ativa', titulo: t('Baixa Dependência da Renda do Trabalho'), descricao: t('Viver sem o trabalho, sem vender ativos na baixa.'),
      ...(comTipo > 0 ? { status: faixa(1 - doTrabalho / comTipo, 0.8, 0.4), dados: t('{pct} da renda dos últimos 12 meses veio do trabalho.', { pct: formatarPct(doTrabalho / comTipo, 0) }) } : semMes),
    },
    {
      id: 'sucessao', titulo: t('Planejamento Tributário e Sucessório'), descricao: t('Retiradas com menos imposto e proteção do patrimônio.'),
      ...perguntar(
        'sucessao',
        t('Você já planejou os impostos das retiradas e a herança?'),
        previdencia ? t('{valor} em previdência. Falta confirmar os beneficiários, a herança e o plano de retiradas.', { valor: R(previdencia) }) : t('O extrato não mostra. Informe se você já tem esse plano.'),
        t('Sem plano. Vale procurar um contador ou advogado quando o patrimônio crescer.'),
      ),
    },
    {
      id: 'baldes', titulo: t('Baldes de Liquidez'), descricao: t('De 1 a 3 anos de despesas em liquidez, para atravessar crises.'),
      ...(r.custo ? { status: faixa(meses, 12, 6), dados: t('{meses} em liquidez diária. O alvo é de 12 a 36 meses.', { meses: emMeses(meses) }) } : semMes),
    },
  ]

  // ---------- nível ----------

  const passagens = [nivel1, nivel2, nivel3, nivel4]
  /** "A confirmar" não segura o nível: falta a pessoa dizer, e não fazer. */
  const venceu = (marcos: Marco[]) => marcos.every((m) => m.status === 'concluido' || m.status === 'confirmar')
  const travada = passagens.findIndex((p) => !venceu(p))
  const nivel = (travada < 0 ? 5 : travada + 1) as Nivel
  return {
    nivel: tres.length ? nivel : null, // sem um mês fechado, ainda não dá para dizer
    passagens,
    faltam: nivel < 5 ? passagens[nivel - 1].filter((m) => m.status !== 'concluido') : [],
    indicadores: { sobra: receitas > 0 ? sobra : null, credito, passiva },
  }
}
