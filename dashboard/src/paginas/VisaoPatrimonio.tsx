import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useDados } from '@/dados/contexto'
import { CardPainel, SeletorAgrupamento, Vazio } from '@/componentes/base'
import { CardGrafico } from '@/componentes/Blocos'
import { TipConteudo, type Ponto } from '@/componentes/Grafico'
import { ControlesTabela, TabelaIndicadores, type LinhaIndicador } from '@/componentes/Tabelas'
import { carteira, type Serie } from '@/calc/carteira'
import { antes } from '@/calc/financas'
import { patrimonio } from '@/calc/patrimonio'
import { periodosDe, pontos, useAgrupamento } from '@/calc/pontos'
import { porClasse, posicoes } from '@/calc/posicoes'
import { COR, corDaClasse } from '@/lib/cores'
import { formatarDecimal, formatarPct, formatarValorInteiro } from '@/lib/formato'
import { nome, t } from '@/lib/idioma'
import { rotuloPeriodo, subtituloGrafico, type Agrupamento } from '@/lib/periodos'
import { AlocacaoPorClasse, RentabilidadeAcumulada } from './InvestimentosGraficos'

const R = formatarValorInteiro

function EvolucaoDosInvestimentos() {
  const { dados, periodo } = useDados()
  const s = carteira(dados).total
  const montar = useCallback((agr: Agrupamento) => pontos(periodo, agr, (_, ini, fim) => ({ saldo: s.saldo(fim), aportes: s.aportes(ini, fim), resgates: s.resgates(ini, fim), rendimento: s.rendimento(ini, fim) })), [periodo, s])
  return (
    <CardGrafico
      titulo={t('Evolução dos Investimentos')}
      montar={montar}
      series={[{ chave: 'saldo', nome: t('Saldo'), cor: COR.investimento, corTexto: COR.investimentoTexto, tipo: 'area' }]}
      tooltip={(p) => (
        <TipConteudo
          titulo={p.rotulo}
          linhas={[
            { nome: t('Saldo'), cor: COR.investimento, valor: R(Number(p.saldo)) },
            { nome: t('Aportes'), cor: COR.aporte, valor: R(Number(p.aportes)) },
            { nome: t('Resgates'), cor: COR.resgate, valor: R(Number(p.resgates)) },
            { nome: t('Rendimento'), valor: R(Number(p.rendimento)) },
          ]}
        />
      )}
    />
  )
}

function AportesEResgates() {
  const { dados, periodo } = useDados()
  const s = carteira(dados).total
  const montar = useCallback((agr: Agrupamento) => pontos(periodo, agr, (_, ini, fim) => ({ aportes: s.aportes(ini, fim), resgates: s.resgates(ini, fim) })), [periodo, s])
  const series = [
    { chave: 'aportes', nome: t('Aportes'), cor: COR.aporte, tipo: 'barra' as const },
    { chave: 'resgates', nome: t('Resgates'), cor: COR.resgate, corTexto: COR.investimento, tipo: 'barra' as const },
  ]
  return (
    <CardGrafico
      titulo={t('Aportes e Resgates')}
      className="flex-[2_1_560px]"
      legenda={series}
      montar={montar}
      series={series}
      tooltip={(p) => <TipConteudo titulo={p.rotulo} linhas={series.map((x) => ({ nome: x.nome, cor: x.cor, valor: R(Number(p[x.chave])) }))} />}
    />
  )
}

/** Valor com a variação embaixo: verde se subiu, vermelho se caiu. */
function ComVariacao({ texto, variacao }: { texto: string; variacao: string | null | undefined }) {
  return (
    <>
      {texto}
      {variacao !== undefined && <div className={`dlt ${variacao === null ? 'neu' : variacao.startsWith('+') ? 'good' : 'bad'}`}>{variacao ?? '—'}</div>}
    </>
  )
}

