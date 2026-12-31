import { useCallback, useMemo } from 'react'
import { CalendarCheck, CalendarClock, HandCoins, Receipt } from 'lucide-react'
import { useDados } from '@/dados/contexto'
import { BarraRodape, Cabecalho, CardKpi, CardPainel, Secao, Vazio } from '@/componentes/base'
import { CardGrafico } from '@/componentes/Blocos'
import { FiltroPeriodo } from '@/componentes/FiltroPeriodo'
import { TipConteudo, type Ponto, type Serie } from '@/componentes/Grafico'
import { BarraUso, Chip } from '@/componentes/Listas'
import { BotaoPedido } from '@/componentes/Pedido'
import { NomeItem, TabelaItens, type ColunaItem } from '@/componentes/TabelaItens'
import { compromissos } from '@/calc/compromissos'
import { referenciaAoAno } from '@/calc/credito'
import type { DividaCalculada } from '@/calc/dividas'
import { inicioDaChave } from '@/calc/financas'
import { CHIP, COR, PALETA_PROJECAO } from '@/lib/cores'
import { fimDoMes, mesDe, mesesEntre, somarDias } from '@/lib/datas'
import { SIMBOLO, comPct, dataCurta, diaEMes, formatarInteiro, formatarPct, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { nome, t, tn } from '@/lib/idioma'
import { tituloProjecao } from '@/lib/nomes'
import { chavePeriodo, chavesDoPeriodo, fimDaChave, rotuloPeriodo, type Agrupamento, type Periodo } from '@/lib/periodos'
import { EstrategiaDeQuitacao } from './DividasEstrategia'
import { ExplicaAntecipar, ExplicaCet, ExplicaCusto, ExplicaParcela } from './DividasExplicacoes'

const R = formatarValorInteiro
const PROJECAO: Agrupamento[] = ['ano', 'trimestre', 'mes']
const VERMELHO_CLARO = '#fde8ec'
const CORES = ['#9f1239', '#f43f5e', '#fda4af', '#be123c', '#fecdd3']
const AMORTIZACAO = '#94a3b8'

type Compromissos = ReturnType<typeof compromissos>
const somar = <T,>(itens: T[], f: (x: T) => number) => itens.reduce((s, x) => s + f(x), 0)
const pct2 = (v: number | null) => (v === null ? '—' : formatarPct(v, 2))

function Cards({ comp, hoje }: { comp: Compromissos; hoje: string }) {
  const { abertas, saldo, livreEm } = comp.dividas
  const icone = (I: typeof Receipt) => <I size={18} color={COR.despesa} />
  const maior = abertas[0]
  const contratado = somar(abertas, (x) => x.original)

  const comParcela = abertas.filter((x) => x.proxima)
  const parcelas = somar(comParcela, (x) => x.proxima!.valor)
  const juros = somar(comParcela, (x) => x.proxima!.juros)
  const primeira = comParcela.reduce<DividaCalculada | null>((a, x) => (!a || x.proxima!.data < a.proxima!.data ? x : a), null)
  const pagas = somar(abertas, (x) => x.pagas)
  const restantes = somar(abertas, (x) => x.restantes ?? 0)

  const p = comp.proximo
  const comprometido = p.fixas + p.dividas + p.parcelas
  const jurosRestantes = somar(abertas, (x) => x.jurosRestantes)
  const semPrazo = abertas.filter((x) => x.restantes === null).length
  const negrito = 'font-semibold text-[#1f2937]'
  return (
    <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(250px, 100%), 1fr))' }}>
      <CardKpi
        titulo={t('Saldo Devedor')}
        icone={icone(HandCoins)}
        fundoIcone={VERMELHO_CLARO}
        valor={R(saldo)}
        corValor={COR.despesa}
        legenda={`${tn(abertas.length, '{n} dívida ativa', '{n} dívidas ativas')} · ${t('Posição em {data}', { data: dataCurta(hoje) })}`}
        linhas={
          maior
            ? [
                { rotulo: t('Maior Dívida'), detalhe: maior.nome, valor: `${R(maior.saldo)} ${comPct(maior.saldo, saldo)}` },
                { rotulo: t('Dívida Total'), detalhe: t('Soma dos contratos ativos'), valor: R(contratado) },
              ]
            : []
        }
        rodape={
          contratado ? (
            <BarraRodape
              fracao={(contratado - saldo) / contratado}
              cor={COR.despesa}
              fundo={VERMELHO_CLARO}
              texto={
                <>
                  {t('Quitado')} <b className={negrito}>{`${R(contratado - saldo)} ${comPct(contratado - saldo, contratado)}`}</b>
                </>
              }
            />
          ) : undefined
        }
      />
      <CardKpi
        titulo={t('Parcelas por Mês')}
        icone={icone(Receipt)}
        fundoIcone={VERMELHO_CLARO}
        valor={R(parcelas)}
        corValor={COR.despesa}
        legenda={primeira ? t('Próxima parcela: {data}', { data: primeira.temDia ? diaEMes(primeira.proxima!.data) : mesCurto(primeira.proxima!.mes) }) : t('Nenhuma parcela a vencer')}
        linhas={
          parcelas
            ? [
                { rotulo: t('Juros'), valor: `${R(juros)} ${comPct(juros, parcelas)}` },
                { rotulo: t('Amortização'), valor: `${R(parcelas - juros)} ${comPct(parcelas - juros, parcelas)}` },
                { rotulo: t('Quantidade de Parcelas'), valor: formatarInteiro(pagas + restantes) },
              ]
            : []
        }
        rodape={
          pagas + restantes ? (
            <BarraRodape
              fracao={pagas / (pagas + restantes)}
              cor={COR.despesa}
              fundo={VERMELHO_CLARO}
              texto={
                <>
                  {t('Parcelas pagas')} <b className={negrito}>{formatarInteiro(pagas)}</b> · {t('Parcelas restantes')} <b className={negrito}>{formatarInteiro(restantes)}</b>
                </>
              }
            />
          ) : undefined
        }
      />
      <CardKpi
        titulo={t('Renda Comprometida')}
        icone={icone(CalendarClock)}
        fundoIcone={VERMELHO_CLARO}
        valor={formatarPct(p.receita ? comprometido / p.receita : 0)}
        corValor={COR.despesa}
        legenda={`${mesCurto(p.mes)} · ${t('{a} de {b} da Receita Prevista', { a: R(comprometido), b: R(p.receita) })}`}
        linhas={[
          { rotulo: t('Contas Fixas'), valor: `${R(p.fixas)} ${comPct(p.fixas, p.receita)}` },
          { rotulo: t('Dívidas'), valor: `${R(p.dividas)} ${comPct(p.dividas, p.receita)}` },
          { rotulo: t('Parcelas do Cartão'), valor: `${R(p.parcelas)} ${comPct(p.parcelas, p.receita)}` },
        ]}
        rodape={
          <BarraRodape
            fracao={p.receita ? comprometido / p.receita : 0}
            cor={COR.despesa}
            fundo={VERMELHO_CLARO}
            texto={
              <>
                {t('Disponível: {valor}', { valor: R(p.receita - comprometido) })} <b className={negrito}>{comPct(p.receita - comprometido, p.receita)}</b>
              </>
            }
          />
        }
      />
      <CardKpi
        titulo={t('Livre de Dívidas em')}
        icone={icone(CalendarCheck)}
        fundoIcone={VERMELHO_CLARO}
        valor={livreEm ? mesCurto(livreEm) : abertas.length ? '—' : t('Hoje')}
        corValor={COR.despesa}
        legenda={livreEm ? tn(Math.max(0, mesesEntre(mesDe(hoje), livreEm)), 'Daqui a {n} mês, sem antecipar', 'Daqui a {n} meses, sem antecipar') : abertas.length ? t('Sem prazo cadastrado') : t('Nenhuma dívida ativa')}
        linhas={
          livreEm
            ? [
                { rotulo: t('Juros até Quitar'), detalhe: t('Projeção'), valor: R(jurosRestantes) },
                { rotulo: t('Sobre o Saldo Devedor'), valor: formatarPct(saldo ? jurosRestantes / saldo : 0) },
              ]
            : []
        }
        rodape={semPrazo ? <span className="text-[12px] text-[#4b5563]">{tn(semPrazo, '{n} dívida sem prazo fica fora desta conta.', '{n} dívidas sem prazo ficam fora desta conta.')}</span> : undefined}
      />
    </div>
  )
}

