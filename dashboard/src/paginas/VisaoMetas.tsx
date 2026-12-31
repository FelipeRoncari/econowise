import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useDados } from '@/dados/contexto'
import { CardPainel, Vazio } from '@/componentes/base'
import { CardGrafico } from '@/componentes/Blocos'
import { Marcador } from '@/componentes/Campos'
import { TipConteudo, type Ponto, type Serie } from '@/componentes/Grafico'
import { BarraUso, Chip } from '@/componentes/Listas'
import { antes } from '@/calc/financas'
import { metas, type MetaCalculada } from '@/calc/metas'
import { pontos } from '@/calc/pontos'
import { COR, PALETA_METAS } from '@/lib/cores'
import { comPct, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { t } from '@/lib/idioma'
import { CHIP_META, NOME_META } from '@/lib/nomes'
import type { Agrupamento } from '@/lib/periodos'

const R = formatarValorInteiro
const PRINCIPAIS = 3
/** Depois destas, a cor se repetiria: ficam para a página Metas e Sonhos. */
const NO_GRAFICO = PALETA_METAS.length - 1

export function SecaoMetas({ hoje }: { hoje: string }) {
  const { dados, periodo } = useDados()
  const m = useMemo(() => metas(dados, hoje), [dados, hoje])
  const opcoes = useMemo(() => m.abertas.slice(0, NO_GRAFICO), [m])
  const [fora, setFora] = useState<string[]>([])
  const [acumulada, setAcumulada] = useState(true)
  const visiveis = useMemo(() => opcoes.map((x, i) => ({ x, cor: PALETA_METAS[i] })).filter(({ x }) => !fora.includes(x.id)), [opcoes, fora])
  const montar = useCallback(
    (agr: Agrupamento): Ponto[] => {
      // sem um investimento só dela, da meta só se sabe quanto há hoje
      const saldo = (x: MetaCalculada, dia: string) => (x.serie ? x.serie.saldo(dia) : dia >= hoje ? x.guardado : 0)
      return pontos(periodo, agr, (_, ini, fim) => Object.fromEntries(visiveis.map(({ x }, i) => [`m${i}`, acumulada ? saldo(x, fim) : x.serie ? x.serie.saldo(fim) - x.serie.saldo(antes(ini)) : 0])))
    },
    [periodo, visiveis, acumulada, hoje],
  )
  const verTodas = (
    <Link to="/metas" className="text-[13px] font-semibold whitespace-nowrap text-[#1d4ed8]">
      {t('Ver Todas')}
    </Link>
  )
  if (!m.abertas.length)
    return (
      <CardPainel titulo={t('Metas e Sonhos')} subtitulo={t('As Principais Metas em Andamento')} controles={verTodas}>
        <Vazio>{t('Nenhuma meta em andamento. Em Metas e Sonhos, clique em Nova Meta.')}</Vazio>
      </CardPainel>
    )
  const semHistorico = visiveis.filter(({ x }) => !x.serie).map(({ x }) => x.nome)
  const demais = m.abertas.length - PRINCIPAIS
  return (
    <div className="flex flex-wrap gap-4">
      <CardPainel titulo={t('Metas e Sonhos')} subtitulo={t('As Principais Metas em Andamento')} controles={verTodas} className="flex-[1_1_300px]">
        <ul className="m-0 flex list-none flex-col gap-4 p-0">
          {m.abertas.slice(0, PRINCIPAIS).map((x) => (
            <li key={x.id} className="flex flex-col gap-1.5 text-[13px]">
              <span className="flex items-center justify-between gap-3">
                <span className="truncate font-medium" title={x.nome}>
                  {x.nome}
                </span>
                <Chip {...CHIP_META[x.situacao]}>{NOME_META[x.situacao]}</Chip>
              </span>
              <BarraUso fracao={x.alvo ? x.guardado / x.alvo : 0} cor={COR.balanco} />
              <span className="num flex items-baseline justify-between gap-3 text-[12px] text-[#4b5563]">
                <span>
                  <b className="font-semibold text-[#1f2937]">{R(x.guardado)}</b> {t('de {valor}', { valor: R(x.alvo) })} {comPct(x.guardado, x.alvo)}
                </span>
                <span>{x.prazo ? mesCurto(x.prazo) : t('Sem prazo')}</span>
              </span>
            </li>
          ))}
        </ul>
        {demais > 0 && <span className="text-[12px] text-[#64748b]">{t('Mais {n} em Metas e Sonhos.', { n: demais })}</span>}
      </CardPainel>
      <CardGrafico
        titulo={t('Evolução de Metas e Sonhos')}
        className="flex-[2_1_460px]"
        legenda={visiveis.map(({ x, cor }) => ({ nome: x.nome, cor }))}
        extra={
          <Marcador marcado={acumulada} onChange={setAcumulada}>
            {t('Visão Acumulada')}
          </Marcador>
        }
        montar={montar}
        series={visiveis.map(({ x, cor }, i): Serie => ({ chave: `m${i}`, nome: x.nome, cor, corTexto: i > 1 ? COR.balancoTexto : cor, tipo: 'barra' }))}
        vazio={t('Marque uma meta em Sonhos no Gráfico.')}
        tooltip={(p) => {
          const total = visiveis.reduce((s, _, i) => s + (Number(p[`m${i}`]) || 0), 0)
          return (
            <TipConteudo
              titulo={`${p.rotulo} · ${acumulada ? t('Saldo no Fim') : t('Guardado no Período')}`}
              linhas={[...visiveis.map(({ x, cor }, i) => ({ nome: x.nome, cor, valor: R(Number(p[`m${i}`]) || 0) })), ...(visiveis.length > 1 ? [{ nome: t('Total'), valor: R(total) }] : [])]}
            />
          )
        }}
      />
      <CardPainel titulo={t('Sonhos no Gráfico')} className="flex-[0_1_230px]">
        <div className="flex flex-col gap-2.5">
          {opcoes.map((x) => (
            <Marcador key={x.id} marcado={!fora.includes(x.id)} onChange={(v) => setFora(v ? fora.filter((id) => id !== x.id) : [...fora, x.id])}>
              {x.nome}
            </Marcador>
          ))}
        </div>
        {semHistorico.length > 0 && <span className="text-[12px] leading-normal text-[#64748b]">{t('Sem um investimento só dela, a meta aparece a partir de hoje: {nomes}.', { nomes: semHistorico.join(', ') })}</span>}
      </CardPainel>
    </div>
  )
}
