import { useState } from 'react'
import { Cell, Pie, PieChart } from 'recharts'
import { formatarCompactoValor, formatarPct, formatarValorInteiro } from '@/lib/formato'
import { t } from '@/lib/idioma'

export type FatiaRosca = { nome: string; valor: number; detalhe?: string }

/**
 * Agrupa as fatias além da paleta em "Demais" (última cor). Ordena do maior para o menor.
 * Sem ordenar, a cor é da posição na lista: a fatia zerada sai, e as outras não trocam de cor.
 */
export function fatiasComCor(fatias: FatiaRosca[], paleta: string[], nomeDemais = t('Demais categorias'), ordenar = true) {
  const temValor = (f: FatiaRosca) => f.valor > 0.005
  if (!ordenar && fatias.length <= paleta.length) return fatias.map((f, i) => ({ ...f, cor: paleta[i] })).filter(temValor)
  const positivas = fatias.filter(temValor)
  const ord = ordenar ? positivas.sort((a, b) => b.valor - a.valor) : positivas
  const lista = ord.length > paleta.length ? [...ord.slice(0, paleta.length - 1), { nome: nomeDemais, valor: ord.slice(paleta.length - 1).reduce((s, f) => s + f.valor, 0) }] : ord
  return lista.map((f, i) => ({ ...f, cor: paleta[i] }))
}

export function Rosca({
  fatias,
  paleta,
  rotuloTotal = t('Total'),
  nomeDemais,
  ordenar = true,
}: {
  fatias: FatiaRosca[]
  paleta: string[]
  rotuloTotal?: string
  nomeDemais?: string
  ordenar?: boolean // false: mantém a ordem e a cor de cada fatia (ex.: Fixas × Variáveis)
}) {
  const lista = fatiasComCor(fatias, paleta, nomeDemais, ordenar)
  const total = lista.reduce((s, f) => s + f.valor, 0)
  const [ativo, setAtivo] = useState<number | null>(null)
  if (!lista.length) return <div className="flex h-[150px] items-center justify-center text-[13px] text-[#64748b]">{t('Sem valores no período.')}</div>
  return (
    <div className="flex flex-wrap items-center gap-5">
      <div className="relative h-[150px] w-[150px] shrink-0">
        <PieChart width={150} height={150}>
          <Pie
            data={lista}
            dataKey="valor"
            nameKey="nome"
            innerRadius={50}
            outerRadius={74}
            paddingAngle={lista.length > 1 ? 1.5 : 0}
            stroke="none"
            isAnimationActive={false}
            onMouseEnter={(_, i) => setAtivo(i)}
            onMouseLeave={() => setAtivo(null)}
          >
            {lista.map((f, i) => (
              <Cell key={f.nome} fill={f.cor} opacity={ativo === null || ativo === i ? 1 : 0.45} />
            ))}
          </Pie>
        </PieChart>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[11px] text-[#64748b]">{ativo === null ? rotuloTotal : lista[ativo].nome.slice(0, 16)}</span>
          <span className="num text-[15px] font-semibold">{formatarCompactoValor(ativo === null ? total : lista[ativo].valor)}</span>
        </div>
      </div>
      <ul className="m-0 flex min-w-[200px] flex-1 list-none flex-col gap-2 p-0">
        {lista.map((f, i) => (
          <li key={f.nome} className="flex items-start justify-between gap-3 text-[13px]" onMouseEnter={() => setAtivo(i)} onMouseLeave={() => setAtivo(null)}>
            <span className="flex min-w-0 items-start gap-2">
              <span className="sq mt-[3px]" style={{ background: f.cor }} />
              <span className="min-w-0">
                <span className="block truncate">{f.nome}</span>
                {f.detalhe && <span className="block text-[11.5px] text-[#64748b]">{f.detalhe}</span>}
              </span>
            </span>
            <span className="num text-right whitespace-nowrap">
              {formatarValorInteiro(f.valor)} <b className="font-semibold">({formatarPct(total ? f.valor / total : 0)})</b>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
