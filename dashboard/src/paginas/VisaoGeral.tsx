import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { AlertTriangle, ArrowDown, ArrowUp, Check, Landmark, Scale, TrendingUp } from 'lucide-react'
import { useDados } from '@/dados/contexto'
import type { Lancamento } from '@/dados/carregar'
import { BarraRodape, Cabecalho, CardKpi, CardPainel, Legenda, Secao, SeletorAgrupamento, Variacao, Vazio } from '@/componentes/base'
import { FiltroPeriodo } from '@/componentes/FiltroPeriodo'
import { Grafico, TipConteudo } from '@/componentes/Grafico'
import { Sugestoes } from '@/componentes/Sugestoes'
import { Rosca } from '@/componentes/Rosca'
import { ControlesTabela, TabelaDetalhamento, TabelaPeriodos } from '@/componentes/Tabelas'
import { antes, ehDespesa, ehFixa, ehReceita, mesAnterior, noPeriodo, patrimonio, soma, somaPorPeriodo } from '@/calc/financas'
import { linhasPorCategoria, nosDetalhamento, rankingCategorias } from '@/calc/series'
import { pontos, useAgrupamento } from '@/calc/pontos'
import { COR, FIXAS_DESPESAS, FIXAS_RECEITAS, PALETA_DESPESAS, PALETA_INVESTIMENTOS, PALETA_RECEITAS, coresPorRanking } from '@/lib/cores'
import { dataCurta, dataLonga, formatarInteiro, formatarPct, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { chavesDoPeriodo, intervalo, rotuloPeriodo, subtituloGrafico } from '@/lib/periodos'
import { nome, t, tn } from '@/lib/idioma'

const R = formatarValorInteiro

function Faixa() {
  const { dados } = useDados()
  const pendentes = dados.lancamentos.filter((l) => l.status === 'para_classificar').length
  const total = dados.lancamentos.filter((l) => !l.derivado).length
  return (
    <div className="flex flex-wrap items-center gap-x-[18px] gap-y-2 rounded-[14px] border border-[#e2e8f0] bg-white px-4 py-2.5 text-[13px] text-[#4b5563]">
      <span className="inline-flex items-center gap-1.5">
        <Check size={16} strokeWidth={2.4} color="#047857" aria-hidden />
        {t('Dados atualizados até {data}', { data: dataLonga(dados.ultimaData) })}
      </span>
      <span>
        {tn(dados.arquivos.length, '{n} arquivo processado', '{n} arquivos processados')} · {tn(total, '{q} lançamento', '{q} lançamentos', { q: formatarInteiro(total) })}
      </span>
      <span className="ml-auto">
        {pendentes ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#fef3cd] px-2.5 py-[3px] text-[12px] font-semibold text-[#1f2937]">
            <AlertTriangle size={14} aria-hidden />
            {tn(pendentes, '{n} Item para Confirmar', '{n} Itens para Confirmar')}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#e3faf2] px-2.5 py-[3px] text-[12px] font-semibold text-[#047857]">
            <Check size={14} strokeWidth={2.6} aria-hidden />
            {t('Tudo Confirmado')}
          </span>
        )}
      </span>
    </div>
  )
}

function SemCadastro({ texto }: { texto: string }) {
  return <span className="text-[12px] text-[#64748b]">{texto}</span>
}

