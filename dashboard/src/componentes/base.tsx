import type { ReactNode } from 'react'
import { AlertTriangle, ChevronDown, Info } from 'lucide-react'
import { AGRUPAMENTOS, type Agrupamento } from '@/lib/periodos'
import { formatarPct, formatarVariacao } from '@/lib/formato'
import { t } from '@/lib/idioma'

export function Cabecalho({ titulo, subtitulo, children }: { titulo: string; subtitulo: string; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="m-0 text-[28px] leading-tight font-semibold">{titulo}</h1>
        <p className="m-0 mt-1.5 max-w-[620px] text-[14px] leading-normal text-[#4b5563]">{subtitulo}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">{children}</div>
    </header>
  )
}

export function Secao({ titulo }: { titulo: string }) {
  return (
    <div className="mt-3 flex flex-col gap-2.5">
      <h2 className="m-0 text-[20px] leading-snug font-semibold">{titulo}</h2>
      <div aria-hidden className="h-px bg-[#e2e8f0]" />
    </div>
  )
}

/** Card branco de gráfico ou tabela: título, subtítulo e controles à direita. */
export function CardPainel({
  titulo,
  subtitulo,
  controles,
  children,
  className = '',
}: {
  titulo: string
  subtitulo?: string
  controles?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`flex min-w-0 flex-col gap-4 rounded-2xl border border-[#e2e8f0] bg-white p-5 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="m-0 text-[16px] leading-snug font-semibold">{titulo}</h2>
          {subtitulo && <p className="m-0 mt-0.5 text-[12.5px] leading-normal text-[#4b5563]">{subtitulo}</p>}
        </div>
        {controles && <div className="flex flex-wrap items-center gap-3">{controles}</div>}
      </div>
      {children}
    </section>
  )
}

export function SeletorAgrupamento({
  valor,
  onChange,
  opcoes = AGRUPAMENTOS.map((a) => a.valor),
}: {
  valor: Agrupamento
  onChange: (a: Agrupamento) => void
  opcoes?: Agrupamento[]
}) {
  return (
    <div className="seg" role="group" aria-label={t('Agrupar por')}>
      {AGRUPAMENTOS.filter((a) => opcoes.includes(a.valor)).map((a) => (
        <button key={a.valor} type="button" aria-pressed={valor === a.valor} onClick={() => onChange(a.valor)}>
          {a.rotulo}
        </button>
      ))}
    </div>
  )
}

export type ItemLegenda = { nome: string; cor: string; tracejado?: boolean; padrao?: 'hachura' | 'contorno' }

/** Quadradinho da legenda: cheio, riscado (acima do orçado) ou só o contorno (o que sobrou). */
function Amostra({ cor, padrao }: { cor: string; padrao?: ItemLegenda['padrao'] }) {
  if (padrao === 'hachura') return <span aria-hidden className="sq" style={{ background: `repeating-linear-gradient(45deg, ${cor} 0 3px, #fff 3px 5px)`, border: '1px solid #1f2937' }} />
  if (padrao === 'contorno') return <span aria-hidden className="sq" style={{ background: `${cor}29`, border: `1px dashed ${cor}` }} />
  return <span aria-hidden className="sq" style={{ background: cor }} />
}

export function Legenda({ itens }: { itens: ItemLegenda[] }) {
  return (
    <div className="flex flex-wrap gap-x-[18px] gap-y-1.5">
      {itens.map((i) => (
        <div key={i.nome} className="flex items-center gap-2 text-[13px] text-[#4b5563]">
          {i.tracejado ? (
            <span aria-hidden className="inline-block w-4 border-t-2 border-dashed" style={{ borderColor: i.cor }} />
          ) : (
            <Amostra cor={i.cor} padrao={i.padrao} />
          )}
          <span>{i.nome}</span>
        </div>
      ))}
    </div>
  )
}

/** Variação período contra período: "▲ +R$ 500 (+14,1%)". `boa` diz se subir é bom. */
export function Variacao({
  atual,
  anterior,
  boa,
  soPct = false,
  escuro = false,
}: {
  atual: number
  anterior: number
  boa: 'sobe' | 'desce'
  soPct?: boolean
  escuro?: boolean
}) {
  const v = formatarVariacao(atual, anterior)
  if (Math.abs(v.delta) < 0.5) return <span className="text-[#64748b]">{t('Sem variação')}</span>
  const bom = (v.delta > 0) === (boa === 'sobe')
  const cor = bom ? (escuro ? '#35e0a7' : '#059669') : escuro ? '#fb7185' : '#f43f5e'
  const seta = v.delta > 0 ? '▲' : '▼'
  if (soPct)
    return (
      <span className="num font-semibold whitespace-nowrap" style={{ color: cor }}>
        {seta} {anterior !== 0 ? formatarPct(v.delta / Math.abs(anterior), 1, true) : v.valor}
      </span>
    )
  return (
    <span className="num font-semibold" style={{ color: cor }}>
      <span className="whitespace-nowrap">
        {seta} {v.valor}
      </span>{' '}
      {v.pct && <span className="whitespace-nowrap">{v.pct}</span>}
    </span>
  )
}

export type LinhaCard = { rotulo: string; detalhe?: string; valor: ReactNode }

/** Card de indicador (KPI). */
export function CardKpi({
  titulo,
  icone,
  fundoIcone,
  valor,
  corValor,
  legenda,
  linhas = [],
  rodape,
  escuro = false,
}: {
  titulo: string
  icone: ReactNode
  fundoIcone: string
  valor: string
  corValor: string
  legenda: string
  linhas?: LinhaCard[]
  rodape?: ReactNode
  escuro?: boolean
}) {
  const borda = escuro ? 'border-[#374151]' : 'border-[#e2e8f0]'
  return (
    <div
      className={`flex min-w-0 flex-col gap-2.5 rounded-2xl border px-5 py-[18px] ${escuro ? 'border-[#1f2937] bg-[#1f2937] text-white' : 'border-[#e2e8f0] bg-white'}`}
    >
      <div className="flex items-center gap-2.5">
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]" style={{ background: fundoIcone }}>
          {icone}
        </span>
        <h2 className="m-0 text-[14px] leading-snug font-semibold">{titulo}</h2>
      </div>
      <div className="flex flex-col gap-[3px]">
        <div className="num text-[30px] leading-[1.1] font-semibold tracking-tight" style={{ color: corValor }}>
          {valor}
        </div>
        <span className={`text-[12px] ${escuro ? 'text-[#94a3b8]' : 'text-[#4b5563]'}`}>{legenda}</span>
      </div>
      {linhas.length > 0 && (
        <div className={`flex flex-col gap-1.5 border-t pt-2.5 ${borda}`}>
          {linhas.map((l) => (
            <div key={l.rotulo} className={`grid grid-cols-[auto_minmax(min-content,1fr)] items-baseline gap-2 text-[12.5px] ${escuro ? 'text-[#cbd5e1]' : 'text-[#4b5563]'}`}>
              <span className="flex min-w-0 flex-col gap-px">
                <span>{l.rotulo}</span>
                {l.detalhe && <span className={`text-[11.5px] ${escuro ? 'text-[#94a3b8]' : 'text-[#64748b]'}`}>{l.detalhe}</span>}
              </span>
              <span className={`num text-right font-semibold ${escuro ? 'text-white' : 'text-[#1f2937]'}`}>{l.valor}</span>
            </div>
          ))}
        </div>
      )}
      {rodape && <div className="mt-auto flex flex-col gap-1.5 pt-1">{rodape}</div>}
    </div>
  )
}

/** Barra fina de progresso do rodapé dos cards. */
export function BarraRodape({ fracao, cor, fundo, texto }: { fracao: number; cor: string; fundo: string; texto: ReactNode }) {
  return (
    <>
      <div className="relative h-1.5 rounded-md" style={{ background: fundo }}>
        <div className="h-full rounded-md" style={{ width: `${Math.max(0, Math.min(1, fracao)) * 100}%`, background: cor }} />
      </div>
      <span className="text-[12px] text-[#4b5563]">{texto}</span>
    </>
  )
}

export function Vazio({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[160px] items-center justify-center rounded-xl border border-dashed border-[#e2e8f0] px-6 text-center text-[13px] text-[#64748b]">
      {children}
    </div>
  )
}

/** Texto longo de ajuda, fechado até a pessoa abrir. */
export function Explicacao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <details className="group rounded-2xl border border-[#e2e8f0] bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3.5 text-[14px] font-semibold [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          <Info size={16} color="#2563eb" aria-hidden />
          {titulo}
        </span>
        <span className="flex shrink-0 items-center gap-1.5 text-[12.5px] font-medium text-[#1d4ed8]">
          <span className="group-open:hidden">{t('Ver Explicação')}</span>
          <ChevronDown size={17} aria-hidden className="transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <div className="border-t border-[#e2e8f0] px-5 py-4">
        <div className="flex max-w-[980px] flex-col gap-2.5 text-[13.5px] leading-relaxed text-[#374151] [&_b]:font-semibold [&_b]:text-[#1f2937] [&_li]:mb-1.5 [&_p]:m-0 [&_ul]:m-0 [&_ul]:list-disc [&_ul]:pl-5">{children}</div>
      </div>
    </details>
  )
}

/** Faixa amarela com um aviso sobre os dados. */
export function Aviso({ acao, children }: { acao?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] border border-[#fde68a] bg-[#fffbeb] px-4 py-2.5 text-[13px] leading-normal text-[#1f2937]">
      <span className="flex min-w-0 items-start gap-2">
        <AlertTriangle size={16} color="#b45309" className="mt-0.5 shrink-0" aria-hidden />
        <span>{children}</span>
      </span>
      {acao}
    </div>
  )
}

/** Linha "rótulo ... valor" de painel. */
export function LinhaValor({ rotulo, valor, detalhe, cor, forte = false }: { rotulo: ReactNode; valor: ReactNode; detalhe?: ReactNode; cor?: string; forte?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-[13px] text-[#4b5563]">
      <span className="min-w-0">
        {rotulo}
        {detalhe && <span className="block text-[11.5px] text-[#64748b]">{detalhe}</span>}
      </span>
      <b className={`num shrink-0 text-right font-semibold ${forte ? 'text-[16px]' : ''}`} style={{ color: cor ?? '#1f2937' }}>
        {valor}
      </b>
    </div>
  )
}

/** Barra dividida em partes, com a soma podendo ficar abaixo do todo. */
export function BarraPartes({ partes, total, altura = 6, fundo = '#eef1f6' }: { partes: { nome: string; valor: number; cor: string }[]; total: number; altura?: number; fundo?: string }) {
  const base = Math.max(total, partes.reduce((s, p) => s + Math.max(0, p.valor), 0)) || 1
  return (
    <div className="flex overflow-hidden rounded-md" style={{ height: altura, background: fundo }}>
      {partes.map((p) => (p.valor > 0 ? <div key={p.nome} title={p.nome} style={{ width: `${(p.valor / base) * 100}%`, background: p.cor }} /> : null))}
    </div>
  )
}
