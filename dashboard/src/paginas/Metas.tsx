import { useCallback, useMemo, useState } from 'react'
import { CalendarCheck, Flag, PiggyBank, Scale, ShieldCheck, Target } from 'lucide-react'
import { useDados } from '@/dados/contexto'
import { BarraRodape, Cabecalho, CardKpi, CardPainel, Legenda, Secao, SeletorAgrupamento, Vazio } from '@/componentes/base'
import { CardGrafico } from '@/componentes/Blocos'
import { FiltroPeriodo } from '@/componentes/FiltroPeriodo'
import { TipConteudo, type Ponto, type Serie } from '@/componentes/Grafico'
import { BarraUso, Chip } from '@/componentes/Listas'
import { BotaoPedido } from '@/componentes/Pedido'
import { CardProtecao, GraficoReserva } from '@/componentes/Reserva'
import { NomeItem, TabelaItens, type ColunaItem } from '@/componentes/TabelaItens'
import { BotaoExpandir, TabelaIndicadores, type LinhaIndicador } from '@/componentes/Tabelas'
import { carteira, type Serie as SerieCarteira } from '@/calc/carteira'
import { folga, metas, projetarMeta, type MetaCalculada, type Metas as TodasAsMetas, type Reserva } from '@/calc/metas'
import { periodosDe, useAgrupamento } from '@/calc/pontos'
import { COR, PALETA_METAS, PALETA_PROJECAO } from '@/lib/cores'
import { fimDoMes, mesDe, mesesEntre, somarMeses } from '@/lib/datas'
import { SIMBOLO, comPct, dataCurta, formatarPct, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { t, tn } from '@/lib/idioma'
import { CHIP_META, NOME_META, emMeses, tituloProjecao } from '@/lib/nomes'
import { chavePeriodo, chavesDoPeriodo, fimDaChave, rotuloPeriodo, subtituloGrafico, type Agrupamento, type Periodo } from '@/lib/periodos'
import { useReserva } from '@/lib/reserva'
import { SimuladorMeta } from './MetasSimulador'

const R = formatarValorInteiro
const AZUL = COR.balancoTexto
const AZUL_CLARO = '#e8effe'
const PROJECAO: Agrupamento[] = ['ano', 'trimestre', 'mes']
const comSinal = (v: number) => `${v > 0.5 ? '+' : ''}${R(v)}`

export const ChipMeta = ({ x }: { x: MetaCalculada }) => <Chip {...CHIP_META[x.situacao]}>{NOME_META[x.situacao]}</Chip>

function Cards({ r, m, hoje }: { r: Reserva; m: TodasAsMetas; hoje: string }) {
  const { dados } = useDados()
  const f = useMemo(() => folga(dados, hoje), [dados, hoje])
  const icone = (I: typeof Target) => <I size={18} color={AZUL} />
  const base = { fundoIcone: AZUL_CLARO, corValor: AZUL }
  const barra = (fracao: number, texto: string) => <BarraRodape fracao={fracao} cor={COR.balanco} fundo={AZUL_CLARO} texto={texto} />
  const conta = (s: MetaCalculada['situacao']) => m.abertas.filter((x) => x.situacao === s).length
  const p = m.proxima
  return (
    <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))' }}>
      <CardKpi
        {...base}
        titulo={t('Reserva de Emergência')}
        icone={icone(ShieldCheck)}
        valor={r.custo ? emMeses(r.protecao) : R(r.saldo)}
        legenda={r.alvo ? t('{a} de {b}', { a: R(r.saldo), b: R(r.alvo) }) : t('Posição em {data}', { data: dataCurta(hoje) })}
        linhas={
          r.alvo
            ? [
                { rotulo: t('Falta Guardar'), detalhe: tn(r.meses, 'Para a meta de {n} mês', 'Para a meta de {n} meses'), valor: r.falta ? R(r.falta) : t('Meta completa') },
                { rotulo: t('Aporte por Mês'), detalhe: t('Média dos 3 últimos meses fechados'), valor: r.aporte ? R(r.aporte) : t('Sem aporte') },
              ]
            : []
        }
        rodape={r.alvo ? barra(r.saldo / r.alvo, `${t('Da meta')} ${comPct(r.saldo, r.alvo)}${r.falta && r.chegaEm ? ` · ${t('Completa em {mes}', { mes: mesCurto(r.chegaEm) })}` : ''}`) : undefined}
      />
      {m.abertas.length > 0 && (
        <>
          <CardKpi
            {...base}
            titulo={t('Guardado em Metas')}
            icone={icone(PiggyBank)}
            valor={R(m.guardado)}
            legenda={tn(m.abertas.length, 'De {valor}, em {n} meta aberta', 'De {valor}, em {n} metas abertas', { valor: R(m.alvo) })}
            linhas={[{ rotulo: t('Falta Guardar'), detalhe: t('Soma das metas abertas'), valor: R(m.abertas.reduce((s, x) => s + x.falta, 0)) }]}
            rodape={barra(m.alvo ? m.guardado / m.alvo : 0, `${t('Do valor das metas')} ${comPct(m.guardado, m.alvo)}`)}
          />
          <CardKpi
            {...base}
            titulo={t('Aporte Mensal em Metas')}
            icone={icone(Target)}
            valor={R(m.aporte)}
            legenda={t('Quanto vai para as metas por mês, em média')}
            linhas={[
              { rotulo: t('Precisa por Mês'), detalhe: t('Para cumprir os prazos'), valor: R(m.precisa) },
              { rotulo: t('Diferença'), valor: <span style={{ color: m.aporte >= m.precisa * 0.999 ? COR.receitaTexto : COR.despesa }}>{comSinal(m.aporte - m.precisa)}</span> },
            ]}
            rodape={m.precisa ? barra(m.aporte / m.precisa, `${t('Do necessário')} ${comPct(m.aporte, m.precisa)}`) : undefined}
          />
          <CardKpi
            {...base}
            titulo={t('Status das Metas')}
            icone={icone(Flag)}
            valor={m.comPrazo ? t('{a} de {b}', { a: m.noPrazo, b: m.comPrazo }) : '—'}
            legenda={m.comPrazo ? t('No prazo') : t('Nenhuma meta com prazo')}
            linhas={(['alcancada', 'adiantada', 'no_ritmo', 'atrasada', 'sem_prazo', 'pausada'] as const).filter(conta).map((s) => ({ rotulo: NOME_META[s], valor: conta(s) }))}
            rodape={m.comPrazo ? barra(m.noPrazo / m.comPrazo, `${t('No prazo')} ${comPct(m.noPrazo, m.comPrazo)}`) : undefined}
          />
          <CardKpi
            {...base}
            titulo={t('Próxima Meta a Concluir')}
            icone={icone(CalendarCheck)}
            valor={p?.conclusao ? mesCurto(p.conclusao) : '—'}
            legenda={p?.nome ?? t('Sem aporte, nenhuma meta tem data para terminar')}
            linhas={
              p
                ? [
                    { rotulo: t('Falta Guardar'), detalhe: t('No ritmo de {valor} por mês', { valor: R(p.aporte) }), valor: R(p.falta) },
                    { rotulo: t('Prazo'), valor: p.prazo ? mesCurto(p.prazo) : t('Sem prazo') },
                  ]
                : []
            }
            rodape={p ? barra(p.alvo ? p.guardado / p.alvo : 0, `${t('Guardado')} ${comPct(p.guardado, p.alvo)}`) : undefined}
          />
        </>
      )}
      <CardKpi
        {...base}
        titulo={t('Folga para Novas Metas')}
        icone={icone(Scale)}
        valor={f.meses ? R(f.valor) : '—'}
        corValor={f.valor < 0 ? COR.despesa : AZUL}
        legenda={t('Por mês, depois do que já vai para o futuro')}
        linhas={[
          { rotulo: t('Balanço Médio'), detalhe: tn(f.meses, 'Último mês fechado', 'Últimos {n} meses fechados'), valor: R(f.balanco) },
          { rotulo: t('Futuro Planejado'), detalhe: t('Aportes por mês'), valor: R(f.futuro) },
        ]}
      />
    </div>
  )
}