function Cards({ rec, des }: { rec: Lancamento[]; des: Lancamento[] }) {
  const { dados, periodo } = useDados()
  const pat = useMemo(() => patrimonio(dados), [dados])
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
  const invFim = pat.investido(periodo.fim)
  const invAnt = pat.investido(fimMesAnt)
  const plFim = pat.pl(periodo.fim)
  const plAnt = pat.pl(fimMesAnt)
  const plAntAnt = pat.pl(fimMesAntAnt)
  const rent = pat.rentabilidade(periodo.inicio, periodo.fim)
  const acumulado = t('Acumulado de {inicio} a {fim}', { inicio: dataCurta(periodo.inicio), fim: dataCurta(periodo.fim) })
  const posicao = t('Posição em {data}', { data: dataCurta(periodo.fim) })
  const temOrcamento = dados.orcamento.some((o) => Number(o.valor_mensal) > 0)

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
        rodape={<SemCadastro texto={t('Previsto: sem receita prevista cadastrada.')} />}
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
        rodape={temOrcamento ? undefined : <SemCadastro texto={t('Orçamento: sem orçamento cadastrado.')} />}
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
          totalRec > 0 ? (
            <BarraRodape
              fracao={Math.max(0, (totalRec - totalDes) / totalRec)}
              cor={COR.balanco}
              fundo="#e8effe"
              texto={
                <>
                  {t('Balanço sobre a Receita')} <b className="font-semibold text-[#1f2937]">({formatarPct((totalRec - totalDes) / totalRec)})</b>
                </>
              }
            />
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
          { rotulo: t('Rendimento'), detalhe: mesCurto(mesAt), valor: `+${R(pat.rendimento(`${mesAt}-01`, periodo.fim))}` },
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
          <span className="text-[11.5px] leading-snug text-[#94a3b8]">
            {t('Caixa {caixa} + Investimentos {investido} − Dívidas {dividas}', { caixa: R(pat.caixa(periodo.fim)), investido: R(invFim), dividas: R(pat.dividas) })}
          </span>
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

function QuantoPossoGastar() {
  const { dados } = useDados()
  const tem = dados.orcamento.some((o) => Number(o.valor_mensal) > 0)
  return (
    <CardPainel
      titulo={t('Quanto Ainda Posso Gastar')}
      subtitulo={t('Orçamento de {mes} por Segmento', { mes: mesCurto(dados.ultimaData.slice(0, 7)) })}
      controles={
        <Link to="/orcamento" className="text-[13px] font-semibold whitespace-nowrap text-[#1d4ed8]">
          {t('Ver Orçamento')}
        </Link>
      }
      className="flex-[1_1_330px]"
    >
      {tem ? <Vazio>{t('Orçamento cadastrado: o cálculo por segmento entra com a página Orçamento.')}</Vazio> : <Vazio>{t('Sem orçamento cadastrado. Cadastre o valor mensal por categoria para ver quanto ainda cabe no mês.')}</Vazio>}
    </CardPainel>
  )
}

function SecaoPatrimonio() {
  const { dados, periodo } = useDados()
  const pat = useMemo(() => patrimonio(dados), [dados])
  const [agrInv, setAgrInv] = useAgrupamento()
  const [agrRent, setAgrRent] = useAgrupamento()
  const [agrApo, setAgrApo] = useAgrupamento()
  const [agrPl, setAgrPl] = useAgrupamento()
  const [agrCresc, setAgrCresc] = useAgrupamento()

  const evolucao = useMemo(
    () => pontos(periodo, agrInv, (_, ini, fim) => ({ saldo: pat.investido(fim), aportes: pat.aportes(ini, fim), resgates: pat.resgates(ini, fim), rendimento: pat.rendimento(ini, fim) })),
    [periodo, agrInv, pat],
  )
  const rent = useMemo(
    () => pontos(periodo, agrRent, (_, ini, fim) => ({ carteira: pat.rentabilidade(periodo.inicio, fim), referencia: pat.referenciaAcumulada(periodo.inicio, fim), noPeriodo: pat.rentabilidade(ini, fim) })),
    [periodo, agrRent, pat],
  )
  const aportes = useMemo(() => pontos(periodo, agrApo, (_, ini, fim) => ({ aportes: pat.aportes(ini, fim), resgates: pat.resgates(ini, fim) })), [periodo, agrApo, pat])
  const pl = useMemo(() => pontos(periodo, agrPl, (_, __, fim) => ({ pl: pat.pl(fim) })), [periodo, agrPl, pat])
  const cresc = useMemo(() => {
    const base = pontos(periodo, agrCresc, (_, __, fim) => ({ pl: pat.pl(fim) }))
    return base.map((p, i) => {
      const anterior = i > 0 ? Number(base[i - 1].pl) : pat.pl(antes(periodo.inicio))
      const v = Number(p.pl)
      return { ...p, anterior, variacao: anterior !== 0 ? (v - anterior) / Math.abs(anterior) : 0 }
    })
  }, [periodo, agrCresc, pat])

  const classes = new Map<string, number>()
  for (const a of dados.ativos) {
    const ultimo = dados.carteira.filter((x) => x.ativo === a.id && x.data <= periodo.fim).at(-1)
    if (ultimo && ultimo.saldo > 0) classes.set(a.classe, (classes.get(a.classe) ?? 0) + ultimo.saldo)
  }
  const porClasse = [...classes.entries()].sort((a, b) => b[1] - a[1]) // a cor segue a ordem do gráfico
  const referencia = dados.referencia.nome // vazio: sem taxa para comparar

  return (
    <>
      <div className="flex flex-wrap gap-4">
        <CardPainel titulo={t('Evolução dos Investimentos')} subtitulo={subtituloGrafico(agrInv, periodo)} controles={<SeletorAgrupamento valor={agrInv} onChange={setAgrInv} />} className="flex-[1_1_460px]">
          <Grafico
            dados={evolucao}
            rolagemChave={agrInv}
            series={[{ chave: 'saldo', nome: t('Saldo'), cor: COR.investimento, corTexto: COR.investimentoTexto, tipo: 'area' }]}
            tooltip={(p) => (
              <TipConteudo
                titulo={p.rotulo}
                linhas={[
                  { nome: t('Saldo'), cor: COR.investimento, valor: R(Number(p.saldo)) },
                  { nome: t('Aportes'), cor: COR.aporte, valor: R(Number(p.aportes)) },
                  { nome: t('Resgates'), cor: COR.resgate, valor: R(Number(p.resgates)) },
                  { nome: t('Rendimento'), valor: formatarValorInteiro(Number(p.rendimento)) },
                ]}
              />
            )}
          />
        </CardPainel>
        <CardPainel titulo={t('Rentabilidade Acumulada (%)')} subtitulo={subtituloGrafico(agrRent, periodo)} controles={<SeletorAgrupamento valor={agrRent} onChange={setAgrRent} />} className="flex-[1_1_460px]">
          <Grafico
            dados={rent}
            formato="pct"
            rolagemChave={agrRent}
            series={[
              { chave: 'carteira', nome: t('Carteira'), cor: COR.investimento, corTexto: COR.investimentoTexto, tipo: 'linha' },
              ...(referencia ? [{ chave: 'referencia', nome: referencia, cor: COR.referencia, tipo: 'linha' as const, tracejada: true, rotulos: false }] : []),
            ]}
            tooltip={(p) => (
              <TipConteudo
                titulo={p.rotulo}
                linhas={[
                  { nome: t('Carteira Acumulada'), cor: COR.investimento, valor: formatarPct(Number(p.carteira), 2) },
                  ...(referencia ? [{ nome: t('{nome} Acumulado', { nome: referencia }), cor: COR.referencia, tracejado: true, valor: formatarPct(Number(p.referencia), 2) }] : []),
                  { nome: t('Carteira no Período'), valor: formatarPct(Number(p.noPeriodo), 2) },
                ]}
              />
            )}
          />
        </CardPainel>
      </div>
      <div className="flex flex-wrap gap-4">
        <CardPainel titulo={t('Aportes e Resgates')} subtitulo={subtituloGrafico(agrApo, periodo)} controles={<SeletorAgrupamento valor={agrApo} onChange={setAgrApo} />} className="flex-[2_1_560px]">
          <Legenda
            itens={[
              { nome: t('Aportes'), cor: COR.aporte },
              { nome: t('Resgates'), cor: COR.resgate },
            ]}
          />
          <Grafico
            dados={aportes}
            rolagemChave={agrApo}
            series={[
              { chave: 'aportes', nome: t('Aportes'), cor: COR.aporte, tipo: 'barra' },
              { chave: 'resgates', nome: t('Resgates'), cor: COR.resgate, corTexto: COR.investimento, tipo: 'barra' },
            ]}
            tooltip={(p) => (
              <TipConteudo
                titulo={p.rotulo}
                linhas={[
                  { nome: t('Aportes'), cor: COR.aporte, valor: R(Number(p.aportes)) },
                  { nome: t('Resgates'), cor: COR.resgate, valor: R(Number(p.resgates)) },
                ]}
              />
            )}
          />
        </CardPainel>
        <CardPainel titulo={t('Investimentos por Categoria')} subtitulo={t('Posição em {data}', { data: dataLonga(periodo.fim) })} className="flex-[1_1_330px]">
          {porClasse.length ? <Rosca fatias={porClasse.map(([c, valor]) => ({ nome: nome(c), valor }))} paleta={porClasse.map(([c]) => PALETA_INVESTIMENTOS[c] ?? '#c4b5fd')} /> : <Vazio>{t('Sem saldo investido em {data}.', { data: dataLonga(periodo.fim) })}</Vazio>}
        </CardPainel>
      </div>
      <div className="flex flex-wrap gap-4">
        <CardPainel titulo={t('Valor do Patrimônio Líquido')} subtitulo={subtituloGrafico(agrPl, periodo)} controles={<SeletorAgrupamento valor={agrPl} onChange={setAgrPl} />} className="flex-[1_1_460px]">
          <Grafico
            dados={pl}
            rolagemChave={agrPl}
            series={[{ chave: 'pl', nome: t('Patrimônio Líquido'), cor: COR.pl, tipo: 'area', corPonto: (v) => (v < 0 ? COR.despesa : COR.pl) }]}
            tooltip={(p) => <TipConteudo titulo={p.rotulo} linhas={[{ nome: t('Patrimônio Líquido'), cor: COR.pl, valor: R(Number(p.pl)) }]} />}
          />
        </CardPainel>
        <CardPainel titulo={t('Crescimento do Patrimônio Líquido')} subtitulo={subtituloGrafico(agrCresc, periodo)} controles={<SeletorAgrupamento valor={agrCresc} onChange={setAgrCresc} />} className="flex-[1_1_460px]">
          <Grafico
            dados={cresc}
            formato="pct"
            rolagemChave={agrCresc}
            series={[{ chave: 'variacao', nome: t('Variação (%)'), cor: COR.pl, tipo: 'linha', corPonto: (v) => (v < 0 ? COR.despesa : COR.receitaTexto) }]}
            tooltip={(p) => (
              <TipConteudo
                titulo={p.rotulo}
                linhas={[
                  { nome: t('Variação (%)'), valor: formatarPct(Number(p.variacao), 1, true) },
                  { nome: t('Patrimônio Líquido'), valor: R(Number(p.pl)) },
                  { nome: t('Período Anterior'), valor: R(Number(p.anterior)) },
                ]}
              />
            )}
          />
        </CardPainel>
      </div>
    </>
  )
}

export default function VisaoGeral() {
  const { dados, periodo } = useDados()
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
        <QuantoPossoGastar />
      </div>

      <Secao titulo={t('Patrimônio Líquido e Investimentos')} />
      <SecaoPatrimonio />

      <Secao titulo={t('Sugestões da IA')} />
      <Sugestoes />
    </>
  )
}