/** As maiores dívidas viram séries; com mais de 5, as menores vão para uma série só. */
function agrupar(abertas: DividaCalculada[]) {
  const proprias = abertas.slice(0, abertas.length > 5 ? 4 : 5)
  const demais = abertas.slice(proprias.length)
  return [
    ...proprias.map((x, i) => ({ nome: x.nome, cor: CORES[i], projecao: PALETA_PROJECAO[i], dividas: [x] })),
    ...(demais.length ? [{ nome: t('Demais dívidas ({n})', { n: demais.length }), cor: '#cbd5e1', projecao: PALETA_PROJECAO[4], dividas: demais }] : []),
  ]
}

function Evolucao({ abertas, hoje, livreEm }: { abertas: DividaCalculada[]; hoje: string; livreEm: string | null }) {
  const { periodo } = useDados()
  const intervalo: Periodo = useMemo(() => {
    const fim = fimDoMes(livreEm && livreEm > mesDe(hoje) ? livreEm : mesDe(hoje))
    return { inicio: periodo.inicio < hoje ? periodo.inicio : `${mesDe(hoje)}-01`, fim }
  }, [periodo.inicio, hoje, livreEm])
  const grupos = useMemo(() => agrupar(abertas), [abertas])

  const montarSaldo = useCallback(
    (agr: Agrupamento): Ponto[] => {
      const atual = chavePeriodo(hoje, agr)
      return chavesDoPeriodo(intervalo, agr).map((chave) => {
        const data = chave === atual ? hoje : fimDaChave(chave, agr, intervalo.fim)
        const lado = data <= hoje ? 'r' : 'p'
        return { chave, rotulo: rotuloPeriodo(chave, agr), projecao: lado === 'p' ? 1 : 0, ...Object.fromEntries(grupos.map((g, i) => [`${lado}${i}`, somar(g.dividas, (x) => x.saldoEm(data))])) }
      })
    },
    [grupos, intervalo, hoje],
  )
  const montarParcelas = useCallback(
    (agr: Agrupamento): Ponto[] => {
      const fluxo = (ini: string, fim: string) => {
        const vs = abertas.flatMap((x) => x.vencimentos.filter((v) => v.data >= ini && v.data <= fim))
        return { amortizacao: somar(vs, (v) => v.amortizacao), juros: somar(vs, (v) => v.juros) }
      }
      return chavesDoPeriodo(intervalo, agr).map((chave) => {
        const [ini, fim] = [inicioDaChave(chave, agr), fimDaChave(chave, agr, intervalo.fim)]
        const r = fluxo(ini > intervalo.inicio ? ini : intervalo.inicio, fim < hoje ? fim : hoje)
        const p = fluxo(ini > hoje ? ini : somarDias(hoje, 1), fim)
        return { chave, rotulo: rotuloPeriodo(chave, agr), ra: r.amortizacao, rj: r.juros, pa: p.amortizacao, pj: p.juros }
      })
    },
    [abertas, intervalo, hoje],
  )

  const seriesSaldo: Serie[] = [
    ...grupos.map((g, i): Serie => ({ chave: `r${i}`, nome: g.nome, cor: g.cor, tipo: 'barra', pilha: 's' })),
    ...grupos.map((g, i): Serie => ({ chave: `p${i}`, nome: t('Projeção · {serie}', { serie: g.nome }), cor: g.projecao, tipo: 'barra', pilha: 's' })),
  ]
  const temProjecao = intervalo.fim > fimDoMes(mesDe(hoje))
  const legendaProjecao = (itens: { nome: string; cor: string }[]) => (temProjecao ? itens.map((x) => ({ nome: t('Projeção · {serie}', { serie: x.nome }), cor: x.cor })) : [])
  const seriesParcelas = [
    { nome: t('Amortização'), real: 'ra', prev: 'pa', cor: AMORTIZACAO, projecao: '#fdba74' },
    { nome: t('Juros'), real: 'rj', prev: 'pj', cor: '#f43f5e', projecao: '#f97316' },
  ]
  return (
    <div className="flex flex-wrap gap-4">
      <CardGrafico
        titulo={t('Saldo Devedor')}
        periodo={intervalo}
        opcoes={PROJECAO}
        hoje={hoje}
        legenda={[...grupos.map((g) => ({ nome: g.nome, cor: g.cor })), ...legendaProjecao(grupos.map((g) => ({ nome: g.nome, cor: g.projecao })))]}
        montar={montarSaldo}
        series={seriesSaldo}
        corTotalPilha="#4b5563"
        tooltip={(p) => (
          <TipConteudo
            titulo={tituloProjecao(p.rotulo, !p.projecao, !!p.projecao)}
            linhas={[
              ...grupos.map((g, i) => ({ nome: g.nome, cor: p.projecao ? g.projecao : g.cor, valor: R(Number(p[`${p.projecao ? 'p' : 'r'}${i}`]) || 0) })),
              ...(grupos.length > 1 ? [{ nome: t('Saldo Devedor Total'), valor: R(grupos.reduce((s, _, i) => s + (Number(p[`${p.projecao ? 'p' : 'r'}${i}`]) || 0), 0)) }] : []),
            ]}
          />
        )}
      />
      <CardGrafico
        titulo={t('Juros e Amortização das Parcelas')}
        periodo={intervalo}
        opcoes={PROJECAO}
        hoje={hoje}
        legenda={[...seriesParcelas.map((s) => ({ nome: s.nome, cor: s.cor })), ...legendaProjecao(seriesParcelas.map((s) => ({ nome: s.nome, cor: s.projecao })))]}
        montar={montarParcelas}
        series={[
          ...seriesParcelas.map((s): Serie => ({ chave: s.real, nome: s.nome, cor: s.cor, tipo: 'barra', pilha: 'p' })),
          ...seriesParcelas.map((s): Serie => ({ chave: s.prev, nome: t('Projeção · {serie}', { serie: s.nome }), cor: s.projecao, tipo: 'barra', pilha: 'p' })),
        ]}
        corTotalPilha="#4b5563"
        tooltip={(p) => {
          const v = (k: string) => Number(p[k]) || 0
          const [amortizacao, juros] = [v('ra') + v('pa'), v('rj') + v('pj')]
          const [real, prev] = [v('ra') + v('rj') > 0, v('pa') + v('pj') > 0]
          return (
            <TipConteudo
              titulo={tituloProjecao(p.rotulo, real || !prev, prev)}
              linhas={[
                { nome: t('Amortização'), cor: real ? AMORTIZACAO : '#fdba74', valor: R(amortizacao) },
                { nome: t('Juros'), cor: real ? '#f43f5e' : '#f97316', valor: R(juros) },
                { nome: t('Total das Parcelas'), valor: R(amortizacao + juros) },
                { nome: t('Juros (%)'), valor: formatarPct(amortizacao + juros ? juros / (amortizacao + juros) : 0) },
              ]}
            />
          )
        }}
      />
    </div>
  )
}

