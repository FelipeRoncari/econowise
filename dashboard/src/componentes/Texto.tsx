import type { ReactNode } from 'react'

/** Texto com **negrito**: a frase inteira fica numa chave só de tradução. */
export const Rico = ({ texto }: { texto: string }) => <>{texto.split('**').map((p, i) => (i % 2 ? <b key={i}>{p}</b> : p))}</>

export const Paragrafo = ({ texto }: { texto: string }) => (
  <p>
    <Rico texto={texto} />
  </p>
)

export const Topicos = ({ itens }: { itens: (string | false)[] }) => (
  <ul>
    {itens.filter((i) => i !== false).map((i) => (
      <li key={i}>
        <Rico texto={i} />
      </li>
    ))}
  </ul>
)

export const Subtitulo = ({ children }: { children: ReactNode }) => <h3 className="m-0 mt-1.5 text-[13.5px] font-semibold text-[#1f2937]">{children}</h3>

export const Fontes = ({ texto }: { texto: string }) => <p className="border-t border-[#eef1f6] pt-2.5 text-[12px] text-[#64748b]">{texto}</p>

/** Tabela pequena de exemplo, dentro de uma explicação. A primeira coluna é o título da linha. */
export function TabelaExemplo({ titulos, linhas, total = false }: { titulos: string[]; linhas: string[][]; total?: boolean }) {
  return (
    <div className="tscroll self-start">
      <table className="dt">
        <thead>
          <tr>
            {titulos.map((x, i) => (
              <th key={i} scope="col" style={{ textAlign: i ? 'right' : 'left' }}>
                {x}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((l, n) => (
            <tr key={l[0]} className={total && n === linhas.length - 1 ? 'bal' : undefined}>
              {l.map((c, i) =>
                i ? (
                  <td key={i}>{c}</td>
                ) : (
                  <th key={i} scope="row" style={{ textAlign: 'left' }}>
                    {c}
                  </th>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Fórmulas e contas de uma explicação, uma por linha. */
export const Contas = ({ linhas }: { linhas: string[] }) => (
  <div className="num flex flex-col gap-1 rounded-xl bg-[#f4f5fa] px-4 py-2.5 text-[13px] text-[#1f2937]">
    {linhas.map((l) => (
      <span key={l}>{l}</span>
    ))}
  </div>
)
