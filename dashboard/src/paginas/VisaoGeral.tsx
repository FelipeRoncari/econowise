import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { ArrowDown, ArrowUp, Check, Landmark, Scale, TrendingUp } from 'lucide-react'
import { useDados } from '@/dados/contexto'
import type { Lancamento } from '@/dados/carregar'
import { BarraRodape, Cabecalho, CardKpi, CardPainel, Legenda, Secao, SeletorAgrupamento, Variacao, Vazio } from '@/componentes/base'
import { FiltroPeriodo } from '@/componentes/FiltroPeriodo'
import { Grafico, TipConteudo } from '@/componentes/Grafico'
import { BarraUso } from '@/componentes/Listas'
import { CardProtecao, GraficoReserva } from '@/componentes/Reserva'
import { Revisar } from '@/componentes/Revisar'
import { RodapeOrcado } from '@/componentes/RodapeOrcado'
import { Rosca } from '@/componentes/Rosca'
import { Sugestoes } from '@/componentes/Sugestoes'
import { ControlesTabela, TabelaDetalhamento, TabelaPeriodos } from '@/componentes/Tabelas'
import { antes, ehDespesa, ehFixa, ehReceita, foraDosTotais, mesAnterior, noPeriodo, soma, somaPorPeriodo } from '@/calc/financas'
import { SEM_SEGMENTO, orcamentos, ritmoDoMes, segmentoDe } from '@/calc/orcamento'
import { patrimonio } from '@/calc/patrimonio'
import { linhasPorCategoria, nosDetalhamento, rankingCategorias } from '@/calc/series'
import { pontos, useAgrupamento } from '@/calc/pontos'
import { COR, CORES_PLANO, FIXAS_DESPESAS, FIXAS_RECEITAS, PALETA_DESPESAS, PALETA_RECEITAS, SEGMENTOS, SEGMENTO_DIVIDAS, coresPorRanking } from '@/lib/cores'
import { diasNoMes, mesDe } from '@/lib/datas'
import { comPct, dataCurta, dataLonga, diaEMes, emLista, formatarInteiro, formatarPct, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { chavesDoPeriodo, intervalo, rotuloPeriodo, subtituloGrafico } from '@/lib/periodos'
import { nome, t, tn } from '@/lib/idioma'
import { useReserva } from '@/lib/reserva'
import { SecaoMetas } from './VisaoMetas'
import { SecaoPatrimonio } from './VisaoPatrimonio'
import { SecaoSaude } from './VisaoSaude'

const R = formatarValorInteiro

function Faixa() {
  const { dados } = useDados()
  const total = dados.lancamentos.filter((l) => !l.derivado).length
  const fora = soma(dados.lancamentos.filter(foraDosTotais), (l) => Math.abs(l.valor))
  return (
    <div className="flex flex-wrap items-center gap-x-[18px] gap-y-2 rounded-[14px] border border-[#e2e8f0] bg-white px-4 py-2.5 text-[13px] text-[#4b5563]">
      <span className="inline-flex items-center gap-1.5">
        <Check size={16} strokeWidth={2.4} color="#047857" aria-hidden />
        {t('Dados atualizados até {data}', { data: dataLonga(dados.ultimaData) })}
      </span>
      <span>
        {tn(dados.arquivos.length, '{n} arquivo processado', '{n} arquivos processados')} · {tn(total, '{q} lançamento', '{q} lançamentos', { q: formatarInteiro(total) })}
      </span>
      <span className="ml-auto flex flex-wrap items-center gap-x-2.5 gap-y-2">
        {fora > 0 && <span>{t('Fora dos totais até você confirmar: {valor}', { valor: R(fora) })}</span>}
        <Revisar />
      </span>
    </div>
  )
}

function Cards({ rec, des }: { rec: Lancamento[]; des: Lancamento[] }) {
  const { dados, periodo } = useDados()
  const pat = patrimonio(dados)
  const inv = pat.investimentos
  const mesAt = periodo.fim.slice(0, 7)
  const mesAnt = mesAnterior(mesAt)
  const noMes = (ls: Lancamento[], mes: string) => soma(ls.filter((l) => l.data.startsWith(mes)))
  const todosRec = dados.lancamentos.filter(ehReceita)
  const todosDes = dados.lancamentos.filter(ehDespesa)
  const rAt = noMes(todosRec, mesAt)
  const rAnt = noMes(todosRec, mesAnt)
  const dAt = noMes(todosDes, mesAt)
  const dAnt = noMes(todosDes, mesAnt)
  const totalRec = soma(rec)
  const totalDes = soma(des)
  const fimMesAnt = antes(`${mesAt}-01`)
  const fimMesAntAnt = antes(`${mesAnt}-01`)
  const invFim = inv.saldo(periodo.fim)
  const invAnt = inv.saldo(fimMesAnt)
  const plFim = pat.pl(periodo.fim)
  const plAnt = pat.pl(fimMesAnt)
  const plAntAnt = pat.pl(fimMesAntAnt)
  const rent = inv.rentabilidade(periodo.inicio, periodo.fim)
  const acumulado = t('Acumulado de {inicio} a {fim}', { inicio: dataCurta(periodo.inicio), fim: dataCurta(periodo.fim) })
  const posicao = t('Posição em {data}', { data: dataCurta(periodo.fim) })
  // o balanço planejado só existe quando receita e gastos estão cadastrados nos mesmos meses
  const orc = orcamentos(dados)
  const [previsto, orcado] = [orc.cadastradoEntre('receita', periodo.inicio, periodo.fim), orc.cadastradoEntre('despesa', periodo.inicio, periodo.fim)]
  const planejado = previsto.valor - orcado.valor
  const temPlano = planejado > 0 && previsto.meses.size > 0 && [...previsto.meses].join() === [...orcado.meses].join()
  const nosMeses = (ls: Lancamento[]) => soma(ls.filter((l) => previsto.meses.has(mesDe(l.data))))

  return (
    <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(210px, 100%), 1fr))' }}>
      <CardKpi
        titulo={t('Receitas')}
        icone={<ArrowDown size={18} color={COR.receitaTexto} />}
        fundoIcone="#e3faf2"
        valor={R(totalRec)}
        corValor={COR.receitaTexto}
        legenda={acumulado}
        linhas={[
          { rotulo: t('Mês Atual'), detalhe: mesCurto(mesAt), valor: R(rAt) },
          { rotulo: t('Mês Anterior'), detalhe: mesCurto(mesAnt), valor: <Variacao atual={rAt} anterior={rAnt} boa="sobe" /> },
        ]}
        rodape={<RodapeOrcado tipo="receita" ls={rec} />}
      />
      <CardKpi
        titulo={t('Despesas')}
        icone={<ArrowUp size={18} color={COR.despesa} />}
        fundoIcone="#fde8ec"
        valor={R(totalDes)}
        corValor={COR.despesa}
        legenda={acumulado}
        linhas={[
          { rotulo: t('Mês Atual'), detalhe: mesCurto(mesAt), valor: R(dAt) },
          { rotulo: t('Mês Anterior'), detalhe: mesCurto(mesAnt), valor: <Variacao atual={dAt} anterior={dAnt} boa="desce" /> },
        ]}
        rodape={<RodapeOrcado tipo="despesa" ls={des} />}
      />
      <CardKpi
        titulo={t('Balanço')}
        icone={<Scale size={18} color={COR.balanco} />}
        fundoIcone="#e8effe"
        valor={R(totalRec - totalDes)}
        corValor={totalRec - totalDes < 0 ? COR.despesa : COR.balanco}
        legenda={acumulado}
        linhas={[
          { rotulo: t('Mês Atual'), detalhe: mesCurto(mesAt), valor: R(rAt - dAt) },
          { rotulo: t('Mês Anterior'), detalhe: mesCurto(mesAnt), valor: <Variacao atual={rAt - dAt} anterior={rAnt - dAnt} boa="sobe" /> },
        ]}
        rodape={
          temPlano ? (
            <BarraRodape
              fracao={(nosMeses(rec) - nosMeses(des)) / planejado}
              cor={COR.balanco}
              fundo="#e8effe"
              texto={`${[...previsto.meses][0] === mesDe(periodo.inicio) ? t('Planejado: {valor}', { valor: R(planejado) }) : t('Planejado desde {mes}: {valor}', { valor: R(planejado), mes: mesCurto([...previsto.meses][0]) })} ${comPct(nosMeses(rec) - nosMeses(des), planejado)}`}
            />
          ) : totalRec > 0 ? (
            <BarraRodape fracao={(totalRec - totalDes) / totalRec} cor={COR.balanco} fundo="#e8effe" texto={`${t('Balanço sobre a Receita')} ${comPct(totalRec - totalDes, totalRec)}`} />
          ) : undefined
        }
      />
      <CardKpi
        titulo={t('Investimentos')}
        icone={<TrendingUp size={18} color={COR.investimento} />}
        fundoIcone="#f0e9fe"
        valor={R(invFim)}
        corValor={COR.investimento}
        legenda={posicao}
        linhas={[
          { rotulo: t('Rendimento'), detalhe: mesCurto(mesAt), valor: `+${R(inv.rendimento(`${mesAt}-01`, periodo.fim))}` },
          { rotulo: t('Mês Anterior'), detalhe: mesCurto(mesAnt), valor: <Variacao atual={invFim} anterior={invAnt} boa="sobe" /> },
        ]}
        rodape={
          <span className="text-[12px] text-[#4b5563]">
            {t('Rentabilidade no Período')}{' '}
            <b className="num font-semibold" style={{ color: rent < 0 ? COR.despesa : COR.receitaTexto }}>
              {formatarPct(rent, 2, true)}
            </b>
          </span>
        }
      />
      <CardKpi
        escuro
        titulo={t('Patrimônio Líquido')}
        icone={<Landmark size={18} color="#ffffff" />}
        fundoIcone="#374151"
        valor={R(plFim)}
        corValor={plFim < 0 ? '#fb7185' : '#ffffff'}
        legenda={posicao}
        linhas={[
          { rotulo: t('Mês Atual'), detalhe: mesCurto(mesAt), valor: <Variacao atual={plFim} anterior={plAnt} boa="sobe" escuro /> },
          { rotulo: t('Mês Anterior'), detalhe: mesCurto(mesAnt), valor: <Variacao atual={plAnt} anterior={plAntAnt} boa="sobe" escuro soPct /> },
        ]}
        rodape={
          periodo.fim >= dados.ultimaData ? (
            <span className="text-[11.5px] leading-snug text-[#94a3b8]">
              {t('Investimentos {investido} + Caixa {caixa} − Dívidas {dividas} − Cartões {cartoes}', { investido: R(pat.composicao.investido), caixa: R(pat.composicao.caixa), dividas: R(pat.composicao.dividas), cartoes: R(pat.composicao.cartoes) })}
            </span>
          ) : undefined
        }
      />
    </div>
  )
}