/** Linhas de um investimento, ou de um grupo deles: saldo no fim de cada período e o que o moveu. */
function linhaDoInvestimento(id: string, nome: string, cor: string | undefined, s: SerieCarteira, periodos: { ini: string; fim: string }[], periodo: Periodo, referencia: string): LinhaIndicador {
  const valor = (v: number) => (Math.abs(v) < 0.5 ? '–' : R(v))
  const linha = (rotulo: string, f: (ini: string, fim: string) => string): LinhaIndicador => ({ id: `${id}:${rotulo}`, nome: rotulo, celulas: periodos.map((p) => f(p.ini, p.fim)), total: f(periodo.inicio, periodo.fim) })
  const pct = (f: (ini: string, fim: string) => number) => (ini: string, fim: string) => (s.primeiro && s.primeiro <= fim ? formatarPct(f(ini, fim), 2) : '–')
  return {
    id, nome, cor, celulas: periodos.map((p) => valor(s.saldo(p.fim))), total: valor(s.saldo(periodo.fim)),
    filhos: [
      linha(t('Aportes'), (a, b) => valor(s.aportes(a, b))),
      linha(t('Resgates'), (a, b) => valor(s.resgates(a, b))),
      linha(t('Rendimento'), (a, b) => valor(s.rendimento(a, b))),
      linha(t('Rentabilidade (%)'), pct(s.rentabilidade)),
      ...(referencia ? [linha(t('{nome} (%)', { nome: referencia }), pct(s.referencia))] : []),
    ],
  }
}