/** "22 de 60", com a barra. */
function Parcelas({ x }: { x: DividaCalculada }) {
  const total = x.total ?? (x.restantes === null ? null : x.pagas + x.restantes)
  if (!total) return x.pagas ? tn(x.pagas, '{n} paga', '{n} pagas') : '—'
  return (
    <span className="inline-flex w-[104px] flex-col gap-1">
      <span>{t('{a} de {b}', { a: x.pagas, b: total })}</span>
      <BarraUso fracao={x.pagas / total} cor={COR.despesa} />
    </span>
  )
}

const tipoEBanco = (x: DividaCalculada) => [x.tipo, x.credor].filter(Boolean).join(' · ')

function TabelaDividas({ abertas }: { abertas: DividaCalculada[] }) {
  const saldo = somar(abertas, (x) => x.saldo)
  const comTaxa = abertas.filter((x) => x.jurosMes !== null)
  const saldoComTaxa = somar(comTaxa, (x) => x.saldo)
  const cores = agrupar(abertas)
  const cor = (x: DividaCalculada) => cores.find((g) => g.dividas.includes(x))?.cor
  const colunas: ColunaItem<DividaCalculada>[] = [
    { titulo: t('Dívida'), celula: (x) => <NomeItem nome={x.nome} detalhe={tipoEBanco(x)} cor={cor(x)} />, ordem: (x) => x.nome, total: t('Total') },
    { titulo: t('Saldo Devedor'), celula: (x) => R(x.saldo), ordem: (x) => x.saldo, total: R(saldo) },
    { titulo: t('Parcela'), celula: (x) => (x.parcela ? R(x.parcela) : '—'), ordem: (x) => x.parcela, total: R(somar(abertas, (x) => x.parcela)) },
    { titulo: t('Parcelas Pagas'), celula: (x) => <Parcelas x={x} />, ordem: (x) => x.pagas, total: '' },
    { titulo: t('Total Pago'), celula: (x) => R(x.totalPago), ordem: (x) => x.totalPago, total: R(somar(abertas, (x) => x.totalPago)) },
    { titulo: t('Juros (% ao Mês)'), celula: (x) => pct2(x.jurosMes), ordem: (x) => x.jurosMes ?? 0, total: saldoComTaxa ? formatarPct(somar(comTaxa, (x) => x.saldo * x.jurosMes!) / saldoComTaxa, 2) : '—' },
    { titulo: t('CET (% ao Ano)'), celula: (x) => (x.cetAno === null ? '—' : formatarPct(x.cetAno)), ordem: (x) => x.cetAno ?? 0, total: '' },
    { titulo: t('Juros Restantes'), celula: (x) => (x.restantes === null ? '—' : R(x.jurosRestantes)), ordem: (x) => x.jurosRestantes, total: R(somar(abertas, (x) => x.jurosRestantes)) },
    { titulo: t('Última Parcela'), celula: (x) => (x.ultima ? mesCurto(x.ultima) : t('Sem prazo')), ordem: (x) => x.ultima ?? '9999', total: '' },
  ]
  // o que falta pagar não combina com os juros do contrato: saldo desatualizado, ou custo que não está na taxa
  const divergem = abertas.filter((x) => x.restantes && x.jurosMes !== null && Math.abs(x.taxa - x.jurosMes) > 0.002)
  return (
    <CardPainel titulo={t('Dívidas')} subtitulo={t('Saldo, custo e prazo de cada contrato ativo: quanto falta pagar, quanto já foi pago e quanto ainda será pago de juros até a quitação.')}>
      <TabelaItens itens={abertas} colunas={colunas} chave={(x) => x.id} altura={520} vazio={t('Nenhuma dívida ativa.')} />
      {abertas.length > 0 && (
        <p className="m-0 text-[12px] leading-normal text-[#64748b]">
          {t('Na linha Total, os juros são a média dos contratos pelo peso do saldo.')}{' '}
          {abertas.some((x) => !x.cetDoContrato && x.cetAno !== null) && t('Sem o CET do contrato, ele é estimado pelo valor contratado e pelas parcelas, sem tarifas nem seguros, e nunca fica abaixo dos juros informados.')}{' '}
          {divergem.length > 0 &&
            t('Vale conferir o saldo no banco: o saldo e as parcelas que faltam não combinam com os juros do contrato em {nomes}.', {
              nomes: divergem.map((x) => t('{nome} (dariam {pct} ao mês)', { nome: x.nome, pct: formatarPct(x.taxa, 2) })).join(', '),
            })}
        </p>
      )}
    </CardPainel>
  )
}