function GraficoReceitasDespesas({ rec, des }: { rec: Lancamento[]; des: Lancamento[] }) {
  const { periodo } = useDados()
  const [agr, setAgr] = useAgrupamento()
  const dados = useMemo(() => {
    const r = somaPorPeriodo(rec, agr)
    const d = somaPorPeriodo(des, agr)
    return pontos(periodo, agr, (ch) => ({ receitas: r.get(ch) ?? 0, despesas: d.get(ch) ?? 0 }))
  }, [rec, des, agr, periodo])
  return (
    <CardPainel titulo={t('Receitas e Despesas')} subtitulo={subtituloGrafico(agr, periodo)} controles={<SeletorAgrupamento valor={agr} onChange={setAgr} />} className="flex-[1_1_460px]">
      <Legenda
        itens={[
          { nome: t('Receitas'), cor: COR.receita },
          { nome: t('Despesas'), cor: COR.despesa },
        ]}
      />
      <Grafico
        dados={dados}
        rolagemChave={agr}
        series={[
          { chave: 'receitas', nome: t('Receitas'), cor: COR.receita, corTexto: COR.receitaTexto, tipo: 'barra' },
          { chave: 'despesas', nome: t('Despesas'), cor: COR.despesa, tipo: 'barra' },
        ]}
        tooltip={(p) => (
          <TipConteudo
            titulo={p.rotulo}
            linhas={[
              { nome: t('Receitas'), cor: COR.receita, valor: R(Number(p.receitas)) },
              { nome: t('Despesas'), cor: COR.despesa, valor: R(Number(p.despesas)) },
              { nome: t('Balanço'), cor: COR.balanco, valor: R(Number(p.receitas) - Number(p.despesas)) },
            ]}
          />
        )}
      />
    </CardPainel>
  )
}

