import { useMemo, useState, type ReactNode } from 'react'
import { useDados } from '@/dados/contexto'
import { useAgrupamento } from '@/calc/pontos'
import { t } from '@/lib/idioma'
import { chavePeriodo, chavesDoPeriodo, rotuloPeriodo, subtituloGrafico, type Agrupamento, type Periodo } from '@/lib/periodos'
import { CardPainel, Legenda, SeletorAgrupamento, Vazio, type ItemLegenda } from './base'
import { Grafico, type Ponto, type Referencia, type Serie } from './Grafico'
import { ControlesTabela, TabelaPeriodos, type LinhaTabela } from './Tabelas'

/** Card com gráfico e seletor de agrupamento próprio. `periodo` só é preciso quando o gráfico mostra outro intervalo (ex.: projeção). */
export function CardGrafico({
  titulo,
  legenda,
  series,
  montar,
  tooltip,
  formato,
  opcoes,
  agrInicial = 'mes',
  periodo: periodoProprio,
  nota,
  className = 'flex-[1_1_460px]',
  controles,
  extra,
  corTotalPilha,
  onClickSerie,
  referencias,
  hoje,
  doInicio,
  larguraMin,
  altura,
  vazio,
}: {
  titulo: string
  legenda?: ItemLegenda[]
  series: Serie[]
  montar: (agr: Agrupamento) => Ponto[]
  tooltip: (p: Ponto) => ReactNode
  formato?: 'reais' | 'pct'
  opcoes?: Agrupamento[]
  agrInicial?: Agrupamento
  periodo?: Periodo
  nota?: string // depois do intervalo, no subtítulo
  className?: string
  controles?: ReactNode // antes do seletor de agrupamento
  extra?: ReactNode
  corTotalPilha?: string
  onClickSerie?: (chave: string) => void
  referencias?: Referencia[]
  hoje?: string // dia ISO: linha vertical no período dele
  doInicio?: boolean // projeção: abre no primeiro período
  larguraMin?: number
  altura?: number
  vazio?: string // texto no lugar do gráfico quando não há série
}) {
  const { periodo } = useDados()
  const [agr, setAgr] = useAgrupamento(agrInicial)
  const dados = useMemo(() => montar(agr), [montar, agr])
  return (
    <CardPainel
      titulo={titulo}
      subtitulo={`${subtituloGrafico(agr, periodoProprio ?? periodo)}${nota ? ` · ${nota}` : ''}`}
      controles={
        <>
          {controles}
          <SeletorAgrupamento valor={agr} onChange={setAgr} opcoes={opcoes} />
        </>
      }
      className={className}
    >
      {(legenda || extra) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {legenda && <Legenda itens={legenda} />}
          {extra}
        </div>
      )}
      {vazio && !series.length ? (
        <Vazio>{vazio}</Vazio>
      ) : (
        <Grafico
          dados={dados}
          series={series}
          formato={formato}
          tooltip={tooltip}
          rolagemChave={agr}
          corTotalPilha={corTotalPilha}
          onClickSerie={onClickSerie}
          referencias={referencias}
          hoje={hoje ? chavePeriodo(hoje, agr) : undefined}
          doInicio={doInicio}
          larguraMin={larguraMin}
          altura={altura}
        />
      )}
    </CardPainel>
  )
}

/** Card com tabela por período (grupos que expandem, totalizador, variação). */
export function CardTabela({
  titulo,
  rotuloPrimeira,
  montar,
  rotuloExpandir = t('Categorias'),
  alturaMax,
}: {
  titulo: string
  rotuloPrimeira: string
  montar: (chaves: string[], agr: Agrupamento) => { grupos: LinhaTabela[]; totalizador?: LinhaTabela }
  rotuloExpandir?: string
  alturaMax?: number
}) {
  const { periodo } = useDados()
  const [agr, setAgr] = useAgrupamento()
  const [variacao, setVariacao] = useState(true)
  const [expandido, setExpandido] = useState(false)
  const chaves = useMemo(() => chavesDoPeriodo(periodo, agr), [periodo, agr])
  const { grupos, totalizador } = useMemo(() => montar(chaves, agr), [montar, chaves, agr])
  return (
    <CardPainel
      titulo={titulo}
      subtitulo={subtituloGrafico(agr, periodo)}
      controles={
        <>
          <ControlesTabela variacao={variacao} setVariacao={setVariacao} expandido={expandido} setExpandido={setExpandido} rotulo={rotuloExpandir} />
          <SeletorAgrupamento valor={agr} onChange={setAgr} />
        </>
      }
    >
      <TabelaPeriodos
        key={String(expandido)}
        colunas={chaves.map((c) => rotuloPeriodo(c, agr))}
        grupos={grupos}
        totalizador={totalizador}
        rotuloPrimeira={rotuloPrimeira}
        variacao={variacao}
        expandidoTodos={expandido}
        alturaMax={alturaMax}
      />
    </CardPainel>
  )
}
