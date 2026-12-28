import { useMemo, useState, type ReactNode } from 'react'
import { useDados } from '@/dados/contexto'
import { useAgrupamento } from '@/calc/pontos'
import { t } from '@/lib/idioma'
import { chavesDoPeriodo, rotuloPeriodo, subtituloGrafico, type Agrupamento } from '@/lib/periodos'
import { CardPainel, Legenda, SeletorAgrupamento } from './base'
import { Grafico, type Ponto, type Serie } from './Grafico'
import { ControlesTabela, TabelaPeriodos, type LinhaTabela } from './Tabelas'

/** Card com gráfico e seletor de agrupamento próprio. */
export function CardGrafico({
  titulo,
  legenda,
  series,
  montar,
  tooltip,
  formato,
  opcoes,
  className = 'flex-[1_1_460px]',
  extra,
  corTotalPilha,
  onClickSerie,
}: {
  titulo: string
  legenda?: { nome: string; cor: string; tracejado?: boolean }[]
  series: Serie[]
  montar: (agr: Agrupamento) => Ponto[]
  tooltip: (p: Ponto) => ReactNode
  formato?: 'reais' | 'pct'
  opcoes?: Agrupamento[]
  className?: string
  extra?: ReactNode
  corTotalPilha?: string
  onClickSerie?: (chave: string) => void
}) {
  const { periodo } = useDados()
  const [agr, setAgr] = useAgrupamento()
  const dados = useMemo(() => montar(agr), [montar, agr])
  return (
    <CardPainel titulo={titulo} subtitulo={subtituloGrafico(agr, periodo)} controles={<SeletorAgrupamento valor={agr} onChange={setAgr} opcoes={opcoes} />} className={className}>
      {(legenda || extra) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {legenda && <Legenda itens={legenda} />}
          {extra}
        </div>
      )}
      <Grafico dados={dados} series={series} formato={formato} tooltip={tooltip} rolagemChave={agr} corTotalPilha={corTotalPilha} onClickSerie={onClickSerie} />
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
