import { useCallback, useMemo } from 'react'
import { ArrowDown, CalendarClock, Landmark, Repeat, Sigma } from 'lucide-react'
import { useDados } from '@/dados/contexto'
import type { Lancamento } from '@/dados/carregar'
import { Cabecalho, CardKpi, CardPainel, Secao, Variacao } from '@/componentes/base'
import { CardGrafico, CardTabela } from '@/componentes/Blocos'
import { FiltroPeriodo } from '@/componentes/FiltroPeriodo'
import { TipConteudo, type Serie } from '@/componentes/Grafico'
import { ListaProximos, RankingBarras, TabelaLancamentos, type Coluna } from '@/componentes/Listas'
import { NovoLancamento } from '@/componentes/NovoLancamento'
import { AvisoPendentes } from '@/componentes/Revisar'
import { RodapeOrcado } from '@/componentes/RodapeOrcado'
import { Rosca } from '@/componentes/Rosca'
import { FixasVariaveis } from './VisaoGeral'
import { naFatura } from '@/calc/cartoes'
import { ehFixa, ehReceita, mesAnterior, noPeriodo, soma, somaPorPeriodo } from '@/calc/financas'
import { estatisticasMensais, fonteReceita, mesesFechados, origemReceita, recorrentes } from '@/calc/fluxos'
import { orcamentos } from '@/calc/orcamento'
import { pontos } from '@/calc/pontos'
import { linhasAgrupadas, linhasPorCategoria, rankingCategorias, rankingPor, totalizador } from '@/calc/series'
import { COR, PALETA_RECEITAS, coresPorRanking } from '@/lib/cores'
import { fimDoMes, mesDe, somarDias } from '@/lib/datas'
import { dataCurta, dataLonga, diaEMes, formatarInteiro, formatarPct, formatarValor, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { chavePeriodo, intervalo, type Agrupamento } from '@/lib/periodos'
import { t, tn } from '@/lib/idioma'

const R = formatarValorInteiro
const VERDE_FUNDO = '#e3faf2'
/** Crédito em fatura é estorno ou desconto, não receita. */
const entrouNaConta = (l: Lancamento) => l.valor > 0 && !naFatura(l)

function useReceitas() {
  const { dados, periodo } = useDados()
  return useMemo(() => {
    const todas = dados.lancamentos.filter(ehReceita)
    const rec = todas.filter((l) => noPeriodo(l.data, periodo))
    const proximas = recorrentes(todas, 'receita', dados.ultimaData, (l) => `${l.subcategoria}|${origemReceita(l)}`, origemReceita)
      .flatMap((r) => r.proximas.map((p) => ({ ...p, nome: r.subcategoria, detalhe: `${fonteReceita({ categoria: r.categoria } as Lancamento)} · ${r.instituicao}` })))
      .sort((a, b) => (a.data < b.data ? -1 : 1))
    return { todas, rec, proximas }
  }, [dados, periodo])
}

function Cards({ todas, rec, proximas }: ReturnType<typeof useReceitas>) {
  const { dados, periodo } = useDados()
  const mesAt = periodo.fim.slice(0, 7)
  const mesAnt = mesAnterior(mesAt)
  const noMes = (m: string) => soma(todas.filter((l) => l.data.startsWith(m)))
  const total = soma(rec)
  const fixas = soma(rec.filter(ehFixa))
  const meses = mesesFechados(periodo, dados.ultimaData)
  const est = estatisticasMensais(rec, meses)
  const fontes = rankingPor(rec, fonteReceita)
  const insts = rankingPor(rec, origemReceita)
  const fim30 = somarDias(dados.ultimaData, 30)
  const fimMes = fimDoMes(mesDe(dados.ultimaData))
  const aReceber = proximas.reduce((s, p) => s + p.valor, 0)
  const esteMes = proximas.filter((p) => p.data <= fimMes)
  const depois = proximas.filter((p) => p.data > fimMes)
  const acumulado = t('Acumulado de {inicio} a {fim}', { inicio: dataCurta(periodo.inicio), fim: dataCurta(periodo.fim) })
  const pct = (v: number) => `(${formatarPct(total ? v / total : 0)})`
  const icone = (I: typeof ArrowDown) => <I size={18} color={COR.receitaTexto} />

  return (
    <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(210px, 100%), 1fr))' }}>
      <CardKpi
        titulo={t('Receitas')}
        icone={icone(ArrowDown)}
        fundoIcone={VERDE_FUNDO}
        valor={R(total)}
        corValor={COR.receitaTexto}
        legenda={acumulado}
        linhas={[
          { rotulo: t('Mês Atual'), detalhe: mesCurto(mesAt), valor: R(noMes(mesAt)) },
          { rotulo: t('Mês Anterior'), detalhe: mesCurto(mesAnt), valor: <Variacao atual={noMes(mesAt)} anterior={noMes(mesAnt)} boa="sobe" /> },
        ]}
        rodape={<RodapeOrcado tipo="receita" ls={rec} />}
      />
      <CardKpi
        titulo={t('A Receber')}
        icone={icone(CalendarClock)}
        fundoIcone={VERDE_FUNDO}
        valor={R(aReceber)}
        corValor={COR.receitaTexto}
        legenda={t('Próximos 30 dias (até {data})', { data: dataCurta(fim30) })}
        linhas={[
          { rotulo: t('Até {data}', { data: diaEMes(fimMes) }), detalhe: tn(esteMes.length, '{n} recebimento', '{n} recebimentos'), valor: R(esteMes.reduce((s, p) => s + p.valor, 0)) },
          { rotulo: mesCurto(fim30.slice(0, 7)), detalhe: tn(depois.length, '{n} recebimento', '{n} recebimentos'), valor: R(depois.reduce((s, p) => s + p.valor, 0)) },
        ]}
        rodape={
          <span className="text-[12px] text-[#4b5563]">
            {proximas[0] ? t('Próximo: {data} · {nome}', { data: dataCurta(proximas[0].data), nome: proximas[0].nome }) : t('Sem receitas fixas previstas.')}
            <br />
            <span className="text-[11.5px] text-[#64748b]">{t('Estimativa pelas receitas fixas dos últimos 3 meses.')}</span>
          </span>
        }
      />
      <CardKpi
        titulo={t('Média Mensal')}
        icone={icone(Sigma)}
        fundoIcone={VERDE_FUNDO}
        valor={R(est.media)}
        corValor={COR.receitaTexto}
        legenda={est.meses ? tn(est.meses, '{n} mês fechado ({de} a {ate})', '{n} meses fechados ({de} a {ate})', { de: mesCurto(meses[0]), ate: mesCurto(meses[meses.length - 1]) }) : t('Sem mês fechado no período')}
        linhas={[
          ...(est.maior ? [{ rotulo: t('Maior Mês'), detalhe: mesCurto(est.maior[0]), valor: R(est.maior[1]) }] : []),
          ...(est.menor ? [{ rotulo: t('Menor Mês'), detalhe: mesCurto(est.menor[0]), valor: R(est.menor[1]) }] : []),
        ]}
        rodape={
          <span className="text-[12px] text-[#4b5563]">
            {t('Variação típica: ±{valor}', { valor: R(est.desvio) })} <b className="font-semibold text-[#1f2937]">({formatarPct(est.media ? est.desvio / est.media : 0)})</b>
          </span>
        }
      />
      <CardKpi
        titulo={t('Receitas Fixas')}
        icone={icone(Repeat)}
        fundoIcone={VERDE_FUNDO}
        valor={R(fixas)}
        corValor={COR.receitaTexto}
        legenda={t('Participação na receita {pct}', { pct: pct(fixas) })}
        linhas={[
          { rotulo: t('Variáveis'), detalhe: t('Sazonais e eventuais'), valor: `${R(total - fixas)} ${pct(total - fixas)}` },
          { rotulo: t('Mês Atual'), detalhe: mesCurto(mesAt), valor: R(soma(todas.filter((l) => l.data.startsWith(mesAt) && ehFixa(l)))) },
        ]}
      />
      <CardKpi
        titulo={t('Maior Fonte de Receita')}
        icone={icone(Landmark)}
        fundoIcone={VERDE_FUNDO}
        valor={fontes[0]?.[0] ?? '—'}
        corValor={COR.receitaTexto}
        legenda={fontes[0] ? `${R(fontes[0][1])} ${pct(fontes[0][1])}` : ''}
        linhas={[
          ...(fontes[1] ? [{ rotulo: t('Segunda Fonte'), detalhe: fontes[1][0], valor: `${R(fontes[1][1])} ${pct(fontes[1][1])}` }] : []),
          ...(insts[0] ? [{ rotulo: t('Maior Instituição'), detalhe: insts[0][0], valor: `${R(insts[0][1])} ${pct(insts[0][1])}` }] : []),
        ]}
        rodape={
          <>
            <div className="flex h-1.5 overflow-hidden rounded-md">
              {fontes.map(([n, v], i) => (
                <div key={n} style={{ width: `${(v / (total || 1)) * 100}%`, background: PALETA_RECEITAS[Math.min(i, PALETA_RECEITAS.length - 1)] }} />
              ))}
            </div>
            <span className="text-[12px] text-[#4b5563]">
              {tn(fontes.length, '{n} Fonte', '{n} Fontes')} · {tn(insts.length, '{n} Instituição', '{n} Instituições')}
            </span>
          </>
        }
      />
    </div>
  )
}

