import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, CalendarRange, PiggyBank, Puzzle, ShoppingCart } from 'lucide-react'
import { useDados } from '@/dados/contexto'
import type { Lancamento } from '@/dados/carregar'
import { Aviso, BarraPartes, BarraRodape, Cabecalho, CardKpi, CardPainel, Secao, SeletorAgrupamento, Vazio } from '@/componentes/base'
import { TabelaArvore, type NoArvore } from '@/componentes/Arvore'
import { CardGrafico } from '@/componentes/Blocos'
import { Marcador } from '@/componentes/Campos'
import { FiltroPeriodo } from '@/componentes/FiltroPeriodo'
import { TipConteudo, type Ponto, type Serie } from '@/componentes/Grafico'
import { BarraUso, Chip } from '@/componentes/Listas'
import { BotaoCopiar, BotaoPedido } from '@/componentes/Pedido'
import { AvisoPendentes } from '@/componentes/Revisar'
import { TabelaPeriodos, type LinhaTabela } from '@/componentes/Tabelas'
import { ehAporte, ehDespesa, inicioDaChave, noPeriodo, soma, valorAbs } from '@/calc/financas'
import { mesesFechados } from '@/calc/fluxos'
import { SEM_SEGMENTO, gastoFixo, orcamentos, regua, ritmoDoMes, segmentoDe, situacao, type Orcamentos, type Plano, type Situacao } from '@/calc/orcamento'
import { useAgrupamento } from '@/calc/pontos'
import { rankingCategorias } from '@/calc/series'
import { CHIP, COR, CORES_PLANO, COR_ORCADO, PALETA_DESPESAS, SEGMENTOS, coresPorRanking } from '@/lib/cores'
import { fimDoMes, mesDe } from '@/lib/datas'
import { SIMBOLO, comPct, dataCurta, diaEMes, formatarPct, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { nome, t } from '@/lib/idioma'
import { aporteCurto } from '@/lib/nomes'
import { chavesDoPeriodo, fimDaChave, rotuloPeriodo, subtituloGrafico, type Agrupamento, type Periodo } from '@/lib/periodos'

const R = formatarValorInteiro
const P = comPct
const comSinal = (v: number) => `${v > 0 ? '+' : ''}${R(v)}`
const CHEIO: Agrupamento[] = ['ano', 'trimestre', 'mes']
const saiu = (l: Lancamento) => l.valor < 0

const NOME_SEGMENTO: Record<string, string> = { [SEM_SEGMENTO]: t('Sem classificação') }
const nomeSegmento = (s: string) => NOME_SEGMENTO[s] ?? nome(s)

/** Mês mostrado: o do fim do período, até o último dia com dados. */
function useMes() {
  const { dados, periodo } = useDados()
  return useMemo(() => {
    const ref = periodo.fim < dados.ultimaData ? periodo.fim : dados.ultimaData
    const mes = mesDe(ref)
    const orc = orcamentos(dados)
    const cadastrado = orc.doMes(mes)
    const doMes = dados.lancamentos.filter((l) => mesDe(l.data) === mes && l.data <= ref)
    return { ref, mes, orc, plano: cadastrado ?? orc.sugerido(), sugestao: !cadastrado, despesas: doMes.filter(ehDespesa), aportes: doMes.filter(ehAporte), recebido: orc.recebido(ref), ritmo: ritmoDoMes(ref) }
  }, [dados, periodo.fim])
}
type Mes = ReturnType<typeof useMes>

const porSegmento = (p: Plano, s: string) => p.itens.filter((i) => i.segmento === s).reduce((a, i) => a + i.valor, 0)
const aportado = (ls: Lancamento[], m?: string) => soma(m ? ls.filter((l) => l.subcategoria === m) : ls, (l) => -l.valor)

function Cards({ m }: { m: Mes }) {
  const { dados, periodo } = useDados()
  const { plano, ref, mes, recebido } = m
  const usado = soma(m.despesas)
  const feito = aportado(m.aportes)
  const destinos = [...new Set([...plano.futuro.keys(), ...m.aportes.map((l) => l.subcategoria)])]
  const semDestino = plano.receita - plano.gastos - plano.totalFuturo
  const icone = (I: typeof ArrowDown, cor: string) => <I size={18} color={cor} />

  const noAno = periodo.inicio.endsWith('-01-01') && periodo.inicio.slice(0, 4) === periodo.fim.slice(0, 4)
  const ano = useMemo(() => {
    const orcado = m.orc.entre(periodo.inicio, periodo.fim).gastos
    // compara só os meses que têm orçamento
    const gasto = (ini: string, fim: string) => soma(dados.lancamentos.filter((l) => ehDespesa(l) && noPeriodo(l.data, { inicio: ini, fim }) && m.orc.doMes(mesDe(l.data))))
    const meses = mesesFechados(periodo, dados.ultimaData)
      .filter((x) => m.orc.doMes(x))
      .map((x) => ({ mes: x, orcado: m.orc.doMes(x)!.gastos, gasto: gasto(`${x}-01`, fimDoMes(x)) }))
    const estouro = meses.filter((x) => x.gasto > x.orcado).sort((a, b) => b.gasto - b.orcado - (a.gasto - a.orcado))[0]
    return { orcado, gasto: gasto(periodo.inicio, periodo.fim), meses: meses.length, dentro: meses.filter((x) => x.gasto <= x.orcado).length, estouro }
  }, [m.orc, dados, periodo])

  return (
    <div className="k5">
      <CardKpi
        titulo={t('Receita Prevista do Mês')}
        icone={icone(ArrowDown, COR.receitaTexto)}
        fundoIcone="#e3faf2"
        valor={R(plano.receita)}
        corValor={COR.receitaTexto}
        legenda={plano.receitaCadastrada ? mesCurto(mes) : t('{mes} · Média dos últimos 3 meses fechados', { mes: mesCurto(mes) })}
        linhas={[
          { rotulo: t('Recebido até {data}', { data: diaEMes(ref) }), valor: R(recebido.previsto) },
          { rotulo: t('A Receber'), valor: R(Math.max(0, plano.receita - recebido.previsto)) },
          ...(recebido.extra > 0 ? [{ rotulo: t('Fora do Previsto'), detalhe: t('13º, vendas, reembolsos'), valor: R(recebido.extra) }] : []),
        ]}
        rodape={
          <BarraRodape
            fracao={plano.receita ? recebido.previsto / plano.receita : 0}
            cor={COR.receita}
            fundo="#e3faf2"
            texto={
              <>
                {t('Recebido')} <b className="font-semibold text-[#1f2937]">{P(recebido.previsto, plano.receita)}</b>
              </>
            }
          />
        }
      />
      <CardKpi
        titulo={t('Planejado para Gastar')}
        icone={icone(ShoppingCart, COR.despesa)}
        fundoIcone="#fde8ec"
        valor={R(plano.gastos)}
        corValor={COR.despesa}
        legenda={t('Consumo da Receita Prevista {pct}', { pct: P(plano.gastos, plano.receita) })}
        linhas={SEGMENTOS.map(([s]) => ({ rotulo: nome(s), valor: `${R(porSegmento(plano, s))} ${P(porSegmento(plano, s), plano.gastos)}` }))}
        rodape={
          <BarraRodape
            fracao={plano.gastos ? usado / plano.gastos : 0}
            cor={COR.despesa}
            fundo="#fde8ec"
            texto={
              <>
                {t('Usado: {valor}', { valor: R(usado) })} <b className="font-semibold text-[#1f2937]">{P(usado, plano.gastos)}</b> · {t('Disponível: {valor}', { valor: R(plano.gastos - usado) })}{' '}
                <b className="font-semibold text-[#1f2937]">{P(plano.gastos - usado, plano.gastos)}</b>
              </>
            }
          />
        }
      />
      <CardKpi
        titulo={t('Pague-se Primeiro')}
        icone={icone(PiggyBank, COR.balanco)}
        fundoIcone="#e8effe"
        valor={R(feito)}
        corValor={COR.balanco}
        legenda={t('Futuro aportado em {mes}', { mes: mesCurto(mes) })}
        linhas={destinos.map((x) => {
          const planejado = plano.futuro.get(x) ?? 0
          const real = aportado(m.aportes, x)
          return { rotulo: aporteCurto(x), valor: planejado ? `${t('{a} de {b}', { a: R(real), b: R(planejado) })} ${P(real, planejado)}` : R(real) }
        })}
        rodape={
          <BarraRodape
            fracao={plano.totalFuturo ? feito / plano.totalFuturo : 0}
            cor={COR.balanco}
            fundo="#e8effe"
            texto={
              plano.totalFuturo ? (
                <>
                  {t('Planejado: {valor}', { valor: R(plano.totalFuturo) })} · {t('Feito')} <b className="font-semibold text-[#1f2937]">{P(feito, plano.totalFuturo)}</b>
                </>
              ) : (
                t('Sem aporte planejado.')
              )
            }
          />
        }
      />
      <CardKpi
        titulo={t('Falta Alocar')}
        icone={icone(Puzzle, '#b45309')}
        fundoIcone="#fef3cd"
        valor={R(semDestino)}
        corValor={semDestino < -0.5 ? COR.despesa : '#b45309'}
        legenda={semDestino < -0.5 ? t('O planejado passa da receita prevista') : t('Receita prevista sem destino definido')}
        linhas={[
          { rotulo: t('Receita Prevista'), valor: R(plano.receita) },
          { rotulo: t('Gastos e Futuro'), valor: `${R(plano.gastos + plano.totalFuturo)} ${P(plano.gastos + plano.totalFuturo, plano.receita)}` },
          { rotulo: t('Sem Destino'), valor: `${R(semDestino)} ${P(semDestino, plano.receita)}` },
        ]}
        rodape={
          <BarraRodape
            fracao={plano.receita ? (plano.gastos + plano.totalFuturo) / plano.receita : 0}
            cor={CORES_PLANO['Falta alocar']}
            fundo="#fef3cd"
            texto={
              <>
                {t('Orçamento com destino: {valor}', { valor: R(plano.gastos + plano.totalFuturo) })} <b className="font-semibold text-[#1f2937]">{P(plano.gastos + plano.totalFuturo, plano.receita)}</b>
              </>
            }
          />
        }
      />
      <CardKpi
        titulo={noAno ? t('Orçamento no Ano') : t('Orçamento no Período')}
        icone={icone(CalendarRange, COR.despesa)}
        fundoIcone="#fde8ec"
        valor={ano.orcado ? R(ano.gasto) : '—'}
        corValor={COR.despesa}
        legenda={ano.orcado ? t('Orçado: {valor} {pct}', { valor: R(ano.orcado), pct: P(ano.gasto, ano.orcado) }) : t('Sem orçamento cadastrado neste período')}
        linhas={
          ano.orcado
            ? [
                { rotulo: t('Meses Fechados Dentro do Orçamento'), valor: t('{a} de {b}', { a: ano.dentro, b: ano.meses }) },
                ano.estouro
                  ? { rotulo: t('Maior Estouro'), detalhe: mesCurto(ano.estouro.mes), valor: <span className="text-[#f43f5e]">{`${comSinal(ano.estouro.gasto - ano.estouro.orcado)} (${formatarPct(ano.estouro.gasto / ano.estouro.orcado - 1, 1, true)})`}</span> }
                  : { rotulo: t('Maior Estouro'), valor: '—' },
              ]
            : []
        }
        rodape={
          ano.orcado ? (
            <BarraRodape
              fracao={ano.gasto / ano.orcado}
              cor={COR.despesa}
              fundo="#fde8ec"
              texto={
                <>
                  {t('Usado')} <b className="font-semibold text-[#1f2937]">{P(ano.gasto, ano.orcado)}</b> · {t('De {inicio} a {fim}', { inicio: dataCurta(periodo.inicio), fim: dataCurta(periodo.fim) })}
                </>
              }
            />
          ) : undefined
        }
      />
    </div>
  )
}

function DestinoDaReceita({ m }: { m: Mes }) {
  const { plano } = m
  const semDestino = Math.max(0, plano.receita - plano.gastos - plano.totalFuturo)
  const semSegmento = soma(m.despesas.filter((l) => !l.segmento))
  const linhas = [
    ...SEGMENTOS.map(([s, cor]) => ({ nome: nome(s), cor, valor: porSegmento(plano, s), real: soma(m.despesas.filter((l) => l.segmento === s)) })),
    ...(semSegmento >= 0.5 ? [{ nome: NOME_SEGMENTO[SEM_SEGMENTO], cor: '#cbd5e1', valor: 0, real: semSegmento, semPlano: true }] : []),
    { nome: t('Futuro'), cor: CORES_PLANO.Futuro, valor: plano.totalFuturo, real: aportado(m.aportes) },
    { nome: t('Falta alocar'), cor: CORES_PLANO['Falta alocar'], valor: semDestino, real: null },
  ]
  return (
    <CardPainel titulo={t('Destino da Receita')} subtitulo={`${mesCurto(m.mes)} · ${t('Receita Prevista de {valor}', { valor: R(plano.receita) })}`} className="flex-[1_1_460px]">
      <BarraPartes partes={linhas} total={plano.receita} altura={26} />
      <div className="tscroll">
        <table className="dt">
          <thead>
            <tr>
              <th className="c0" scope="col" style={{ minWidth: 150 }}>
                {t('Destino')}
              </th>
              <th scope="col">{t('Planejado (% da Receita)')}</th>
              <th scope="col">{t('Realizado até {data}', { data: diaEMes(m.ref) })}</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.nome}>
                <th className="c0" scope="row" style={{ minWidth: 150 }}>
                  <span className="flex items-center gap-2">
                    <span className="sq" style={{ background: l.cor }} />
                    {l.nome}
                  </span>
                </th>
                <td>{'semPlano' in l ? '—' : `${R(l.valor)} ${P(l.valor, plano.receita)}`}</td>
                <td>{l.real === null ? '—' : R(l.real)}</td>
              </tr>
            ))}
            <tr className="bal">
              <th className="c0" scope="row" style={{ minWidth: 150 }}>
                {t('Receita Prevista')}
              </th>
              <td>{R(plano.receita)}</td>
              <td>{R(linhas.reduce((s, l) => s + (l.real ?? 0), 0))}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </CardPainel>
  )
}

