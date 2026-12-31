import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { SIMBOLO, formatarPct, formatarVariacao, formatarValorInteiro } from '@/lib/formato'
import { t } from '@/lib/idioma'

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

/** Abre a tabela no período mais recente. Com rolagem, as colunas têm a mesma largura e cabem inteiras: nenhuma aparece cortada. */
function useColunasInteiras(colunas: number, partes: number, conteudo: string) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ajustar = () => {
      const [antes, noFim] = [el.scrollLeft, el.scrollLeft + el.clientWidth >= el.scrollWidth - 2]
      el.style.removeProperty('--coluna')
      if (el.scrollWidth <= el.clientWidth) return
      const larguras = [...el.querySelectorAll('thead tr:first-child > *')].map((c) => ({ fixa: c.matches('.c0, .tot'), px: c.getBoundingClientRect().width }))
      const livre = el.clientWidth - larguras.reduce((s, c) => (c.fixa ? s + c.px : s), 0)
      const cabem = Math.floor(livre / Math.max(1, ...larguras.filter((c) => !c.fixa).map((c) => c.px)))
      if (cabem > 0) el.style.setProperty('--coluna', `${livre / cabem / partes}px`)
      el.scrollLeft = noFim ? el.scrollWidth : antes // medir encolhe a tabela por um instante e perde a posição
    }
    ajustar()
    const ro = new ResizeObserver(ajustar)
    ro.observe(el)
    return () => ro.disconnect()
  }, [colunas, partes, conteudo])
  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollLeft = ref.current.scrollWidth
  }, [colunas])
  return ref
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
  const rolagem = useColunasInteiras(colunas.length, 1, `${variacao}${expandidoTodos}${JSON.stringify(abertos)}`)
  const linha = (l: LinhaTabela, classe: string, nivel: 0 | 1, extra?: ReactNode) => (
    <tr key={l.id} className={classe}>
      <th className="c0" scope="row">
        <span className="flex items-center gap-2">
          {extra ?? (nivel === 0 && <span className="inline-block w-5" />)}
          {l.cor && <span className="sq" style={{ background: l.cor }} />}
          <span className="truncate">{l.nome}</span>
        </span>
      </th>
      {l.valores.map((v, i) => (
        <td key={colunas[i]} className={Math.abs(v) < 0.5 ? 'z' : undefined}>
          <Valor v={v} />
          {variacao && (l.notas ? l.notas[i] : <CelulaVariacao atual={v} anterior={i > 0 ? l.valores[i - 1] : undefined} boa={l.boa} />)}
        </td>
      ))}
      <td className="tot">
        <Valor v={l.total} />
        {variacao && l.notas?.[l.valores.length]}
      </td>
    </tr>
  )
  return (
    <div ref={rolagem} className="tscroll" style={alturaMax ? { maxHeight: alturaMax } : undefined}>
      <table className="dt">
        <thead>
          <tr>
            <th className="c0" scope="col">
              {rotuloPrimeira}
            </th>
            {colunas.map((c) => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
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
  const rolagem = useColunasInteiras(colunas.length, partes, `${expandido}${JSON.stringify(abertos)}`)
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
      {l.celulas.map((c, i) => (
        <td key={i}>{c}</td>
      ))}
      {rotuloTotal !== undefined && <td className="tot">{l.total}</td>}
    </tr>
  )
  return (
    <div ref={rolagem} className="tscroll" style={alturaMax ? { maxHeight: alturaMax } : undefined}>
      <table className="dt">
        <thead>
          <tr>
            <th className="c0" scope="col" rowSpan={subcolunas ? 2 : undefined}>
              {rotuloPrimeira}
            </th>
            {colunas.map((c) => (
              <th key={c} scope={subcolunas ? 'colgroup' : 'col'} colSpan={partes} style={subcolunas ? { textAlign: 'center' } : undefined}>
                {c}
              </th>
            ))}
            {rotuloTotal !== undefined && (
              <th className="tot" scope="col" rowSpan={subcolunas ? 2 : undefined}>
                {rotuloTotal}
              </th>
            )}
          </tr>
          {subcolunas && (
            <tr>
              {colunas.flatMap((c) =>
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