function GraficoBalanco({ rec, des }: { rec: Lancamento[]; des: Lancamento[] }) {
  const { periodo } = useDados()
  const [agr, setAgr] = useAgrupamento()
  const dados = useMemo(() => {
    const r = somaPorPeriodo(rec, agr)
    const d = somaPorPeriodo(des, agr)
    return pontos(periodo, agr, (ch) => ({ balanco: (r.get(ch) ?? 0) - (d.get(ch) ?? 0), receitas: r.get(ch) ?? 0, despesas: d.get(ch) ?? 0 }))
  }, [rec, des, agr, periodo])
  return (
    <CardPainel titulo={t('Evolução do Balanço')} subtitulo={subtituloGrafico(agr, periodo)} controles={<SeletorAgrupamento valor={agr} onChange={setAgr} />} className="flex-[1_1_460px]">
      <Legenda
        itens={[
          { nome: t('Balanço (receitas − despesas)'), cor: COR.balanco },
          { nome: t('Balanço negativo'), cor: COR.despesa },
        ]}
      />
      <Grafico
        dados={dados}
        rolagemChave={agr}
        series={[{ chave: 'balanco', nome: t('Balanço'), cor: COR.balanco, corTexto: COR.balancoTexto, tipo: 'linha', corPonto: (v) => (v < 0 ? COR.despesa : COR.balanco) }]}
        tooltip={(p) => (
          <TipConteudo
            titulo={p.rotulo}
            linhas={[
              { nome: t('Balanço'), cor: Number(p.balanco) < 0 ? COR.despesa : COR.balanco, valor: R(Number(p.balanco)) },
              { nome: t('Receitas'), cor: COR.receita, valor: R(Number(p.receitas)) },
              { nome: t('Despesas'), cor: COR.despesa, valor: R(Number(p.despesas)) },
            ]}
          />
        )}
      />
    </CardPainel>
  )
}

