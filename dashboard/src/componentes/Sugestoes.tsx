import { useMemo } from 'react'
import { useDados } from '@/dados/contexto'
import type { Lancamento, Sugestao } from '@/dados/carregar'
import { Vazio } from '@/componentes/base'
import { dataCurta, formatarValor, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { t, tn } from '@/lib/idioma'

const RESPOSTA = { util: t('Útil'), ja_fiz: t('Já fiz') } as const

function Item({ s, porId }: { s: Sugestao; porId: Map<string, Lancamento> }) {
  const provas = s.lancamentos.flatMap((id) => porId.get(id) ?? [])
  return (
    <article className="flex min-w-0 flex-col gap-3 rounded-2xl border border-[#e2e8f0] bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="m-0 text-[15px] leading-snug font-semibold">{s.titulo}</h3>
        {(s.resposta === 'util' || s.resposta === 'ja_fiz') && (
          <span className="shrink-0 rounded-full bg-[#ecfdf5] px-2.5 py-0.5 text-[12px] font-medium text-[#047857]">{RESPOSTA[s.resposta]}</span>
        )}
      </div>
      <div>
        <div className="num text-[22px] leading-tight font-semibold">{formatarValorInteiro(s.valor)}</div>
        <span className="text-[12px] text-[#4b5563]">{s.valorRotulo}</span>
      </div>
      <p className="m-0 text-[13px] leading-normal text-[#4b5563]">{s.aconteceu}</p>
      <p className="m-0 text-[13px] leading-normal">
        <strong className="font-semibold">{t('O que fazer:')} </strong>
        {s.fazer}
      </p>
      {provas.length > 0 && (
        <details className="mt-auto border-t border-[#e2e8f0] pt-2.5 text-[12.5px]">
          <summary className="cursor-pointer font-medium text-[#4b5563]">
            {tn(provas.length, 'Ver o Lançamento', 'Ver os {n} Maiores Lançamentos')}
          </summary>
          <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0">
            {provas.map((l) => (
              <li key={l.id} className="flex items-baseline justify-between gap-3 text-[#4b5563]">
                <span className="min-w-0 truncate" title={l.descricao}>
                  <span className="num">{dataCurta(l.data)}</span> · {l.descricao}
                </span>
                <span className="num shrink-0 font-semibold text-[#1f2937]">{formatarValor(Math.abs(l.valor))}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  )
}

/** Sugestões do último mês analisado (extracao/sugestoes.py). As recusadas não aparecem. */
export function Sugestoes() {
  const { dados } = useDados()
  const porId = useMemo(() => new Map(dados.lancamentos.map((l) => [l.id, l])), [dados])
  const mes = dados.sugestoes.reduce((m, s) => (s.mes > m ? s.mes : m), '')
  const itens = dados.sugestoes.filter((s) => s.mes === mes && s.resposta !== 'nao_serve')

  if (!itens.length) return <Vazio>{t('Nenhuma sugestão por enquanto. Peça ao Claude: “gerar sugestões do mês”.')}</Vazio>
  return (
    <>
      <p className="m-0 text-[13px] text-[#4b5563]">
        {t('Análise de {mes}; não muda com o filtro de período. Para responder, diga ao Claude: útil, já fiz ou não serve.', { mes: mesCurto(mes) })}
      </p>
      <div className="grid grid-cols-2 gap-4">
        {itens.map((s) => (
          <Item key={s.chave} s={s} porId={porId} />
        ))}
      </div>
    </>
  )
}