function ReservaPorTitulo({ r }: { r: Reserva }) {
  const { dados, periodo } = useDados()
  const [agr, setAgr] = useAgrupamento()
  const [expandido, setExpandido] = useState(true)
  const { colunas, linhas, total } = useMemo(() => {
    const periodos = periodosDe(periodo, agr)
    const c = carteira(dados)
    const comDinheiro = r.ativos.filter((a) => {
      const { primeiro } = c.ativo(a.id)
      return primeiro && primeiro <= periodo.fim
    })
    const nomeRef = dados.referencia.nome
    return {
      colunas: periodos.map((p) => rotuloPeriodo(p.chave, agr)),
      linhas: comDinheiro.map((a, i) => linhaDoInvestimento(a.id, a.nome, PALETA_METAS[Math.min(i, PALETA_METAS.length - 1)], c.ativo(a.id), periodos, periodo, nomeRef)),
      total: { ...linhaDoInvestimento('total', t('Reserva Total'), undefined, r.serie, periodos, periodo, nomeRef), filhos: undefined },
    }
  }, [dados, periodo, agr, r])
  return (
    <CardPainel
      titulo={t('Reserva por Título')}
      subtitulo={subtituloGrafico(agr, periodo)}
      controles={
        <>
          <BotaoExpandir expandido={expandido} onChange={setExpandido} rotulo={t('Títulos')} />
          <SeletorAgrupamento valor={agr} onChange={setAgr} />
        </>
      }
    >
      {linhas.length ? (
        <>
          <TabelaIndicadores key={String(expandido)} colunas={colunas} linhas={linhas} totalizador={total} rotuloPrimeira={t('Título · Indicador')} rotuloTotal={t('No Período')} expandido={expandido} alturaMax={560} />
          <p className="m-0 text-[12px] leading-normal text-[#64748b]">{t('Na linha de cada título, o saldo no fim do período. A rentabilidade é antes dos impostos, e aportes e resgates não mudam a taxa.')}</p>
        </>
      ) : (
        <Vazio>{t('Nenhum investimento marcado como reserva. Diga ao Claude onde a sua reserva está, ou escolha os títulos em Configurar Reserva.')}</Vazio>
      )}
    </CardPainel>
  )
}

const corDaMeta = (abertas: MetaCalculada[], x: MetaCalculada) => PALETA_METAS[Math.min(Math.max(0, abertas.indexOf(x)), PALETA_METAS.length - 1)]