export default function Receitas() {
  const { dados, periodo } = useDados()
  const r = useReceitas()
  const { rec } = r
  const coresCat = useMemo(() => coresPorRanking(rankingCategorias(rec).map(([n]) => n), PALETA_RECEITAS), [rec])
  const fontes = useMemo(() => rankingPor(rec, fonteReceita).map(([n]) => n), [rec])
  const coresFonte = useMemo(() => coresPorRanking(fontes, PALETA_RECEITAS), [fontes])

  const montarRecebimentos = useCallback(
    (agr: Agrupamento) => {
      const v = somaPorPeriodo(rec, agr)
      const q = somaPorPeriodo(rec, agr, () => 1)
      const cheio = agr !== 'semana' && agr !== 'dia'
      return pontos(periodo, agr, (ch, ini, fim) => ({ valor: v.get(ch) ?? 0, qtd: q.get(ch) ?? 0, previsto: cheio ? orcamentos(dados).cadastradoInteiro('receita', ini, fim) : 0 }))
    },
    [rec, periodo, dados],
  )
  const montarFixas = useCallback(
    (agr: Agrupamento) => {
      const f = somaPorPeriodo(rec.filter(ehFixa), agr)
      const t = somaPorPeriodo(rec, agr)
      return pontos(periodo, agr, (ch) => ({ fixas: f.get(ch) ?? 0, variaveis: (t.get(ch) ?? 0) - (f.get(ch) ?? 0) }))
    },
    [rec, periodo],
  )
  const montarFontes = useCallback(
    (agr: Agrupamento) => {
      const m = new Map<string, Map<string, number>>()
      for (const l of rec) {
        const k = chavePeriodo(l.data, agr)
        if (!m.has(k)) m.set(k, new Map())
        const f = fonteReceita(l)
        m.get(k)!.set(f, (m.get(k)!.get(f) ?? 0) + l.valor)
      }
      return pontos(periodo, agr, (ch) => Object.fromEntries(fontes.map((f, i) => [`f${i}`, m.get(ch)?.get(f) ?? 0])))
    },
    [rec, periodo, fontes],
  )
  const montarTabelaCat = useCallback(
    (chaves: string[], agr: Agrupamento) => {
      const grupos = linhasPorCategoria(rec, chaves, agr, coresCat, 'sobe', 'rc')
      return { grupos, totalizador: totalizador(grupos, t('Total de Receitas'), 'sobe', chaves.length) }
    },
    [rec, coresCat],
  )
  const montarTabelaFonte = useCallback(
    (chaves: string[], agr: Agrupamento) => {
      const grupos = linhasAgrupadas(rec, chaves, agr, fonteReceita, origemReceita, coresFonte, 'sobe', 'rf')
      return { grupos, totalizador: totalizador(grupos, t('Total de Receitas'), 'sobe', chaves.length) }
    },
    [rec, coresFonte],
  )

  const seriesFontes: Serie[] = fontes.map((f, i) => ({ chave: `f${i}`, nome: f, cor: coresFonte.get(f)!, tipo: 'barra', pilha: 'f' }))
  const ranking = useMemo(() => {
    const m = new Map<string, { nome: string; detalhe: string; valor: number }>()
    for (const l of rec) {
      const k = `${l.subcategoria}|${fonteReceita(l)}|${origemReceita(l)}`
      const x = m.get(k) ?? { nome: l.subcategoria, detalhe: `${fonteReceita(l)} · ${origemReceita(l)}`, valor: 0 }
      x.valor += l.valor
      m.set(k, x)
    }
    return [...m.values()].sort((a, b) => b.valor - a.valor)
  }, [rec])

  const colunas: Coluna[] = useMemo(
    () => [
      { titulo: t('Data'), valor: (l) => dataLonga(l.data), ordem: (l) => l.data },
      { titulo: t('Categoria'), valor: (l) => l.categoria },
      { titulo: t('Subcategoria'), valor: (l) => l.subcategoria },
      { titulo: t('Fonte'), valor: fonteReceita },
      { titulo: t('Instituição'), valor: origemReceita },
      { titulo: t('Descrição'), valor: (l) => <span className="inline-block max-w-[340px] truncate align-bottom">{l.descricao}</span>, ordem: (l) => l.descricao },
      { titulo: t('Valor'), valor: (l) => <span className="text-[#059669]">{formatarValor(l.valor)}</span>, direita: true, ordem: (l) => l.valor },
    ],
    [],
  )

  return (
    <>
      <Cabecalho titulo={t('Receitas')} subtitulo={t('Quanto entrou, quanto ainda vai entrar e de onde vem o dinheiro.')}>
        <NovoLancamento tipo="receita" />
        <FiltroPeriodo />
      </Cabecalho>
      <AvisoPendentes quais={entrouNaConta} />
      <Cards {...r} />

      <Secao titulo={t('Evolução das Receitas')} />
      <div className="flex flex-wrap gap-4">
        <CardGrafico
          titulo={t('Recebimentos')}
          legenda={[
            { nome: t('Valor recebido'), cor: COR.receita },
            { nome: t('Quantidade de receitas'), cor: COR.receitaEscura },
          ]}
          montar={montarRecebimentos}
          series={[
            { chave: 'valor', nome: t('Valor recebido'), cor: COR.receita, corTexto: COR.receitaTexto, tipo: 'barra' },
            { chave: 'qtd', nome: t('Quantidade'), cor: COR.receitaEscura, tipo: 'linha', eixo: 'dir' },
          ]}
          tooltip={(p) => (
            <TipConteudo
              titulo={p.rotulo}
              linhas={[
                { nome: t('Valor Recebido'), cor: COR.receita, valor: R(Number(p.valor)) },
                { nome: t('Quantidade'), cor: COR.receitaEscura, valor: formatarInteiro(Number(p.qtd)) },
                ...(Number(p.previsto)
                  ? [
                      { nome: t('Previsto'), valor: R(Number(p.previsto)) },
                      { nome: t('Diferença'), valor: R(Number(p.valor) - Number(p.previsto)) },
                      { nome: t('Previsto (%)'), valor: formatarPct(Number(p.valor) / Number(p.previsto)) },
                    ]
                  : []),
              ]}
            />
          )}
        />
        <CardGrafico
          titulo={t('Receitas Fixas e Variáveis')}
          legenda={[
            { nome: t('Fixas'), cor: '#047857' },
            { nome: t('Variáveis'), cor: COR.receita },
          ]}
          montar={montarFixas}
          corTotalPilha={COR.receitaTexto}
          series={[
            { chave: 'fixas', nome: t('Fixas'), cor: '#047857', tipo: 'barra', pilha: 'r' },
            { chave: 'variaveis', nome: t('Variáveis'), cor: COR.receita, tipo: 'barra', pilha: 'r' },
          ]}
          tooltip={(p) => (
            <TipConteudo
              titulo={p.rotulo}
              linhas={[
                { nome: t('Fixas'), cor: '#047857', valor: R(Number(p.fixas)) },
                { nome: t('Variáveis'), cor: COR.receita, valor: R(Number(p.variaveis)) },
                { nome: t('Total'), valor: R(Number(p.fixas) + Number(p.variaveis)) },
              ]}
            />
          )}
        />
      </div>

      <Secao titulo={t('De Onde Vêm as Receitas')} />
      <div className="flex flex-wrap gap-4">
        <CardPainel titulo={t('Receitas por Categoria')} subtitulo={intervalo(periodo.inicio, periodo.fim)} className="flex-[1_1_330px]">
          <Rosca fatias={rankingCategorias(rec).map(([nome, valor]) => ({ nome, valor }))} paleta={PALETA_RECEITAS} />
        </CardPainel>
        <FixasVariaveis tipo="receita" ls={rec} />
        <CardPainel titulo={t('Ranking das Fontes de Receita')} subtitulo={intervalo(periodo.inicio, periodo.fim)} className="flex-[1_1_330px]">
          <RankingBarras itens={ranking} cor={COR.receita} altura={300} />
        </CardPainel>
      </div>
      <CardTabela titulo={t('Receitas por Período')} rotuloPrimeira={t('Categoria')} montar={montarTabelaCat} />

      <Secao titulo={t('Receitas por Fonte e Instituição')} />
      <div className="flex flex-wrap gap-4">
        <CardGrafico
          titulo={t('Receitas por Fonte')}
          legenda={fontes.map((f) => ({ nome: f, cor: coresFonte.get(f)! }))}
          montar={montarFontes}
          series={seriesFontes}
          corTotalPilha={COR.receitaTexto}
          className="flex-[2_1_560px]"
          tooltip={(p) => (
            <TipConteudo
              titulo={p.rotulo}
              linhas={[
                ...fontes.map((f, i) => ({ nome: f, cor: coresFonte.get(f), valor: R(Number(p[`f${i}`])) })),
                { nome: t('Total'), valor: R(fontes.reduce((s, _, i) => s + Number(p[`f${i}`]), 0)) },
              ]}
            />
          )}
        />
        <CardPainel titulo={t('Receitas por Instituição')} subtitulo={intervalo(periodo.inicio, periodo.fim)} className="flex-[1_1_330px]">
          <Rosca fatias={rankingPor(rec, origemReceita).map(([nome, valor]) => ({ nome, valor }))} paleta={PALETA_RECEITAS} nomeDemais={t('Demais instituições')} />
        </CardPainel>
      </div>
      <CardTabela titulo={t('Receitas por Fonte e Instituição')} rotuloPrimeira={t('Fonte e Instituição')} montar={montarTabelaFonte} rotuloExpandir={t('Fontes')} />

      <Secao titulo={t('Recebimentos')} />
      <div className="flex flex-wrap gap-4">
        <CardPainel titulo={t('Próximos Recebimentos')} subtitulo={`${intervalo(dados.ultimaData, somarDias(dados.ultimaData, 30))} · ${t('Estimativa')}`} className="flex-[1_1_360px]">
          <ListaProximos
            itens={r.proximas}
            rotuloTotal={t('Total a Receber')}
            corValor={COR.receitaTexto}
            vazio={t('Sem receitas fixas previstas para os próximos 30 dias.')}
          />
        </CardPainel>
        <CardPainel titulo={t('Lançamentos de Receita')} subtitulo={`${intervalo(periodo.inicio, periodo.fim)} · ${tn(rec.length, '{q} lançamento', '{q} lançamentos', { q: formatarInteiro(rec.length) })}`} className="flex-[2_1_640px]">
          <TabelaLancamentos ls={rec} colunas={colunas} />
        </CardPainel>
      </div>
    </>
  )
}
