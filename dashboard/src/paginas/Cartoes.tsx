import { useCallback, useMemo } from 'react'
import { CalendarClock, CreditCard, Gauge, Layers, ReceiptText } from 'lucide-react'
import type { Lancamento } from '@/dados/carregar'
import { useDados } from '@/dados/contexto'
import { Aviso, BarraRodape, Cabecalho, CardKpi, CardPainel, Secao, Variacao, Vazio, type LinhaCard } from '@/componentes/base'
import { CardGrafico } from '@/componentes/Blocos'
import { FiltroPeriodo } from '@/componentes/FiltroPeriodo'
import { TipConteudo, type Ponto, type Serie } from '@/componentes/Grafico'
import { BarraUso, Chip } from '@/componentes/Listas'
import { BotaoPedido } from '@/componentes/Pedido'
import { AvisoPendentes } from '@/componentes/Revisar'
import { Rosca } from '@/componentes/Rosca'
import { NomeItem, TabelaItens, type ColunaItem } from '@/componentes/TabelaItens'
import { custos, naFatura, type Parcelada, type SituacaoCartao } from '@/calc/cartoes'
import { compromissos, quandoFicaLivre } from '@/calc/compromissos'
import { ehDespesa, noPeriodo, soma, somaPorPeriodo } from '@/calc/financas'
import { rankingCategorias, rankingPor } from '@/calc/series'
import { CHIP, COR, PALETA_CARTOES, PALETA_DESPESAS, coresPorRanking } from '@/lib/cores'
import { diasEntre, fimDoMes, somarMeses } from '@/lib/datas'
import { SIMBOLO, comPct, dataCurta, diaEMes, formatarPct, formatarValor, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { t, tn } from '@/lib/idioma'
import { chavePeriodo, chavesDoPeriodo, intervalo, rotuloPeriodo, type Agrupamento } from '@/lib/periodos'
import { SimuladorCompra } from './CartoesSimulador'

const R = formatarValorInteiro
const PROJECAO: Agrupamento[] = ['ano', 'trimestre', 'mes']
const VERMELHO_CLARO = '#fde8ec'
const compraNoCartao = (l: Lancamento) => l.valor < 0 && naFatura(l)

/** As 3 maiores linhas de um card, e o resto somado: a pessoa pode ter muitos cartões. */
function resumir<T>(itens: T[], linha: (x: T) => LinhaCard, valor: (x: T) => number): LinhaCard[] {
  if (itens.length <= 4) return itens.map(linha)
  const ord = [...itens].sort((a, b) => valor(b) - valor(a))
  return [...ord.slice(0, 3).map(linha), { rotulo: t('Outros {n}', { n: itens.length - 3 }), valor: R(ord.slice(3).reduce((s, x) => s + valor(x), 0)) }]
}

type Compromissos = ReturnType<typeof compromissos>

function Cards({ comp, gastos }: { comp: Compromissos; gastos: { total: number; despesas: number; porCartao: [string, number][] } }) {
  const { periodo } = useDados()
  const { ativos, parceladas, futuras, nomes, ate } = comp.cartoes
  const icone = (I: typeof CreditCard, cor: string = COR.despesa) => <I size={18} color={cor} />
  const aPagar = ativos.reduce((s, c) => s + c.aPagar.total, 0)
  const anterior = ativos.reduce((s, c) => s + c.aPagar.anterior, 0)
  const meses = [...new Set(ativos.map((c) => c.aPagar.mes))]
  const fechadas = ativos.length > 0 && ativos.every((c) => c.fechada?.mes === c.aPagar.mes)

  const comLimite = ativos.filter((c) => c.limite)
  const limite = comLimite.reduce((s, c) => s + c.limite!, 0)
  const usado = comLimite.reduce((s, c) => s + c.usado, 0)
  const semLimite = ativos.length - comLimite.length

  const totalFuturas = futuras.reduce((s, x) => s + x.valor, 0)
  const proxima = futuras.reduce((m, x) => (!m || x.mes < m ? x.mes : m), '')
  const naProxima = comp.cartoes.doMes(proxima)
  const doLimite = (v: number) => (limite ? ` ${comPct(v, limite)}` : '')

  const p = comp.proximo
  const comprometido = p.fixas + p.dividas + p.parcelas
  return (
    <div className="k5">
      <CardKpi
        titulo={t('Faturas a Pagar')}
        icone={icone(ReceiptText)}
        fundoIcone={VERMELHO_CLARO}
        valor={R(aPagar)}
        corValor={COR.despesa}
        legenda={meses.length === 1 ? t('Faturas de {mes}', { mes: mesCurto(meses[0]) }) : t('Próximo vencimento de cada cartão')}
        linhas={[
          ...resumir(ativos, (c) => ({ rotulo: c.nome, detalhe: c.vencimento ? t('vence {data}', { data: diaEMes(c.aPagar.vence) }) : mesCurto(c.aPagar.mes), valor: R(c.aPagar.total) }), (c) => c.aPagar.total),
          {
            rotulo: t('Fatura Anterior'),
            detalhe: meses.length === 1 ? mesCurto(somarMeses(meses[0], -1)) : undefined,
            // com a fatura ainda aberta, comparar com a anterior inteira não diria nada
            valor: fechadas ? <Variacao atual={aPagar} anterior={anterior} boa="desce" /> : R(anterior),
          },
        ]}
      />
      <CardKpi
        titulo={t('Limite Usado')}
        icone={icone(Gauge)}
        fundoIcone={VERMELHO_CLARO}
        valor={R(limite ? usado : ativos.reduce((s, c) => s + c.usado, 0))}
        corValor={COR.despesa}
        legenda={limite ? t('De {valor} de limite total', { valor: R(limite) }) : t('Limite não cadastrado')}
        linhas={[
          ...(limite ? [{ rotulo: t('Disponível'), valor: R(limite - usado) }] : []),
          { rotulo: t('Parcelas Futuras no Limite'), valor: R(ativos.reduce((s, c) => s + c.futuras, 0)) },
          ...(limite && semLimite ? [{ rotulo: t('Sem Limite Cadastrado'), valor: tn(semLimite, '{n} cartão', '{n} cartões') }] : []),
        ]}
        rodape={
          limite ? (
            <BarraRodape
              fracao={usado / limite}
              cor={COR.despesa}
              fundo={VERMELHO_CLARO}
              texto={
                <>
                  {t('Limite usado')} <b className="font-semibold text-[#1f2937]">{comPct(usado, limite)}</b>
                </>
              }
            />
          ) : undefined
        }
      />
      <CardKpi
        titulo={t('Parcelas Futuras')}
        icone={icone(Layers)}
        fundoIcone={VERMELHO_CLARO}
        valor={R(totalFuturas)}
        corValor={COR.despesa}
        legenda={parceladas.length ? `${tn(parceladas.length, '{n} compra parcelada', '{n} compras parceladas')} · ${t('até {mes}', { mes: mesCurto(ate) })}` : t('Nenhuma compra parcelada em aberto')}
        linhas={
          parceladas.length
            ? [
                { rotulo: t('Próxima Fatura'), detalhe: mesCurto(proxima), valor: `${R(naProxima)}${doLimite(naProxima)}` },
                ...(ate > proxima ? [{ rotulo: t('Demais Faturas'), detalhe: t('{a} a {b}', { a: mesCurto(somarMeses(proxima, 1)), b: mesCurto(ate) }), valor: `${R(totalFuturas - naProxima)}${doLimite(totalFuturas - naProxima)}` }] : []),
              ]
            : []
        }
        rodape={limite && parceladas.length ? <span className="text-[12px] text-[#4b5563]">{t('Percentuais sobre o limite total.')}</span> : undefined}
      />
      <CardKpi
        titulo={t('Renda Comprometida')}
        icone={icone(CalendarClock)}
        fundoIcone={VERMELHO_CLARO}
        valor={formatarPct(p.receita ? comprometido / p.receita : 0)}
        corValor={COR.despesa}
        legenda={`${mesCurto(p.mes)} · ${t('{a} de {b} da Receita Prevista', { a: R(comprometido), b: R(p.receita) })}`}
        linhas={[
          { rotulo: t('Contas Fixas'), valor: `${R(p.fixas)} ${comPct(p.fixas, p.receita)}` },
          { rotulo: t('Dívidas'), valor: `${R(p.dividas)} ${comPct(p.dividas, p.receita)}` },
          { rotulo: t('Parcelas do Cartão'), valor: `${R(p.parcelas)} ${comPct(p.parcelas, p.receita)}` },
        ]}
        rodape={
          <BarraRodape
            fracao={p.receita ? comprometido / p.receita : 0}
            cor={COR.despesa}
            fundo={VERMELHO_CLARO}
            texto={
              <>
                {t('Disponível: {valor}', { valor: R(p.receita - comprometido) })} <b className="font-semibold text-[#1f2937]">{comPct(p.receita - comprometido, p.receita)}</b>
              </>
            }
          />
        }
      />
      <CardKpi
        titulo={t('Gasto no Cartão')}
        icone={icone(CreditCard)}
        fundoIcone={VERMELHO_CLARO}
        valor={R(gastos.total)}
        corValor={COR.despesa}
        legenda={t('Acumulado de {inicio} a {fim}', { inicio: dataCurta(periodo.inicio), fim: dataCurta(periodo.fim) })}
        linhas={resumir(gastos.porCartao, ([id, v]) => ({ rotulo: nomes.get(id) ?? id, valor: `${R(v)} ${comPct(v, gastos.total)}` }), ([, v]) => v)}
        rodape={
          <BarraRodape
            fracao={gastos.despesas ? gastos.total / gastos.despesas : 0}
            cor={COR.despesa}
            fundo={VERMELHO_CLARO}
            texto={
              <>
                {t('Despesas pagas no cartão')} <b className="font-semibold text-[#1f2937]">{comPct(gastos.total, gastos.despesas)}</b>
              </>
            }
          />
        }
      />
    </div>
  )
}

/** Cartões viram séries empilhadas; do 6º em diante, uma série só. */
function agruparCartoes(ordem: string[], nomes: Map<string, string>, cores: Map<string, string>) {
  const proprios = ordem.slice(0, ordem.length > 6 ? 5 : 6)
  const demais = ordem.slice(proprios.length)
  const itens = [...proprios.map((id, i) => ({ chave: `c${i}`, nome: nomes.get(id) ?? id, cor: cores.get(id) ?? '#cbd5e1', ids: [id] })), ...(demais.length ? [{ chave: 'demais', nome: t('Demais cartões'), cor: '#cbd5e1', ids: demais }] : [])]
  const series: Serie[] = itens.map((x) => ({ chave: x.chave, nome: x.nome, cor: x.cor, tipo: 'barra', pilha: 'c' }))
  const tooltip = (rotuloTotal: string) =>
    function Dica(p: Ponto) {
      return (
        <TipConteudo
          titulo={p.rotulo}
          linhas={[...itens.map((x) => ({ nome: x.nome, cor: x.cor, valor: R(Number(p[x.chave]) || 0) })), ...(itens.length > 1 ? [{ nome: rotuloTotal, valor: R(itens.reduce((s, x) => s + (Number(p[x.chave]) || 0), 0)) }] : [])]}
        />
      )
    }
  return { itens, series, tooltip, legenda: itens.map((x) => ({ nome: x.nome, cor: x.cor })) }
}

function ParcelasFuturas({ comp, ordem, cores }: { comp: Compromissos; ordem: string[]; cores: Map<string, string> }) {
  const { dados, periodo } = useDados()
  const { futuras, nomes, ate } = comp.cartoes
  const ref = periodo.fim < dados.ultimaData ? periodo.fim : dados.ultimaData
  const livre = useMemo(() => quandoFicaLivre(dados, ref), [dados, ref])
  const comParcela = ordem.filter((id) => futuras.some((x) => x.cartao === id))
  const g = agruparCartoes(comParcela, nomes, cores)
  const projecao = useMemo(() => ({ inicio: `${futuras.reduce((m, x) => (!m || x.mes < m ? x.mes : m), '') || comp.proximo.mes}-01`, fim: fimDoMes(ate || comp.proximo.mes) }), [futuras, ate, comp.proximo.mes])
  const montar = (agr: Agrupamento): Ponto[] =>
    chavesDoPeriodo(projecao, agr).map((chave) => ({
      chave,
      rotulo: rotuloPeriodo(chave, agr),
      ...Object.fromEntries(g.itens.map((x) => [x.chave, futuras.reduce((s, f) => (x.ids.includes(f.cartao) && chavePeriodo(`${f.mes}-01`, agr) === chave ? s + f.valor : s), 0)])),
    }))
  return (
    <div className="flex flex-wrap items-stretch gap-4">
      {futuras.length ? (
        <CardGrafico
          titulo={t('Parcelas Futuras por Cartão')}
          className="flex-[2_1_560px]"
          periodo={projecao}
          opcoes={PROJECAO}
          doInicio
          legenda={g.itens.length > 1 ? g.legenda : undefined}
          montar={montar}
          series={g.series}
          corTotalPilha={COR.despesa}
          tooltip={g.tooltip(t('Total de Parcelas'))}
        />
      ) : (
        <CardPainel titulo={t('Parcelas Futuras por Cartão')} className="flex-[2_1_560px]">
          <Vazio>{t('Nenhuma compra parcelada em aberto.')}</Vazio>
        </CardPainel>
      )}
      <CardPainel titulo={t('Quando a Renda Fica Livre')} subtitulo={t('Cada Parcela que Termina Libera Dinheiro no Mês Seguinte')} className="flex-[1_1_320px]">
        {livre.length ? (
          <>
            <ul className="m-0 flex max-h-[262px] list-none flex-col overflow-y-auto p-0">
              {livre.map((x) => (
                <li key={x.mes} className="flex items-start justify-between gap-3 border-b border-[#eef1f6] py-2.5 text-[13px] last:border-0">
                  <span className="flex min-w-0 gap-3">
                    <span className="num w-[52px] shrink-0 text-[12px] font-semibold text-[#4b5563]">{mesCurto(x.mes)}</span>
                    <span className="min-w-0">
                      <span className="block font-medium break-words">{x.itens.map((i) => i.nome).join(', ')}</span>
                      <span className="block text-[11.5px] text-[#64748b]">{t('Folga acumulada: {valor}/mês', { valor: R(x.acumulado) })}</span>
                    </span>
                  </span>
                  <b className="num shrink-0 font-semibold text-[#059669]">{t('+{valor}/mês', { valor: R(x.valor) })}</b>
                </li>
              ))}
            </ul>
            <div className="mt-auto flex items-center justify-between gap-3 rounded-xl bg-[#1f2937] px-4 py-3 text-white">
              <span className="text-[13px]">{t('Folga total quando tudo acabar')}</span>
              <b className="num text-[16px] font-semibold">{t('{valor}/mês', { valor: R(livre.at(-1)!.acumulado) })}</b>
            </div>
          </>
        ) : (
          <Vazio>{t('Sem parcelas nem dívidas com data para acabar.')}</Vazio>
        )}
      </CardPainel>
    </div>
  )
}

function FaturasPorCartao({ ativos, hoje, cores }: { ativos: SituacaoCartao[]; hoje: string; cores: Map<string, string> }) {
  const somar = (f: (c: SituacaoCartao) => number) => ativos.reduce((s, c) => s + f(c), 0)
  const limite = somar((c) => c.limite ?? 0)
  const usadoComLimite = somar((c) => (c.limite ? c.usado : 0))
  const dias = (c: SituacaoCartao) => diasEntre(hoje, c.aPagar.vence)
  const dia = (n: number | null) => (n ? t('Dia {n}', { n }) : '—')
  const colunas: ColunaItem<SituacaoCartao>[] = [
    { titulo: t('Cartão'), celula: (c) => <NomeItem nome={c.nome} detalhe={c.instituicao !== c.nome ? c.instituicao : undefined} cor={cores.get(c.id)} />, total: t('Total') },
    { titulo: t('Fechamento'), celula: (c) => dia(c.fechamento), total: '' },
    {
      titulo: t('Vencimento'),
      ordem: (c) => c.aPagar.vence,
      total: '',
      celula: (c) =>
        c.vencimento ? (
          <span className="inline-flex items-center gap-2">
            {diaEMes(c.aPagar.vence)}
            <Chip {...(dias(c) <= 7 ? CHIP.amarelo : CHIP.cinza)}>{dias(c) === 0 ? t('Hoje') : tn(dias(c), 'Em {n} Dia', 'Em {n} Dias')}</Chip>
          </span>
        ) : (
          '—'
        ),
    },
    { titulo: t('Fatura Fechada'), celula: (c) => (c.fechada ? R(c.fechada.total) : '—'), ordem: (c) => c.fechada?.total ?? 0, total: R(somar((c) => c.fechada?.total ?? 0)) },
    { titulo: t('Fatura Aberta'), celula: (c) => R(c.aberta.total), ordem: (c) => c.aberta.total, total: R(somar((c) => c.aberta.total)) },
    { titulo: t('Próxima Fatura (Projeção)'), celula: (c) => `${R(c.aberta.projecao)}`, ordem: (c) => c.aberta.projecao, total: R(somar((c) => c.aberta.projecao)) },
    { titulo: t('Parcelas Futuras'), celula: (c) => R(c.futuras), ordem: (c) => c.futuras, total: R(somar((c) => c.futuras)) },
    {
      titulo: t('Limite Usado'),
      ordem: (c) => (c.limite ? c.usado / c.limite : 0),
      celula: (c) =>
        c.limite ? (
          <span className="inline-flex w-[130px] flex-col gap-1">
            <span>
              {R(c.usado)} {comPct(c.usado, c.limite)}
            </span>
            <BarraUso fracao={c.usado / c.limite} cor={cores.get(c.id) ?? COR.despesa} />
            <span className="text-[11.5px] text-[#64748b]">{t('de {valor}', { valor: R(c.limite) })}</span>
          </span>
        ) : (
          `${R(c.usado)} · ${t('sem limite cadastrado')}`
        ),
      total: limite ? `${R(usadoComLimite)} ${comPct(usadoComLimite, limite)}` : R(somar((c) => c.usado)),
    },
    { titulo: t('Melhor Dia de Compra'), celula: (c) => (c.fechamento ? dia(c.fechamento >= 31 ? 1 : c.fechamento + 1) : '—'), total: '' },
  ]
  return (
    <CardPainel titulo={t('Faturas por Cartão')} subtitulo={t('Fechamento, Vencimento, Faturas e Uso do Limite de Cada Cartão')}>
      <TabelaItens itens={ativos} colunas={colunas} chave={(c) => c.id} primeira={165} vazio={t('Nenhum cartão com fatura. Peça ao Claude para importar uma fatura ou cadastrar o cartão.')} />
      <p className="m-0 text-[12px] leading-normal text-[#64748b]">
        {t('Projeção = o que já caiu na fatura aberta, as parcelas do mês e a média diária das compras avulsas das 3 últimas faturas até o fechamento. O melhor dia de compra é o seguinte ao fechamento: a compra só é cobrada na fatura do outro mês.')}{' '}
        {ativos.some((c) => c.parceladas.some((p) => p.lancada)) && t('Limite usado = faturas que ainda não venceram + parcelas futuras, contando uma vez só as que já estão na fatura aberta.')}
      </p>
    </CardPainel>
  )
}

function CustosPorCartao({ ids, nomes, cores }: { ids: string[]; nomes: Map<string, string>; cores: Map<string, string> }) {
  const { dados, periodo } = useDados()
  const linhas = useMemo(() => {
    const c = custos(dados, periodo)
    return ids.map((id) => ({ id, ...(c.get(id) ?? { tarifas: 0, encargos: 0, cashback: 0 }) })).map((x) => ({ ...x, liquido: x.tarifas + x.encargos - x.cashback }))
  }, [dados, periodo, ids])
  type Linha = (typeof linhas)[number]
  const somar = (f: (x: Linha) => number) => linhas.reduce((s, x) => s + f(x), 0)
  const status = (x: Linha) => (Math.abs(x.liquido) < 0.5 ? { texto: t('Sem Custo'), cores: CHIP.cinza } : x.liquido < 0 ? { texto: t('Ganha Mais do que Custa'), cores: CHIP.verde } : { texto: t('Custa Mais do que Devolve'), cores: CHIP.vermelho })
  const colunas: ColunaItem<Linha>[] = [
    { titulo: t('Cartão'), celula: (x) => <NomeItem nome={nomes.get(x.id) ?? x.id} cor={cores.get(x.id)} />, total: t('Total') },
    { titulo: t('Anuidade e Tarifas'), celula: (x) => R(x.tarifas), ordem: (x) => x.tarifas, total: R(somar((x) => x.tarifas)) },
    { titulo: t('Juros, Multas e Impostos'), celula: (x) => R(x.encargos), ordem: (x) => x.encargos, total: R(somar((x) => x.encargos)) },
    { titulo: t('Cashback'), celula: (x) => R(x.cashback), ordem: (x) => x.cashback, total: R(somar((x) => x.cashback)) },
    { titulo: t('Custo Líquido'), celula: (x) => R(x.liquido), ordem: (x) => x.liquido, total: R(somar((x) => x.liquido)) },
    {
      titulo: t('Status'),
      celula: (x) => (
        <Chip {...status(x).cores}>{status(x).texto}</Chip>
      ),
      total: '',
    },
  ]
  return (
    <CardPainel titulo={t('Custos e Benefícios por Cartão')} subtitulo={t('Acumulado · {intervalo}', { intervalo: intervalo(periodo.inicio, periodo.fim) })}>
      <TabelaItens itens={linhas} colunas={colunas} chave={(x) => x.id} vazio={t('Sem fatura no período.')} />
      <p className="m-0 text-[12px] leading-normal text-[#64748b]">{t('Custo líquido = anuidade e tarifas + juros, multas e impostos − cashback. Valor negativo: o cartão devolve mais do que custa.')}</p>
    </CardPainel>
  )
}

function ComprasParceladas({ itens, nomes }: { itens: Parcelada[]; nomes: Map<string, string> }) {
  const colunas: ColunaItem<Parcelada>[] = [
    { titulo: t('Compra'), celula: (p) => <NomeItem nome={p.nome} detalhe={p.categoria || t('Para classificar')} />, ordem: (p) => p.nome, total: t('Total') },
    { titulo: t('Cartão'), celula: (p) => nomes.get(p.cartao), ordem: (p) => nomes.get(p.cartao) ?? '', total: '' },
    { titulo: t('Primeira Parcela'), celula: (p) => mesCurto(p.primeira), ordem: (p) => p.primeira, total: '' },
    {
      titulo: t('Parcelas Pagas'),
      ordem: (p) => p.paga / p.total,
      total: '',
      celula: (p) => (
        <span className="inline-flex w-[110px] flex-col gap-1">
          <span>{t('{a} de {b}', { a: p.paga, b: p.total })}</span>
          <BarraUso fracao={p.paga / p.total} cor={COR.despesa} />
        </span>
      ),
    },
    { titulo: t('Valor da Parcela'), celula: (p) => formatarValor(p.valor), ordem: (p) => p.valor, total: t('{valor}/mês', { valor: R(itens.reduce((s, p) => s + p.valor, 0)) }) },
    { titulo: t('Valor Total'), celula: (p) => R(p.valor * p.total), ordem: (p) => p.valor * p.total, total: R(itens.reduce((s, p) => s + p.valor * p.total, 0)) },
    { titulo: t('Restante'), celula: (p) => R(p.resta), ordem: (p) => p.resta, total: R(itens.reduce((s, p) => s + p.resta, 0)) },
    { titulo: t('Última Parcela'), celula: (p) => mesCurto(p.ultima), ordem: (p) => p.ultima, total: '' },
  ]
  return (
    <CardPainel
      titulo={t('Compras Parceladas')}
      subtitulo={t('Compras com parcelas que ainda vão cair. Parcelamento com contrato (empréstimo, financiamento, renegociação) fica na página Dívidas.')}
      controles={itens.length ? <Chip {...CHIP.cinza}>{tn(itens.length, '{n} Compra', '{n} Compras')}</Chip> : undefined}
    >
      <TabelaItens itens={itens} colunas={colunas} chave={(p) => p.id} altura={480} vazio={t('Nenhuma compra parcelada em aberto.')} />
    </CardPainel>
  )
}

export default function Cartoes() {
  const { dados, periodo } = useDados()
  const ref = periodo.fim < dados.ultimaData ? periodo.fim : dados.ultimaData
  const comp = useMemo(() => compromissos(dados, ref), [dados, ref])
  const { ativos, parceladas, nomes } = comp.cartoes
  const { compras, gastos } = useMemo(() => {
    const doPeriodo = dados.lancamentos.filter((l) => ehDespesa(l) && noPeriodo(l.data, periodo))
    const compras = doPeriodo.filter(naFatura)
    return { compras, gastos: { total: soma(compras), despesas: soma(doPeriodo), porCartao: rankingPor(compras, (l) => l.conta) } }
  }, [dados, periodo])
  // a cor de cada cartão é a mesma em toda a página: pelo gasto no período, e os sem gasto no fim
  const ordem = useMemo(() => [...new Set([...gastos.porCartao.map(([id]) => id), ...ativos.map((c) => c.id)])], [gastos, ativos])
  const cores = useMemo(() => coresPorRanking(ordem, PALETA_CARTOES), [ordem])
  const comGasto = agruparCartoes(gastos.porCartao.map(([id]) => id), nomes, cores)
  const montarGastos = useCallback(
    (agr: Agrupamento): Ponto[] => {
      const g = agruparCartoes(rankingPor(compras, (l) => l.conta).map(([id]) => id), nomes, cores).itens
      const por = g.map((x) => somaPorPeriodo(compras.filter((l) => x.ids.includes(l.conta)), agr))
      return chavesDoPeriodo(periodo, agr).map((chave) => ({ chave, rotulo: rotuloPeriodo(chave, agr), ...Object.fromEntries(g.map((x, i) => [x.chave, por[i].get(chave) ?? 0])) }))
    },
    [compras, nomes, cores, periodo],
  )
  const incompletos = ativos.filter((c) => !c.vencimento || !c.fechamento || !c.limite)
  return (
    <>
      <Cabecalho titulo={t('Cartões e Parcelas')} subtitulo={t('Faturas, uso do limite e comprometimento da renda com parcelas nos próximos meses.')}>
        <BotaoPedido
          rotulo={t('Novo Cartão')}
          titulo={t('Cadastrar Cartão')}
          pedido={t('EconoWise, cadastrar este cartão:')}
          campos={[
            { chave: 'nome', rotulo: t('Nome do Cartão') },
            { chave: 'instituicao', rotulo: t('Instituição') },
            { chave: 'fechamento', rotulo: t('Dia de Fechamento') },
            { chave: 'vencimento', rotulo: t('Dia de Vencimento') },
            { chave: 'limite', rotulo: t('Limite ({simbolo})', { simbolo: SIMBOLO }), opcional: true },
          ]}
        />
        <FiltroPeriodo />
      </Cabecalho>
      {incompletos.length > 0 && (
        <Aviso>
          {t('Falta cadastrar o dia de fechamento, o de vencimento ou o limite de: {cartoes}. Sem isso, as datas são estimadas e o uso do limite não aparece. Peça ao Claude: “cadastrar os dados do meu cartão”.', { cartoes: incompletos.map((c) => c.nome).join(', ') })}
        </Aviso>
      )}
      <AvisoPendentes quais={compraNoCartao} naFatura />
      <Cards comp={comp} gastos={gastos} />

      <Secao titulo={t('Parcelas Futuras')} />
      <ParcelasFuturas comp={comp} ordem={ordem} cores={cores} />

      <Secao titulo={t('Próximas Faturas e Cartões')} />
      <FaturasPorCartao ativos={ativos} hoje={ref} cores={cores} />
      <CustosPorCartao ids={ordem} nomes={nomes} cores={cores} />

      <Secao titulo={t('Simulador de Compra Parcelada')} />
      <SimuladorCompra comp={comp} />

      <Secao titulo={t('Gastos no Cartão')} />
      <div className="flex flex-wrap gap-4">
        <CardGrafico
          titulo={t('Gastos no Cartão por Cartão')}
          className="flex-[2_1_560px]"
          legenda={comGasto.itens.length > 1 ? comGasto.legenda : undefined}
          montar={montarGastos}
          series={comGasto.series}
          corTotalPilha={COR.despesa}
          tooltip={comGasto.tooltip(t('Total no Cartão'))}
          vazio={t('Sem compras no cartão no período.')}
        />
        <CardPainel titulo={t('Gasto no Cartão por Categoria')} subtitulo={intervalo(periodo.inicio, periodo.fim)} className="flex-[1_1_330px]">
          <Rosca fatias={rankingCategorias(compras).map(([nome, valor]) => ({ nome: nome || t('Para classificar'), valor }))} paleta={PALETA_DESPESAS} />
        </CardPainel>
      </div>

      <Secao titulo={t('Compras Parceladas')} />
      <ComprasParceladas itens={parceladas} nomes={nomes} />
    </>
  )
}