function TabelaMetas({ m, hoje }: { m: TodasAsMetas; hoje: string }) {
  const { dados } = useDados()
  const contas = (['alcancada', 'adiantada', 'no_ritmo', 'atrasada', 'sem_prazo', 'pausada'] as const).map((s) => ({ s, n: m.abertas.filter((x) => x.situacao === s).length })).filter((x) => x.n)
  const colunas: ColunaItem<MetaCalculada>[] = [
    { titulo: t('Meta'), celula: (x) => <NomeItem nome={x.nome} detalhe={x.porque || x.tipo} cor={corDaMeta(m.abertas, x)} />, ordem: (x) => x.nome, total: t('Total') },
    { titulo: t('Prazo'), celula: (x) => (x.prazo ? mesCurto(x.prazo) : t('Sem prazo')), ordem: (x) => x.prazo ?? '9999', total: '' },
    { titulo: t('Valor da Meta'), celula: (x) => R(x.alvo), ordem: (x) => x.alvo, total: R(m.alvo) },
    {
      titulo: t('Guardado'),
      celula: (x) => (
        <span className="inline-flex w-[132px] flex-col gap-1">
          <span>{`${R(x.guardado)} ${comPct(x.guardado, x.alvo)}`}</span>
          <BarraUso fracao={x.alvo ? x.guardado / x.alvo : 0} cor={COR.balanco} />
        </span>
      ),
      ordem: (x) => x.guardado,
      total: `${R(m.guardado)} ${comPct(m.guardado, m.alvo)}`,
    },
    { titulo: t('Precisa por Mês'), celula: (x) => (x.precisa === null ? '—' : R(x.precisa)), ordem: (x) => x.precisa ?? 0, total: R(m.precisa) },
    { titulo: t('Aporte Real por Mês'), celula: (x) => R(x.aporte), ordem: (x) => x.aporte, total: R(m.aporte) },
    { titulo: t('Conclusão no Ritmo Atual'), celula: (x) => (x.conclusao ? mesCurto(x.conclusao) : '—'), ordem: (x) => x.conclusao ?? '9999', total: '' },
    { titulo: t('Status'), celula: (x) => <ChipMeta x={x} />, ordem: (x) => NOME_META[x.situacao], total: '' },
    { titulo: t('Guardado em'), celula: (x) => x.ativo?.nome ?? '—', total: '' },
  ]
  return (
    <CardPainel
      titulo={t('Metas e Sonhos')}
      subtitulo={t('Só as metas em andamento. As já realizadas ficam no Histórico das Metas, mais abaixo.')}
      controles={
        <>
          {contas.map(({ s, n }) => (
            <Chip key={s} {...CHIP_META[s]}>{`${NOME_META[s]} · ${n}`}</Chip>
          ))}
          {m.abertas.length > 0 && (
            <BotaoPedido
              rotulo={t('Registrar Meta Realizada')}
              titulo={t('Registrar Meta Realizada')}
              pedido={t('EconoWise, registrar esta meta como realizada:')}
              campos={[
                { chave: 'meta', rotulo: t('Meta'), opcoes: m.abertas.map((x) => x.nome) },
                { chave: 'data', rotulo: t('Realizada em'), tipo: 'date' },
                { chave: 'valor', rotulo: t('Valor Usado ({simbolo})', { simbolo: SIMBOLO }) },
                { chave: 'resgate', rotulo: t('Resgatado de'), opcoes: [...dados.ativos.filter((a) => a.ativo === 'sim').map((a) => a.nome), t('Dinheiro em conta')] },
                { chave: 'sobra', rotulo: t('Se Sobrou Dinheiro'), opcoes: [t('Não sobrou.'), t('Voltar para a reserva.'), t('Levar para outra meta.'), t('Usar no orçamento do mês.')] },
                { chave: 'como', rotulo: t('Como Foi'), opcional: true },
              ]}
            />
          )}
        </>
      }
    >
      <TabelaItens itens={m.abertas} colunas={colunas} chave={(x) => x.id} altura={520} vazio={t('Nenhuma meta em andamento. Clique em Nova Meta, ou peça ao Claude: “cadastrar uma meta”.')} />
      {m.abertas.length > 0 && (
        <p className="m-0 text-[12px] leading-normal text-[#64748b]">
          {t('Precisa por Mês divide o que falta pelos meses até o prazo, sem contar o rendimento. Aporte Real é a média dos 3 últimos meses fechados do investimento da meta; sem um investimento só dela, vale o aporte do cadastro. Posição em {data}.', { data: dataCurta(hoje) })}
        </p>
      )}
    </CardPainel>
  )
}

