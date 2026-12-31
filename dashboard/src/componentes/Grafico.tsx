import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Area, Bar, CartesianGrid, ComposedChart, LabelList, Line, Rectangle, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts'
import { formatarCompacto, formatarEixo, formatarInteiro, formatarPct } from '@/lib/formato'
import { t } from '@/lib/idioma'
import { janela } from '@/lib/janela'

export type Serie = {
  chave: string
  nome: string
  cor: string
  corTexto?: string
  tipo: 'barra' | 'linha' | 'area' | 'faixa' // faixa: barra solta, de `<chave>_de` até `<chave>_ate`; o rótulo é o valor de `<chave>`
  pilha?: string
  tracejada?: boolean
  rotulos?: boolean // padrão: sim (em pilha, só o total)
  corPonto?: (v: number) => string
  rotuloAbaixo?: (v: number, p: Ponto) => boolean // rótulo embaixo do ponto ou da faixa (padrão: valor negativo com corPonto e, em linha única, vale)
  corBarra?: (p: Ponto) => string // cor de cada barra, quando depende do valor
  padrao?: 'hachura' | 'contorno' // barra riscada com contorno escuro, ou clara com borda tracejada
  ligar?: 'proxima' | 'proximoPeriodo' // faixa: linha até a barra seguinte (cascata)
  eixo?: 'dir' // escala própria (ex.: quantidade), desenhada no topo do gráfico
}

/** Sem valor num período (undefined), a linha para ali: é como a parte realizada termina e a projeção começa. */
export type Ponto = { chave: string; rotulo: string } & Record<string, number | string | undefined>

export type Referencia = { valor: number; nome: string; cor?: string }

type Props = {
  dados: Ponto[]
  series: Serie[]
  formato?: 'reais' | 'pct'
  altura?: number
  larguraMin?: number // largura mínima por período (px); se o rótulo não couber nela, aparece de tantos em tantos períodos
  tooltip: (p: Ponto) => ReactNode
  rolagemChave?: string // muda -> rola até o fim (ou até `hoje`)
  referencias?: Referencia[] // linhas horizontais tracejadas (ex.: limite de 30%)
  hoje?: string // chave do período de hoje: linha vertical, e o gráfico abre perto dela
  doInicio?: boolean // projeção: abre no primeiro período, e não no último
  corTotalPilha?: string
  onClickSerie?: (chave: string) => void
}

const TOPO = 24
const EIXO_X = 26
const MARGEM_X = 22 // folga para o rótulo do primeiro e do último ponto, quando o período é estreito
const COL_Y = 46
const FOLGA = 8 // do ponto ao rótulo dele
const CONTORNO = { stroke: '#ffffff', strokeWidth: 3, strokeLinejoin: 'round', paintOrder: 'stroke' } as const // o rótulo continua legível sobre uma linha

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