function TabelaBalanco({ rec, des, coresRec, coresDes }: { rec: Lancamento[]; des: Lancamento[]; coresRec: Map<string, string>; coresDes: Map<string, string> }) {
  const { periodo } = useDados()
  const [agr, setAgr] = useAgrupamento()
  const [variacao, setVariacao] = useState(true)
  const [expandido, setExpandido] = useState(false)
  const chaves = useMemo(() => chavesDoPeriodo(periodo, agr), [periodo, agr])
  const { grupos, totalizador } = useMemo(() => {
    const filhosR = linhasPorCategoria(rec, chaves, agr, coresRec, 'sobe', 'r').map((l) => ({ ...l, filhos: undefined }))
    const filhosD = linhasPorCategoria(des, chaves, agr, coresDes, 'desce', 'd').map((l) => ({ ...l, filhos: undefined }))
    const somaCol = (ls: { valores: number[] }[]) => chaves.map((_, i) => ls.reduce((s, l) => s + l.valores[i], 0))
    const vr = somaCol(filhosR)
    const vd = somaCol(filhosD)
    const tot = (v: number[]) => v.reduce((a, b) => a + b, 0)
    const vb = vr.map((v, i) => v - vd[i])
    return {
      grupos: [
        { id: 'rec', nome: t('Receitas'), cor: COR.receita, valores: vr, total: tot(vr), boa: 'sobe' as const, filhos: filhosR },
        { id: 'des', nome: t('Despesas'), cor: COR.despesa, valores: vd, total: tot(vd), boa: 'desce' as const, filhos: filhosD },
      ],
      totalizador: { id: 'bal', nome: t('Balanço'), valores: vb, total: tot(vb), boa: 'sobe' as const },
    }
  }, [rec, des, chaves, agr, coresRec, coresDes])
  return (
    <CardPainel
      titulo={t('Receitas, Despesas e Balanço por Período')}
      subtitulo={subtituloGrafico(agr, periodo)}
      controles={
        <>
          <ControlesTabela variacao={variacao} setVariacao={setVariacao} expandido={expandido} setExpandido={setExpandido} />
          <SeletorAgrupamento valor={agr} onChange={setAgr} />
        </>
      }
    >
      <TabelaPeriodos
        key={String(expandido)}
        colunas={chaves.map((c) => rotuloPeriodo(c, agr))}
        grupos={grupos}
        totalizador={totalizador}
        rotuloPrimeira={t('Receitas e Despesas')}
        variacao={variacao}
        expandidoTodos={expandido}
      />
    </CardPainel>
  )
}