/** As primeiras metas viram séries; com mais de 5, as outras vão para uma série só. */
function agrupar(abertas: MetaCalculada[]) {
  const proprias = abertas.slice(0, abertas.length > 5 ? 4 : 5)
  const demais = abertas.slice(proprias.length)
  return [
    ...proprias.map((x, i) => ({ nome: x.nome, cor: PALETA_METAS[i], projecao: PALETA_PROJECAO[i], metas: [x] })),
    ...(demais.length ? [{ nome: t('Demais metas ({n})', { n: demais.length }), cor: '#cbd5e1', projecao: PALETA_PROJECAO[4], metas: demais }] : []),
  ]
}

function SaldoDasMetas({ m, hoje }: { m: TodasAsMetas; hoje: string }) {
  const { periodo } = useDados()
  const grupos = useMemo(() => agrupar(m.abertas), [m])
  const mesHoje = mesDe(hoje)
  const intervalo: Periodo = useMemo(() => {
    const ultima = m.abertas.reduce((a, x) => (x.conclusao && x.conclusao > a ? x.conclusao : a), mesHoje)
    const n = Math.min(60, mesesEntre(mesHoje, ultima))
    return { inicio: periodo.inicio < hoje ? periodo.inicio : `${mesHoje}-01`, fim: n > 0 ? fimDoMes(somarMeses(mesHoje, n)) : hoje }
  }, [m, periodo.inicio, hoje, mesHoje])
  const montar = useCallback(
    (agr: Agrupamento): Ponto[] => {
      const atual = chavePeriodo(hoje, agr)
      return chavesDoPeriodo(intervalo, agr).map((chave) => {
        const fim = chave === atual ? hoje : fimDaChave(chave, agr, intervalo.fim)
        const futuro = fim > hoje
        // sem investimento próprio, só se sabe quanto a meta tem hoje
        const saldo = (x: MetaCalculada) => (futuro ? projetarMeta(x, hoje, mesDe(fim)) : chave === atual ? x.guardado : (x.serie?.saldo(fim) ?? 0))
        return { chave, rotulo: rotuloPeriodo(chave, agr), projecao: futuro ? 1 : 0, ...Object.fromEntries(grupos.map((g, i) => [`${futuro ? 'p' : 'r'}${i}`, g.metas.reduce((s, x) => s + saldo(x), 0)])) }
      })
    },
    [grupos, intervalo, hoje],
  )
  const projeta = intervalo.fim > hoje
  const semHistorico = m.abertas.filter((x) => !x.serie)
  return (
    <CardGrafico
      titulo={t('Saldo das Metas')}
      periodo={intervalo}
      opcoes={PROJECAO}
      hoje={projeta ? hoje : undefined}
      legenda={[...grupos.map((g) => ({ nome: g.nome, cor: g.cor })), ...(projeta ? grupos.map((g) => ({ nome: t('Projeção · {serie}', { serie: g.nome }), cor: g.projecao })) : [])]}
      montar={montar}
      series={[
        ...grupos.map((g, i): Serie => ({ chave: `r${i}`, nome: g.nome, cor: g.cor, tipo: 'barra', pilha: 's' })),
        ...grupos.map((g, i): Serie => ({ chave: `p${i}`, nome: t('Projeção · {serie}', { serie: g.nome }), cor: g.projecao, tipo: 'barra', pilha: 's' })),
      ]}
      corTotalPilha="#4b5563"
      extra={semHistorico.length ? <span className="text-[12px] leading-normal text-[#64748b]">{t('Sem um investimento só dela, a meta aparece a partir de hoje: {nomes}.', { nomes: semHistorico.map((x) => x.nome).join(', ') })}</span> : undefined}
      tooltip={(p) => {
        const v = (i: number) => Number(p[`${p.projecao ? 'p' : 'r'}${i}`]) || 0
        return (
          <TipConteudo
            titulo={tituloProjecao(p.rotulo, !p.projecao, !!p.projecao)}
            linhas={[...grupos.map((g, i) => ({ nome: g.nome, cor: p.projecao ? g.projecao : g.cor, valor: R(v(i)) })), ...(grupos.length > 1 ? [{ nome: t('Total das Metas'), valor: R(grupos.reduce((s, _, i) => s + v(i), 0)) }] : [])]}
          />
        )
      }}
    />
  )
}

