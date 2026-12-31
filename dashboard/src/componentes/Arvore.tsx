import { Fragment, useState, type ReactNode } from 'react'
import { t } from '@/lib/idioma'
import { Seta, larguraDoTitulo } from './Tabelas'

/** Linha de uma tabela que abre em níveis. `celulas` acompanha as colunas; null deixa a célula vazia. */
export type NoArvore = { id: string; nome: ReactNode; rotulo: string; cor?: string; celulas: ReactNode[]; filhos?: NoArvore[] }

/**
 * Tabela em níveis (ex.: Segmento › Categoria › Subcategoria › Lançamentos), com um atalho por nível.
 * `limite`: num nível longo, mostra os primeiros e diz quantos faltam.
 */
export function TabelaArvore({ nos, colunas, primeira, niveis, nivelInicial = 0, total, altura = 560, controles, limite = 40, larguraNome = 360 }: {
  nos: NoArvore[]
  colunas: string[]
  primeira: string
  niveis: string[] // rótulos dos atalhos, do mais alto ao mais fundo
  nivelInicial?: number
  total?: { nome: string; celulas: ReactNode[] }
  altura?: number
  controles?: ReactNode
  limite?: number
  larguraNome?: number // o nome mais comprido é cortado aqui
}) {
  const [nivel, setNivel] = useState(nivelInicial)
  const [abertos, setAbertos] = useState<Record<string, boolean>>({})
  const linha = (n: NoArvore, prof: number): ReactNode => {
    const aberto = abertos[n.id] ?? prof < nivel
    const filhos = n.filhos ?? []
    return (
      <Fragment key={n.id}>
        <tr className={prof === 0 ? 'g' : prof === 1 ? '' : 'sub'}>
          <th className="c0" scope="row" style={{ paddingLeft: 14 + prof * 20 }}>
            <span className="flex items-center gap-2">
              {filhos.length ? <Seta aberto={aberto} rotulo={n.rotulo} onClick={() => setAbertos({ ...abertos, [n.id]: !aberto })} /> : <span className="inline-block w-5 shrink-0" />}
              {n.cor && <span className="sq" style={{ background: n.cor }} />}
              <span className="truncate" style={{ maxWidth: larguraNome }}>
                {n.nome}
              </span>
            </span>
          </th>
          {n.celulas.map((c, i) => (
            <td key={colunas[i]}>{c}</td>
          ))}
        </tr>
        {aberto && filhos.slice(0, limite).map((f) => linha(f, prof + 1))}
        {aberto && filhos.length > limite && (
          <tr className="sub">
            <th className="c0" scope="row" style={{ paddingLeft: 42 + prof * 20 }}>
              {t('Mais {n}', { n: filhos.length - limite })}
            </th>
            {colunas.map((c) => (
              <td key={c} />
            ))}
          </tr>
        )}
      </Fragment>
    )
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {controles}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] font-semibold text-[#4b5563]">{t('Abrir até')}</span>
          <div className="seg" role="group" aria-label={t('Abrir até')}>
            {niveis.map((r, i) => (
              <button
                key={r}
                type="button"
                aria-pressed={nivel === i && !Object.keys(abertos).length}
                onClick={() => {
                  setNivel(i)
                  setAbertos({})
                }}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="tscroll" style={{ maxHeight: altura }}>
        <table className="dt">
          <thead>
            <tr>
              <th className="c0" scope="col" style={{ minWidth: 300 }}>
                {primeira}
              </th>
              {colunas.map((c) => (
                <th key={c} scope="col" style={larguraDoTitulo(c)}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{nos.map((n) => linha(n, 0))}</tbody>
          {total && (
            <tfoot>
              <tr className="bal">
                <th className="c0" scope="row" style={{ position: 'sticky', bottom: 0, zIndex: 3 }}>
                  {total.nome}
                </th>
                {total.celulas.map((c, i) => (
                  <td key={colunas[i]} style={{ position: 'sticky', bottom: 0 }}>
                    {c}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </>
  )
}
