import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Area, Bar, CartesianGrid, ComposedChart, LabelList, Line, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts'
import { formatarCompacto, formatarEixo, formatarInteiro, formatarPct } from '@/lib/formato'

export type Serie = {
  chave: string
  nome: string
  cor: string
  corTexto?: string
  tipo: 'barra' | 'linha' | 'area'
  pilha?: string
  tracejada?: boolean
  rotulos?: boolean // padrão: sim (em pilha, só o total)
  corPonto?: (v: number) => string
  eixo?: 'dir' // escala própria (ex.: quantidade), desenhada no topo do gráfico
}

export type Ponto = { chave: string; rotulo: string } & Record<string, number | string>

type Props = {
  dados: Ponto[]
  series: Serie[]
  formato?: 'reais' | 'pct'
  altura?: number
  larguraMin?: number // largura mínima por período (px)
  tooltip: (p: Ponto) => ReactNode
  rolagemChave?: string // muda -> rola até o fim
  corTotalPilha?: string
  onClickSerie?: (chave: string) => void
}

const TOPO = 24
const EIXO_X = 26
const MARGEM_X = 22 // folga para o rótulo do primeiro e do último ponto
const COL_Y = 46

function ticksBonitos(min: number, max: number): number[] {
  if (min === max) {
    if (max === 0) return [0, 1]
    min = Math.min(0, min)
    max = Math.max(0, max)
  }
  const bruto = (max - min) / 4
  const mag = 10 ** Math.floor(Math.log10(bruto))
  const n = bruto / mag
  const passo = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag
  const ini = Math.floor(min / passo + 1e-9) * passo
  const fim = Math.ceil(max / passo - 1e-9) * passo
  const ticks: number[] = []
  for (let t = ini; t <= fim + passo / 2; t += passo) ticks.push(Math.round(t / passo) * passo)
  return ticks
}

function useLargura<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

