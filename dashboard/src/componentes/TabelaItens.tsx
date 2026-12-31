import { useMemo, useState, type ReactNode, type UIEvent } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { Vazio } from './base'
import { larguraDoTitulo } from './Tabelas'

export type ColunaItem<T> = {
  titulo: string
  celula: (x: T) => ReactNode
  esquerda?: boolean // texto; padrão: número, à direita
  ordem?: (x: T) => string | number // com ela, o título ordena
  total?: ReactNode // célula da linha escura do fim
}

/**
 * Tabela de itens (cartões, dívidas, metas, lançamentos...): cabeçalho e 1ª coluna fixos, linha escura de total.
 * `porVez`: em lista longa, desenha aos poucos, conforme a rolagem.
 */
export function TabelaItens<T>({
  itens,
  colunas,
  chave,
  altura,
  vazio,
  ordemInicial,
  primeira = 210,
  porVez = Infinity,
  compacta = false,
}: {
  itens: T[]
  colunas: ColunaItem<T>[]
  chave: (x: T) => string
  altura?: number
  vazio?: string
  ordemInicial?: { i: number; asc: boolean }
  primeira?: number // largura mínima da 1ª coluna
  porVez?: number
  compacta?: boolean // muitas colunas de texto: letra e espaços menores
}) {
  const [ord, setOrd] = useState(ordemInicial ?? null)
  const [visiveis, setVisiveis] = useState(porVez)
  const linhas = useMemo(() => {
    const f = ord && colunas[ord.i].ordem
    if (!f) return itens
    return [...itens].sort((a, b) => {
      const [va, vb] = [f(a), f(b)]
      const r = typeof va === 'string' && typeof vb === 'string' ? va.localeCompare(vb) : va < vb ? -1 : va > vb ? 1 : 0
      return ord.asc ? r : -r
    })
  }, [itens, colunas, ord])
  if (!itens.length && vazio) return <Vazio>{vazio}</Vazio>
  const rolar = (e: UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget
    if (visiveis < linhas.length && el.scrollTop + el.clientHeight > el.scrollHeight - 400) setVisiveis(visiveis + porVez)
  }
  const temTotal = colunas.some((c) => c.total !== undefined)
  const estilo = (c: ColunaItem<T>, i: number) => ({ textAlign: c.esquerda || i === 0 ? ('left' as const) : ('right' as const), minWidth: i === 0 ? primeira : undefined })
  const estiloTitulo = (c: ColunaItem<T>, i: number) => ({ ...estilo(c, i), ...larguraDoTitulo(c.titulo, compacta ? 18 : 34), ...(i ? {} : { minWidth: primeira }) })
  return (
    <div className="tscroll" style={altura ? { maxHeight: altura } : undefined} onScroll={porVez < Infinity ? rolar : undefined}>
      <table className={compacta ? 'dt dt-c' : 'dt'}>
        <thead>
          <tr>
            {colunas.map((c, i) => (
              <th
                key={c.titulo}
                scope="col"
                className={i === 0 ? 'c0' : undefined}
                style={estiloTitulo(c, i)}
                aria-sort={ord?.i === i ? (ord.asc ? 'ascending' : 'descending') : undefined}
              >
                {c.ordem ? (
                  <button type="button" className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 font-bold text-inherit" style={{ textAlign: 'inherit' }} onClick={() => setOrd({ i, asc: ord?.i === i ? !ord.asc : !!c.esquerda })}>
                    {c.titulo}
                    {ord?.i === i && (ord.asc ? <ArrowUp size={12} aria-hidden /> : <ArrowDown size={12} aria-hidden />)}
                  </button>
                ) : (
                  c.titulo
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.slice(0, visiveis).map((x) => (
            <tr key={chave(x)}>
              {colunas.map((c, i) =>
                i === 0 ? (
                  <th key={c.titulo} className="c0" scope="row" style={estilo(c, i)}>
                    {c.celula(x)}
                  </th>
                ) : (
                  <td key={c.titulo} style={estilo(c, i)}>
                    {c.celula(x)}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
        {temTotal && (
          <tfoot>
            <tr className="bal">
              {colunas.map((c, i) =>
                i === 0 ? (
                  <th key={c.titulo} className="c0" scope="row" style={{ ...estilo(c, i), position: 'sticky', bottom: 0, zIndex: 3 }}>
                    {c.total}
                  </th>
                ) : (
                  <td key={c.titulo} style={{ ...estilo(c, i), position: 'sticky', bottom: 0 }}>
                    {c.total}
                  </td>
                ),
              )}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}

/** Nome com o quadradinho de cor, e um detalhe embaixo. */
export function NomeItem({ nome, detalhe, cor, largura = 280 }: { nome: string; detalhe?: string; cor?: string; largura?: number }) {
  return (
    <span className="flex items-center gap-2">
      {cor && <span className="sq" style={{ background: cor }} />}
      <span className="min-w-0">
        <span className="block truncate font-medium" style={{ maxWidth: largura }} title={nome}>
          {nome}
        </span>
        {detalhe && (
          <span className="block truncate text-[11.5px] font-normal text-[#64748b]" style={{ maxWidth: largura }} title={detalhe}>
            {detalhe}
          </span>
        )}
      </span>
    </span>
  )
}
