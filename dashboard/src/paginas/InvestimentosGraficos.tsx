import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useDados } from '@/dados/contexto'
import { CardPainel, LinhaValor, Vazio } from '@/componentes/base'
import { CardGrafico } from '@/componentes/Blocos'
import { Marcador } from '@/componentes/Campos'
import { TipConteudo, type Ponto, type Serie } from '@/componentes/Grafico'
import { Rosca } from '@/componentes/Rosca'
import { TabelaIndicadores, type LinhaIndicador } from '@/componentes/Tabelas'
import { carteira, inflacaoEntre } from '@/calc/carteira'
import { antes } from '@/calc/financas'
import { pontos } from '@/calc/pontos'
import { porClasse, type Posicao } from '@/calc/posicoes'
import { COR, corDaClasse } from '@/lib/cores'
import { fimDoMes, mesesDoIntervalo } from '@/lib/datas'
import { SIMBOLO, comPct, dataCurta, formatarPct, formatarValorInteiro, formatarVariacao, mesCurto } from '@/lib/formato'
import { nome, t } from '@/lib/idioma'
import { intervalo, type Agrupamento } from '@/lib/periodos'

const R = formatarValorInteiro
const COR_INFLACAO = '#dc2626'
const RENDIMENTO = COR.receitaTexto

export function SaldoPorClasse() {
  const { dados, periodo } = useDados()
  const classes = useMemo(() => porClasse(dados).filter((c) => c.serie.primeiro <= periodo.fim), [dados, periodo.fim])
  const montar = useCallback((agr: Agrupamento) => pontos(periodo, agr, (_, __, fim) => Object.fromEntries(classes.map((c, i) => [`c${i}`, c.serie.saldo(fim)]))), [periodo, classes])
  return (
    <CardGrafico
      titulo={t('Saldo Investido por Classe')}
      className="flex-[2_1_560px]"
      legenda={classes.map((c) => ({ nome: nome(c.classe), cor: corDaClasse(c.cor) }))}
      montar={montar}
      series={classes.map((c, i): Serie => ({ chave: `c${i}`, nome: nome(c.classe), cor: corDaClasse(c.cor), tipo: 'barra', pilha: 's' }))}
      corTotalPilha={COR.investimentoTexto}
      tooltip={(p) => {
        const total = classes.reduce((s, _, i) => s + Number(p[`c${i}`]), 0)
        return (
          <TipConteudo
            titulo={p.rotulo}
            linhas={[
              ...classes.map((c, i) => ({ nome: nome(c.classe), cor: corDaClasse(c.cor), valor: `${R(Number(p[`c${i}`]))} ${comPct(Number(p[`c${i}`]), total)}` })),
              { nome: t('Saldo Investido'), valor: R(total) },
            ]}
          />
        )
      }}
    />
  )
}

export function AlocacaoPorClasse({ ps, hoje, titulo = t('Alocação por Classe') }: { ps: Posicao[]; hoje: string; titulo?: string }) {
  const { dados } = useDados()
  const saldo = new Map<string, number>()
  for (const p of ps) saldo.set(p.ativo.classe, (saldo.get(p.ativo.classe) ?? 0) + p.saldo)
  const fatias = [...saldo.entries()].sort((a, b) => b[1] - a[1])
  return (
    <CardPainel titulo={titulo} subtitulo={t('Posição em {data}', { data: dataCurta(hoje) })} className="flex-[1_1_330px]">
      {fatias.length ? (
        <Rosca fatias={fatias.map(([c, valor]) => ({ nome: nome(c), valor }))} paleta={fatias.map(([c]) => corDaClasse(dados.classes.find((x) => x.classe === c)?.cor))} ordenar={false} />
      ) : (
        <Vazio>{t('Sem saldo investido em {data}.', { data: dataCurta(hoje) })}</Vazio>
      )}
    </CardPainel>
  )
}

export function AportesResgatesRendimento() {
  const { dados, periodo } = useDados()
  const s = carteira(dados).total
  const montar = useCallback((agr: Agrupamento) => pontos(periodo, agr, (_, ini, fim) => ({ aportes: s.aportes(ini, fim), resgates: s.resgates(ini, fim), rendimento: s.rendimento(ini, fim), saldo: s.saldo(fim) })), [periodo, s])
  const series: Serie[] = [
    { chave: 'aportes', nome: t('Aportes'), cor: COR.aporte, tipo: 'barra' },
    { chave: 'resgates', nome: t('Resgates'), cor: COR.resgate, corTexto: COR.investimentoTexto, tipo: 'barra' },
    { chave: 'rendimento', nome: t('Rendimento'), cor: RENDIMENTO, tipo: 'barra' },
  ]
  return (
    <CardGrafico
      titulo={t('Aportes, Resgates e Rendimento')}
      className="flex-[2_1_560px]"
      legenda={series.map((x) => ({ nome: x.nome, cor: x.cor }))}
      montar={montar}
      series={series}
      tooltip={(p) => <TipConteudo titulo={p.rotulo} linhas={[...series.map((x) => ({ nome: x.nome, cor: x.cor, valor: R(Number(p[x.chave])) })), { nome: t('Saldo no Fim'), valor: R(Number(p.saldo)) }]} />}
    />
  )
}

