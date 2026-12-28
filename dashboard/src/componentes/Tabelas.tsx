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

/** Tabela com uma coluna por período e Total fixo à direita. Grupos expandem os filhos. */
export function TabelaPeriodos({
  colunas,
  grupos,
  totalizador,
  rotuloPrimeira,
  variacao,
  expandidoTodos,
  alturaMax,
}: {
  colunas: string[]
  grupos: LinhaTabela[]
  totalizador?: LinhaTabela
  rotuloPrimeira: string
  variacao: boolean
  expandidoTodos: boolean
  alturaMax?: number
}) {
  const [abertos, setAbertos] = useState<Record<string, boolean>>({})
  const aberto = (id: string) => abertos[id] ?? expandidoTodos
  const rolagem = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    // abre no período mais recente, como os gráficos
    if (rolagem.current) rolagem.current.scrollLeft = rolagem.current.scrollWidth
  }, [colunas.length])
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
          {variacao && <CelulaVariacao atual={v} anterior={i > 0 ? l.valores[i - 1] : undefined} boa={l.boa} />}
        </td>
      ))}
      <td className="tot">
        <Valor v={l.total} />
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
              {t('Total')}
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