function InvestimentosPorPeriodo() {
  const { dados, periodo } = useDados()
  const [agr, setAgr] = useAgrupamento()
  const [variacao, setVariacao] = useState(true)
  const [expandido, setExpandido] = useState(false)
  const { colunas, linhas, total } = useMemo(() => {
    const periodos = periodosDe(periodo, agr)
    const linha = (id: string, rotulo: string, s: Serie, cor?: string, filhos?: LinhaIndicador[]): LinhaIndicador => ({
      id, nome: rotulo, cor, filhos, total: null,
      celulas: periodos.flatMap((p, k): ReactNode[] => {
        const tinha = (q: { ini: string; fim: string } | undefined) => !!q && !!s.primeiro && s.primeiro <= q.fim && (s.saldo(q.fim) > 0.5 || s.saldo(antes(q.ini)) > 0.5)
        const anterior = periodos[k - 1]
        if (!tinha(p)) return ['–', '–']
        const [saldo, rent] = [s.saldo(p.fim), s.rentabilidade(p.ini, p.fim)]
        const compara = variacao && tinha(anterior)
        const pct = compara && s.saldo(anterior.fim) > 0.5 ? saldo / s.saldo(anterior.fim) - 1 : 0
        const pontosPct = compara ? (rent - s.rentabilidade(anterior.ini, anterior.fim)) * 100 : 0
        return [
          <ComVariacao key="s" texto={saldo > 0.5 ? R(saldo) : '–'} variacao={!compara ? undefined : Math.abs(pct) < 0.0005 ? null : formatarPct(pct, 1, true)} />,
          <ComVariacao key="r" texto={formatarPct(rent, 2)} variacao={!compara ? undefined : Math.abs(pontosPct) < 0.05 ? null : t('{n} p.p.', { n: `${pontosPct > 0 ? '+' : '−'}${formatarDecimal(Math.abs(pontosPct))}` })} />,
        ]
      }),
    })
    return {
      colunas: periodos.map((p) => rotuloPeriodo(p.chave, agr)),
      linhas: porClasse(dados)
        .filter((c) => c.serie.primeiro <= periodo.fim)
        .map((c) => linha(c.classe, nome(c.classe), c.serie, corDaClasse(c.cor), c.ativos.filter((a) => carteira(dados).ativo(a.id).primeiro).map((a) => linha(a.id, a.nome, carteira(dados).ativo(a.id))))),
      total: linha('total', t('Total Investido'), carteira(dados).total),
    }
  }, [dados, periodo, agr, variacao])
  return (
    <CardPainel
      titulo={t('Investimentos por Período')}
      subtitulo={`${subtituloGrafico(agr, periodo)} · ${t('Saldo e Rentabilidade (%)')}`}
      controles={
        <>
          <ControlesTabela variacao={variacao} setVariacao={setVariacao} expandido={expandido} setExpandido={setExpandido} rotulo={t('Classes')} />
          <SeletorAgrupamento valor={agr} onChange={setAgr} />
        </>
      }
    >
      {linhas.length ? (
        <TabelaIndicadores key={String(expandido)} colunas={colunas} linhas={linhas} totalizador={total} rotuloPrimeira={t('Classe · Investimento')} expandido={expandido} subcolunas={[t('Saldo'), t('Rent.')]} alturaMax={560} />
      ) : (
        <Vazio>{t('Sem histórico de investimentos.')}</Vazio>
      )}
    </CardPainel>
  )
}

const [GANHOS, GASTOS] = [t('Ganhos (Receitas + Rendimentos)'), t('Gastos (Despesas)')]

