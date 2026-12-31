import { Fragment, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { SIMBOLO, formatarPct, formatarVariacao, formatarValorInteiro } from '@/lib/formato'
import { t } from '@/lib/idioma'
import { janela } from '@/lib/janela'

export type LinhaTabela = {
  id: string
  nome: string
  cor?: string
  valores: number[]
  total: number
  boa: 'sobe' | 'desce'
  filhos?: LinhaTabela[]
  notas?: ReactNode[] // embaixo de cada valor, no lugar da variação; a última é a do Total
}

function CelulaVariacao({ atual, anterior, boa }: { atual: number; anterior: number | undefined; boa: 'sobe' | 'desce' }) {
  if (anterior === undefined) return null
  const v = formatarVariacao(atual, anterior)
  if (Math.abs(v.delta) < 0.5) return <div className="dlt neu">—</div>
  const bom = (v.delta > 0) === (boa === 'sobe')
  return (
    <div className={`dlt ${bom ? 'good' : 'bad'}`}>
      {v.valor} {v.pct}
    </div>
  )
}

function Valor({ v }: { v: number }) {
  return <>{Math.abs(v) < 0.5 ? '–' : formatarValorInteiro(v)}</>
}

export function Seta({ aberto, onClick, rotulo }: { aberto: boolean; onClick: () => void; rotulo: string }) {
  return (
    <button type="button" className="seta" aria-expanded={aberto} aria-label={t(aberto ? 'Recolher {o}' : 'Expandir {o}', { o: rotulo })} onClick={onClick}>
      {aberto ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
    </button>
  )
}

/** Título de coluna comprido quebra em duas linhas, para caber mais coluna na tela. */
export const larguraDoTitulo = (titulo: string, folga = 34) => ({ whiteSpace: 'normal' as const, minWidth: Math.min(110, 8.5 * Math.max(...titulo.split(' ').map((p) => p.length)) + folga) })

/** Controles padrão das tabelas: "Visualizar Variação" e "Expandir/Recolher Categorias". */
export function ControlesTabela({
  variacao,
  setVariacao,
  expandido,
  setExpandido,
  rotulo = t('Categorias'),
}: {
  variacao: boolean
  setVariacao: (v: boolean) => void
  expandido?: boolean
  setExpandido?: (v: boolean) => void
  rotulo?: string
}) {
  return (
    <>
      <label className="chk">
        <input type="checkbox" checked={variacao} onChange={(e) => setVariacao(e.target.checked)} />
        {t('Visualizar Variação')}
      </label>
      {setExpandido && (
        <button type="button" className="btn-s" onClick={() => setExpandido(!expandido)}>
          {t(expandido ? 'Recolher {o}' : 'Expandir {o}', { o: rotulo })}
        </button>
      )}
    </>
  )
}

/** Até aqui, a tabela desenha todas as colunas. Acima (um ano por dia tem 365), só as que estão à vista e uma folga. */
const TODAS = 60
/** Colunas do primeiro desenho, só para medir: na largura mínima (84 px), passam um pouco da tela. */
const paraMedir = () => Math.ceil((globalThis.innerWidth || 1440) / 84) + 4

/** O pedaço desenhado, [de, ate) em períodos. `px`: largura de cada um, 0 enquanto não mediu. `cabem`: quantos aparecem por vez. */
type Trecho = { total: number; de: number; ate: number; px: number; cabem: number }

/**
 * Abre a tabela no período mais recente. Com rolagem, as colunas têm a mesma largura e cabem inteiras: nenhuma aparece cortada.
 * Com colunas demais, o que fica fora de `de` e `ate` vira um vão do mesmo tamanho em cada ponta, e a rolagem continua igual.
 */
function useColunasInteiras(total: number, partes: number, conteudo: string) {
  const ref = useRef<HTMLDivElement>(null)
  const muitas = total * partes > TODAS
  const [guardado, setTrecho] = useState<Trecho>({ total: 0, de: 0, ate: 0, px: 0, cabem: 1 })
  // mudou o agrupamento: recomeça pelo fim, que é onde a tabela abre
  const trecho = useMemo<Trecho>(
    () => (muitas && guardado.total === total ? guardado : { total, de: muitas ? Math.max(0, total - Math.ceil(paraMedir() / partes)) : 0, ate: total, px: 0, cabem: 1 }),
    [muitas, guardado, total, partes],
  )
  const agora = useRef(trecho)
  const maior = useRef(0) // a coluna mais larga já vista com este conteúdo
  const rolarPara = useRef<number | null>(null)
  useLayoutEffect(() => {
    agora.current = trecho
  })

  /** Largura de cada coluna do cabeçalho, fora os vãos. */
  const larguras = (el: HTMLElement) => [...el.querySelectorAll('thead tr:first-child > :not(.vao)')].map((c) => ({ fixa: c.matches('.c0, .tot'), px: c.getBoundingClientRect().width }))

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    maior.current = 0
    const ajustar = () => {
      const [antes, noFim] = [el.scrollLeft, el.scrollLeft + el.clientWidth >= el.scrollWidth - 2]
      el.style.removeProperty('--coluna')
      if (!muitas && el.scrollWidth <= el.clientWidth) return
      const ls = larguras(el)
      const livre = el.clientWidth - ls.reduce((s, c) => (c.fixa ? s + c.px : s), 0)
      maior.current = Math.max(1, maior.current, ...ls.filter((c) => !c.fixa).map((c) => c.px))
      const cabem = Math.floor(livre / maior.current)
      if (cabem > 0) el.style.setProperty('--coluna', `${livre / cabem / partes}px`)
      if (!muitas) {
        el.scrollLeft = noFim ? el.scrollWidth : antes // medir encolhe a tabela por um instante e perde a posição
        return
      }
      const px = cabem > 0 ? livre / cabem : maior.current
      const primeiro = noFim || !agora.current.px ? total - Math.max(1, cabem) : antes / agora.current.px
      const [de, ate] = janela(total, Math.max(1, cabem), primeiro)
      rolarPara.current = primeiro * px
      setTrecho({ total, de, ate, px, cabem: Math.max(1, cabem) })
    }
    ajustar()
    let largura = el.clientWidth
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === largura) return // o primeiro aviso vem sempre, e medir de novo custa caro
      largura = el.clientWidth
      ajustar()
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [total, partes, conteudo, muitas])

  // depois de desenhar outro pedaço: volta para a posição certa e, se entrou coluna mais larga, alarga todas
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !trecho.px) return
    const maisLarga = Math.max(...larguras(el).filter((c) => !c.fixa).map((c) => c.px))
    if (maisLarga > trecho.px + 0.5) {
      const livre = trecho.px * trecho.cabem
      maior.current = maisLarga
      const cabem = Math.max(1, Math.floor(livre / maisLarga))
      const px = Math.max(maisLarga, livre / cabem)
      const primeiro = (rolarPara.current ?? el.scrollLeft) / trecho.px
      el.style.setProperty('--coluna', `${px / partes}px`)
      rolarPara.current = primeiro * px
      const [de, ate] = janela(total, cabem, primeiro)
      setTrecho({ total, de, ate, px, cabem })
    } else if (rolarPara.current !== null) {
      el.scrollLeft = rolarPara.current
      rolarPara.current = null
    }
  }, [trecho, total, partes])

  useLayoutEffect(() => {
    if (ref.current && !muitas) ref.current.scrollLeft = ref.current.scrollWidth
  }, [total, muitas])

  const aoRolar = () => {
    const el = ref.current
    if (!el || !trecho.px || rolarPara.current !== null) return
    const [de, ate] = janela(total, trecho.cabem, el.scrollLeft / trecho.px)
    if (de !== trecho.de || ate !== trecho.ate) setTrecho({ ...trecho, de, ate })
  }
  /** Célula vazia no lugar das colunas que não foram desenhadas. */
  const vao = (lado: 'antes' | 'depois', Celula: 'th' | 'td', linhas?: number) => {
    const n = lado === 'antes' ? trecho.de : total - trecho.ate
    return n > 0 && <Celula key={lado} className="vao" aria-hidden rowSpan={linhas} style={{ minWidth: n * trecho.px }} />
  }
  return { rolagem: { ref, onScroll: muitas ? aoRolar : undefined }, de: trecho.de, ate: trecho.ate, vao }
}