function Quitadas({ itens }: { itens: DividaCalculada[] }) {
  const juros = (x: DividaCalculada) => Math.max(0, x.totalPago - x.original)
  const contratado = somar(itens, (x) => x.original)
  const comoFoi = (x: DividaCalculada) =>
    !x.vencimentos.length
      ? { texto: t('À Vista'), cores: CHIP.azul }
      : x.quitacao
        ? { texto: tn(x.quitacao.parcelas, 'Antecipada · {n} Parcela', 'Antecipada · {n} Parcelas'), cores: CHIP.azul }
        : { texto: t('No Prazo'), cores: CHIP.verde }
  const colunas: ColunaItem<DividaCalculada>[] = [
    { titulo: t('Dívida'), celula: (x) => <NomeItem nome={x.nome} detalhe={tipoEBanco(x)} />, ordem: (x) => x.nome, total: t('Total') },
    { titulo: t('Valor Contratado'), celula: (x) => R(x.original), ordem: (x) => x.original, total: R(contratado) },
    { titulo: t('Parcela'), celula: (x) => (x.parcela ? R(x.parcela) : '—'), ordem: (x) => x.parcela, total: '' },
    { titulo: t('Parcelas Pagas'), celula: (x) => <Parcelas x={x} />, ordem: (x) => x.pagas, total: '' },
    { titulo: t('Total Pago'), celula: (x) => R(x.totalPago), ordem: (x) => x.totalPago, total: R(somar(itens, (x) => x.totalPago)) },
    { titulo: t('Juros Pagos'), celula: (x) => R(juros(x)), ordem: juros, total: R(somar(itens, juros)) },
    { titulo: t('Juros (% ao Mês)'), celula: (x) => pct2(x.jurosMes), ordem: (x) => x.jurosMes ?? 0, total: '' },
    { titulo: t('CET (% ao Ano)'), celula: (x) => (x.cetAno === null ? '—' : formatarPct(x.cetAno)), ordem: (x) => x.cetAno ?? 0, total: '' },
    { titulo: t('Custo sobre o Contratado'), celula: (x) => formatarPct(x.original ? juros(x) / x.original : 0), ordem: (x) => (x.original ? juros(x) / x.original : 0), total: formatarPct(contratado ? somar(itens, juros) / contratado : 0) },
    { titulo: t('Última Parcela'), celula: (x) => (x.ultima ? mesCurto(x.ultima) : '—'), ordem: (x) => x.ultima ?? '', total: '' },
    {
      titulo: t('Como Foi Quitada'),
      celula: (x) => (
        <Chip {...comoFoi(x).cores}>{comoFoi(x).texto}</Chip>
      ),
      total: '',
    },
  ]
  return (
    <CardPainel titulo={t('Histórico de Dívidas Quitadas')} subtitulo={t('Contratos já encerrados: quanto foi contratado, quanto custou em juros e como cada um foi quitado.')}>
      <TabelaItens itens={itens} colunas={colunas} chave={(x) => x.id} altura={420} vazio={t('Quando uma dívida acabar, ela aparece aqui, com o que custou.')} />
      {itens.some((x) => x.quitacao) && <p className="m-0 text-[12px] leading-normal text-[#64748b]">{t('Na dívida antecipada, o valor pago na quitação é estimado pelo saldo daquele dia, já sem os juros futuros.')}</p>}
    </CardPainel>
  )
}

