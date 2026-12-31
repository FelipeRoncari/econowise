import { useCallback, useMemo, useState } from 'react'
import { ArrowUp, CalendarClock, Gauge, Percent, Repeat, Sigma } from 'lucide-react'
import { useDados } from '@/dados/contexto'
import type { Lancamento } from '@/dados/carregar'
import { Aviso, BarraRodape, Cabecalho, CardKpi, CardPainel, LinhaValor, Secao, Variacao } from '@/componentes/base'
import { CardGrafico, CardTabela } from '@/componentes/Blocos'
import { FiltroPeriodo } from '@/componentes/FiltroPeriodo'
import { TipConteudo, type Ponto, type Serie } from '@/componentes/Grafico'
import { BarraUso, BarrasDivergentes, ListaProximos, RankingBarras, TabelaLancamentos, type Coluna } from '@/componentes/Listas'
import { NovoLancamento } from '@/componentes/NovoLancamento'
import { AvisoPendentes, ParaClassificar } from '@/componentes/Revisar'
import { RodapeOrcado } from '@/componentes/RodapeOrcado'
import { Rosca } from '@/componentes/Rosca'
import { NomeItem, TabelaItens, type ColunaItem } from '@/componentes/TabelaItens'
import { ehDespesa, ehFixa, ehReceita, mesAnterior, noPeriodo, soma, somaPorPeriodo, valorAbs } from '@/calc/financas'
import { contasAPagar } from '@/calc/compromissos'
import { estatisticasMensais, mesesFechados, nomeForma, ultimaCompraCartao, type Recorrente } from '@/calc/fluxos'
import { orcamentos } from '@/calc/orcamento'
import { pontos } from '@/calc/pontos'
import { projecaoDoMes } from '@/calc/projecao'
import { linhasAgrupadas, linhasPorCategoria, rankingCategorias, rankingPor, totalizador } from '@/calc/series'
import { COR, PALETA_DESPESAS, SEGMENTOS, coresPorRanking } from '@/lib/cores'
import { fimDoMes, mesDe, somarDias } from '@/lib/datas'
import { SIMBOLO, comPct, dataCurta, dataLonga, diaEMes, formatarInteiro, formatarPct, formatarValor, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { nome, t, tn } from '@/lib/idioma'
import { emMeses } from '@/lib/nomes'
import { chavePeriodo, intervalo, type Agrupamento } from '@/lib/periodos'
import { useReserva } from '@/lib/reserva'
import { RendaComprometida } from './DespesasFuturo'
import { RitmoPorCategoria } from './DespesasRitmo'

const R = formatarValorInteiro
const ROSA = '#fde8ec'
const TONS_DRILL = ['#9f1239', '#be123c', '#e11d48', '#f43f5e', '#fb7185', '#fda4af', '#fecdd3', '#94a3b8', '#cbd5e1']
const TONS_FORMA = ['#9f1239', '#e11d48', '#fb7185', '#fecdd3', '#94a3b8', '#cbd5e1', '#e2e8f0']
const DEMAIS = t('Demais categorias')
const saiu = (l: Lancamento) => l.valor < 0

/** Forma de pagamento da conta; na parcela de dívida, o credor. */
const comoPaga = (r: Recorrente) => (r.forma ? nomeForma(r.forma) : r.instituicao)

/** Contas que saem todo mês, com o custo de um ano. */
function Recorrentes({ contas, cores }: { contas: Recorrente[]; cores: Map<string, string> }) {
  const porAno = (r: Recorrente) => r.porAno ?? r.valorMensal * 12
  const somar = (f: (r: Recorrente) => number) => R(contas.reduce((s, r) => s + f(r), 0))
  const colunas: ColunaItem<Recorrente>[] = [
    { titulo: t('Cobrança'), celula: (r) => <NomeItem nome={r.nome} detalhe={`${r.categoria} · ${r.subcategoria}`} cor={cores.get(r.categoria) ?? '#cbd5e1'} largura={195} />, ordem: (r) => r.nome, total: tn(contas.length, '{n} Recorrente', '{n} Recorrentes') },
    { titulo: t('Pagamento'), celula: comoPaga, esquerda: true, ordem: comoPaga, total: '' },
    { titulo: t('Vencimento'), celula: (r) => (r.dia ? t('Dia {n}', { n: r.dia }) : '—'), ordem: (r) => r.dia ?? 0, total: '' },
    { titulo: t('Por Mês ({simbolo})', { simbolo: SIMBOLO }), celula: (r) => R(r.valorMensal), ordem: (r) => r.valorMensal, total: somar((r) => r.valorMensal) },
    { titulo: t('Por Ano ({simbolo})', { simbolo: SIMBOLO }), celula: (r) => R(porAno(r)), ordem: porAno, total: somar(porAno) },
  ]
  return (
    <CardPainel titulo={t('Recorrentes e Assinaturas')} subtitulo={t('Contas fixas que se repetiram em pelo menos 2 dos últimos 3 meses fechados e parcelas das dívidas. O ano da dívida soma só as parcelas que faltam.')} className="flex-[2_1_640px]">
      <TabelaItens itens={contas} colunas={colunas} chave={(r) => r.chave} altura={420} vazio={t('Sem contas recorrentes previstas.')} />
    </CardPainel>
  )
}

export default function Despesas() {
  const { dados, periodo } = useDados()
  const todas = useMemo(() => dados.lancamentos.filter(ehDespesa), [dados])
  const des = useMemo(() => todas.filter((l) => noPeriodo(l.data, periodo)), [todas, periodo])
  const rec = useMemo(() => dados.lancamentos.filter((l) => ehReceita(l) && noPeriodo(l.data, periodo)), [dados, periodo])
  const contas = useMemo(() => contasAPagar(dados), [dados])
  const mesAberto = mesDe(dados.ultimaData)
  const proj = useMemo(() => projecaoDoMes(todas, dados.ultimaData, contas), [todas, dados.ultimaData, contas])
  const orcadoNoMes = orcamentos(dados).doMes(mesAberto)?.gastos ?? 0
  const hoje = periodo.fim < dados.ultimaData ? periodo.fim : dados.ultimaData
  const { r: reserva } = useReserva(dados, hoje)
  const cartaoAte = ultimaCompraCartao(dados.lancamentos)
  const cartaoAtrasado = cartaoAte && cartaoAte < dados.ultimaData

  const ranking = useMemo(() => rankingCategorias(des), [des])
  const coresCat = useMemo(() => coresPorRanking(ranking.map(([n]) => n), PALETA_DESPESAS), [ranking])
  const principais = useMemo(() => ranking.slice(0, PALETA_DESPESAS.length - 1).map(([n]) => n), [ranking])
  const subEssencial = useMemo(() => new Set(dados.subcategorias.filter((s) => s.tipo === 'despesa' && s.custo_essencial === 'sim').map((s) => `${s.categoria}|${s.subcategoria}`)), [dados])
  const custoVida = useMemo(() => des.filter((l) => subEssencial.has(`${l.categoria}|${l.subcategoria}`)), [des, subEssencial])

  // ---------- cards ----------
  const mesAt = periodo.fim.slice(0, 7)
  const mesAnt = mesAnterior(mesAt)
  const noMes = (ls: Lancamento[], m: string) => soma(ls.filter((l) => l.data.startsWith(m)))
  const todasRec = dados.lancamentos.filter(ehReceita)
  const total = soma(des)
  const totalRec = soma(rec)
  const fixas = soma(des.filter(ehFixa))
  const meses = mesesFechados(periodo, dados.ultimaData)
  const est = estatisticasMensais(des, meses)
  const fim30 = somarDias(dados.ultimaData, 30)
  const proximos = contas
    .flatMap((r) => r.proximas.map((p) => ({ ...p, nome: r.nome, detalhe: `${r.categoria} · ${r.subcategoria} · ${comoPaga(r)}`, categoria: r.categoria })))
    .sort((a, b) => (a.data < b.data ? -1 : 1))
  const aPagar = proximos.reduce((s, p) => s + p.valor, 0)
  const aPagarCat = [...proximos.reduce((m, p) => m.set(p.categoria, (m.get(p.categoria) ?? 0) + p.valor), new Map<string, number>())].sort((a, b) => b[1] - a[1])
  if (aPagarCat.length > 4) aPagarCat.push([DEMAIS, aPagarCat.splice(3).reduce((s, [, v]) => s + v, 0)])
  const pct = (v: number, base = total) => `(${formatarPct(base ? v / base : 0)})`
  const icone = (I: typeof ArrowUp) => <I size={18} color={COR.despesa} />
  const razao = (m: string) => {
    const r = noMes(todasRec, m)
    return r ? noMes(todas, m) / r : 0
  }

  // ---------- gráficos ----------
  const montarPagamentos = useCallback(
    (agr: Agrupamento) => {
      const v = somaPorPeriodo(des, agr)
      const q = somaPorPeriodo(des, agr, () => 1)
      const chAt = chavePeriodo(dados.ultimaData, agr)
      const cheio = agr !== 'semana' && agr !== 'dia'
      const comProj = cheio && periodo.fim >= dados.ultimaData
      return pontos(periodo, agr, (ch, ini, fim) => ({
        valor: v.get(ch) ?? 0,
        qtd: q.get(ch) ?? 0,
        projecao: comProj && ch === chAt ? Math.max(0, proj.projecao - proj.gasto) : 0,
        orcado: cheio ? orcamentos(dados).cadastradoInteiro('despesa', ini, fim) : 0,
      }))
    },
    [des, periodo, dados, proj],
  )
  const montarFixas = useCallback(
    (agr: Agrupamento) => {
      const f = somaPorPeriodo(des.filter(ehFixa), agr)
      const t = somaPorPeriodo(des, agr)
      return pontos(periodo, agr, (ch) => ({ fixas: f.get(ch) ?? 0, variaveis: (t.get(ch) ?? 0) - (f.get(ch) ?? 0) }))
    },
    [des, periodo],
  )

  // custo de vida por categoria
  const catsCusto = useMemo(() => rankingCategorias(custoVida).map(([n]) => n), [custoVida])
  const montarCusto = useCallback(
    (agr: Agrupamento) => {
      const m = new Map<string, Map<string, number>>()
      for (const l of custoVida) {
        const k = chavePeriodo(l.data, agr)
        if (!m.has(k)) m.set(k, new Map())
        m.get(k)!.set(l.categoria, (m.get(k)!.get(l.categoria) ?? 0) + valorAbs(l))
      }
      return pontos(periodo, agr, (ch) => Object.fromEntries(catsCusto.map((c, i) => [`c${i}`, m.get(ch)?.get(c) ?? 0])))
    },
    [custoVida, periodo, catsCusto],
  )
  const estCusto = estatisticasMensais(custoVida, meses)

  // para onde vai: drill-down categoria -> subcategoria
  const [drill, setDrill] = useState<string | null>(null)
  const grupoDe = useCallback((l: Lancamento) => (drill ? l.subcategoria : principais.includes(l.categoria) ? l.categoria : DEMAIS), [drill, principais])
  const base = useMemo(() => (drill ? des.filter((l) => l.categoria === drill) : des), [des, drill])
  const nomesSerie = useMemo(() => {
    const r = rankingPor(base, grupoDe).map(([n]) => n)
    return drill ? r : [...r.filter((n) => n !== DEMAIS), ...(r.includes(DEMAIS) ? [DEMAIS] : [])]
  }, [base, grupoDe, drill])
  const corSerie = useCallback(
    (n: string, i: number) => (drill ? TONS_DRILL[Math.min(i, TONS_DRILL.length - 1)] : n === DEMAIS ? '#cbd5e1' : coresCat.get(n) ?? '#cbd5e1'),
    [drill, coresCat],
  )
  const montarPorCat = useCallback(
    (valor: (l: Lancamento) => number) => (agr: Agrupamento) => {
      const m = new Map<string, Map<string, number>>()
      for (const l of base) {
        const k = chavePeriodo(l.data, agr)
        if (!m.has(k)) m.set(k, new Map())
        const g = grupoDe(l)
        m.get(k)!.set(g, (m.get(k)!.get(g) ?? 0) + valor(l))
      }
      return pontos(periodo, agr, (ch) => Object.fromEntries(nomesSerie.map((n, i) => [`s${i}`, m.get(ch)?.get(n) ?? 0])))
    },
    [base, grupoDe, nomesSerie, periodo],
  )
  const montarValorCat = useMemo(() => montarPorCat(valorAbs), [montarPorCat])
  const montarQtdCat = useMemo(() => montarPorCat(() => 1), [montarPorCat])
  // a maior categoria na base da pilha
  const seriesCat: Serie[] = nomesSerie.map((n, i) => ({ chave: `s${i}`, nome: n, cor: corSerie(n, i), tipo: 'barra' as const, pilha: 'c' })).reverse()
  const clicarSerie = (chave: string) => {
    if (drill) return
    const nome = nomesSerie[Number(chave.slice(1))]
    if (nome && nome !== DEMAIS) setDrill(nome)
  }
  const legendaCat = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      {nomesSerie.map((n, i) => (
        <button
          key={n}
          type="button"
          className="flex items-center gap-2 border-0 bg-transparent p-0 text-[13px] text-[#4b5563]"
          style={{ cursor: drill || n === DEMAIS ? 'default' : 'pointer' }}
          onClick={() => !drill && n !== DEMAIS && setDrill(n)}
        >
          <span className="sq" style={{ background: corSerie(n, i) }} />
          {n}
        </button>
      ))}
    </div>
  )
  const botaoTodas = drill ? (
    <button type="button" className="btn-s" onClick={() => setDrill(null)}>
      {t('Todas as Categorias')}
    </button>
  ) : (
    <span className="text-[12px] text-[#64748b]">{t('Clique numa categoria para ver as subcategorias.')}</span>
  )
  const tipCat = (fmt: (v: number) => string) => (p: Ponto) => (
    <TipConteudo
      titulo={`${p.rotulo}${drill ? ` · ${drill}` : ''}`}
      linhas={[
        ...nomesSerie.map((n, i) => ({ nome: n, cor: corSerie(n, i), valor: fmt(Number(p[`s${i}`])) })).filter((x) => x.valor !== fmt(0)),
        { nome: t('Total'), valor: fmt(nomesSerie.reduce((s, _, i) => s + Number(p[`s${i}`]), 0)) },
      ]}
    />
  )

  // forma de pagamento
  const formas = useMemo(() => rankingPor(des, (l) => nomeForma(l.forma)).map(([n]) => n), [des])
  const coresForma = useMemo(() => coresPorRanking(formas, TONS_FORMA), [formas])
  const montarFormas = useCallback(
    (agr: Agrupamento) => {
      const m = new Map<string, Map<string, number>>()
      for (const l of des) {
        const k = chavePeriodo(l.data, agr)
        if (!m.has(k)) m.set(k, new Map())
        const f = nomeForma(l.forma)
        m.get(k)!.set(f, (m.get(k)!.get(f) ?? 0) + valorAbs(l))
      }
      return pontos(periodo, agr, (ch) => Object.fromEntries(formas.map((f, i) => [`f${i}`, m.get(ch)?.get(f) ?? 0])))
    },
    [des, periodo, formas],
  )

  const montarTabelaCat = useCallback(
    (chaves: string[], agr: Agrupamento) => {
      const grupos = linhasPorCategoria(des, chaves, agr, coresCat, 'desce', 'dc')
      return { grupos, totalizador: totalizador(grupos, t('Total de Despesas'), 'desce', chaves.length) }
    },
    [des, coresCat],
  )
  const montarTabelaForma = useCallback(
    (chaves: string[], agr: Agrupamento) => {
      const grupos = linhasAgrupadas(des, chaves, agr, (l) => nomeForma(l.forma), (l) => l.instituicao, coresForma, 'desce', 'df')
      return { grupos, totalizador: totalizador(grupos, t('Total de Despesas'), 'desce', chaves.length) }
    },
    [des, coresForma],
  )

  // fora do normal: último mês fechado × média dos 6 anteriores
  const foraNormal = useMemo(() => {
    const ref = mesAnterior(dados.ultimaData.slice(0, 7))
    const seis: string[] = []
    let m = ref
    for (let i = 0; i < 6; i++) seis.push((m = mesAnterior(m)))
    const porCat = new Map<string, { atual: number; media: number }>()
    for (const l of todas) {
      const mm = l.data.slice(0, 7)
      const x = porCat.get(l.categoria) ?? { atual: 0, media: 0 }
      if (mm === ref) x.atual += valorAbs(l)
      if (seis.includes(mm)) x.media += valorAbs(l) / 6
      porCat.set(l.categoria, x)
    }
    return {
      ref,
      de: seis[5],
      ate: seis[0],
      itens: [...porCat.entries()]
        .filter(([, x]) => x.media >= 100)
        .map(([nome, x]) => ({ nome, atual: x.atual, media: x.media, variacao: (x.atual - x.media) / x.media }))
        .sort((a, b) => Math.abs(b.variacao) - Math.abs(a.variacao)),
    }
  }, [todas, dados.ultimaData])

  const colunas: Coluna[] = useMemo(
    () => [
      { titulo: t('Data'), valor: (l) => dataLonga(l.data), ordem: (l) => l.data },
      { titulo: t('Categoria'), valor: (l) => l.categoria },
      { titulo: t('Subcategoria'), valor: (l) => l.subcategoria },
      { titulo: t('Forma de Pagamento'), valor: (l) => nomeForma(l.forma) },
      { titulo: t('Instituição'), valor: (l) => l.instituicao },
      { titulo: t('Descrição'), valor: (l) => <span className="inline-block max-w-[300px] truncate align-bottom">{l.descricao}{l.parcela ? ` · ${l.parcela}` : ''}</span>, ordem: (l) => l.descricao },
      { titulo: t('Valor'), valor: (l) => <span className="text-[#f43f5e]">{formatarValor(valorAbs(l))}</span>, direita: true, ordem: (l) => valorAbs(l) },
    ],
    [],
  )
  const segmentos = [...SEGMENTOS.map(([s]) => ({ nome: nome(s), valor: soma(des.filter((l) => l.segmento === s)) })), { nome: t('Sem classificação'), valor: soma(des.filter((l) => !l.segmento)) }]
  const sub = intervalo(periodo.inicio, periodo.fim)

  return (
    <>
      <Cabecalho titulo={t('Despesas')} subtitulo={t('Quanto saiu, para onde foi, como foi pago e o que ainda vai sair.')}>
        <NovoLancamento tipo="despesa" />
        <FiltroPeriodo />
      </Cabecalho>
      {cartaoAtrasado && (
        <Aviso>
          {t('Compras no cartão importadas até {data}. As compras depois disso entram com a próxima fatura; até lá, {mes} e a projeção ficam abaixo do real.', { data: dataLonga(cartaoAte), mes: mesCurto(mesAberto) })}
        </Aviso>
      )}
      <AvisoPendentes quais={saiu} />

      <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))' }}>
        <CardKpi
          titulo={t('Projeção do Fim do Mês')}
          icone={icone(Gauge)}
          fundoIcone={ROSA}
          valor={R(proj.projecao)}
          corValor={COR.despesa}
          legenda={t('{mes} no ritmo atual', { mes: mesCurto(mesAberto) })}
          linhas={[
            { rotulo: t('Gasto até {data}', { data: diaEMes(dados.ultimaData) }), valor: R(proj.gasto) },
            { rotulo: t('Variáveis por Dia'), detalhe: tn(proj.restantes, '{valor}/dia × {n} dia, sem parcelas', '{valor}/dia × {n} dias, sem parcelas', { valor: R(proj.porDia) }), valor: R(proj.porDia * proj.restantes) },
            { rotulo: t('Fixas a Lançar'), detalhe: t('Recorrentes e parcelas ainda não lançadas'), valor: R(proj.aLancar) },
          ]}
          rodape={
            orcadoNoMes ? (
              <BarraRodape
                fracao={proj.projecao / orcadoNoMes}
                cor={COR.despesa}
                fundo={ROSA}
                texto={`${t('Orçamento: {valor}', { valor: R(orcadoNoMes) })} ${comPct(proj.projecao, orcadoNoMes)} · ${proj.projecao > orcadoNoMes ? t('Acima: {valor}', { valor: R(proj.projecao - orcadoNoMes) }) : t('Abaixo: {valor}', { valor: R(orcadoNoMes - proj.projecao) })}`}
              />
            ) : (
              <span className="text-[12px] text-[#64748b]">{t('Orçamento: sem orçamento cadastrado.')}</span>
            )
          }
        />
        <CardKpi
          titulo={t('Despesas')}
          icone={icone(ArrowUp)}
          fundoIcone={ROSA}
          valor={R(total)}
          corValor={COR.despesa}
          legenda={t('Acumulado de {inicio} a {fim}', { inicio: dataCurta(periodo.inicio), fim: dataCurta(periodo.fim) })}
          linhas={[
            { rotulo: t('Mês Atual'), detalhe: mesCurto(mesAt), valor: R(noMes(todas, mesAt)) },
            { rotulo: t('Mês Anterior'), detalhe: mesCurto(mesAnt), valor: <Variacao atual={noMes(todas, mesAt)} anterior={noMes(todas, mesAnt)} boa="desce" /> },
          ]}
          rodape={<RodapeOrcado tipo="despesa" ls={des} />}
        />
        <CardKpi
          titulo={t('A Pagar')}
          icone={icone(CalendarClock)}
          fundoIcone={ROSA}
          valor={R(aPagar)}
          corValor={COR.despesa}
          legenda={t('Contas fixas e parcelas de dívidas nos próximos 30 dias (até {data})', { data: dataCurta(fim30) })}
          linhas={aPagarCat.map(([c, v]) => ({ rotulo: c, valor: R(v) }))}
          rodape={<span className="text-[12px] text-[#4b5563]">{proximos[0] ? t('Próximo: {data} · {nome}', { data: dataCurta(proximos[0].data), nome: proximos[0].nome }) : t('Sem contas recorrentes previstas.')}</span>}
        />
        <CardKpi
          titulo={t('Média Mensal')}
          icone={icone(Sigma)}
          fundoIcone={ROSA}
          valor={R(est.media)}
          corValor={COR.despesa}
          legenda={est.meses ? tn(est.meses, '{n} mês fechado ({de} a {ate})', '{n} meses fechados ({de} a {ate})', { de: mesCurto(meses[0]), ate: mesCurto(meses[meses.length - 1]) }) : t('Sem mês fechado no período')}
          linhas={[
            ...(est.maior ? [{ rotulo: t('Maior Mês'), detalhe: mesCurto(est.maior[0]), valor: R(est.maior[1]) }] : []),
            ...(est.menor ? [{ rotulo: t('Menor Mês'), detalhe: mesCurto(est.menor[0]), valor: R(est.menor[1]) }] : []),
          ]}
          rodape={
            <span className="text-[12px] text-[#4b5563]">
              {t('Variação típica: ±{valor}', { valor: R(est.desvio) })} <b className="font-semibold text-[#1f2937]">({formatarPct(est.media ? est.desvio / est.media : 0)})</b>
            </span>
          }
        />
        <CardKpi
          titulo={t('Despesas Fixas')}
          icone={icone(Repeat)}
          fundoIcone={ROSA}
          valor={R(fixas)}
          corValor={COR.despesa}
          legenda={t('Participação nas despesas {pct}', { pct: pct(fixas) })}
          linhas={[
            { rotulo: t('Variáveis'), detalhe: t('Variáveis e sazonais'), valor: `${R(total - fixas)} ${pct(total - fixas)}` },
            { rotulo: t('Mês Atual'), detalhe: mesCurto(mesAt), valor: R(soma(todas.filter((l) => l.data.startsWith(mesAt) && ehFixa(l)))) },
          ]}
        />
        <CardKpi
          titulo={t('Despesas sobre a Receita')}
          icone={icone(Percent)}
          fundoIcone={ROSA}
          valor={formatarPct(totalRec ? total / totalRec : 0)}
          corValor={COR.despesa}
          legenda={t('Despesas {despesas} de receitas {receitas}', { despesas: R(total), receitas: R(totalRec) })}
          linhas={[
            { rotulo: t('Mês Atual'), detalhe: mesCurto(mesAt), valor: formatarPct(razao(mesAt)) },
            { rotulo: t('Mês Anterior'), detalhe: mesCurto(mesAnt), valor: formatarPct(razao(mesAnt)) },
          ]}
          rodape={
            <span className="text-[12px] text-[#4b5563]">
              {t('Balanço:')}{' '}
              <b className="num font-semibold" style={{ color: totalRec - total < 0 ? COR.despesa : COR.balancoTexto }}>
                {R(totalRec - total)}
              </b>
            </span>
          }
        />
      </div>

      <Secao titulo={t('Evolução das Despesas')} />
      <div className="flex flex-wrap gap-4">
        <CardGrafico
          titulo={t('Pagamentos')}
          legenda={[
            { nome: t('Valor pago'), cor: COR.despesa },
            { nome: t('Quantidade de despesas'), cor: '#9f1239' },
            { nome: t('Projeção até {data}', { data: diaEMes(fimDoMes(mesAberto)) }), cor: COR.projecao },
          ]}
          montar={montarPagamentos}
          corTotalPilha={COR.despesa}
          series={[
            { chave: 'valor', nome: t('Valor pago'), cor: COR.despesa, tipo: 'barra', pilha: 'p' },
            { chave: 'projecao', nome: t('Projeção'), cor: COR.projecao, tipo: 'barra', pilha: 'p' },
            { chave: 'qtd', nome: t('Quantidade'), cor: '#9f1239', tipo: 'linha', eixo: 'dir' },
          ]}
          tooltip={(p) => {
            const [valor, projetado, orcado] = [Number(p.valor), Number(p.valor) + Number(p.projecao), Number(p.orcado)]
            const comProjecao = Number(p.projecao) > 0
            return (
              <TipConteudo
                titulo={p.rotulo}
                linhas={[
                  { nome: t('Valor Pago'), cor: COR.despesa, valor: R(valor) },
                  { nome: t('Quantidade'), cor: '#9f1239', valor: formatarInteiro(Number(p.qtd)) },
                  ...(orcado
                    ? [
                        { nome: t('Orçado'), valor: R(orcado) },
                        { nome: t('Diferença'), valor: R(valor - orcado) },
                        { nome: t('Orçado (%)'), valor: formatarPct(valor / orcado) },
                      ]
                    : []),
                  ...(comProjecao ? [{ nome: t('Projeção até o Fim do Mês'), cor: COR.projecao, valor: R(projetado) }] : []),
                  ...(comProjecao && orcado ? [{ nome: t('Projeção sobre o Orçado (%)'), valor: formatarPct(projetado / orcado) }] : []),
                ]}
              />
            )
          }}
        />
        <CardGrafico
          titulo={t('Despesas Fixas e Variáveis')}
          legenda={[
            { nome: t('Fixas'), cor: '#be123c' },
            { nome: t('Variáveis'), cor: '#fda4af' },
          ]}
          montar={montarFixas}
          corTotalPilha={COR.despesa}
          series={[
            { chave: 'fixas', nome: t('Fixas'), cor: '#be123c', tipo: 'barra', pilha: 'd' },
            { chave: 'variaveis', nome: t('Variáveis'), cor: '#fda4af', tipo: 'barra', pilha: 'd' },
          ]}
          tooltip={(p) => (
            <TipConteudo
              titulo={p.rotulo}
              linhas={[
                { nome: t('Fixas'), cor: '#be123c', valor: R(Number(p.fixas)) },
                { nome: t('Variáveis'), cor: '#fda4af', valor: R(Number(p.variaveis)) },
                { nome: t('Total'), valor: R(Number(p.fixas) + Number(p.variaveis)) },
              ]}
            />
          )}
        />
      </div>

      <Secao titulo={t('Ritmo do Mês e Alertas')} />
      <div className="flex flex-wrap gap-4">
        <RitmoPorCategoria despesas={todas} pendentes={contas} cores={coresCat} />
        <CardPainel
          titulo={t('Categorias Fora do Normal')}
          subtitulo={t('{mes} contra a média de {de} a {ate} · Alerta a partir de {pct}', { mes: mesCurto(foraNormal.ref), de: mesCurto(foraNormal.de), ate: mesCurto(foraNormal.ate), pct: formatarPct(0.15, 0) })}
          className="flex-[1_1_420px]"
        >
          <BarrasDivergentes itens={foraNormal.itens} />
        </CardPainel>
      </div>

      <Secao titulo={t('Custo de Vida')} />
      <div className="flex flex-wrap gap-4">
        <CardGrafico
          titulo={t('Custo de Vida')}
          legenda={catsCusto.map((c, i) => ({ nome: c, cor: TONS_DRILL[Math.min(i, TONS_DRILL.length - 1)] }))}
          montar={montarCusto}
          corTotalPilha={COR.despesa}
          className="flex-[2_1_560px]"
          series={catsCusto.map((c, i) => ({ chave: `c${i}`, nome: c, cor: TONS_DRILL[Math.min(i, TONS_DRILL.length - 1)], tipo: 'barra' as const, pilha: 'v' })).reverse()}
          tooltip={(p) => (
            <TipConteudo
              titulo={p.rotulo}
              linhas={[
                ...catsCusto.map((c, i) => ({ nome: c, cor: TONS_DRILL[Math.min(i, TONS_DRILL.length - 1)], valor: R(Number(p[`c${i}`])) })),
                { nome: t('Total'), valor: R(catsCusto.reduce((s, _, i) => s + Number(p[`c${i}`]), 0)) },
              ]}
            />
          )}
        />
        <CardPainel titulo={t('Custo de Vida Mensal')} subtitulo={t('Subcategorias Marcadas como Custo Essencial')} className="flex-[1_1_330px]">
          <div className="flex items-baseline gap-2.5">
            <span className="num text-[30px] font-semibold text-[#f43f5e]">{R(estCusto.media)}</span>
            <span className="text-[13px] text-[#4b5563]">{tn(estCusto.meses, 'média de {n} mês fechado', 'média de {n} meses fechados')}</span>
          </div>
          <div className="flex flex-col gap-2 border-t border-[#e2e8f0] pt-3 text-[13px] text-[#4b5563]">
            {estCusto.maior && (
              <div className="flex justify-between">
                <span>
                  {t('Maior Mês')} · {mesCurto(estCusto.maior[0])}
                </span>
                <b className="num font-semibold text-[#1f2937]">{R(estCusto.maior[1])}</b>
              </div>
            )}
            {estCusto.menor && (
              <div className="flex justify-between">
                <span>
                  {t('Menor Mês')} · {mesCurto(estCusto.menor[0])}
                </span>
                <b className="num font-semibold text-[#1f2937]">{R(estCusto.menor[1])}</b>
              </div>
            )}
            <div className="flex justify-between">
              <span>{t('Participação nas Despesas')}</span>
              <b className="num font-semibold text-[#1f2937]">({formatarPct(total ? soma(custoVida) / total : 0)})</b>
            </div>
          </div>
          <div className="mt-auto flex flex-col gap-2 rounded-xl bg-[#f4f5fa] p-3.5">
            <LinhaValor
              rotulo={t('Meta da Reserva')}
              detalhe={`${reserva.meses} × ${R(reserva.custo)} · ${reserva.manual ? t('Custo informado por você') : reserva.automatico.origem === 'orcado' ? t('Orçado nas categorias essenciais') : t('Média dos últimos 3 meses fechados')}`}
              valor={R(reserva.alvo)}
              cor={COR.balancoTexto}
            />
            <LinhaValor rotulo={t('Reserva Atual')} valor={R(reserva.saldo)} cor={COR.balancoTexto} />
            <LinhaValor rotulo={t('Meses de Proteção')} valor={emMeses(reserva.protecao)} cor={COR.balancoTexto} />
            <BarraUso fracao={reserva.alvo ? reserva.saldo / reserva.alvo : 0} cor={COR.balanco} />
            <span className="num text-[12px] text-[#4b5563]">
              {t('Reserva sobre a Meta')} {comPct(reserva.saldo, reserva.alvo)}
            </span>
          </div>
        </CardPainel>
      </div>

      <Secao titulo={t('Para Onde Vai o Dinheiro')} />
      <div className="flex flex-wrap gap-4">
        <CardGrafico
          titulo={drill ? `${t('Valor por Subcategoria')} · ${drill}` : t('Valor por Categoria')}
          extra={botaoTodas}
          montar={montarValorCat}
          series={seriesCat}
          corTotalPilha={COR.despesa}
          onClickSerie={clicarSerie}
          tooltip={tipCat(R)}
        />
        <CardGrafico
          titulo={drill ? `${t('Quantidade de Compras por Subcategoria')} · ${drill}` : t('Quantidade de Compras por Categoria')}
          extra={botaoTodas}
          montar={montarQtdCat}
          series={seriesCat}
          corTotalPilha={COR.despesa}
          onClickSerie={clicarSerie}
          tooltip={tipCat(formatarInteiro)}
        />
      </div>
      <div className="-mt-1 rounded-2xl border border-[#e2e8f0] bg-white px-5 py-3">{legendaCat}</div>
      <div className="flex flex-wrap gap-4">
        <CardPainel titulo={t('Despesas por Categoria')} subtitulo={sub} className="flex-[1_1_380px]">
          <Rosca fatias={ranking.map(([nome, valor]) => ({ nome, valor }))} paleta={PALETA_DESPESAS} />
        </CardPainel>
        <CardPainel titulo={t('Despesas por Segmento')} subtitulo={sub} className="flex-[1_1_330px]">
          <Rosca fatias={segmentos} paleta={[...SEGMENTOS.map(([, c]) => c), '#cbd5e1']} ordenar={false} />
        </CardPainel>
        <CardPainel titulo={t('Ranking das Subcategorias')} subtitulo={sub} className="flex-[1_1_330px]">
          <RankingBarras
            itens={rankingPor(des, (l) => `${l.subcategoria}|${l.categoria}`).map(([k, v]) => ({ nome: k.split('|')[0], detalhe: k.split('|')[1], valor: v, cor: coresCat.get(k.split('|')[1]) }))}
            cor={COR.despesa}
            altura={300}
          />
        </CardPainel>
      </div>
      <CardTabela titulo={t('Despesas por Período')} rotuloPrimeira={t('Categoria')} montar={montarTabelaCat} />

      <Secao titulo={t('Despesas por Forma de Pagamento e Instituição')} />
      <div className="flex flex-wrap gap-4">
        <CardGrafico
          titulo={t('Despesas por Forma de Pagamento')}
          legenda={formas.map((f) => ({ nome: f, cor: coresForma.get(f)! }))}
          montar={montarFormas}
          corTotalPilha={COR.despesa}
          className="flex-[2_1_560px]"
          series={formas.map((f, i) => ({ chave: `f${i}`, nome: f, cor: coresForma.get(f)!, tipo: 'barra' as const, pilha: 'f' }))}
          tooltip={(p) => (
            <TipConteudo
              titulo={p.rotulo}
              linhas={[
                ...formas.map((f, i) => ({ nome: f, cor: coresForma.get(f), valor: R(Number(p[`f${i}`])) })),
                { nome: t('Total'), valor: R(formas.reduce((s, _, i) => s + Number(p[`f${i}`]), 0)) },
              ]}
            />
          )}
        />
        <CardPainel titulo={t('Despesas por Instituição')} subtitulo={sub} className="flex-[1_1_330px]">
          <Rosca fatias={rankingPor(des, (l) => l.instituicao).map(([nome, valor]) => ({ nome, valor }))} paleta={TONS_FORMA} nomeDemais={t('Demais instituições')} />
        </CardPainel>
      </div>
      <CardTabela titulo={t('Despesas por Forma de Pagamento e Instituição')} rotuloPrimeira={t('Forma de Pagamento')} montar={montarTabelaForma} rotuloExpandir={t('Formas')} />

      <Secao titulo={t('Renda Comprometida no Futuro')} />
      <RendaComprometida hoje={hoje} />

      <Secao titulo={t('Pagamentos e Lançamentos')} />
      <div className="flex flex-wrap gap-4">
        <CardPainel titulo={t('Próximos Pagamentos')} subtitulo={intervalo(dados.ultimaData, fim30)} className="flex-[1_1_360px]">
          <ListaProximos itens={proximos} rotuloTotal={t('Total a Pagar')} corValor={COR.despesa} vazio={t('Sem contas recorrentes previstas para os próximos 30 dias.')} />
        </CardPainel>
        <CardPainel titulo={t('Lançamentos de Despesa')} subtitulo={`${sub} · ${tn(des.length, '{q} lançamento', '{q} lançamentos', { q: formatarInteiro(des.length) })}`} className="flex-[2_1_640px]">
          <TabelaLancamentos ls={des} colunas={colunas} />
        </CardPainel>
      </div>

      <Secao titulo={t('Recorrentes e Itens a Classificar')} />
      <div className="flex flex-wrap gap-4">
        <Recorrentes contas={contas} cores={coresCat} />
        <ParaClassificar className="flex-[1_1_330px]" />
      </div>
    </>
  )
}