/** Tabela com uma coluna por período e Total fixo à direita. Grupos expandem os filhos. */
export function TabelaPeriodos({
  colunas,
  grupos,
  totalizador,
  rotuloPrimeira,
  rotuloTotal = t('Total'),
  variacao,
  expandidoTodos,
  alturaMax,
}: {
  colunas: string[]
  grupos: LinhaTabela[]
  totalizador?: LinhaTabela
  rotuloPrimeira: string
  rotuloTotal?: string
  variacao: boolean
  expandidoTodos: boolean
  alturaMax?: number
}) {
  const [abertos, setAbertos] = useState<Record<string, boolean>>({})
  const aberto = (id: string) => abertos[id] ?? expandidoTodos
  const { rolagem, de, ate, vao } = useColunasInteiras(colunas.length, 1, `${variacao}${expandidoTodos}${JSON.stringify(abertos)}`)
  const linha = (l: LinhaTabela, classe: string, nivel: 0 | 1, extra?: ReactNode) => (
    <tr key={l.id} className={classe}>
      <th className="c0" scope="row">
        <span className="flex items-center gap-2">
          {extra ?? (nivel === 0 && <span className="inline-block w-5" />)}
          {l.cor && <span className="sq" style={{ background: l.cor }} />}
          <span className="truncate">{l.nome}</span>
        </span>
      </th>
      {vao('antes', 'td')}
      {l.valores.slice(de, ate).map((v, j) => {
        const i = de + j
        return (
          <td key={colunas[i]} className={Math.abs(v) < 0.5 ? 'z' : undefined}>
            <Valor v={v} />
            {variacao && (l.notas ? l.notas[i] : <CelulaVariacao atual={v} anterior={i > 0 ? l.valores[i - 1] : undefined} boa={l.boa} />)}
          </td>
        )
      })}
      {vao('depois', 'td')}
      <td className="tot">
        <Valor v={l.total} />
        {variacao && l.notas?.[l.valores.length]}
      </td>
    </tr>
  )
  return (
    <div {...rolagem} className="tscroll" style={alturaMax ? { maxHeight: alturaMax } : undefined}>
      <table className="dt">
        <thead>
          <tr>
            <th className="c0" scope="col">
              {rotuloPrimeira}
            </th>
            {vao('antes', 'th')}
            {colunas.slice(de, ate).map((c) => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
            {vao('depois', 'th')}
            <th className="tot" scope="col">
              {rotuloTotal}
            </th>
          </tr>
        </thead>
        <tbody>
          {grupos.map((g) => (
            <Fragment key={g.id}>
              {linha(
                g,
                'g',
                0,
                g.filhos?.length ? <Seta aberto={aberto(g.id)} rotulo={g.nome} onClick={() => setAbertos({ ...abertos, [g.id]: !aberto(g.id) })} /> : undefined,
              )}
              {aberto(g.id) && g.filhos?.map((f) => linha(f, 'sub', 1, <span />))}
            </Fragment>
          ))}
          {totalizador && linha(totalizador, 'bal', 0)}
        </tbody>
      </table>
    </div>
  )
}

/** Linha de TabelaIndicadores: a célula já vem pronta, porque cada linha tem a sua unidade (R$, %, meses). */
export type LinhaIndicador = { id: string; nome: string; cor?: string; etiqueta?: ReactNode; celulas: ReactNode[]; total: ReactNode; filhos?: LinhaIndicador[] }

/**
 * Tabela com uma coluna por período em que cada grupo abre os seus indicadores (saldo, aportes, rentabilidade...).
 * `subcolunas`: cada período vira várias colunas (ex.: Saldo e Rent.), e `celulas` e `total` vêm nessa ordem, uma por subcoluna.
 */
export function TabelaIndicadores({ colunas, linhas, totalizador, rotuloPrimeira, rotuloTotal, expandido, subcolunas, alturaMax }: {
  colunas: string[]
  linhas: LinhaIndicador[]
  totalizador?: LinhaIndicador
  rotuloPrimeira: string
  rotuloTotal?: string // sem ele, a tabela não tem a coluna do fim
  expandido: boolean
  subcolunas?: string[]
  alturaMax?: number
}) {
  const [abertos, setAbertos] = useState<Record<string, boolean>>({})
  const aberto = (id: string) => abertos[id] ?? expandido
  const partes = subcolunas?.length ?? 1
  const { rolagem, de, ate, vao } = useColunasInteiras(colunas.length, partes, `${expandido}${JSON.stringify(abertos)}`)
  const linha = (l: LinhaIndicador, classe: string) => (
    <tr key={l.id} className={classe}>
      <th className="c0" scope="row">
        <span className="flex items-center gap-2">
          {classe !== 'sub' && (l.filhos?.length ? <Seta aberto={aberto(l.id)} rotulo={l.nome} onClick={() => setAbertos({ ...abertos, [l.id]: !aberto(l.id) })} /> : <span className="inline-block w-5 shrink-0" />)}
          {l.cor && <span className="sq" style={{ background: l.cor }} />}
          <span className="max-w-[300px] truncate" title={l.nome}>
            {l.nome}
          </span>
          {l.etiqueta}
        </span>
      </th>
      {vao('antes', 'td')}
      {l.celulas.slice(de * partes, ate * partes).map((c, i) => (
        <td key={de * partes + i}>{c}</td>
      ))}
      {vao('depois', 'td')}
      {rotuloTotal !== undefined && <td className="tot">{l.total}</td>}
    </tr>
  )
  return (
    <div {...rolagem} className="tscroll" style={alturaMax ? { maxHeight: alturaMax } : undefined}>
      <table className="dt">
        <thead>
          <tr>
            <th className="c0" scope="col" rowSpan={subcolunas ? 2 : undefined}>
              {rotuloPrimeira}
            </th>
            {vao('antes', 'th', subcolunas ? 2 : undefined)}
            {colunas.slice(de, ate).map((c) => (
              <th key={c} scope={subcolunas ? 'colgroup' : 'col'} colSpan={partes} style={subcolunas ? { textAlign: 'center' } : undefined}>
                {c}
              </th>
            ))}
            {vao('depois', 'th', subcolunas ? 2 : undefined)}
            {rotuloTotal !== undefined && (
              <th className="tot" scope="col" rowSpan={subcolunas ? 2 : undefined}>
                {rotuloTotal}
              </th>
            )}
          </tr>
          {subcolunas && (
            <tr>
              {colunas.slice(de, ate).flatMap((c) =>
                subcolunas.map((s) => (
                  <th key={`${c}|${s}`} scope="col" style={{ top: 39, fontWeight: 500 }}>
                    {s}
                  </th>
                )),
              )}
            </tr>
          )}
        </thead>
        <tbody>
          {linhas.map((g) => (
            <Fragment key={g.id}>
              {linha(g, 'g')}
              {aberto(g.id) && g.filhos?.map((f) => linha(f, 'sub'))}
            </Fragment>
          ))}
          {totalizador && linha(totalizador, 'bal')}
        </tbody>
      </table>
    </div>
  )
}

/** Botão que abre ou fecha todos os grupos de uma tabela. */
export const BotaoExpandir = ({ expandido, onChange, rotulo }: { expandido: boolean; onChange: (v: boolean) => void; rotulo: string }) => (
  <button type="button" className="btn-s" onClick={() => onChange(!expandido)}>
    {t(expandido ? 'Recolher {o}' : 'Expandir {o}', { o: rotulo })}
  </button>
)

export type NoDetalhe = {
  id: string
  nome: string
  cor?: string
  valor: number
  anterior?: number // valor do período anterior (para a variação)
  pct: number // fração para a coluna Total (%)
  filhos?: NoDetalhe[]
}

/** Tabela hierárquica de altura fixa: Categoria → Período → Subcategoria, colunas R$ e Total (%). */
export function TabelaDetalhamento({
  nos,
  rotuloPrimeira,
  boa,
  variacao,
  altura = 360,
}: {
  nos: NoDetalhe[]
  rotuloPrimeira: string
  boa: 'sobe' | 'desce'
  variacao: boolean
  altura?: number
}) {
  const [abertos, setAbertos] = useState<Record<string, boolean>>({})
  const render = (n: NoDetalhe, nivel: number): ReactNode => {
    const temFilhos = !!n.filhos?.length
    const ab = !!abertos[n.id]
    return (
      <Fragment key={n.id}>
        <tr className={nivel === 0 ? 'g' : nivel === 1 ? 'sub' : 'sub sub2'}>
          <th className="c0" scope="row" style={nivel ? { paddingLeft: 14 + nivel * 22 } : undefined}>
            <span className="flex items-center gap-2">
              {temFilhos ? <Seta aberto={ab} rotulo={n.nome} onClick={() => setAbertos({ ...abertos, [n.id]: !ab })} /> : <span className="inline-block w-5" />}
              {n.cor && <span className="sq" style={{ background: n.cor }} />}
              <span className="truncate">{n.nome}</span>
            </span>
          </th>
          <td>
            <Valor v={n.valor} />
            {variacao && <CelulaVariacao atual={n.valor} anterior={n.anterior} boa={boa} />}
          </td>
          <td>{formatarPct(n.pct)}</td>
        </tr>
        {ab && n.filhos?.map((f) => render(f, nivel + 1))}
      </Fragment>
    )
  }
  return (
    <div className="tscroll" style={{ height: altura }}>
      <table className="dt">
        <thead>
          <tr>
            <th className="c0" scope="col">
              {rotuloPrimeira}
            </th>
            <th scope="col">{SIMBOLO}</th>
            <th scope="col">{t('Total (%)')}</th>
          </tr>
        </thead>
        <tbody>{nos.map((n) => render(n, 0))}</tbody>
      </table>
    </div>
  )
}