export default function Dividas() {
  const { dados, periodo } = useDados()
  const ref = periodo.fim < dados.ultimaData ? periodo.fim : dados.ultimaData
  const comp = useMemo(() => compromissos(dados, ref), [dados, ref])
  const { todas, abertas, quitadas, livreEm } = comp.dividas
  const DIVIDAS = nome('Dívidas')
  const tipos = dados.subcategorias.filter((s) => s.tipo === 'despesa' && s.categoria === DIVIDAS).map((s) => s.subcategoria)
  return (
    <>
      <Cabecalho titulo={t('Dívidas')} subtitulo={t('Saldo devedor, custo efetivo e cronograma de quitação das dívidas.')}>
        <BotaoPedido
          rotulo={t('Nova Dívida')}
          titulo={t('Cadastrar Dívida')}
          pedido={t('EconoWise, cadastrar esta dívida:')}
          campos={[
            { chave: 'nome', rotulo: t('Nome da Dívida') },
            { chave: 'tipo', rotulo: t('Tipo'), opcoes: tipos },
            { chave: 'instituicao', rotulo: t('Instituição') },
            { chave: 'contratado', rotulo: t('Valor Contratado ({simbolo})', { simbolo: SIMBOLO }) },
            { chave: 'saldo', rotulo: t('Saldo Devedor ({simbolo})', { simbolo: SIMBOLO }) },
            { chave: 'parcela', rotulo: t('Valor da Parcela ({simbolo})', { simbolo: SIMBOLO }) },
            { chave: 'juros', rotulo: t('Juros ao Mês (%)') },
            { chave: 'total', rotulo: t('Total de Parcelas') },
            { chave: 'restantes', rotulo: t('Parcelas Restantes') },
            { chave: 'proximo', rotulo: t('Próximo Vencimento'), tipo: 'date' },
            { chave: 'cet', rotulo: t('CET ao Ano (%)'), opcional: true },
          ]}
        />
        <FiltroPeriodo />
      </Cabecalho>
      <ExplicaParcela />
      {todas.length === 0 ? (
        <CardPainel titulo={t('Dívidas')}>
          <Vazio>{t('Nenhuma dívida cadastrada. Se você tem empréstimo, financiamento ou parcelamento, clique em Nova Dívida ou peça ao Claude: “cadastrar minhas dívidas”.')}</Vazio>
        </CardPainel>
      ) : (
        <>
          <Cards comp={comp} hoje={ref} />
          {abertas.length > 0 && (
            <>
              <Secao titulo={t('Evolução das Dívidas Ativas')} />
              <Evolucao abertas={abertas} hoje={ref} livreEm={livreEm} />
            </>
          )}
          <TabelaDividas abertas={abertas} />
        </>
      )}
      <ExplicaCet />

      <Secao titulo={t('Dívidas Quitadas')} />
      <Quitadas itens={quitadas} />
      <ExplicaCusto />

      {abertas.some((x) => x.restantes && x.proxima) && (
        <>
          <Secao titulo={t('Estratégia de Quitação')} />
          <EstrategiaDeQuitacao abertas={abertas} proximo={comp.proximo} hoje={ref} />
        </>
      )}
      <ExplicaAntecipar referencia={referenciaAoAno(dados)} />
    </>
  )
}
