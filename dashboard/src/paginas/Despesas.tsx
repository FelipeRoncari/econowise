import { useCallback, useMemo, useState } from 'react'
import { AlertTriangle, ArrowUp, CalendarClock, Check, Gauge, Percent, Repeat, Sigma } from 'lucide-react'
import { addDays, format, getDaysInMonth, parseISO } from 'date-fns'
import { useDados } from '@/dados/contexto'
import type { Lancamento } from '@/dados/carregar'
import { Cabecalho, CardKpi, CardPainel, Secao, Variacao } from '@/componentes/base'
import { CardGrafico, CardTabela } from '@/componentes/Blocos'
import { FiltroPeriodo } from '@/componentes/FiltroPeriodo'
import { TipConteudo, type Serie } from '@/componentes/Grafico'
import { BarraUso, BarrasDivergentes, Chip, ListaProximos, RankingBarras, TabelaLancamentos, type Coluna } from '@/componentes/Listas'
import { Rosca } from '@/componentes/Rosca'
import { ehDespesa, ehFixa, ehReceita, ehReserva, mesAnterior, noPeriodo, soma, somaPorPeriodo, valorAbs } from '@/calc/financas'
import { chaveDespesa, estatisticasMensais, mesesFechados, nomeForma, recorrentes, ultimaCompraCartao, type Recorrente } from '@/calc/fluxos'
import { pontos } from '@/calc/pontos'
import { linhasAgrupadas, linhasPorCategoria, rankingCategorias, rankingPor, totalizador } from '@/calc/series'
import { COR, PALETA_DESPESAS, SEGMENTOS, coresPorRanking } from '@/lib/cores'
import { SIMBOLO, dataCurta, dataLonga, diaEMes, formatarDecimal, formatarInteiro, formatarPct, formatarValor, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { chavePeriodo, intervalo, type Agrupamento } from '@/lib/periodos'
import { nome, t, tn } from '@/lib/idioma'

const R = formatarValorInteiro
const ROSA = '#fde8ec'
const TONS_DRILL = ['#9f1239', '#be123c', '#e11d48', '#f43f5e', '#fb7185', '#fda4af', '#fecdd3', '#94a3b8', '#cbd5e1']
const TONS_FORMA = ['#9f1239', '#e11d48', '#fb7185', '#fecdd3', '#94a3b8', '#cbd5e1', '#e2e8f0']
const DEMAIS = t('Demais categorias')

/** Mês corrente dos dados: gasto até hoje, ritmo e projeção para o fim do mês. */
function projecaoDoMes(todas: Lancamento[], ref: string, pendentes: Recorrente[]) {
  const mes = ref.slice(0, 7)
  const doMes = todas.filter((l) => l.data.startsWith(mes) && l.data <= ref)
  const gasto = soma(doMes)
  const variaveis = soma(doMes.filter((l) => !ehFixa(l)))
  const diasMes = getDaysInMonth(parseISO(ref))
  const decorridos = Number(ref.slice(8, 10))
  const restantes = diasMes - decorridos
  const porDia = decorridos ? variaveis / decorridos : 0
  const fimMes = `${mes}-${String(diasMes).padStart(2, '0')}`
  const fixasALancar = pendentes.flatMap((r) => r.proximas).filter((p) => p.data <= fimMes).reduce((s, p) => s + p.valor, 0)
  return { mes, gasto, porDia, restantes, fixasALancar, projecao: gasto + porDia * restantes + fixasALancar, ritmo: decorridos / diasMes }
}

export default function Despesas() {
  const { dados, periodo } = useDados()
  const todas = useMemo(() => dados.lancamentos.filter(ehDespesa), [dados])
  const des = useMemo(() => todas.filter((l) => noPeriodo(l.data, periodo)), [todas, periodo])
  const rec = useMemo(() => dados.lancamentos.filter((l) => ehReceita(l) && noPeriodo(l.data, periodo)), [dados, periodo])
  const rec2 = useMemo(() => recorrentes(todas, 'despesa', dados.ultimaData, chaveDespesa, (l) => l.instituicao, 1.5), [todas, dados.ultimaData])
  const proj = useMemo(() => projecaoDoMes(todas, dados.ultimaData, rec2), [todas, dados.ultimaData, rec2])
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
  const fim30 = format(addDays(parseISO(dados.ultimaData), 30), 'yyyy-MM-dd')
  const proximos = rec2
    .flatMap((r) => r.proximas.map((p) => ({ ...p, nome: r.nome, detalhe: `${r.categoria} · ${r.subcategoria} · ${nomeForma(r.forma)}`, categoria: r.categoria })))
    .sort((a, b) => (a.data < b.data ? -1 : 1))
  const aPagar = proximos.reduce((s, p) => s + p.valor, 0)
  const aPagarCat = [...proximos.reduce((m, p) => m.set(p.categoria, (m.get(p.categoria) ?? 0) + p.valor), new Map<string, number>())].sort((a, b) => b[1] - a[1])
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
      const comProj = agr !== 'semana' && agr !== 'dia' && periodo.fim === dados.ultimaData
      return pontos(periodo, agr, (ch) => ({ valor: v.get(ch) ?? 0, qtd: q.get(ch) ?? 0, projecao: comProj && ch === chAt ? Math.max(0, proj.projecao - proj.gasto) : 0 }))
    },
    [des, periodo, dados.ultimaData, proj],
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
  const reserva = dados.ativos.filter(ehReserva).reduce((s, a) => s + (dados.carteira.filter((x) => x.ativo === a.id && x.data <= periodo.fim).at(-1)?.saldo ?? 0), 0)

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
  const tipCat = (fmt: (v: number) => string) => (p: Record<string, number | string>) => (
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

  // ritmo do mês: mês corrente × média dos 3 meses fechados anteriores
  const ritmo = useMemo(() => {
    const m1 = mesAnterior(proj.mes)
    const ultimos3 = [m1, mesAnterior(m1), mesAnterior(mesAnterior(m1))]
    const porCat = new Map<string, { atual: number; media: number; fixa: number }>()
    for (const l of todas) {
      const m = l.data.slice(0, 7)
      const x = porCat.get(l.categoria) ?? { atual: 0, media: 0, fixa: 0 }
      if (m === proj.mes && l.data <= dados.ultimaData) {
        x.atual += valorAbs(l)
        if (ehFixa(l)) x.fixa += valorAbs(l)
      }
      if (ultimos3.includes(m)) x.media += valorAbs(l) / 3
      porCat.set(l.categoria, x)
    }
    return [...porCat.entries()].filter(([, x]) => x.media > 1 || x.atual > 1).sort((a, b) => b[1].media - a[1].media)
  }, [todas, proj.mes, dados.ultimaData])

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
  const pendentes = dados.lancamentos.filter((l) => l.status === 'para_classificar')
  const segmentos = SEGMENTOS.map(([s]) => ({ nome: nome(s), valor: soma(des.filter((l) => l.segmento === s)) }))
  const sub = intervalo(periodo.inicio, periodo.fim)

  return (
    <>
      <Cabecalho titulo={t('Despesas')} subtitulo={t('Quanto saiu, para onde foi, como foi pago e o que ainda vai sair.')}>
        <FiltroPeriodo />
      </Cabecalho>
      {cartaoAtrasado && (
        <div className="flex items-center gap-2 rounded-[14px] border border-[#fde68a] bg-[#fffbeb] px-4 py-2.5 text-[13px] text-[#1f2937]">
          <AlertTriangle size={16} color="#b45309" aria-hidden />
          {t('Compras no cartão importadas até {data}. As compras depois disso entram com a próxima fatura; até lá, {mes} e a projeção ficam abaixo do real.', { data: dataLonga(cartaoAte), mes: mesCurto(proj.mes) })}
        </div>
      )}

      <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))' }}>
        <CardKpi
          titulo={t('Projeção do Fim do Mês')}
          icone={icone(Gauge)}
          fundoIcone={ROSA}
          valor={R(proj.projecao)}
          corValor={COR.despesa}
          legenda={t('{mes} no ritmo atual', { mes: mesCurto(proj.mes) })}
          linhas={[
            { rotulo: t('Gasto até {data}', { data: diaEMes(dados.ultimaData) }), valor: R(proj.gasto) },
            { rotulo: t('Variáveis por Dia'), detalhe: tn(proj.restantes, '{valor}/dia × {n} dia', '{valor}/dia × {n} dias', { valor: R(proj.porDia) }), valor: R(proj.porDia * proj.restantes) },
            { rotulo: t('Fixas a Lançar'), detalhe: t('Recorrentes ainda não lançadas'), valor: R(proj.fixasALancar) },
          ]}
          rodape={<span className="text-[12px] text-[#64748b]">{t('Orçamento: sem orçamento cadastrado.')}</span>}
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
        />
        <CardKpi
          titulo={t('A Pagar')}
          icone={icone(CalendarClock)}
          fundoIcone={ROSA}
          valor={R(aPagar)}
          corValor={COR.despesa}
          legenda={t('Contas recorrentes nos próximos 30 dias (até {data})', { data: dataCurta(fim30) })}
          linhas={aPagarCat.slice(0, 3).map(([c, v]) => ({ rotulo: c, valor: R(v) }))}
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
            { rotulo: t('Fixas no Mês Atual'), detalhe: mesCurto(mesAt), valor: R(soma(todas.filter((l) => l.data.startsWith(mesAt) && ehFixa(l)))) },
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
            { nome: t('Projeção até {data}', { data: diaEMes(format(new Date(Number(proj.mes.slice(0, 4)), Number(proj.mes.slice(5, 7)), 0), 'yyyy-MM-dd')) }), cor: COR.projecao },
          ]}
          montar={montarPagamentos}
          corTotalPilha={COR.despesa}
          series={[
            { chave: 'valor', nome: t('Valor pago'), cor: COR.despesa, tipo: 'barra', pilha: 'p' },
            { chave: 'projecao', nome: t('Projeção'), cor: COR.projecao, tipo: 'barra', pilha: 'p' },
            { chave: 'qtd', nome: t('Quantidade'), cor: '#9f1239', tipo: 'linha', eixo: 'dir' },
          ]}
          tooltip={(p) => (
            <TipConteudo
              titulo={p.rotulo}
              linhas={[
                { nome: t('Valor Pago'), cor: COR.despesa, valor: R(Number(p.valor)) },
                { nome: t('Quantidade'), cor: '#9f1239', valor: formatarInteiro(Number(p.qtd)) },
                ...(Number(p.projecao) > 0 ? [{ nome: t('Projeção até o Fim do Mês'), cor: COR.projecao, valor: R(Number(p.valor) + Number(p.projecao)) }] : []),
              ]}
            />
          )}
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
        <CardPainel
          titulo={t('Mês Atual e Média por Categoria')}
          subtitulo={t('{mes} até {data} contra a média de {de} a {ate} · Ritmo do mês ({pct})', {
            mes: mesCurto(proj.mes),
            data: diaEMes(dados.ultimaData),
            de: mesCurto(mesAnterior(mesAnterior(mesAnterior(proj.mes)))),
            ate: mesCurto(mesAnterior(proj.mes)),
            pct: formatarPct(proj.ritmo),
          })}
          className="flex-[1_1_520px]"
        >
          <ul className="m-0 flex max-h-[430px] list-none flex-col gap-3.5 overflow-y-auto p-0 pr-1">
            {ritmo.map(([cat, x]) => {
              const uso = x.media ? x.atual / x.media : 0
              const fixaMaioria = x.atual > 0 && x.fixa / x.atual > 0.8
              return (
                <li key={cat} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-[13.5px] font-medium">
                    <span className="flex items-center gap-2">
                      <span className="sq" style={{ background: coresCat.get(cat) ?? '#cbd5e1' }} />
                      {cat}
                    </span>
                    {fixaMaioria ? (
                      <Chip cor="#4b5563" fundo="#eef1f6">
                        {t('Conta Fixa')}
                      </Chip>
                    ) : uso > proj.ritmo + 0.05 ? (
                      <Chip cor="#92400e" fundo="#fef3cd">
                        {t('Acima do Ritmo')}
                      </Chip>
                    ) : (
                      <Chip cor="#047857" fundo="#e3faf2">
                        {t('No Ritmo')}
                      </Chip>
                    )}
                  </div>
                  <BarraUso fracao={uso} marca={proj.ritmo} cor={coresCat.get(cat) ?? COR.despesa} />
                  <span className="text-[12px] text-[#4b5563]">
                    {t('Gasto: {valor} de {media} na média', { valor: R(x.atual), media: R(x.media) })} <b className="font-semibold text-[#1f2937]">({formatarPct(uso)})</b>
                  </span>
                </li>
              )
            })}
          </ul>
          <div className="flex items-center justify-between rounded-xl bg-[#1f2937] px-4 py-3 text-white">
            <span className="text-[13px]">{t('Total de {mes}', { mes: mesCurto(proj.mes) })}</span>
            <b className="num text-[16px] font-semibold">
              {t('{valor} de {media} na média', { valor: R(proj.gasto), media: R(ritmo.reduce((s, [, x]) => s + x.media, 0)) })}
            </b>
          </div>
        </CardPainel>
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
        <CardPainel titulo={t('Custo de Vida Mensal')} subtitulo={t('Subcategorias marcadas como custo essencial')} className="flex-[1_1_330px]">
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
          <div className="flex flex-col gap-2 rounded-xl bg-[#f4f5fa] p-3.5 text-[13px] text-[#4b5563]">
            <div className="flex justify-between">
              <span>{t('Meta da Reserva · 6 × custo de vida')}</span>
              <b className="num font-semibold text-[#1d4ed8]">{R(estCusto.media * 6)}</b>
            </div>
            <div className="flex justify-between">
              <span>{t('Reserva Atual')}</span>
              <b className="num font-semibold text-[#1d4ed8]">{R(reserva)}</b>
            </div>
            <div className="flex justify-between">
              <span>{t('Meses de Proteção')}</span>
              <b className="num font-semibold text-[#1d4ed8]">{estCusto.media ? formatarDecimal(reserva / estCusto.media) : '0'}</b>
            </div>
            <BarraUso fracao={estCusto.media ? reserva / (estCusto.media * 6) : 0} cor={COR.balanco} />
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
          <Rosca fatias={segmentos} paleta={SEGMENTOS.map(([, c]) => c)} ordenar={false} />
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

      <Secao titulo={t('Pagamentos e Lançamentos')} />
      <div className="flex flex-wrap gap-4">
        <CardPainel titulo={t('Próximos Pagamentos')} subtitulo={`${intervalo(dados.ultimaData, fim30)} · ${t('Recorrentes')}`} className="flex-[1_1_360px]">
          <ListaProximos itens={proximos} rotuloTotal={t('Total a Pagar')} corValor={COR.despesa} vazio={t('Sem contas recorrentes previstas para os próximos 30 dias.')} />
        </CardPainel>
        <CardPainel titulo={t('Lançamentos de Despesa')} subtitulo={`${sub} · ${tn(des.length, '{q} lançamento', '{q} lançamentos', { q: formatarInteiro(des.length) })}`} className="flex-[2_1_640px]">
          <TabelaLancamentos ls={des} colunas={colunas} />
        </CardPainel>
      </div>

      <Secao titulo={t('Recorrentes e Itens a Classificar')} />
      <div className="flex flex-wrap gap-4">
        <CardPainel titulo={t('Recorrentes e Assinaturas')} subtitulo={t('Despesas fixas que se repetiram em pelo menos 2 dos últimos 3 meses fechados')} className="flex-[2_1_640px]">
          <div className="tscroll" style={{ maxHeight: 420 }}>
            <table className="dt">
              <thead>
                <tr>
                  <th className="c0" scope="col">
                    {t('Cobrança')}
                  </th>
                  <th scope="col" style={{ textAlign: 'left' }}>
                    {t('Categoria · Subcategoria')}
                  </th>
                  <th scope="col" style={{ textAlign: 'left' }}>
                    {t('Forma de Pagamento')}
                  </th>
                  <th scope="col">{t('Dia')}</th>
                  <th scope="col">{t('Por Mês ({simbolo})', { simbolo: SIMBOLO })}</th>
                  <th scope="col">{t('Por Ano ({simbolo})', { simbolo: SIMBOLO })}</th>
                </tr>
              </thead>
              <tbody>
                {rec2.map((r) => (
                  <tr key={r.chave}>
                    <th className="c0" scope="row">
                      <span className="flex items-center gap-2">
                        <span className="sq" style={{ background: coresCat.get(r.categoria) ?? '#cbd5e1' }} />
                        <span className="max-w-[260px] truncate">{r.nome}</span>
                      </span>
                    </th>
                    <td style={{ textAlign: 'left' }}>
                      {r.categoria} · {r.subcategoria}
                    </td>
                    <td style={{ textAlign: 'left' }}>{nomeForma(r.forma)}</td>
                    <td>{r.dia}</td>
                    <td>{R(r.valorMensal)}</td>
                    <td>{R(r.valorMensal * 12)}</td>
                  </tr>
                ))}
                <tr className="bal">
                  <th className="c0" scope="row">
                    {tn(rec2.length, '{n} Recorrente', '{n} Recorrentes')}
                  </th>
                  <td />
                  <td />
                  <td />
                  <td>{R(rec2.reduce((s, r) => s + r.valorMensal, 0))}</td>
                  <td>{R(rec2.reduce((s, r) => s + r.valorMensal * 12, 0))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </CardPainel>
        <CardPainel titulo={t('Para Classificar')} subtitulo={t('Lançamentos sem categoria e subcategoria')} className="flex-[1_1_330px]">
          {pendentes.length ? (
            <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[13px]">
              {pendentes.slice(0, 12).map((l) => (
                <li key={l.id} className="flex justify-between gap-3 border-b border-[#eef1f6] pb-2">
                  <span className="truncate">
                    {dataLonga(l.data)} · {l.descricao}
                  </span>
                  <b className="num">{formatarValor(l.valor)}</b>
                </li>
              ))}
              <li className="text-[12px] text-[#64748b]">{t('Classifique conversando com o Claude (skill EconoWise, "itens para confirmar").')}</li>
            </ul>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center">
              <Chip cor="#047857" fundo="#e3faf2">
                <Check size={14} strokeWidth={2.6} />
                {t('Tudo Confirmado')}
              </Chip>
              <span className="text-[13px] text-[#64748b]">{t('Todos os {q} lançamentos estão classificados.', { q: formatarInteiro(dados.lancamentos.length) })}</span>
            </div>
          )}
        </CardPainel>
      </div>
    </>
  )
}