export function Grafico({ dados, series, formato = 'reais', altura = 284, larguraMin, tooltip, rolagemChave, corTotalPilha, onClickSerie }: Props) {
  const [wrapRef, larguraWrap] = useLargura<HTMLDivElement>()
  const scrollRef = useRef<HTMLDivElement>(null)
  const [scrollX, setScrollX] = useState(0)
  const [ativo, setAtivo] = useState<number | null>(null)

  const temBarra = series.some((s) => s.tipo === 'barra')
  const barrasLado = new Set(series.filter((s) => s.tipo === 'barra').map((s) => s.pilha ?? s.chave)).size
  const minPorPonto = larguraMin ?? (temBarra ? (barrasLado > 1 ? barrasLado * 46 + 10 : 56) : 48)
  const disponivel = Math.max(0, larguraWrap - COL_Y)
  const largura = Math.max(disponivel, dados.length * minPorPonto)

  // totais de pilha (para o domínio e o rótulo do total)
  const pilhas = [...new Set(series.filter((s) => s.pilha).map((s) => s.pilha!))]
  const linhas = dados.map((p) => {
    const r: Ponto = { ...p }
    for (const pl of pilhas) r[`__t_${pl}`] = series.filter((s) => s.pilha === pl).reduce((a, s) => a + (Number(p[s.chave]) || 0), 0)
    return r
  })
  const valores: number[] = [0]
  for (const r of linhas) {
    for (const s of series) if (!s.pilha && s.eixo !== 'dir') valores.push(Number(r[s.chave]) || 0)
    for (const pl of pilhas) valores.push(Number(r[`__t_${pl}`]))
  }
  const ticks = ticksBonitos(Math.min(...valores), Math.max(...valores))
  const yMin = ticks[0]
  const yMax = ticks[ticks.length - 1]
  const maxDir = Math.max(1, ...linhas.flatMap((r) => series.filter((s) => s.eixo === 'dir').map((s) => Number(r[s.chave]) || 0)))
  const plotH = altura - TOPO - EIXO_X
  const y = (v: number) => TOPO + ((yMax - v) / (yMax - yMin)) * plotH

  const fmtEixo = formato === 'pct' ? (v: number) => formatarPct(v, Math.abs(yMax - yMin) < 0.05 ? 1 : 0) : formatarEixo
  const fmtRotulo = (v: unknown) => {
    const n = Number(v)
    if (!n || !Number.isFinite(n)) return ''
    return formato === 'pct' ? formatarPct(n) : formatarCompacto(n)
  }

  /** Rótulo de dados em uma linha só, centrado no topo da barra ou acima do ponto. */
  const rotulo = (cor: string, inteiro = false) =>
    function Rotulo(pr: { x?: number | string; y?: number | string; width?: number | string; value?: unknown }) {
      const txt = inteiro ? (Number(pr.value) > 0 ? formatarInteiro(Number(pr.value)) : '') : fmtRotulo(pr.value)
      if (!txt) return null
      const x = Number(pr.x) + (Number(pr.width) || 0) / 2
      return (
        <text x={x} y={Number(pr.y) - 6} textAnchor="middle" fontSize={10.5} fontWeight={600} fill={cor}>
          {txt}
        </text>
      )
    }

  /** Total da pilha, desenhado só no segmento mais alto que não é zero (o de cima pode estar vazio). */
  const rotuloPilha = (s: Serie, cor: string) =>
    function RotuloPilha(pr: { x?: number | string; y?: number | string; width?: number | string; value?: unknown; index?: number }) {
      const linha = linhas[pr.index ?? -1]
      if (!linha) return null
      const naPilha = series.filter((x) => x.pilha === s.pilha)
      const topoNaoZero = [...naPilha].reverse().find((x) => Math.abs(Number(linha[x.chave]) || 0) > 0.005)
      if (topoNaoZero?.chave !== s.chave) return null
      return rotulo(cor)(pr)
    }

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el) {
      el.scrollLeft = el.scrollWidth
      setScrollX(el.scrollLeft)
    }
  }, [rolagemChave, dados.length, largura])

  const ultimaDaPilha = new Map(pilhas.map((pl) => [pl, series.filter((s) => s.pilha === pl).at(-1)!.chave]))
  const banda = (largura - 2 * MARGEM_X) / Math.max(1, dados.length)
  const xCentro = ativo !== null ? MARGEM_X + banda * (ativo + 0.5) : 0
  const xTela = COL_Y + xCentro - scrollX
  const tipEsquerda = xTela > larguraWrap / 2

  return (
    <div ref={wrapRef} className="relative flex items-stretch" onMouseLeave={() => setAtivo(null)}>
      <div aria-hidden className="relative shrink-0" style={{ width: COL_Y, height: altura }}>
        {ticks.map((t) => (
          <span key={t} className="ax num" style={{ left: 0, top: y(t), transform: 'translateY(-50%)' }}>
            {fmtEixo(t)}
          </span>
        ))}
      </div>
      <div ref={scrollRef} className="scroller" onScroll={(e) => setScrollX(e.currentTarget.scrollLeft)}>
        {largura > 0 && (
          <ComposedChart
            width={largura}
            height={altura}
            data={linhas}
            margin={{ top: TOPO, right: MARGEM_X, bottom: 0, left: MARGEM_X }}
            barGap={3}
            barCategoryGap="14%"
            onMouseMove={(st) => {
              const i = st?.activeTooltipIndex
              setAtivo(i === undefined || i === null ? null : Number(i))
            }}
            onMouseLeave={() => setAtivo(null)}
            accessibilityLayer
          >
            <CartesianGrid vertical={false} stroke="#e2e8f0" horizontalPoints={ticks.map(y)} />
            <XAxis
              dataKey="rotulo"
              interval={0}
              height={EIXO_X}
              tickLine={{ stroke: '#e2e8f0' }}
              axisLine={{ stroke: '#e2e8f0' }}
              tick={{ fontSize: 11, fill: '#64748b' }}
            />
            <YAxis hide domain={[yMin, yMax]} ticks={ticks} />
            {series.some((s) => s.eixo === 'dir') && <YAxis yAxisId="dir" hide domain={[-maxDir * 3.2, maxDir * 1.05]} />}
            {yMin < 0 && <ReferenceLine y={0} stroke="#94a3b8" />}
            <Tooltip content={() => null} cursor={temBarra ? { fill: '#eef1f6' } : { stroke: '#cbd5e1' }} isAnimationActive={false} />
            {series.map((s) => {
              const rotulos = s.rotulos ?? true
              const texto = s.corTexto ?? s.cor
              if (s.tipo === 'barra') {
                const topo = s.pilha ? ultimaDaPilha.get(s.pilha) === s.chave : true
                return (
                  <Bar
                    key={s.chave}
                    dataKey={s.chave}
                    name={s.nome}
                    fill={s.cor}
                    stackId={s.pilha}
                    radius={s.pilha && !topo ? 0 : 4}
                    maxBarSize={44}
                    isAnimationActive={false}
                    onClick={onClickSerie ? () => onClickSerie(s.chave) : undefined}
                    style={onClickSerie ? { cursor: 'pointer' } : undefined}
                  >
                    {rotulos && !s.pilha && <LabelList dataKey={s.chave} content={rotulo(texto)} />}
                    {rotulos && s.pilha && (
                      <LabelList dataKey={`__t_${s.pilha}`} content={rotuloPilha(s, corTotalPilha ?? texto)} />
                    )}
                  </Bar>
                )
              }
              if (s.tipo === 'area')
                return (
                  <Area
                    key={s.chave}
                    dataKey={s.chave}
                    name={s.nome}
                    type="linear"
                    stroke={s.cor}
                    strokeWidth={2}
                    fill={s.cor}
                    fillOpacity={0.14}
                    dot={false}
                    activeDot={{ r: 4, fill: s.cor, stroke: '#fff' }}
                    isAnimationActive={false}
                  >
                    {rotulos && <LabelList dataKey={s.chave} content={rotulo(texto)} />}
                  </Area>
                )
              return (
                <Line
                  key={s.chave}
                  yAxisId={s.eixo === 'dir' ? 'dir' : 0}
                  dataKey={s.chave}
                  name={s.nome}
                  type="linear"
                  stroke={s.cor}
                  strokeWidth={2}
                  strokeDasharray={s.tracejada ? '5 4' : undefined}
                  dot={
                    s.corPonto
                      ? (pr: { cx?: number; cy?: number; value?: number; index?: number }) => (
                          <circle key={pr.index} cx={pr.cx} cy={pr.cy} r={3.5} fill={s.corPonto!(Number(pr.value))} stroke="#fff" strokeWidth={1.5} />
                        )
                      : false
                  }
                  activeDot={{ r: 4, fill: s.cor, stroke: '#fff' }}
                  isAnimationActive={false}
                >
                  {rotulos && (
                    <LabelList
                      dataKey={s.chave}
                      content={
                        s.corPonto
                          ? (pr) => {
                              const v = Number(pr.value)
                              const txt = fmtRotulo(v)
                              if (!txt) return null
                              return (
                                <text x={Number(pr.x)} y={Number(pr.y) + (v < 0 ? 16 : -8)} textAnchor="middle" fontSize={10.5} fontWeight={600} fill={s.corPonto!(v)}>
                                  {txt}
                                </text>
                              )
                            }
                          : rotulo(texto, s.eixo === 'dir')
                      }
                    />
                  )}
                </Line>
              )
            })}
          </ComposedChart>
        )}
      </div>
      {ativo !== null && linhas[ativo] && (
        <div className="tip" style={{ left: xTela + (tipEsquerda ? -14 : 14), top: 8, transform: tipEsquerda ? 'translateX(-100%)' : undefined }}>
          {tooltip(linhas[ativo])}
        </div>
      )}
    </div>
  )
}

/** Conteúdo padrão de tooltip: título (período) e linhas "■ Nome ...... valor". */
export function TipConteudo({ titulo, linhas }: { titulo: string; linhas: { nome: string; cor?: string; valor: string; tracejado?: boolean }[] }) {
  return (
    <>
      <div className="mb-1.5">{titulo}</div>
      {linhas.map((l) => (
        <div key={l.nome} className="flex justify-between gap-3.5">
          <span className="inline-flex items-center gap-1.5">
            {l.cor &&
              (l.tracejado ? (
                <span className="inline-block w-3 border-t-2 border-dashed" style={{ borderColor: l.cor }} />
              ) : (
                <span className="inline-block h-[9px] w-[9px] rounded-[3px]" style={{ background: l.cor }} />
              ))}
            {l.nome}
          </span>
          <b>{l.valor}</b>
        </div>
      ))}
    </>
  )
}