export function Detalhamento({ tipo, ls, cores }: { tipo: 'receita' | 'despesa'; ls: Lancamento[]; cores: Map<string, string> }) {
  const { periodo } = useDados()
  const [agr, setAgr] = useAgrupamento()
  const [variacao, setVariacao] = useState(true)
  const rec = tipo === 'receita'
  const nos = useMemo(() => nosDetalhamento(ls, chavesDoPeriodo(periodo, agr), agr, cores), [ls, periodo, agr, cores])
  const fatias = rankingCategorias(ls).map(([nome, valor]) => ({ nome, valor }))
  return (
    <div className="flex flex-wrap gap-4">
      <CardPainel titulo={t(rec ? 'Receitas por Categoria' : 'Despesas por Categoria')} subtitulo={intervalo(periodo.inicio, periodo.fim)} className="flex-[1_1_470px]">
        <Rosca fatias={fatias} paleta={rec ? PALETA_RECEITAS : PALETA_DESPESAS} />
      </CardPainel>
      <CardPainel
        titulo={t(rec ? 'Detalhamento das Receitas' : 'Detalhamento das Despesas')}
        subtitulo={subtituloGrafico(agr, periodo)}
        controles={
          <>
            <ControlesTabela variacao={variacao} setVariacao={setVariacao} />
            <SeletorAgrupamento valor={agr} onChange={setAgr} />
          </>
        }
        className="flex-[1_1_470px]"
      >
        <TabelaDetalhamento nos={nos} rotuloPrimeira={t('Categoria')} boa={rec ? 'sobe' : 'desce'} variacao={variacao} />
      </CardPainel>
    </div>
  )
}

