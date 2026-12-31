import { useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import type { Lancamento } from '@/dados/carregar'
import { dataLonga, formatarPct, formatarValor, formatarValorInteiro } from '@/lib/formato'
import { t, tn } from '@/lib/idioma'

/** Ranking em barras horizontais: nome em cima, detalhe embaixo, valor e (%) à direita. */
export function RankingBarras({ itens, cor, altura = 360 }: { itens: { nome: string; detalhe?: string; valor: number; cor?: string }[]; cor: string; altura?: number }) {
  const total = itens.reduce((s, i) => s + i.valor, 0)
  const max = Math.max(1, ...itens.map((i) => i.valor))
  if (!itens.length) return <div className="py-10 text-center text-[13px] text-[#64748b]">{t('Sem valores no período.')}</div>
  return (
    <ol className="m-0 flex list-none flex-col gap-3 overflow-y-auto p-0 pr-1" style={{ maxHeight: altura }}>
      {itens.map((i, n) => (
        <li key={`${i.nome}-${n}`} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className="min-w-0">
              <span className="block truncate font-medium">{i.nome}</span>
              {i.detalhe && <span className="block truncate text-[11.5px] text-[#64748b]">{i.detalhe}</span>}
            </span>
            <span className="num shrink-0 whitespace-nowrap">
              {formatarValorInteiro(i.valor)} <b className="font-semibold">({formatarPct(total ? i.valor / total : 0)})</b>
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#eef1f6]">
            <div className="h-full rounded-full" style={{ width: `${(i.valor / max) * 100}%`, background: i.cor ?? cor }} />
          </div>
        </li>
      ))}
    </ol>
  )
}

export type Coluna = { titulo: string; valor: (l: Lancamento) => ReactNode; direita?: boolean; ordem?: (l: Lancamento) => string | number }

/** Lançamentos em tabela de altura fixa, cabeçalho fixo, ordenável, com total no rodapé. */
export function TabelaLancamentos({ ls, colunas, altura = 460 }: { ls: Lancamento[]; colunas: Coluna[]; altura?: number }) {
  const [ord, setOrd] = useState<{ i: number; asc: boolean }>({ i: 0, asc: false })
  const linhas = useMemo(() => {
    const c = colunas[ord.i]
    const f = c.ordem ?? ((l: Lancamento) => String(c.valor(l)))
    return [...ls].sort((a, b) => {
      const va = f(a)
      const vb = f(b)
      const r = va < vb ? -1 : va > vb ? 1 : 0
      return ord.asc ? r : -r
    })
  }, [ls, colunas, ord])
  const total = ls.reduce((s, l) => s + Math.abs(l.valor), 0)
  // data à esquerda e valor à direita ficam sempre à vista; o resto rola
  const classe = (i: number) => (i === 0 ? 'c0' : i === colunas.length - 1 ? 'tot' : undefined)
  return (
    <div className="tscroll" style={{ maxHeight: altura }}>
      <table className="dt">
        <thead>
          <tr>
            {colunas.map((c, i) => (
              <th key={c.titulo} scope="col" className={classe(i)} style={{ textAlign: c.direita ? 'right' : 'left', minWidth: i === 0 ? 110 : undefined }}>
                <button type="button" className="inline-flex items-center gap-1 border-0 bg-transparent p-0 font-bold text-inherit" onClick={() => setOrd({ i, asc: ord.i === i ? !ord.asc : false })}>
                  {c.titulo}
                  {ord.i === i && (ord.asc ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.id}>
              {colunas.map((c, i) => (
                <td key={c.titulo} className={classe(i)} style={{ textAlign: c.direita ? 'right' : 'left', minWidth: i === 0 ? 110 : undefined, whiteSpace: 'nowrap', fontWeight: classe(i) === 'tot' ? 500 : undefined }}>
                  {c.valor(l)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bal">
            <th className="c0" scope="row" style={{ position: 'sticky', bottom: 0, left: 0, zIndex: 3, minWidth: 110, background: '#1f2937', color: '#fff', textAlign: 'left' }}>
              {tn(ls.length, '{n} Lançamento', '{n} Lançamentos')}
            </th>
            {colunas.slice(1).map((c, i) => (
              <td key={c.titulo} className={classe(i + 1)} style={{ position: 'sticky', bottom: 0, background: '#1f2937', color: '#fff', fontWeight: 700, zIndex: classe(i + 1) ? 3 : undefined }}>
                {i === colunas.length - 2 ? formatarValor(total) : ''}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

/** Lista de próximos recebimentos/pagamentos com total em card escuro. */
export function ListaProximos({ itens, rotuloTotal, corValor, vazio }: { itens: { data: string; nome: string; detalhe: string; valor: number }[]; rotuloTotal: string; corValor: string; vazio: string }) {
  const total = itens.reduce((s, i) => s + i.valor, 0)
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <ul className="m-0 flex max-h-[380px] list-none flex-col overflow-y-auto p-0">
        {itens.length === 0 && <li className="py-8 text-center text-[13px] text-[#64748b]">{vazio}</li>}
        {itens.map((i, n) => (
          <li key={`${i.data}-${i.nome}-${n}`} className="flex items-center justify-between gap-3 border-b border-[#eef1f6] py-2.5 text-[13px] last:border-0">
            <span className="flex min-w-0 items-center gap-3">
              <span className="num w-[74px] shrink-0 text-[12px] text-[#4b5563]">{dataLonga(i.data)}</span>
              <span className="min-w-0">
                <span className="block truncate font-medium">{i.nome}</span>
                <span className="block truncate text-[11.5px] text-[#64748b]">{i.detalhe}</span>
              </span>
            </span>
            <b className="num shrink-0 font-semibold" style={{ color: corValor }}>
              {formatarValorInteiro(i.valor)}
            </b>
          </li>
        ))}
      </ul>
      <div className="mt-auto flex items-center justify-between rounded-xl bg-[#1f2937] px-4 py-3 text-white">
        <span className="text-[13px]">{rotuloTotal}</span>
        <b className="num text-[18px] font-semibold">{formatarValorInteiro(total)}</b>
      </div>
    </div>
  )
}

/** Barras divergentes (variação % contra a média), alerta a partir de `limite`. */
export function BarrasDivergentes({ itens, limite = 0.15 }: { itens: { nome: string; variacao: number; atual: number; media: number }[]; limite?: number }) {
  const max = Math.max(0.3, ...itens.map((i) => Math.abs(i.variacao)))
  return (
    <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
      {itens.map((i) => {
        const alerta = Math.abs(i.variacao) >= limite
        const cor = i.variacao > 0 ? '#f43f5e' : '#059669'
        const w = (Math.min(Math.abs(i.variacao), max) / max) * 50
        return (
          <li key={i.nome} className="grid grid-cols-[minmax(120px,1.1fr)_2fr_auto] items-center gap-3 text-[13px]">
            <span className="min-w-0">
              <span className="block truncate font-medium">{i.nome}</span>
              <span className="num block text-[11.5px] text-[#64748b]">
                {t('{valor} · Média {media}', { valor: formatarValorInteiro(i.atual), media: formatarValorInteiro(i.media) })}
              </span>
            </span>
            <span className="relative h-3 rounded bg-[#f4f5fa]">
              <span className="absolute top-[-3px] bottom-[-3px] left-1/2 w-px bg-[#94a3b8]" />
              <span
                className="absolute top-0 bottom-0 rounded"
                style={{ background: alerta ? cor : '#cbd5e1', width: `${w}%`, left: i.variacao >= 0 ? '50%' : `${50 - w}%` }}
              />
            </span>
            <b className="num w-[64px] text-right font-semibold" style={{ color: alerta ? cor : '#64748b' }}>
              {formatarPct(i.variacao, 1, true)}
            </b>
          </li>
        )
      })}
    </ul>
  )
}

/** Barra de uso com marca de referência (ex.: ritmo do mês). */
export function BarraUso({ fracao, marca, cor }: { fracao: number; marca?: number; cor: string }) {
  return (
    <div className="relative h-2 rounded-lg bg-[#eef1f6]">
      <div className="h-full rounded-lg" style={{ width: `${Math.min(1, Math.max(0, fracao)) * 100}%`, background: cor }} />
      {marca !== undefined && <span className="absolute top-[-3px] bottom-[-3px] w-[2px] rounded bg-[#1f2937]" style={{ left: `${Math.min(1, marca) * 100}%` }} />}
    </div>
  )
}

export function Chip({ cor, fundo, children }: { cor: string; fundo: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-[3px] text-[12px] font-semibold whitespace-nowrap" style={{ color: cor, background: fundo }}>
      {children}
    </span>
  )
}