export function Grafico({ dados, series, formato = 'reais', altura = 284, larguraMin, tooltip, rolagemChave, referencias = [], hoje, doInicio = false, corTotalPilha, onClickSerie }: Props) {
  const idPadrao = useId().replace(/\W/g, '')
  const [wrapRef, larguraWrap] = useLargura<HTMLDivElement>()
  const scrollRef = useRef<HTMLDivElement>(null)
  const [scrollX, setScrollX] = useState(0)
  const [ativo, setAtivo] = useState<number | null>(null)

  const ehBarra = (s: Serie) => s.tipo === 'barra' || s.tipo === 'faixa'
  const temBarra = series.some(ehBarra)
  const barrasLado = new Set(series.filter(ehBarra).map((s) => s.pilha ?? s.chave)).size
  const doRotulo = 6.4 * Math.max(0, ...dados.map((p) => p.rotulo.length)) + 8 // "26 Sem 42" pede mais espaço que "Jan/26"
  const minPorPonto = larguraMin ?? Math.max(doRotulo, temBarra ? (barrasLado > 1 ? barrasLado * 50 + 12 : 56) : 48)
  const disponivel = Math.max(0, larguraWrap - COL_Y)
  const n = Math.max(1, dados.length)
  const rola = n * minPorPonto > disponivel
  const margem = rola && minPorPonto >= 44 ? 0 : MARGEM_X
  // com rolagem, a largura do período é tal que a borda cai entre dois deles: nenhum aparece cortado
  const banda = rola ? (disponivel - margem) / Math.max(1, Math.floor((disponivel - margem) / minPorPonto)) : (disponivel - 2 * margem) / n
  const largura = 2 * margem + banda * n
  const passoRotulo = Math.max(1, Math.ceil(doRotulo / Math.max(1, banda)))
  // com rolagem, só o trecho [de, ate) vira desenho: o que se vê e uma folga
  const [de, ate] = rola && banda > 0 ? janela(dados.length, disponivel / banda, Math.max(0, scrollX - margem) / banda, passoRotulo) : [0, dados.length]
  const inicioX = banda * de
  /** O recharts numera a partir do começo do trecho. */
  const indice = (i: number | undefined) => (i === undefined ? -1 : de + i)

  // totais de pilha (para o domínio e o rótulo do total)
  const pilhas = [...new Set(series.filter((s) => s.pilha).map((s) => s.pilha!))]
  const linhas = dados.map((p) => {
    const r: Ponto = { ...p }
    for (const pl of pilhas) r[`__t_${pl}`] = series.filter((s) => s.pilha === pl).reduce((a, s) => a + (Number(p[s.chave]) || 0), 0)
    return r
  })
  const valores: number[] = [0, ...referencias.map((r) => r.valor)]
  for (const r of linhas) {
    for (const s of series) {
      if (s.pilha || s.eixo === 'dir') continue
      if (s.tipo === 'faixa') valores.push(Number(r[`${s.chave}_de`]) || 0, Number(r[`${s.chave}_ate`]) || 0)
      else valores.push(Number(r[s.chave]) || 0)
    }
    for (const pl of pilhas) valores.push(Number(r[`__t_${pl}`]))
  }
  // com a linha de quantidade no topo, sobra um respiro para ela não cruzar as barras
  const ticks = ticksBonitos(Math.min(...valores), Math.max(...valores) * (series.some((s) => s.eixo === 'dir') ? 1.2 : 1))
  const yMin = ticks[0]
  const yMax = ticks[ticks.length - 1]
  const maxDir = Math.max(1, ...linhas.flatMap((r) => series.filter((s) => s.eixo === 'dir').map((s) => Number(r[s.chave]) || 0)))
  const plotH = altura - TOPO - EIXO_X
  const y = (v: number) => TOPO + ((yMax - v) / (yMax - yMin)) * plotH

  const casas = ticks.every((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6) ? 0 : 1
  const fmtEixo = formato === 'pct' ? (v: number) => formatarPct(v, casas) : formatarEixo
  const fmtRotulo = (v: unknown) => {
    const n = Number(v)
    if (!n || !Number.isFinite(n)) return ''
    return formato === 'pct' ? formatarPct(n) : formatarCompacto(n)
  }

  /** Rótulo de dados em uma linha só, centrado no topo da barra (embaixo, quando ela desce do zero) ou acima do ponto. */
  const rotulo = (cor: string, inteiro = false) =>
    function Rotulo(pr: { x?: number | string; y?: number | string; width?: number | string; height?: number | string; value?: unknown }) {
      const txt = inteiro ? (Number(pr.value) > 0 ? formatarInteiro(Number(pr.value)) : '') : fmtRotulo(pr.value)
      if (!txt) return null
      const x = Number(pr.x) + (Number(pr.width) || 0) / 2
      const abaixo = Number(pr.height) < 0 && Number(pr.y) + 16 < altura - EIXO_X
      const dentro = Number(pr.height) < 0 && !abaixo // sem espaço até o eixo: na ponta da barra, em branco
      return (
        <text x={x} y={Number(pr.y) + (abaixo ? 14 : -6)} textAnchor="middle" fontSize={10.5} fontWeight={600} fill={dentro ? '#ffffff' : cor} {...(dentro ? {} : CONTORNO)}>
          {txt}
        </text>
      )
    }

  /** Rótulo de faixa: em cima da barra ou, quando a série pede, embaixo (cascata que desce). */
  const rotuloFaixa = (s: Serie) =>
    function RotuloFaixa(pr: { x?: number | string; y?: number | string; width?: number | string; height?: number | string; value?: unknown; index?: number }) {
      const linha = linhas[indice(pr.index)]
      if (!linha) return null
      const abaixo = s.rotuloAbaixo?.(Number(pr.value), linha)
      return rotulo(s.corTexto ?? s.cor)({ ...pr, y: Number(pr.y) + (abaixo ? Math.abs(Number(pr.height)) + 19 : 0) })
    }

  const linhaUnica = !temBarra && series.filter((s) => s.rotulos !== false).length === 1
  const yDe = (s: Serie, i: number) => (typeof linhas[i]?.[s.chave] === 'number' ? y(Number(linhas[i][s.chave])) : null)
  /** Num vale, a linha sobe para os dois lados e passaria por cima do rótulo: ele vai embaixo. Num pico, em cima. */
  const pelaForma = (s: Serie, i: number): boolean | null => {
    if (!linhaUnica) return null
    const aqui = yDe(s, i)!
    const vizinhos = [yDe(s, i - 1), yDe(s, i + 1)].filter((a) => a !== null)
    if (!vizinhos.length) return null
    return vizinhos.every((a) => a < aqui) ? true : vizinhos.every((a) => a > aqui) ? false : null
  }
  /** Numa subida ou descida forte, o rótulo se afasta do lado por onde a linha passa. */
  const desvio = (s: Serie, i: number, abaixo: boolean, metade: number) => {
    if (!linhaUnica) return 0
    const aqui = yDe(s, i)!
    const livre = (j: number) => {
      const vizinho = yDe(s, j)
      const naDirecao = vizinho === null ? 0 : abaixo ? vizinho - aqui : aqui - vizinho
      return naDirecao > 0 ? Math.min(metade, (FOLGA * banda) / naDirecao) : metade
    }
    return livre(i + 1) - livre(i - 1)
  }
  const naReferencia = (alturaPonto: number, abaixo: boolean) =>
    referencias.some((r) => {
      const d = (y(r.valor) - alturaPonto) * (abaixo ? 1 : -1)
      return d > 0 && d < FOLGA + 12
    })

  /** Rótulo de linha ou área: embaixo do ponto quando a série pede ou num vale, e com a cor do ponto. */
  const rotuloLinha = (s: Serie) => {
    const cor = s.corTexto ?? s.cor
    if (s.eixo === 'dir' && passoRotulo === 1) return rotulo(cor, true)
    return function RotuloLinha(pr: { x?: number | string; y?: number | string; value?: unknown; index?: number }) {
      const v = Number(pr.value)
      const i = indice(pr.index)
      const linha = linhas[i]
      const txt = i % passoRotulo ? '' : fmtRotulo(v)
      if (!txt || !linha) return null
      const [px, py, metade] = [Number(pr.x), Number(pr.y), txt.length * 2.75]
      const quer = s.rotuloAbaixo ? s.rotuloAbaixo(v, linha) : (pelaForma(s, i) ?? (!!s.corPonto && v < 0))
      const lados = [quer, !quer].map((abaixo) => ({ abaixo, x: px + desvio(s, i, abaixo, metade) })).filter((l) => !l.abaixo || py + 12 < altura - EIXO_X) // embaixo, sem cair sobre os meses
      const inteiro = (x: number) => inicioX + px < scrollX || inicioX + x - metade >= scrollX // na borda da rolagem, sem ficar cortado
      const { abaixo, x } = lados.find((l) => inteiro(l.x) && !naReferencia(py, l.abaixo)) ?? lados[0]
      return (
        <text x={x} y={py + (abaixo ? FOLGA + 8 : -FOLGA)} textAnchor="middle" fontSize={10.5} fontWeight={600} fill={s.corPonto?.(v) ?? cor} {...CONTORNO}>
          {txt}
        </text>
      )
    }
  }

  /** Total da pilha, desenhado só no segmento mais alto que não é zero (o de cima pode estar vazio). */
  const rotuloPilha = (s: Serie, cor: string) =>
    function RotuloPilha(pr: { x?: number | string; y?: number | string; width?: number | string; value?: unknown; index?: number }) {
      const linha = linhas[indice(pr.index)]
      if (!linha) return null
      const naPilha = series.filter((x) => x.pilha === s.pilha)
      const topoNaoZero = [...naPilha].reverse().find((x) => Math.abs(Number(linha[x.chave]) || 0) > 0.005)
      if (topoNaoZero?.chave !== s.chave) return null
      return rotulo(cor)(pr)
    }

  const indiceHoje = hoje ? dados.findIndex((p) => p.chave === hoje) : -1
  const xHoje = indiceHoje < 0 ? null : margem + banda * (indiceHoje + 0.5)
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el) {
      const antesDeHoje = xHoje === null ? 0 : Math.round((xHoje - el.clientWidth * 0.45 - margem) / banda)
      el.scrollLeft = doInicio ? 0 : xHoje === null ? el.scrollWidth : antesDeHoje > 0 ? margem + antesDeHoje * banda : 0
      setScrollX(el.scrollLeft)
    }
  }, [rolagemChave, dados.length, largura, banda, margem, xHoje, doInicio])

  const ultimaDaPilha = new Map(pilhas.map((pl) => [pl, series.filter((s) => s.pilha === pl).at(-1)!.chave]))

  /** Barra com cor por valor, hachura, contorno ou linha de ligação. Sem nada disso, a barra padrão do recharts. */
  const forma = (s: Serie) =>
    function Forma(pr: { x?: number; y?: number; width?: number; height?: number; index?: number; fill?: string }) {
      const i = indice(pr.index)
      const linha = linhas[i]
      if (!linha) return null
      const cor = s.corBarra?.(linha) ?? s.cor
      const [x, larg] = [Number(pr.x), Number(pr.width)]
      const estilo =
        s.padrao === 'hachura'
          ? { fill: `url(#${idPadrao}-${s.chave})`, stroke: '#1f2937', strokeWidth: 1.2 }
          : s.padrao === 'contorno'
            ? { fill: cor, fillOpacity: 0.16, stroke: cor, strokeWidth: 1, strokeDasharray: '3 3' }
            : { fill: cor }
      const fim = Number(linha[`${s.chave}_ate`])
      const passo = s.ligar === 'proxima' ? larg + 3 : banda - (barrasLado - 1) * (larg + 3)
      return (
        <g>
          <Rectangle {...pr} {...estilo} />
          {s.ligar && Number.isFinite(fim) && (s.ligar === 'proxima' || i < linhas.length - 1) && <line x1={x} x2={x + passo + larg} y1={y(fim)} y2={y(fim)} stroke="#94a3b8" strokeWidth={1} />}
        </g>
      )
    }
  const temForma = (s: Serie) => !!(s.corBarra || s.padrao || s.ligar)

  /** Ponto sozinho (sem vizinho na mesma série) não vira linha: sem a bolinha, ele não apareceria. */
  const pontoDe = (s: Serie) =>
    function PontoDaLinha(pr: { cx?: number; cy?: number; value?: unknown; index?: number }) {
      const i = indice(pr.index)
      const tem = (j: number) => linhas[j] !== undefined && linhas[j][s.chave] !== undefined
      if (pr.cx == null || pr.cy == null || !tem(i) || !(s.corPonto || (!tem(i - 1) && !tem(i + 1)))) return <g key={i} />
      return <circle key={i} cx={pr.cx} cy={pr.cy} r={3.5} fill={s.corPonto?.(Number(linhas[i][s.chave])) ?? s.cor} stroke="#fff" strokeWidth={1.5} />
    }
  const xCentro = ativo !== null ? margem + banda * (ativo + 0.5) : 0
  const xTela = COL_Y + xCentro - scrollX
  const tipEsquerda = xTela > larguraWrap / 2

  return (
    <div ref={wrapRef} className="relative flex items-stretch" onMouseLeave={() => setAtivo(null)}>
      <div aria-hidden className="relative shrink-0" style={{ width: COL_Y, height: altura }}>
        {ticks.map((v) => (
          <span key={v} className="ax num" style={{ left: 0, top: y(v), transform: 'translateY(-50%)' }}>
            {fmtEixo(v)}
          </span>
        ))}
      </div>
      <div ref={scrollRef} className="scroller" onScroll={(e) => setScrollX(e.currentTarget.scrollLeft)}>
        {disponivel > 2 * MARGEM_X && (
          <div className="relative" style={{ width: largura, height: altura }}>
            <div className="absolute top-0" style={{ left: inicioX }}>
              <ComposedChart
                key={de}
                width={2 * margem + banda * (ate - de)}
                height={altura}
                data={linhas.slice(de, ate)}
                margin={{ top: TOPO, right: margem, bottom: 0, left: margem }}
                barGap={3}
                barCategoryGap="14%"
                onMouseMove={(st) => {
                  const i = st?.activeTooltipIndex
                  setAtivo(i === undefined || i === null ? null : de + Number(i))
                }}
                onMouseLeave={() => setAtivo(null)}
                accessibilityLayer
              >
                <defs>
                  {series
                    .filter((s) => s.padrao === 'hachura')
                    .map((s) => (
                      <pattern key={s.chave} id={`${idPadrao}-${s.chave}`} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                        <rect width={6} height={6} fill="#ffffff" />
                        <rect width={3.4} height={6} fill={s.cor} />
                      </pattern>
                    ))}
                </defs>
                <CartesianGrid vertical={false} stroke="#e2e8f0" horizontalPoints={ticks.map(y)} />
                <XAxis
                  dataKey="rotulo"
                  scale="band"
                  interval={passoRotulo - 1}
                  height={EIXO_X}
                  tickLine={{ stroke: '#e2e8f0' }}
                  axisLine={{ stroke: '#e2e8f0' }}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                />
                <YAxis hide domain={[yMin, yMax]} ticks={ticks} />
                {series.some((s) => s.eixo === 'dir') && <YAxis yAxisId="dir" hide domain={[-maxDir * 3.2, maxDir * 1.05]} />}
                {yMin < 0 && <ReferenceLine y={0} stroke="#94a3b8" />}
                {referencias.map((r) => (
                  <ReferenceLine key={r.nome} y={r.valor} stroke={r.cor ?? '#1f2937'} strokeDasharray="6 4" />
                ))}
                {indiceHoje >= de && indiceHoje < ate && (
                  <ReferenceLine x={dados[indiceHoje].rotulo} stroke="#64748b" strokeDasharray="3 3" label={{ value: t('Hoje'), position: 'insideTopLeft', dy: -TOPO + 4, fontSize: 11, fill: '#4b5563' }} />
                )}
                <Tooltip content={() => null} cursor={temBarra ? { fill: '#eef1f6' } : { stroke: '#cbd5e1' }} isAnimationActive={false} />
                {series.map((s) => {
                  const rotulos = s.rotulos ?? true
                  const texto = s.corTexto ?? s.cor
                  if (ehBarra(s)) {
                    const topo = s.pilha ? ultimaDaPilha.get(s.pilha) === s.chave : true
                    return (
                      <Bar
                        key={s.chave}
                        dataKey={s.tipo === 'faixa' ? (p: Ponto) => [Number(p[`${s.chave}_de`]) || 0, Number(p[`${s.chave}_ate`]) || 0].sort((a, b) => a - b) : s.chave}
                        name={s.nome}
                        fill={s.cor}
                        stackId={s.pilha}
                        radius={s.pilha && !topo ? 0 : 4}
                        maxBarSize={44}
                        isAnimationActive={false}
                        shape={temForma(s) ? forma(s) : undefined}
                        onClick={onClickSerie ? () => onClickSerie(s.chave) : undefined}
                        style={onClickSerie ? { cursor: 'pointer' } : undefined}
                      >
                        {rotulos && !s.pilha && <LabelList dataKey={s.chave} content={s.tipo === 'faixa' ? rotuloFaixa(s) : rotulo(texto)} />}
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
                        dot={pontoDe(s)}
                        activeDot={{ r: 4, fill: s.cor, stroke: '#fff' }}
                        isAnimationActive={false}
                      >
                        {rotulos && <LabelList dataKey={s.chave} content={rotuloLinha(s)} />}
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
                      dot={pontoDe(s)}
                      activeDot={{ r: 4, fill: s.cor, stroke: '#fff' }}
                      isAnimationActive={false}
                    >
                      {rotulos && <LabelList dataKey={s.chave} content={rotuloLinha(s)} />}
                    </Line>
                  )
                })}
              </ComposedChart>
            </div>
          </div>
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