export function FixasVariaveis({ tipo, ls }: { tipo: 'receita' | 'despesa'; ls: Lancamento[] }) {
  const { periodo } = useDados()
  const fixas = soma(ls.filter(ehFixa))
  const variaveis = soma(ls) - fixas
  const rec = tipo === 'receita'
  return (
    <CardPainel titulo={t(rec ? 'Receitas Fixas e Variáveis' : 'Despesas Fixas e Variáveis')} subtitulo={intervalo(periodo.inicio, periodo.fim)} className="flex-[1_1_330px]">
      <Rosca
        fatias={[
          { nome: t('Fixas'), valor: fixas },
          { nome: t('Variáveis'), valor: variaveis },
        ]}
        paleta={rec ? FIXAS_RECEITAS : FIXAS_DESPESAS}
        ordenar={false}
      />
    </CardPainel>
  )
}

const SEM_DIVIDAS = SEGMENTOS.map(([x]) => x).filter((x) => x !== SEGMENTO_DIVIDAS)

/** O que o orçamento do mês ainda permite gastar, por segmento. */
function QuantoPossoGastar({ hoje }: { hoje: string }) {
  const { dados } = useDados()
  const mes = mesDe(hoje)
  const plano = orcamentos(dados).doMes(mes)
  const verOrcamento = (
    <Link to="/orcamento" className="text-[13px] font-semibold whitespace-nowrap text-[#1d4ed8]">
      {t('Ver Orçamento')}
    </Link>
  )
  if (!plano)
    return (
      <CardPainel titulo={t('Quanto Ainda Posso Gastar')} subtitulo={t('Orçamento de {mes} por Segmento', { mes: mesCurto(mes) })} controles={verOrcamento} className="flex-[1_1_330px]">
        <Vazio>{t('Sem orçamento cadastrado. Cadastre o valor mensal por categoria para ver quanto ainda cabe no mês.')}</Vazio>
      </CardPainel>
    )
  const gastos = dados.lancamentos.filter((l) => ehDespesa(l) && mesDe(l.data) === mes && l.data <= hoje)
  const usado = (s: string) => soma(gastos.filter((l) => segmentoDe(l) === s))
  const planejado = (s: string) => plano.itens.filter((i) => i.segmento === s).reduce((v, i) => v + i.valor, 0)
  const semSegmento = usado(SEM_SEGMENTO)
  const resta = SEM_DIVIDAS.reduce((v, s) => v + planejado(s) - usado(s), 0) - semSegmento
  const dias = diasNoMes(mes) - Number(hoje.slice(8, 10))
  const [ritmo, dividas, pago] = [ritmoDoMes(hoje), planejado(SEGMENTO_DIVIDAS), usado(SEGMENTO_DIVIDAS)]
  return (
    <CardPainel titulo={t('Quanto Ainda Posso Gastar')} subtitulo={t('Orçamento de {mes} por Segmento · Até {dia}', { mes: mesCurto(mes), dia: diaEMes(hoje) })} controles={verOrcamento} className="flex-[1_1_330px]">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="num text-[26px] leading-[1.1] font-semibold tracking-tight" style={{ color: resta < 0 ? COR.despesa : COR.receitaTexto }}>
          {R(resta)}
        </span>
        <span className="text-[12.5px] text-[#4b5563]">{resta < 0 ? t('Acima do orçado para o mês') : dias ? tn(dias, '{valor} por dia · {n} dia', '{valor} por dia · {n} dias', { valor: R(resta / dias) }) : t('Mês fechado')}</span>
      </div>
      <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
        {SEM_DIVIDAS.filter((s) => planejado(s) || usado(s)).map((s) => {
          const [p, u] = [planejado(s), usado(s)]
          const nomes = plano.itens.filter((i) => i.segmento === s).map((i) => i.categoria)
          return (
            <li key={s} className="flex flex-col gap-1.5 text-[12.5px] text-[#4b5563]">
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-[13px] font-semibold text-[#1f2937]">{nome(s)}</span>
                <b className="num font-semibold" style={{ color: u > p ? COR.despesa : '#1f2937' }}>
                  {u > p ? t('{valor} acima', { valor: R(u - p) }) : t('{valor} restam', { valor: R(p - u) })}
                </b>
              </span>
              <BarraUso fracao={p ? u / p : 1} marca={ritmo} cor={CORES_PLANO[s]} />
              <span className="flex flex-wrap justify-between gap-x-3">
                <span className="num">
                  {t('Usado: {a} de {b}', { a: R(u), b: R(p) })} {comPct(u, p)}
                </span>
                {nomes.length > 0 && <span className="max-w-full truncate">{emLista(nomes.slice(0, 3))}</span>}
              </span>
            </li>
          )
        })}
      </ul>
      <div className="mt-auto flex flex-col gap-1 border-t border-[#e2e8f0] pt-2.5 text-[12.5px] text-[#4b5563]">
        {dividas > 0 && <span className="num">{t('Dívidas e parcelas: {a} pagos de {b}', { a: R(pago), b: R(dividas) })} {comPct(pago, dividas)}</span>}
        {semSegmento >= 0.5 && <span className="num">{t('Sem classificação: {valor}, já descontados', { valor: R(semSegmento) })}</span>}
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block h-3 w-[2px] rounded bg-[#1f2937]" />
          {t('Ritmo do mês')} ({formatarPct(ritmo)})
        </span>
      </div>
    </CardPainel>
  )
}

export default function VisaoGeral() {
  const { dados, periodo } = useDados()
  const hoje = periodo.fim < dados.ultimaData ? periodo.fim : dados.ultimaData
  const { r, cfg, setCfg } = useReserva(dados, hoje)
  const rec = useMemo(() => dados.lancamentos.filter((l) => ehReceita(l) && noPeriodo(l.data, periodo)), [dados, periodo])
  const des = useMemo(() => dados.lancamentos.filter((l) => ehDespesa(l) && noPeriodo(l.data, periodo)), [dados, periodo])
  const coresRec = useMemo(() => coresPorRanking(rankingCategorias(rec).map(([n]) => n), PALETA_RECEITAS), [rec])
  const coresDes = useMemo(() => coresPorRanking(rankingCategorias(des).map(([n]) => n), PALETA_DESPESAS), [des])

  return (
    <>
      <Faixa />
      <Cabecalho titulo={t('Visão Geral')} subtitulo={t('Resumo das receitas, despesas e balanço do período, com a evolução dos investimentos e do patrimônio líquido.')}>
        <FiltroPeriodo />
      </Cabecalho>
      <Cards rec={rec} des={des} />

      <Secao titulo={t('Análise do Balanço')} />
      <div className="flex flex-wrap gap-4">
        <GraficoReceitasDespesas rec={rec} des={des} />
        <GraficoBalanco rec={rec} des={des} />
      </div>
      <TabelaBalanco rec={rec} des={des} coresRec={coresRec} coresDes={coresDes} />
      <Detalhamento tipo="receita" ls={rec} cores={coresRec} />
      <Detalhamento tipo="despesa" ls={des} cores={coresDes} />
      <div className="flex flex-wrap gap-4">
        <FixasVariaveis tipo="receita" ls={rec} />
        <FixasVariaveis tipo="despesa" ls={des} />
        <QuantoPossoGastar hoje={hoje} />
      </div>

      <Secao titulo={t('Patrimônio Líquido e Investimentos')} />
      <SecaoPatrimonio hoje={hoje} />

      <Secao titulo={t('Reserva de Emergência')} />
      <div className="flex flex-wrap gap-4">
        <CardProtecao r={r} cfg={cfg} setCfg={setCfg} />
        <GraficoReserva r={r} hoje={hoje} className="flex-[2_1_560px]" />
      </div>

      <Secao titulo={t('Saúde Financeira')} />
      <SecaoSaude r={r} hoje={hoje} />

      <Secao titulo={t('Metas e Sonhos')} />
      <SecaoMetas hoje={hoje} />

      <Secao titulo={t('Sugestões da IA')} />
      <Sugestoes />
    </>
  )
}