function NecessarioEReal({ m }: { m: TodasAsMetas }) {
  const itens = m.abertas.filter((x) => x.situacao !== 'pausada' && x.situacao !== 'alcancada')
  const max = Math.max(1, ...itens.map((x) => Math.max(x.precisa ?? 0, x.aporte)))
  const barra = (rotulo: string, v: number, cor: string) => (
    <div className="grid grid-cols-[86px_1fr_auto] items-center gap-2.5 text-[12px] text-[#4b5563]">
      <span>{rotulo}</span>
      <span className="h-2 rounded-full bg-[#eef1f6]">
        <span className="block h-full rounded-full" style={{ width: `${(v / max) * 100}%`, background: cor }} />
      </span>
      <b className="num min-w-[62px] text-right font-semibold text-[#1f2937]">{R(v)}</b>
    </div>
  )
  return (
    <CardPainel titulo={t('Aporte Necessário e Real')} subtitulo={t('Por Mês, para Cumprir Cada Prazo')} className="flex-[1_1_330px]">
      <Legenda
        itens={[
          { nome: t('Precisa'), cor: '#93c5fd' },
          { nome: t('Aporte real'), cor: COR.balanco },
        ]}
      />
      {itens.length === 0 && <Vazio>{t('Nenhuma meta em andamento com valor a guardar.')}</Vazio>}
      <ul className="m-0 flex max-h-[330px] list-none flex-col gap-4 overflow-y-auto p-0 pr-1">
        {itens.map((x) => {
          const dif = x.aporte - (x.precisa ?? 0)
          return (
            <li key={x.id} className="flex flex-col gap-1.5">
              <span className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="truncate font-medium">{x.nome}</span>
                {x.precisa !== null && (
                  <b className="num shrink-0 font-semibold" style={{ color: dif >= -0.5 ? COR.receitaTexto : COR.despesa }}>
                    {t('{valor}/mês', { valor: comSinal(dif) })}
                  </b>
                )}
              </span>
              {x.precisa !== null && barra(t('Precisa'), x.precisa, '#93c5fd')}
              {barra(t('Aporte real'), x.aporte, COR.balanco)}
            </li>
          )
        })}
      </ul>
    </CardPainel>
  )
}

function HistoricoDasMetas({ m, hoje }: { m: TodasAsMetas; hoje: string }) {
  const { periodo } = useDados()
  const [agr, setAgr] = useAgrupamento()
  const [expandido, setExpandido] = useState(false)
  const { colunas, linhas, total } = useMemo(() => {
    const periodos = periodosDe(periodo, agr)
    const atual = chavePeriodo(hoje, agr)
    const saldo = (x: MetaCalculada, p: { chave: string; fim: string }) => (x.serie ? x.serie.saldo(p.fim) : p.chave === atual && x.situacao !== 'realizada' ? x.guardado : null)
    const valor = (v: number | null) => (v === null || Math.abs(v) < 0.5 ? '–' : R(v))
    const somaFinal = m.abertas.reduce((s, x) => s + x.guardado, 0)
    return {
      colunas: periodos.map((p) => rotuloPeriodo(p.chave, agr)),
      total: { id: 'total', nome: t('Total das Metas'), celulas: periodos.map((p) => valor(m.todas.reduce((s, x) => s + (saldo(x, p) ?? 0), 0))), total: valor(somaFinal) } satisfies LinhaIndicador,
      linhas: m.todas.map((x): LinhaIndicador => {
        const s = x.serie
        const soma = (rotulo: string, f: (ini: string, fim: string) => number): LinhaIndicador => ({ id: `${x.id}:${rotulo}`, nome: rotulo, celulas: periodos.map((p) => valor(f(p.ini, p.fim))), total: valor(f(periodo.inicio, periodo.fim)) })
        return {
          id: x.id,
          nome: x.nome,
          etiqueta: <ChipMeta x={x} />,
          celulas: periodos.map((p) => valor(saldo(x, p))),
          total: x.situacao === 'realizada' && x.realizadaEm ? dataCurta(x.realizadaEm) : valor(x.guardado),
          filhos: [
            ...(s ? [soma(t('Aportes'), s.aportes), soma(t('Rendimento'), s.rendimento), soma(t('Resgates'), s.resgates)] : []),
            { id: `${x.id}:progresso`, nome: t('Progresso (%)'), celulas: periodos.map((p) => (saldo(x, p) === null || !x.alvo ? '–' : formatarPct(saldo(x, p)! / x.alvo))), total: formatarPct(x.alvo ? x.guardado / x.alvo : 0) },
          ],
        }
      }),
    }
  }, [m, periodo, agr, hoje])
  return (
    <CardPainel
      titulo={t('Todas as Metas por Período')}
      subtitulo={subtituloGrafico(agr, periodo)}
      controles={
        <>
          <BotaoExpandir expandido={expandido} onChange={setExpandido} rotulo={t('Metas')} />
          <SeletorAgrupamento valor={agr} onChange={setAgr} />
        </>
      }
    >
      {linhas.length ? (
        <>
          <TabelaIndicadores key={String(expandido)} colunas={colunas} linhas={linhas} totalizador={total} rotuloPrimeira={t('Meta · Indicador')} rotuloTotal={t('Guardado')} expandido={expandido} alturaMax={560} />
          <p className="m-0 text-[12px] leading-normal text-[#64748b]">{t('Na linha de cada meta, o saldo no fim do período. A meta realizada continua aqui, com o dia em que aconteceu.')}</p>
        </>
      ) : (
        <Vazio>{t('Quando você cadastrar uma meta, o histórico dela aparece aqui.')}</Vazio>
      )}
    </CardPainel>
  )
}

