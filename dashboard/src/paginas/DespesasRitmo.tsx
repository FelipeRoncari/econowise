import { useMemo } from 'react'
import { useDados } from '@/dados/contexto'
import type { Lancamento } from '@/dados/carregar'
import { CardPainel } from '@/componentes/base'
import { BarraUso, Chip } from '@/componentes/Listas'
import { soma } from '@/calc/financas'
import type { Recorrente } from '@/calc/fluxos'
import { gastoFixo, orcamentos, ritmoDoMes, situacao } from '@/calc/orcamento'
import { projecaoDoMes } from '@/calc/projecao'
import { CHIP, COR } from '@/lib/cores'
import { mesDe, mesesAntes } from '@/lib/datas'
import { comPct, diaEMes, formatarPct, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { t } from '@/lib/idioma'

const R = formatarValorInteiro

/** O mês aberto, categoria por categoria, contra o orçado. Sem orçamento cadastrado, contra a média dos 3 meses anteriores. */
export function RitmoPorCategoria({ despesas, pendentes, cores }: { despesas: Lancamento[]; pendentes: Recorrente[]; cores: Map<string, string> }) {
  const { dados } = useDados()
  const ref = dados.ultimaData
  const mes = mesDe(ref)
  const ritmo = ritmoDoMes(ref)
  const { linhas, orcado } = useMemo(() => {
    const plano = orcamentos(dados).doMes(mes)
    const tres = new Set(mesesAntes(mes, 3))
    const base = (c: string) => (plano ? plano.itens.filter((i) => i.categoria === c).reduce((s, i) => s + i.valor, 0) : soma(despesas.filter((l) => l.categoria === c && tres.has(mesDe(l.data)))) / 3)
    const linhas = [...new Set([...despesas.map((l) => l.categoria), ...(plano?.itens.map((i) => i.categoria) ?? [])])]
      .map((categoria) => {
        const daCategoria = despesas.filter((l) => l.categoria === categoria)
        const doMes = daCategoria.filter((l) => mesDe(l.data) === mes && l.data <= ref)
        return { categoria, base: base(categoria), fixo: gastoFixo(doMes), ...projecaoDoMes(daCategoria, ref, pendentes.filter((r) => r.categoria === categoria)) }
      })
      .filter((x) => x.base > 1 || x.gasto > 1)
      .sort((a, b) => b.base - a.base || b.gasto - a.gasto)
    return { linhas, orcado: !!plano }
  }, [dados, despesas, pendentes, mes, ref])
  const [gasto, base] = [linhas.reduce((s, x) => s + x.gasto, 0), linhas.reduce((s, x) => s + x.base, 0)]
  const tres = mesesAntes(mes, 3)
  const marca = `${t('Ritmo do mês')} (${formatarPct(ritmo)})`
  return (
    <CardPainel
      titulo={orcado ? t('Orçado e Realizado por Categoria') : t('Mês Atual e Média por Categoria')}
      subtitulo={
        orcado
          ? `${mesCurto(mes)} · ${t('Até {data}', { data: diaEMes(ref) })}`
          : t('{mes} até {data} contra a média de {de} a {ate}', { mes: mesCurto(mes), data: diaEMes(ref), de: mesCurto(tres[0]), ate: mesCurto(tres[2]) })
      }
      controles={
        <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[#4b5563]">
          <span aria-hidden className="inline-block h-3 w-[2px] rounded bg-[#1f2937]" />
          {marca}
        </span>
      }
      className="flex-[1_1_520px]"
    >
      <ul className="m-0 flex min-h-0 grow list-none flex-col gap-3.5 overflow-y-auto p-0 pr-1" style={{ flexBasis: Math.min(430, linhas.length * 66) }}>
        {linhas.map((x) => {
          const fixa = x.gasto > 0 && x.fixo / x.gasto > 0.8
          const jaLancada = fixa && x.projecao - x.gasto < 0.5
          const chip = !x.base
            ? { rotulo: orcado ? t('Fora do Orçamento') : t('Gasto Novo'), ...CHIP.amarelo }
            : situacao(x.base, x.gasto, ritmo, 'gasto', x.fixo) === 'acima'
              ? { rotulo: t('Acima do Ritmo'), ...CHIP.amarelo }
              : fixa
                ? { rotulo: t('Conta Fixa'), ...CHIP.cinza }
                : { rotulo: t('No Ritmo'), ...CHIP.verde }
          const uso = orcado ? t('Usado: {a} de {b}', { a: R(x.gasto), b: R(x.base) }) : t('Gasto: {valor} de {media} na média', { valor: R(x.gasto), media: R(x.base) })
          return (
            <li key={x.categoria} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 text-[13.5px] font-medium">
                <span className="flex items-center gap-2">
                  <span className="sq" style={{ background: cores.get(x.categoria) ?? '#cbd5e1' }} />
                  {x.categoria || t('Para classificar')}
                </span>
                <Chip cor={chip.cor} fundo={chip.fundo}>
                  {chip.rotulo}
                </Chip>
              </div>
              <BarraUso fracao={x.base ? x.gasto / x.base : 1} marca={ritmo} cor={cores.get(x.categoria) ?? COR.despesa} />
              <span className="num text-[12px] text-[#4b5563]">
                {x.base ? (
                  <>
                    {uso} <b className="font-semibold text-[#1f2937]">{comPct(x.gasto, x.base)}</b> ·{' '}
                    {jaLancada ? (
                      t('Já lançada no mês')
                    ) : (
                      <>
                        {t('Projeção: {valor}', { valor: R(x.projecao) })} <b className="font-semibold text-[#1f2937]">{comPct(x.projecao, x.base)}</b>
                      </>
                    )}
                  </>
                ) : (
                  `${t('Gasto: {valor}', { valor: R(x.gasto) })} · ${t('Projeção: {valor}', { valor: R(x.projecao) })}`
                )}
              </span>
            </li>
          )
        })}
      </ul>
      <div className="mt-auto flex items-center justify-between gap-3 rounded-xl bg-[#1f2937] px-4 py-3 text-white">
        <span className="text-[13px]">{t('Total de {mes}', { mes: mesCurto(mes) })}</span>
        <b className="num text-[16px] font-semibold">
          {orcado ? t('{a} de {b}', { a: R(gasto), b: R(base) }) : t('{valor} de {media} na média', { valor: R(gasto), media: R(base) })} {comPct(gasto, base)}
        </b>
      </div>
    </CardPainel>
  )
}