/** Do saldo do começo ao do fim do período: o que entrou, o que rendeu e o que saiu (por último: o resgate pode incluir o rendimento). */
export function EvolucaoDoSaldo({ hoje }: { hoje: string }) {
  const { dados, periodo } = useDados()
  const s = carteira(dados).total
  const vespera = antes(periodo.inicio)
  const [inicial, aportes, resgates, rendimento, final] = [s.saldo(vespera), s.aportes(periodo.inicio, hoje), s.resgates(periodo.inicio, hoje), s.rendimento(periodo.inicio, hoje), s.saldo(hoje)]
  const passos = [
    { nome: t('Saldo em {data}', { data: dataCurta(vespera) }), de: 0, ate: inicial, cor: '#4c1d95', valor: R(inicial) },
    { nome: t('Aportes'), de: inicial, ate: inicial + aportes, cor: COR.aporte, valor: `+${R(aportes)}` },
    { nome: t('Rendimento'), de: inicial + aportes, ate: inicial + aportes + rendimento, cor: rendimento < 0 ? COR.despesa : RENDIMENTO, valor: `${rendimento > 0 ? '+' : ''}${R(rendimento)}` },
    { nome: t('Resgates'), de: final, ate: final + resgates, cor: COR.resgate, valor: R(-resgates) },
  ]
  const max = Math.max(1, ...passos.flatMap((p) => [p.de, p.ate]))
  const liquido = aportes - resgates
  const cresceu = liquido + rendimento
  const v = formatarVariacao(final, inicial)
  // a parte de cada um só faz sentido quando os dois empurram para o mesmo lado
  const parte = (x: number) => (liquido >= 0 && rendimento >= 0 && cresceu > 0 ? ` ${comPct(x, cresceu)}` : '')
  return (
    <CardPainel titulo={t('Evolução do Saldo Investido')} subtitulo={intervalo(periodo.inicio, hoje)} className="flex-[1_1_330px]">
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {passos.map((p) => (
          <li key={p.nome} className="flex flex-col gap-1 text-[12.5px]">
            <span className="flex items-baseline justify-between gap-3">
              <span>{p.nome}</span>
              <b className="num font-semibold">{p.valor}</b>
            </span>
            <span aria-hidden className="relative block h-3 rounded bg-[#f4f5fa]">
              <span className="absolute top-0 bottom-0 rounded" style={{ left: `${(Math.min(p.de, p.ate) / max) * 100}%`, width: `${(Math.abs(p.ate - p.de) / max) * 100}%`, background: p.cor }} />
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-1.5 border-t border-[#e2e8f0] pt-2.5">
        <LinhaValor rotulo={t('Aportes Líquidos')} valor={`${R(liquido)}${parte(liquido)}`} />
        <LinhaValor rotulo={t('Rendimento')} valor={`${R(rendimento)}${parte(rendimento)}`} />
      </div>
      <div className="mt-auto flex flex-wrap items-baseline justify-between gap-2 rounded-xl bg-[#1f2937] px-4 py-3 text-white">
        <span className="text-[13px]">{t('Saldo em {data}', { data: dataCurta(hoje) })}</span>
        <span className="text-right">
          <b className="num block text-[18px] font-semibold">{R(final)}</b>
          <span className="num text-[12px] text-[#cbd5e1]">{`${v.valor} ${v.pct ?? ''}`}</span>
        </span>
      </div>
    </CardPainel>
  )
}

export function RentabilidadeAcumulada({ className = 'flex-[1_1_100%]' }: { className?: string }) {
  const { dados, periodo } = useDados()
  const s = carteira(dados).total
  const [referencia, inflacao] = [dados.referencia.nome, dados.inflacao.nome]
  const [ver, setVer] = useState({ referencia: true, inflacao: false })
  const montar = useCallback(
    (agr: Agrupamento): Ponto[] => {
      // a comparação começa no mesmo dia que a carteira
      const desde = s.primeiro > periodo.inicio ? s.primeiro : periodo.inicio
      return pontos(periodo, agr, (_, ini, fim) => ({
        carteira: s.rentabilidade(periodo.inicio, fim),
        referencia: s.referencia(periodo.inicio, fim),
        inflacao: fim < desde ? 0 : (inflacaoEntre(dados, desde, fim) ?? undefined),
        noPeriodo: s.rentabilidade(ini, fim),
      }))
    },
    [dados, periodo, s],
  )
  const series: Serie[] = [
    { chave: 'carteira', nome: t('Carteira'), cor: COR.investimento, corTexto: COR.investimentoTexto, tipo: 'linha', rotuloAbaixo: (v, p) => ver.referencia && v < Number(p.referencia) },
    ...(referencia && ver.referencia ? [{ chave: 'referencia', nome: referencia, cor: COR.referencia, tipo: 'linha' as const, tracejada: true, rotulos: false }] : []),
    ...(inflacao && ver.inflacao ? [{ chave: 'inflacao', nome: inflacao, cor: COR_INFLACAO, tipo: 'linha' as const, tracejada: true, rotulos: false }] : []),
  ]
  return (
    <CardGrafico
      titulo={t('Rentabilidade Acumulada (%)')}
      className={className}
      formato="pct"
      legenda={series.map((x) => ({ nome: x.nome, cor: x.cor, tracejado: x.tracejada }))}
      extra={
        (referencia || inflacao) && (
          <span className="flex flex-wrap items-center gap-3 text-[12.5px] text-[#4b5563]">
            {t('Comparação:')}
            {referencia && (
              <Marcador marcado={ver.referencia} onChange={(v) => setVer({ ...ver, referencia: v })}>
                {referencia}
              </Marcador>
            )}
            {inflacao && (
              <Marcador marcado={ver.inflacao} onChange={(v) => setVer({ ...ver, inflacao: v })}>
                {inflacao}
              </Marcador>
            )}
          </span>
        )
      }
      montar={montar}
      series={series}
      tooltip={(p) => (
        <TipConteudo
          titulo={p.rotulo}
          linhas={[
            ...series.map((x) => ({ nome: t('{nome} Acumulado', { nome: x.nome }), cor: x.cor, tracejado: x.tracejada, valor: p[x.chave] === undefined ? '–' : formatarPct(Number(p[x.chave]), 2) })),
            ...(referencia && Number(p.referencia) > 0.00005 ? [{ nome: t('(%) da Referência ({nome})', { nome: referencia }), valor: formatarPct(Number(p.carteira) / Number(p.referencia)) }] : []),
            { nome: t('Carteira no Período'), valor: formatarPct(Number(p.noPeriodo), 2) },
          ]}
        />
      )}
    />
  )
}

/** (%) de um índice: não existe quando ele não subiu. */
function SobreIndice({ carteira: c, indice }: { carteira: number; indice: number | null }) {
  if (indice === null || indice < 0.00005) return <span title={t('O índice não subiu no período: a comparação em % não se aplica.')}>–</span>
  const v = c / indice
  return <span style={{ color: v >= 0.9995 ? COR.receitaTexto : '#be123c' }}>{formatarPct(v)}</span>
}

export function RentabilidadeMesAMes({ hoje }: { hoje: string }) {
  const { dados, periodo } = useDados()
  const s = carteira(dados).total
  const [referencia, inflacao] = [dados.referencia.nome, dados.inflacao.nome]
  const { colunas, linhas, total, nota } = useMemo(() => {
    const meses = mesesDoIntervalo(periodo.inicio, hoje).map((m) => ({ mes: m, ini: `${m}-01` > periodo.inicio ? `${m}-01` : periodo.inicio, fim: fimDoMes(m) < hoje ? fimDoMes(m) : hoje }))
    const tinha = (fim: string) => !!s.primeiro && s.primeiro <= fim
    const celulas = (f: (ini: string, fim: string) => ReactNode) => ({ celulas: meses.map((m) => (tinha(m.fim) ? f(m.ini, m.fim) : '–')), total: tinha(hoje) ? f(periodo.inicio, hoje) : '–' })
    const pct = (v: number | null) => (v === null ? '–' : formatarPct(v, 2))
    const valor = (v: number) => (Math.abs(v) < 0.5 ? '–' : R(v))
    const desde = (ini: string) => (s.primeiro > ini ? s.primeiro : ini)
    // o índice do mês corrente ainda não saiu: no período, compara até o último publicado
    const publicado = [...dados.inflacao.mensal.keys()].at(-1)
    const teto = publicado && fimDoMes(publicado) < hoje ? fimDoMes(publicado) : hoje
    const infl = (ini: string, fim: string) => {
      const ate = ini === periodo.inicio && fim === hoje && meses.length > 1 ? teto : fim
      return { ate, valor: ate < desde(ini) ? null : inflacaoEntre(dados, desde(ini), ate) }
    }
    const vazias = { celulas: meses.map(() => ''), total: '' }
    const linha = (id: string, rotulo: string, f: (ini: string, fim: string) => ReactNode, cor?: string): LinhaIndicador => ({ id, nome: rotulo, cor, ...celulas(f) })
    return {
      nota: inflacao && publicado && teto < hoje && meses.length > 1 ? t('{nome} publicado até {mes}: na última coluna, a comparação com ele vai até lá.', { nome: inflacao, mes: mesCurto(publicado) }) : '',
      colunas: meses.map((m) => mesCurto(m.mes)),
      total: linha('saldo', t('Saldo no Fim do Mês ({simbolo})', { simbolo: SIMBOLO }), (_, fim) => valor(s.saldo(fim))),
      linhas: [
        {
          id: 'rent', nome: t('Rentabilidade (%)'), ...vazias,
          filhos: [
            linha('rent-c', t('Carteira'), (a, b) => pct(s.rentabilidade(a, b)), COR.investimento),
            ...(referencia ? [linha('rent-r', referencia, (a, b) => pct(s.referencia(a, b)), COR.referencia)] : []),
            ...(inflacao ? [linha('rent-i', inflacao, (a, b) => pct(infl(a, b).valor), COR_INFLACAO)] : []),
          ],
        },
        ...(referencia || inflacao
          ? [
              {
                id: 'sobre', nome: t('Carteira sobre Indexadores (%)'), ...vazias,
                filhos: [
                  ...(referencia ? [linha('sobre-r', t('(%) do {nome}', { nome: referencia }), (a, b) => <SobreIndice carteira={s.rentabilidade(a, b)} indice={s.referencia(a, b)} />, COR.referencia)] : []),
                  ...(inflacao ? [linha('sobre-i', t('(%) do {nome}', { nome: inflacao }), (a, b) => <SobreIndice carteira={s.rentabilidade(a, infl(a, b).ate)} indice={infl(a, b).valor} />, COR_INFLACAO)] : []),
                ],
              },
            ]
          : []),
        {
          id: 'mov', nome: t('Movimentação ({simbolo})', { simbolo: SIMBOLO }), ...vazias,
          filhos: [
            linha('mov-r', t('Rendimento'), (a, b) => valor(s.rendimento(a, b)), RENDIMENTO),
            linha('mov-a', t('Aportes'), (a, b) => valor(s.aportes(a, b)), COR.aporte),
            linha('mov-s', t('Resgates'), (a, b) => valor(s.resgates(a, b)), COR.resgate),
          ],
        },
      ] satisfies LinhaIndicador[],
    }
  }, [dados, periodo, hoje, s, referencia, inflacao])
  return (
    <CardPainel titulo={t('Rentabilidade Mês a Mês')} subtitulo={t('Mensal · {intervalo}', { intervalo: intervalo(periodo.inicio, hoje) })}>
      {s.primeiro ? (
        <>
          <TabelaIndicadores colunas={colunas} linhas={linhas} totalizador={total} rotuloPrimeira={t('Indicador')} rotuloTotal={t('No Período')} expandido />
          {nota && <p className="m-0 text-[12px] leading-normal text-[#64748b]">{nota}</p>}
        </>
      ) : (
        <Vazio>{t('Sem histórico de investimentos.')}</Vazio>
      )}
    </CardPainel>
  )
}

export function ComposicaoDoPatrimonio({ ativos, pl }: { ativos: (dia: string) => number; pl: (dia: string) => number }) {
  const { periodo } = useDados()
  // o que se deve em cada data é a diferença: o histórico guarda o patrimônio, e não o saldo de cada fatura antiga
  const montar = useCallback((agr: Agrupamento) => pontos(periodo, agr, (_, __, fim) => ({ ativos: ativos(fim), passivos: ativos(fim) - pl(fim), pl: pl(fim) })), [periodo, ativos, pl])
  const series: Serie[] = [
    { chave: 'ativos', nome: t('Ativos (Investimentos + Caixa)'), cor: COR.receitaTexto, tipo: 'barra' },
    { chave: 'passivos', nome: t('Passivos (Dívidas + Faturas e Parcelas)'), cor: COR.despesa, tipo: 'barra' },
    { chave: 'pl', nome: t('Patrimônio Líquido'), cor: COR.pl, tipo: 'barra' },
  ]
  return (
    <CardGrafico
      titulo={t('Composição do Patrimônio Líquido')}
      className="flex-[1_1_100%]"
      legenda={series.map((x) => ({ nome: x.nome, cor: x.cor }))}
      montar={montar}
      series={series}
      tooltip={(p) => <TipConteudo titulo={p.rotulo} linhas={series.map((x) => ({ nome: x.nome, cor: x.cor, valor: R(Number(p[x.chave])) }))} />}
    />
  )
}