const TEXTO_REGUA = {
  necessidades: { titulo: t('Necessidades'), de: t('Essenciais + Necessários + Dívidas'), cor: '#9f1239' },
  desejos: { titulo: t('Desejos'), de: t('Supérfluos'), cor: '#fda4af' },
  futuro: { titulo: t('Futuro'), de: t('Reserva, metas e investimentos'), cor: '#2563eb' },
}

function Regua({ plano }: { plano: Plano }) {
  return (
    <CardPainel
      titulo={t('Régua 50/30/20')}
      subtitulo={t('Referência de mercado para dividir a receita prevista: até 50% em necessidades, até 30% em desejos e pelo menos 20% no futuro. A barra cheia representa 100% da receita, e a marca preta é o limite de cada grupo (no Futuro, o mínimo).')}
      className="flex-[1_1_460px]"
    >
      <div className="flex flex-col gap-5">
        {regua(plano).map((g) => {
          const x = TEXTO_REGUA[g.grupo]
          const futuro = g.grupo === 'futuro'
          const delta = g.planejado - g.limite
          const acima = delta > 0.5
          const bom = futuro ? delta > -0.5 : !acima
          const chip = futuro ? (bom ? t('Acima do Mínimo') : t('Abaixo do Mínimo')) : acima ? t('Acima do Limite') : t('Dentro do Limite')
          const depois = futuro ? (acima ? t('Acima do Mínimo') : t('Abaixo do Mínimo')) : acima ? t('Acima do Limite') : t('Abaixo do Limite')
          const pct = formatarPct(g.fracaoLimite, 0)
          return (
            <div key={g.grupo} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#4b5563]">
                <span>
                  <b className="font-semibold text-[#1f2937]">{x.titulo}</b> · {x.de} ({futuro ? t('Mínimo: {pct} da Receita', { pct }) : t('Limite: {pct} da Receita', { pct })})
                </span>
                <Chip {...(bom ? CHIP.verde : CHIP.vermelho)}>{chip}</Chip>
              </div>
              <BarraUso fracao={plano.receita ? g.planejado / plano.receita : 0} marca={g.fracaoLimite} cor={x.cor} />
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-[12.5px] text-[#4b5563]">
                <span>
                  {t('Planejado: {valor}', { valor: R(g.planejado) })} <b className="font-semibold text-[#1f2937]">{P(g.planejado, plano.receita)}</b> · {futuro ? t('Mínimo: {valor}', { valor: R(g.limite) }) : t('Limite: {valor}', { valor: R(g.limite) })}
                </span>
                <b className="num font-semibold" style={{ color: bom ? COR.receitaTexto : COR.despesa }}>
                  {comSinal(delta)} ({formatarPct(g.limite ? delta / g.limite : 0, 1, true)}) {Math.abs(delta) > 0.5 ? depois : ''}
                </b>
              </div>
            </div>
          )
        })}
      </div>
    </CardPainel>
  )
}

const SITUACAO: Record<Situacao, { rotulo: string; cor: string; fundo: string }> = {
  no_ritmo: { rotulo: t('No Ritmo'), ...CHIP.verde },
  acima: { rotulo: t('Acima do Ritmo'), ...CHIP.vermelho },
  abaixo: { rotulo: t('Abaixo do Ritmo'), ...CHIP.amarelo },
}

/** Planejado, realizado, restante, uso, status e diferença de uma linha. `planejado` null: item sem orçamento próprio. */
function celulas(planejado: number | null, realizado: number, ritmo: number, tipo: 'gasto' | 'futuro', cor: string, fixo = 0): ReactNode[] {
  if (planejado === null) return ['–', R(realizado), '–', '–', '', '–']
  const uso = planejado ? realizado / planejado : 0
  const s = SITUACAO[situacao(planejado, realizado, ritmo, tipo, fixo)]
  const delta = realizado - planejado
  const bom = tipo === 'futuro' ? delta > 0 : delta < 0
  return [
    R(planejado),
    R(realizado),
    R(planejado - realizado),
    <span className="inline-flex w-[130px] flex-col gap-1">
      <span>{formatarPct(uso)}</span>
      <BarraUso fracao={uso} marca={ritmo} cor={cor} />
    </span>,
    <Chip cor={s.cor} fundo={s.fundo}>
      {s.rotulo}
    </Chip>,
    <>
      {comSinal(delta)} <b style={{ color: Math.abs(delta) < 0.5 ? '#64748b' : bom ? COR.receitaTexto : COR.despesa }}>({formatarPct(planejado ? delta / planejado : 0, 1, true)})</b>
    </>,
  ]
}

function Execucao({ m }: { m: Mes }) {
  const { plano, ritmo } = m
  const { nos, total } = useMemo(() => {
    const folhas = (ls: Lancamento[], valor: (l: Lancamento) => number): NoArvore[] =>
      [...ls]
        .sort((a, b) => valor(b) - valor(a))
        .map((l) => {
          const texto = `${diaEMes(l.data)} · ${l.descricao}${l.parcela ? ` · ${l.parcela}` : ''}`
          return { id: l.id, nome: texto, rotulo: texto, celulas: ['', R(valor(l)), '', '', '', ''] }
        })
    const segmentos = [...SEGMENTOS, ...(m.despesas.some((l) => !l.segmento) ? [[SEM_SEGMENTO, '#cbd5e1'] as [string, string]] : [])]
    const nos: NoArvore[] = segmentos.map(([s, cor]) => {
      const doSeg = m.despesas.filter((l) => segmentoDe(l) === s)
      const itens = new Map(plano.itens.filter((i) => i.segmento === s).map((i) => [i.categoria, i]))
      const categorias = [...new Set([...itens.keys(), ...doSeg.map((l) => l.categoria)])]
      const planejado = porSegmento(plano, s)
      return {
        id: s,
        nome: nomeSegmento(s),
        rotulo: nomeSegmento(s),
        cor,
        celulas: celulas(planejado || null, soma(doSeg), ritmo, 'gasto', cor, gastoFixo(doSeg)),
        filhos: categorias
          .map((c) => {
            const daCat = doSeg.filter((l) => l.categoria === c)
            const item = itens.get(c)
            const subs = [...new Set([...(item?.subs.keys() ?? []), ...daCat.map((l) => l.subcategoria)])]
            return {
              peso: item?.valor ?? soma(daCat),
              no: {
                id: `${s}|${c}`,
                nome: c || t('Para classificar'),
                rotulo: c || t('Para classificar'),
                celulas: celulas(item?.valor ?? null, soma(daCat), ritmo, 'gasto', cor, gastoFixo(daCat)),
                filhos: subs
                  .filter(Boolean)
                  .map((x) => ({ x, ls: daCat.filter((l) => l.subcategoria === x) }))
                  .sort((a, b) => soma(b.ls) - soma(a.ls))
                  .map(({ x, ls }) => ({ id: `${s}|${c}|${x}`, nome: x, rotulo: x, celulas: celulas(item?.subs.get(x) ?? null, soma(ls), ritmo, 'gasto', cor, gastoFixo(ls)), filhos: folhas(ls, valorAbs) }))
                  .concat(c ? [] : [{ id: `${s}|x`, nome: t('Lançamentos'), rotulo: t('Lançamentos'), celulas: celulas(null, soma(daCat), ritmo, 'gasto', cor), filhos: folhas(daCat, valorAbs) }]),
              } satisfies NoArvore,
            }
          })
          .sort((a, b) => b.peso - a.peso)
          .map((x) => x.no),
      }
    })
    const cor = CORES_PLANO.Futuro
    const destinos = [...new Set([...plano.futuro.keys(), ...m.aportes.map((l) => l.subcategoria)])]
    if (destinos.length)
      nos.push({
        id: 'futuro',
        nome: t('Futuro'),
        rotulo: t('Futuro'),
        cor,
        celulas: celulas(plano.totalFuturo || null, aportado(m.aportes), ritmo, 'futuro', cor),
        filhos: destinos.map((x) => ({
          id: `futuro|${x}`,
          nome: aporteCurto(x),
          rotulo: aporteCurto(x),
          celulas: celulas(plano.futuro.get(x) ?? null, aportado(m.aportes, x), ritmo, 'futuro', cor),
          filhos: folhas(m.aportes.filter((l) => l.subcategoria === x), (l) => -l.valor),
        })),
      })
    const planejado = plano.gastos + plano.totalFuturo
    const real = soma(m.despesas) + aportado(m.aportes)
    return { nos, total: [R(planejado), R(real), R(planejado - real), formatarPct(planejado ? real / planejado : 0), '', `${comSinal(real - planejado)} (${formatarPct(planejado ? real / planejado - 1 : 0, 1, true)})`] }
  }, [m, plano, ritmo])
  return (
    <CardPainel titulo={t('Execução do Orçamento no Mês')} subtitulo={`${mesCurto(m.mes)} · ${t('Até {data}', { data: diaEMes(m.ref) })} · ${t('Segmento, Categoria, Subcategoria e Lançamentos')}`}>
      <TabelaArvore
        nos={nos}
        primeira={t('Segmento · Categoria · Subcategoria')}
        colunas={[t('Planejado'), t('Realizado'), t('Restante'), t('Uso (%)'), t('Status'), t('Planejado × Realizado')]}
        niveis={[t('Segmentos'), t('Categorias'), t('Subcategorias'), t('Lançamentos')]}
        nivelInicial={1}
        total={{ nome: t('Total com Destino'), celulas: total }}
        controles={
          <span className="inline-flex items-center gap-2 text-[12.5px] text-[#4b5563]">
            <span aria-hidden className="inline-block h-3.5 w-[2px] rounded bg-[#1f2937]" />
            {t('Ritmo do mês ({pct}). Conta fixa e parcela já lançadas não contam como excesso.', { pct: formatarPct(m.ritmo) })}
          </span>
        }
      />
    </CardPainel>
  )
}

const chaveItem = (l: Lancamento) => `${segmentoDe(l)}|${l.categoria}`

/** Orçado e realizado de cada período do gráfico ou da tabela, por "segmento|categoria". */
function porPeriodo(orc: Orcamentos, despesas: Lancamento[], periodo: Periodo, agr: Agrupamento) {
  return chavesDoPeriodo(periodo, agr).map((chave) => {
    const de = inicioDaChave(chave, agr)
    const ini = de < periodo.inicio ? periodo.inicio : de
    const fim = fimDaChave(chave, agr, periodo.fim)
    const real = new Map<string, number>()
    for (const l of despesas) if (l.data >= ini && l.data <= fim) real.set(chaveItem(l), (real.get(chaveItem(l)) ?? 0) + valorAbs(l))
    return { chave, rotulo: rotuloPeriodo(chave, agr), orcado: orc.entre(ini, fim, CHEIO.includes(agr)), real, total: [...real.values()].reduce((a, b) => a + b, 0) }
  })
}

function EvolucaoCategorias({ orc, despesas, cores }: { orc: Orcamentos; despesas: Lancamento[]; cores: Map<string, string> }) {
  const { periodo } = useDados()
  const categorias = useMemo(() => {
    const itens = orc.entre(periodo.inicio, periodo.fim).itens
    const m = new Map<string, number>()
    for (const [k, v] of itens) m.set(k.split('|')[1], (m.get(k.split('|')[1]) ?? 0) + v)
    return [...m].sort((a, b) => b[1] - a[1]).map(([c]) => c)
  }, [orc, periodo])
  const [escolhidas, setEscolhidas] = useState<string[] | null>(null)
  const ativas = useMemo(() => (escolhidas ? categorias.filter((c) => escolhidas.includes(c)) : categorias.slice(0, 4)), [escolhidas, categorias])
  const montar = useCallback(
    (agr: Agrupamento): Ponto[] =>
      porPeriodo(orc, despesas, periodo, agr).map((p) => {
        const daCat = (m: Map<string, number>, c: string) => [...m].reduce((s, [k, v]) => (k.endsWith(`|${c}`) ? s + v : s), 0)
        const v: Record<string, number> = {}
        ativas.forEach((c, i) => {
          const [o, r] = [daCat(p.orcado.itens, c), daCat(p.real, c)]
          v[`o${i}`] = o
          v[`r${i}`] = r
          v[`dentro${i}`] = Math.min(o, r)
          v[`acima${i}`] = Math.max(0, r - o)
          v[`sobra${i}`] = Math.max(0, o - r)
        })
        return { chave: p.chave, rotulo: p.rotulo, ...v }
      }),
    [orc, despesas, periodo, ativas],
  )
  const series: Serie[] = ativas.flatMap((c, i) => {
    const cor = cores.get(c) ?? '#cbd5e1'
    return [
      { chave: `dentro${i}`, nome: c, cor, tipo: 'barra' as const, pilha: `c${i}`, rotulos: false },
      { chave: `acima${i}`, nome: c, cor, tipo: 'barra' as const, pilha: `c${i}`, padrao: 'hachura' as const, rotulos: false },
      { chave: `sobra${i}`, nome: c, cor, tipo: 'barra' as const, pilha: `c${i}`, padrao: 'contorno' as const, rotulos: false },
    ]
  })
  return (
    <div className="flex flex-wrap items-stretch gap-4">
      <CardGrafico
        titulo={t('Categorias: Orçado e Realizado')}
        className="flex-[4_1_640px]"
        legenda={[
          { nome: t('Dentro do orçado'), cor: '#64748b' },
          { nome: t('Acima do orçado'), cor: '#64748b', padrao: 'hachura' },
          { nome: t('Orçado que sobrou'), cor: '#64748b', padrao: 'contorno' },
        ]}
        extra={<span className="text-[12px] text-[#64748b]">{t('Cor = categoria')}</span>}
        montar={montar}
        series={series}
        larguraMin={Math.max(70, ativas.length * 30 + 18)}
        vazio={t('Escolha ao menos uma categoria para ver o gráfico.')}
        tooltip={(p) => {
          const linha = (o: number, r: number) => `${t('{a} de {b}', { a: R(r), b: R(o) })} ${P(r, o)}`
          return (
            <TipConteudo
              titulo={p.rotulo}
              linhas={[
                ...ativas.map((c, i) => ({ nome: c, cor: cores.get(c) ?? '#cbd5e1', valor: linha(Number(p[`o${i}`]), Number(p[`r${i}`])) })),
                { nome: t('Total'), valor: linha(ativas.reduce((s, _, i) => s + Number(p[`o${i}`]), 0), ativas.reduce((s, _, i) => s + Number(p[`r${i}`]), 0)) },
              ]}
            />
          )
        }}
      />
      <CardPainel titulo={t('Categorias no Gráfico')} className="flex-[1_1_200px]">
        <div className="flex gap-2">
          <button type="button" className="btn-s" onClick={() => setEscolhidas(categorias)}>
            {t('Todas')}
          </button>
          <button type="button" className="btn-s" onClick={() => setEscolhidas([])}>
            {t('Limpar')}
          </button>
        </div>
        <div className="flex max-h-[290px] flex-col gap-2.5 overflow-y-auto">
          {categorias.map((c) => (
            <Marcador key={c} marcado={ativas.includes(c)} onChange={(v) => setEscolhidas(v ? [...ativas, c] : ativas.filter((x) => x !== c))}>
              <span className="sq" style={{ background: cores.get(c) ?? '#cbd5e1' }} />
              {c}
            </Marcador>
          ))}
        </div>
      </CardPainel>
    </div>
  )
}

function TabelaUso({ orc, despesas }: { orc: Orcamentos; despesas: Lancamento[] }) {
  const { periodo } = useDados()
  const [agr, setAgr] = useAgrupamento()
  const [uso, setUso] = useState(true)
  const [expandido, setExpandido] = useState(false)
  const { colunas, grupos, totalizador } = useMemo(() => {
    const ps = porPeriodo(orc, despesas, periodo, agr)
    const nota = (r: number, o: number) =>
      o > 0.5 ? <div className={`dlt ${r > o * 1.0001 ? 'bad' : 'good'}`}>{t('Uso ({pct})', { pct: formatarPct(r / o) })}</div> : <div className="dlt neu">—</div>
    const linha = (id: string, nomeLinha: string, conta: (k: string) => boolean, cor?: string, filhos?: LinhaTabela[]): LinhaTabela => {
      const somar = (m: Map<string, number>) => [...m].reduce((s, [k, v]) => (conta(k) ? s + v : s), 0)
      const real = ps.map((p) => somar(p.real))
      const orcado = ps.map((p) => somar(p.orcado.itens))
      const total = real.reduce((a, b) => a + b, 0)
      return { id, nome: nomeLinha, cor, valores: real, total, boa: 'desce', filhos, notas: [...real.map((r, i) => nota(r, orcado[i])), nota(total, orcado.reduce((a, b) => a + b, 0))] }
    }
    const chaves = [...new Set(ps.flatMap((p) => [...p.real.keys(), ...p.orcado.itens.keys()]))]
    const segmentos = [...SEGMENTOS, [SEM_SEGMENTO, '#cbd5e1'] as [string, string]].filter(([s]) => chaves.some((k) => k.startsWith(`${s}|`)))
    return {
      colunas: ps.map((p) => p.rotulo),
      grupos: segmentos.map(([s, cor]) =>
        linha(
          s,
          nomeSegmento(s),
          (k) => k.startsWith(`${s}|`),
          cor,
          chaves
            .filter((k) => k.startsWith(`${s}|`))
            .map((k) => linha(k, k.split('|')[1] || t('Para classificar'), (x) => x === k))
            .sort((a, b) => b.total - a.total),
        ),
      ),
      totalizador: linha('total', t('Total de Despesas'), () => true),
    }
  }, [orc, despesas, periodo, agr])
  return (
    <CardPainel
      titulo={t('Realizado e Uso do Orçamento por Período')}
      subtitulo={subtituloGrafico(agr, periodo)}
      controles={
        <>
          <Marcador marcado={uso} onChange={setUso}>
            {t('Visualizar Uso (%)')}
          </Marcador>
          <button type="button" className="btn-s" onClick={() => setExpandido(!expandido)}>
            {t(expandido ? 'Recolher {o}' : 'Expandir {o}', { o: t('Categorias') })}
          </button>
          <SeletorAgrupamento valor={agr} onChange={setAgr} />
        </>
      }
    >
      <TabelaPeriodos key={String(expandido)} colunas={colunas} grupos={grupos} totalizador={totalizador} rotuloPrimeira={t('Segmento · Categoria')} variacao={uso} expandidoTodos={expandido} />
    </CardPainel>
  )
}

function Evolucao({ orc }: { orc: Orcamentos }) {
  const { dados, periodo } = useDados()
  const despesas = useMemo(() => dados.lancamentos.filter((l) => ehDespesa(l) && noPeriodo(l.data, periodo)), [dados, periodo])
  const cores = useMemo(() => coresPorRanking(rankingCategorias(despesas).map(([n]) => n), PALETA_DESPESAS), [despesas])
  const montar = useCallback(
    (agr: Agrupamento): Ponto[] =>
      porPeriodo(orc, despesas, periodo, agr).map((p) => ({ chave: p.chave, rotulo: p.rotulo, orcado: p.orcado.gastos, real: p.total, uso: p.orcado.gastos > 0.5 ? p.total / p.orcado.gastos : undefined })),
    [orc, despesas, periodo],
  )
  return (
    <>
      <div className="flex flex-wrap gap-4">
        <CardGrafico
          titulo={t('Orçado e Realizado')}
          legenda={[
            { nome: t('Orçado'), cor: COR_ORCADO },
            { nome: t('Realizado'), cor: COR.despesa },
          ]}
          montar={montar}
          series={[
            { chave: 'orcado', nome: t('Orçado'), cor: COR_ORCADO, corTexto: '#64748b', tipo: 'barra' },
            { chave: 'real', nome: t('Realizado'), cor: COR.despesa, tipo: 'barra' },
          ]}
          tooltip={(p) => (
            <TipConteudo
              titulo={p.rotulo}
              linhas={[
                { nome: t('Orçado'), cor: COR_ORCADO, valor: R(Number(p.orcado)) },
                { nome: t('Realizado'), cor: COR.despesa, valor: R(Number(p.real)) },
                { nome: t('Diferença'), valor: comSinal(Number(p.real) - Number(p.orcado)) },
                ...(p.uso === undefined ? [] : [{ nome: t('Uso (%)'), valor: formatarPct(Number(p.uso)) }]),
              ]}
            />
          )}
        />
        <CardGrafico
          titulo={t('Uso do Orçamento (%)')}
          legenda={[
            { nome: t('Uso do orçamento'), cor: COR.pl },
            { nome: t('100% do orçado'), cor: '#64748b', tracejado: true },
          ]}
          montar={montar}
          formato="pct"
          referencias={[{ valor: 1, nome: t('100% do orçado'), cor: '#64748b' }]}
          series={[{ chave: 'uso', nome: t('Uso do orçamento'), cor: COR.pl, tipo: 'linha', corPonto: (v) => (v > 1.0001 ? COR.despesa : COR.receitaTexto), rotuloAbaixo: (v) => v < 1 }]}
          tooltip={(p) => (
            <TipConteudo
              titulo={p.rotulo}
              linhas={[
                { nome: t('Uso (%)'), valor: p.uso === undefined ? '—' : formatarPct(Number(p.uso)) },
                { nome: t('Orçado'), cor: COR_ORCADO, valor: R(Number(p.orcado)) },
                { nome: t('Realizado'), cor: COR.despesa, valor: R(Number(p.real)) },
              ]}
            />
          )}
        />
      </div>
      <EvolucaoCategorias orc={orc} despesas={despesas} cores={cores} />
      <TabelaUso orc={orc} despesas={despesas} />
    </>
  )
}

export default function Orcamento() {
  const { dados, periodo } = useDados()
  const m = useMes()
  const temNoPeriodo = m.orc.entre(periodo.inicio, periodo.fim).gastos > 0
  const doTipo = (tipo: string) => dados.categorias.filter((c) => c.tipo === tipo).map((c) => c.categoria)
  const aportes = dados.movimentacoes.filter((x) => x.grupo === nome('Futuro · Aportes')).map((x) => x.movimentacao)
  const itens = new Map<string, number>()
  for (const i of m.plano.itens) itens.set(i.categoria, (itens.get(i.categoria) ?? 0) + i.valor)
  const pedidoSugestao = [
    t('EconoWise, cadastrar este orçamento mensal a partir de {mes}:', { mes: mesCurto(m.mes) }),
    ...[...m.plano.receitas].map(([c, v]) => `${t('Receita Prevista')} · ${c}: ${R(v)}`),
    ...[...itens].map(([c, v]) => `${c}: ${R(v)}`),
    ...[...m.plano.futuro].map(([c, v]) => `${c}: ${R(v)}`),
  ].join('\n')
  return (
    <>
      <Cabecalho titulo={t('Orçamento')} subtitulo={t('Distribuição da receita prevista, execução do orçamento e saldo disponível no mês.')}>
        <BotaoPedido
          rotulo={t('Novo Orçamento')}
          titulo={t('Novo Orçamento')}
          pedido={t('EconoWise, cadastrar este item do orçamento:')}
          campos={[
            { chave: 'categoria', rotulo: t('Categoria'), opcoes: [...doTipo('despesa'), ...aportes, ...doTipo('receita')] },
            { chave: 'sub', rotulo: t('Subcategoria'), opcional: true },
            { chave: 'valor', rotulo: t('Valor por Mês ({simbolo})', { simbolo: SIMBOLO }) },
            { chave: 'desde', rotulo: t('A Partir de'), tipo: 'date' },
          ]}
        />
        <FiltroPeriodo />
      </Cabecalho>
      {m.sugestao && (
        <Aviso acao={<BotaoCopiar texto={pedidoSugestao} rotulo={t('Copiar Sugestão')} className="btn-s" />}>
          {t('Sem orçamento cadastrado em {mes}. Os valores planejados abaixo são uma sugestão: a média dos 3 últimos meses fechados e as parcelas das dívidas. Copie, ajuste e peça ao Claude para cadastrar.', { mes: mesCurto(m.mes) })}
        </Aviso>
      )}
      <AvisoPendentes quais={saiu} />
      <Cards m={m} />

      <Secao titulo={t('Plano do Mês')} />
      <div className="flex flex-wrap gap-4">
        <DestinoDaReceita m={m} />
        <Regua plano={m.plano} />
      </div>
      <Execucao m={m} />

      <Secao titulo={t('Evolução do Orçamento')} />
      {temNoPeriodo ? <Evolucao orc={m.orc} /> : <Vazio>{t('Sem orçamento cadastrado entre {inicio} e {fim}. A evolução aparece depois do primeiro mês com orçamento.', { inicio: dataCurta(periodo.inicio), fim: dataCurta(periodo.fim) })}</Vazio>}
    </>
  )
}
