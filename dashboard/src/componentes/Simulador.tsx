import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Chip } from './Listas'

/** Valores prontos para um campo, em botões pequenos. */
export function Atalhos({ rotulo, valor, onChange, opcoes }: { rotulo: string; valor: number; onChange: (v: number) => void; opcoes: { valor: number; rotulo: string }[] }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button key={o.rotulo} type="button" className="pill" aria-pressed={Math.abs(valor - o.valor) < 1e-6} onClick={() => onChange(o.valor)}>
          {o.rotulo}
        </button>
      ))}
    </div>
  )
}

/** Campo de simulador com os atalhos embaixo. */
export const ComAtalhos = ({ children }: { children: ReactNode }) => <div className="flex min-w-0 flex-col gap-2">{children}</div>

/** Resultado em destaque: rótulo, valor e explicação curta. */
export function Quadro({ rotulo, valor, detalhe, cor }: { rotulo: string; valor: ReactNode; detalhe?: ReactNode; cor?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-xl border border-[#e2e8f0] px-3.5 py-3">
      <span className="text-[12px] text-[#4b5563]">{rotulo}</span>
      <b className="num text-[17px] leading-tight font-semibold" style={{ color: cor ?? '#1f2937' }}>
        {valor}
      </b>
      {detalhe && <span className="text-[11.5px] leading-snug text-[#64748b]">{detalhe}</span>}
    </div>
  )
}

/** `min`: largura mínima de cada quadro; com 260, quatro quadros ficam em 2 × 2. */
export const Quadros = ({ children, min = 200 }: { children: ReactNode; min?: number }) => (
  <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(${min}px, 100%), 1fr))` }}>
    {children}
  </div>
)

/** Conclusão da simulação: chip e uma frase. */
export function Conclusao({ chip, cores, children }: { chip: string; cores: { cor: string; fundo: string }; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5" role="status">
      <Chip {...cores}>{chip}</Chip>
      <span className="min-w-0 flex-1 basis-[260px] text-[13px] leading-normal text-[#1f2937]">{children}</span>
    </div>
  )
}

export function ComoFeito({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <details className="group rounded-xl bg-[#f4f5fa] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[#4b5563]">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-semibold text-[#1f2937] [&::-webkit-details-marker]:hidden">
        {titulo}
        <ChevronDown size={15} aria-hidden className="transition-transform group-open:rotate-180" />
      </summary>
      <p className="m-0 mt-2">{children}</p>
    </details>
  )
}
