import { useId, useState, type ReactNode } from 'react'
import { formatarNumero, lerNumero } from '@/lib/formato'

function Moldura({ rotulo, dica, id, children }: { rotulo: string; dica?: ReactNode; id: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-[12px] font-semibold text-[#4b5563]">
        {rotulo}
      </label>
      {children}
      {dica && <span className="text-[11.5px] leading-snug text-[#64748b]">{dica}</span>}
    </div>
  )
}

/** Número no formato da pessoa. Vale a cada tecla; fora dos limites, fica no limite mais próximo. */
export function CampoNumero({
  rotulo,
  valor,
  onChange,
  min = 0,
  max = Infinity,
  inteiro = false,
  dica,
  desligado = false,
}: {
  rotulo: string
  valor: number
  onChange: (v: number) => void
  min?: number
  max?: number
  inteiro?: boolean
  dica?: ReactNode
  desligado?: boolean
}) {
  const id = useId()
  const [texto, setTexto] = useState<string | null>(null) // null: fora do campo, mostra o valor formatado
  const mudar = (s: string) => {
    setTexto(s)
    const n = lerNumero(s)
    if (n !== null) onChange(Math.min(max, Math.max(min, inteiro ? Math.round(n) : n)))
  }
  return (
    <Moldura rotulo={rotulo} dica={dica} id={id}>
      <input
        id={id}
        className="campo num"
        inputMode="decimal"
        autoComplete="off"
        disabled={desligado}
        value={texto ?? formatarNumero(valor)}
        onFocus={(e) => {
          setTexto(formatarNumero(valor))
          e.currentTarget.select()
        }}
        onChange={(e) => mudar(e.target.value)}
        onBlur={() => setTexto(null)}
      />
    </Moldura>
  )
}

export function CampoTexto({ rotulo, valor, onChange, tipo = 'text', dica }: { rotulo: string; valor: string; onChange: (v: string) => void; tipo?: 'text' | 'date'; dica?: ReactNode }) {
  const id = useId()
  return (
    <Moldura rotulo={rotulo} dica={dica} id={id}>
      <input id={id} className="campo" type={tipo} autoComplete="off" value={valor} onChange={(e) => onChange(e.target.value)} />
    </Moldura>
  )
}

/** `grupo`: junta as opções sob um título (ex.: subcategorias de cada categoria). */
export type OpcaoLista = { valor: string; rotulo: string; grupo?: string }

export function CampoLista({ rotulo, valor, onChange, opcoes, dica }: { rotulo: string; valor: string; onChange: (v: string) => void; opcoes: OpcaoLista[]; dica?: ReactNode }) {
  const id = useId()
  const grupos = [...new Set(opcoes.map((o) => o.grupo ?? ''))]
  const desenhar = (os: OpcaoLista[]) =>
    os.map((o) => (
      <option key={o.valor} value={o.valor}>
        {o.rotulo}
      </option>
    ))
  return (
    <Moldura rotulo={rotulo} dica={dica} id={id}>
      <select id={id} className="campo" value={valor} onChange={(e) => onChange(e.target.value)}>
        {grupos.map((g) =>
          g ? (
            <optgroup key={g} label={g}>
              {desenhar(opcoes.filter((o) => o.grupo === g))}
            </optgroup>
          ) : (
            desenhar(opcoes.filter((o) => !o.grupo))
          ),
        )}
      </select>
    </Moldura>
  )
}

/** Botões lado a lado, um escolhido. */
export function Opcoes<T extends string | number>({ rotulo, valor, onChange, opcoes, mostrarRotulo = false, dica }: { rotulo: string; valor: T; onChange: (v: T) => void; opcoes: { valor: T; rotulo: string }[]; mostrarRotulo?: boolean; dica?: ReactNode }) {
  const botoes = (
    <div className="seg flex-wrap" role="group" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button key={o.valor} type="button" aria-pressed={valor === o.valor} onClick={() => onChange(o.valor)}>
          {o.rotulo}
        </button>
      ))}
    </div>
  )
  if (!mostrarRotulo) return botoes
  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <span className="text-[12px] font-semibold text-[#4b5563]">{rotulo}</span>
      {botoes}
      {dica && <span className="text-[11.5px] leading-snug text-[#64748b]">{dica}</span>}
    </div>
  )
}

export function Marcador({ marcado, onChange, children }: { marcado: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="chk">
      <input type="checkbox" checked={marcado} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  )
}