/** Do patrimônio no começo ao do fim: em cada período, o que entrou, o que saiu e quanto ficou. */
function Cascata() {
  const { dados, periodo } = useDados()
  const pat = patrimonio(dados)
  const hoje = dados.ultimaData
  const montar = useCallback(
    (agr: Agrupamento): Ponto[] => {
      const inicial = pat.pl(antes(periodo.inicio))
      let pl = inicial
      return [
        { chave: 'inicio', rotulo: t('Início'), pl: inicial, pl_de: 0, pl_ate: inicial },
        ...pontos({ ...periodo, fim: periodo.fim < hoje ? periodo.fim : hoje }, agr, (_, ini, fim) => {
          const e = pat.entre(ini, fim)
          const [ganhos, gastos, de] = [e.receitas + e.rendimento, e.despesas - e.abatido, pl]
          pl = de + ganhos - gastos
          return { ...e, ganhos, ganhos_de: de, ganhos_ate: de + ganhos, gastos, gastos_de: de + ganhos, gastos_ate: pl, pl, pl_de: 0, pl_ate: pl }
        }),
      ]
    },
    [pat, periodo, hoje],
  )
  return (
    <CardGrafico
      titulo={t('Evolução do Patrimônio Líquido')}
      className="flex-[1_1_100%]"
      legenda={[
        { nome: GANHOS, cor: COR.receita },
        { nome: GASTOS, cor: COR.despesa },
        { nome: t('Patrimônio Líquido'), cor: COR.pl },
      ]}
      montar={montar}
      series={[
        { chave: 'ganhos', nome: GANHOS, cor: COR.receita, corTexto: COR.receitaTexto, tipo: 'faixa', ligar: 'proxima' },
        { chave: 'gastos', nome: GASTOS, cor: COR.despesa, tipo: 'faixa', ligar: 'proxima', rotuloAbaixo: () => true },
        { chave: 'pl', nome: t('Patrimônio Líquido'), cor: COR.pl, tipo: 'faixa', ligar: 'proximoPeriodo' },
      ]}
      altura={320}
      tooltip={(p) => (
        <TipConteudo
          titulo={p.rotulo}
          linhas={
            p.chave === 'inicio'
              ? [{ nome: t('Patrimônio Líquido'), cor: COR.pl, valor: R(Number(p.pl)) }]
              : [
                  { nome: t('Receitas'), cor: COR.receita, valor: R(Number(p.receitas)) },
                  { nome: t('Rendimentos'), cor: COR.receita, valor: R(Number(p.rendimento)) },
                  { nome: t('Despesas'), cor: COR.despesa, valor: R(Number(p.despesas)) },
                  ...(Number(p.abatido) > 0.5 ? [{ nome: t('Dívida abatida'), cor: COR.despesa, valor: R(-Number(p.abatido)) }] : []),
                  { nome: t('Patrimônio Líquido'), cor: COR.pl, valor: R(Number(p.pl)) },
                ]
          }
        />
      )}
      extra={dados.dividas.length ? <span className="text-[12px] leading-normal text-[#64748b]">{t('A parte da parcela que abate a dívida não entra nos gastos: sai do caixa, mas diminui o que se deve.')}</span> : undefined}
    />
  )
}

function ValorDoPatrimonio() {
  const { dados, periodo } = useDados()
  const pat = patrimonio(dados)
  const montar = useCallback((agr: Agrupamento) => pontos(periodo, agr, (_, __, fim) => ({ pl: pat.pl(fim) })), [periodo, pat])
  return (
    <CardGrafico
      titulo={t('Valor do Patrimônio Líquido')}
      montar={montar}
      series={[{ chave: 'pl', nome: t('Patrimônio Líquido'), cor: COR.pl, tipo: 'area', corPonto: (v) => (v < 0 ? COR.despesa : COR.pl) }]}
      tooltip={(p) => <TipConteudo titulo={p.rotulo} linhas={[{ nome: t('Patrimônio Líquido'), cor: COR.pl, valor: R(Number(p.pl)) }]} />}
    />
  )
}

function CrescimentoDoPatrimonio() {
  const { dados, periodo } = useDados()
  const pat = patrimonio(dados)
  const montar = useCallback(
    (agr: Agrupamento) =>
      pontos(periodo, agr, (_, ini, fim) => {
        const [pl, anterior] = [pat.pl(fim), pat.pl(antes(ini))]
        return { pl, anterior, variacao: anterior !== 0 ? (pl - anterior) / Math.abs(anterior) : 0 }
      }),
    [periodo, pat],
  )
  return (
    <CardGrafico
      titulo={t('Crescimento do Patrimônio Líquido')}
      formato="pct"
      montar={montar}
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
  )
}

export function SecaoPatrimonio({ hoje }: { hoje: string }) {
  const { dados } = useDados()
  const ps = useMemo(() => posicoes(dados, hoje), [dados, hoje])
  return (
    <>
      <div className="flex flex-wrap gap-4">
        <EvolucaoDosInvestimentos />
        <RentabilidadeAcumulada className="flex-[1_1_460px]" />
      </div>
      <div className="flex flex-wrap gap-4">
        <AportesEResgates />
        <AlocacaoPorClasse ps={ps} hoje={hoje} titulo={t('Investimentos por Categoria')} />
      </div>
      <InvestimentosPorPeriodo />
      <Cascata />
      <div className="flex flex-wrap gap-4">
        <ValorDoPatrimonio />
        <CrescimentoDoPatrimonio />
      </div>
    </>
  )
}