export default function Metas() {
  const { dados, periodo } = useDados()
  const ref = periodo.fim < dados.ultimaData ? periodo.fim : dados.ultimaData
  const { r, cfg, setCfg } = useReserva(dados, ref)
  const m = useMemo(() => metas(dados, ref), [dados, ref])
  return (
    <>
      <Cabecalho titulo={t('Metas e Sonhos')} subtitulo={t('Evolução da reserva de emergência e progresso das metas financeiras.')}>
        <BotaoPedido
          rotulo={t('Nova Meta')}
          titulo={t('Cadastrar Meta')}
          pedido={t('EconoWise, cadastrar esta meta:')}
          campos={[
            { chave: 'nome', rotulo: t('Nome da Meta') },
            { chave: 'valor', rotulo: t('Valor da Meta ({simbolo})', { simbolo: SIMBOLO }) },
            { chave: 'prazo', rotulo: t('Prazo'), tipo: 'date' },
            { chave: 'guardado', rotulo: t('Já Guardado ({simbolo})', { simbolo: SIMBOLO }) },
            { chave: 'aporte', rotulo: t('Aporte por Mês ({simbolo})', { simbolo: SIMBOLO }) },
            { chave: 'onde', rotulo: t('Guardado em'), opcoes: [t('Dinheiro em conta'), ...dados.ativos.filter((a) => a.ativo === 'sim').map((a) => a.nome), t('Outro lugar')] },
            { chave: 'porque', rotulo: t('Por Que Esta Meta'), opcional: true },
          ]}
        />
        <FiltroPeriodo />
      </Cabecalho>
      <Cards r={r} m={m} hoje={ref} />

      <Secao titulo={t('Reserva de Emergência')} />
      <div className="flex flex-wrap gap-4">
        <GraficoReserva r={r} hoje={ref} className="flex-[2_1_560px]" />
        <CardProtecao r={r} cfg={cfg} setCfg={setCfg} />
      </div>
      <ReservaPorTitulo r={r} />

      <Secao titulo={t('Metas e Sonhos em Aberto')} />
      <TabelaMetas m={m} hoje={ref} />
      {m.abertas.length > 0 && (
        <div className="flex flex-wrap gap-4">
          <SaldoDasMetas m={m} hoje={ref} />
          <NecessarioEReal m={m} />
        </div>
      )}

      {m.todas.length > 0 && (
        <>
          <Secao titulo={t('Histórico das Metas')} />
          <HistoricoDasMetas m={m} hoje={ref} />
        </>
      )}

      <Secao titulo={t('Simulador de Nova Meta')} />
      <SimuladorMeta hoje={ref} />
    </>
  )
}
