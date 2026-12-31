import { useMemo, useState, type ReactNode } from 'react'
import { AlertTriangle, Info } from 'lucide-react'
import { useDados } from '@/dados/contexto'
import { TabelaArvore, type NoArvore } from '@/componentes/Arvore'
import { CardPainel, SeletorAgrupamento, Vazio } from '@/componentes/base'
import { Marcador } from '@/componentes/Campos'
import { BarraUso, RankingBarras } from '@/componentes/Listas'
import { Rosca } from '@/componentes/Rosca'
import { BotaoExpandir, TabelaPeriodos, type LinhaTabela } from '@/componentes/Tabelas'
import { Rico } from '@/componentes/Texto'
import { LIMITE_FGC, alocacao, atencoes, temFgc, type Atencao } from '@/calc/atencao'
import { carteira, type Serie } from '@/calc/carteira'
import { useAgrupamento } from '@/calc/pontos'
import { inicioDaChave } from '@/calc/financas'
import { metas } from '@/calc/metas'
import { ehImediato, porClasse, type Posicao } from '@/calc/posicoes'
import { COR, PALETA_ROXA, corDaClasse } from '@/lib/cores'
import { SIMBOLO, comPct, dataCurta, formatarPct, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { noBrasil, nome, t, tn } from '@/lib/idioma'
import { rotuloPrazo } from '@/lib/nomes'
import { chavesDoPeriodo, fimDaChave, rotuloPeriodo, subtituloGrafico } from '@/lib/periodos'

const R = formatarValorInteiro
const soma = (ps: Posicao[], f: (p: Posicao) => number) => ps.reduce((s, p) => s + f(p), 0)

export function DetalhesDaCarteira({ ps, hoje }: { ps: Posicao[]; hoje: string }) {
  const { dados } = useDados()
  const referencia = dados.referencia.nome
  const comImposto = noBrasil()
  const c = carteira(dados)
  const total = soma(ps, (p) => p.saldo)
  const colunas = [
    t('Instituição'), t('Vencimento'), t('Liquidez'), t('Valor Aplicado ({simbolo})', { simbolo: SIMBOLO }), t('Saldo Atual ({simbolo})', { simbolo: SIMBOLO }), t('Na Carteira (%)'), t('Rendimento ({simbolo})', { simbolo: SIMBOLO }), t('Rentabilidade (%)'),
    ...(referencia ? [t('(%) do {nome}', { nome: referencia })] : []),
    ...(comImposto ? [t('Imposto Estimado ({simbolo})', { simbolo: SIMBOLO }), t('Saldo Líquido ({simbolo})', { simbolo: SIMBOLO })] : []),
  ]
  /** Colunas de valor, iguais para um ativo, uma classe e a carteira. */
  const valores = (xs: Posicao[], s: Serie): ReactNode[] => {
    const saldo = soma(xs, (p) => p.saldo)
    const [rent, ref] = [s.rentabilidade(s.primeiro, hoje), s.referencia(s.primeiro, hoje)]
    const imposto = soma(xs, (p) => p.imposto ?? 0)
    const semEstimativa = xs.some((p) => p.imposto === null)
    return [
      R(soma(xs, (p) => p.aplicado)), R(saldo), comPct(saldo, total), R(soma(xs, (p) => p.rendimento)), formatarPct(rent, 2),
      ...(referencia ? [ref > 0.00005 ? comPct(rent, ref) : '–'] : []),
      ...(comImposto ? (semEstimativa && xs.length === 1 ? ['–', '–'] : [R(imposto), R(saldo - imposto)]) : []),
    ]
  }
  const nos: NoArvore[] = porClasse(dados)
    .map((x) => ({ x, dela: ps.filter((p) => p.ativo.classe === x.classe) }))
    .filter(({ dela }) => dela.length)
    .map(({ x, dela }) => ({
      id: x.classe, nome: nome(x.classe), rotulo: nome(x.classe), cor: corDaClasse(x.cor), celulas: ['', '', '', ...valores(dela, x.serie)],
      filhos: dela.map((p) => ({
        id: p.ativo.id,
        rotulo: p.ativo.nome,
        nome: (
          <span className="block min-w-0">
            <span className="block truncate" title={p.ativo.nome}>
              {p.ativo.nome}
            </span>
            <span className="block truncate text-[11.5px] font-normal text-[#64748b]">{[nome(p.ativo.tipo), p.ativo.taxa_contrato].filter(Boolean).join(' · ')}</span>
          </span>
        ),
        celulas: [p.ativo.instituicao || '–', p.ativo.vencimento ? dataCurta(p.ativo.vencimento) : '–', rotuloPrazo(p.prazo), ...valores([p], c.ativo(p.ativo.id))],
      })),
    }))
  return (
    <CardPainel titulo={t('Detalhes da Carteira')} subtitulo={t('Posição em {data}', { data: dataCurta(hoje) })}>
      <TabelaArvore nos={nos} colunas={colunas} primeira={t('Classe · Ativo')} niveis={[t('Classe'), t('Ativo')]} nivelInicial={1} total={{ nome: t('Total da Carteira'), celulas: ['', '', '', ...valores(ps, c.total)] }} />
      <p className="m-0 text-[12px] leading-normal text-[#64748b]">
        {t('Valor Aplicado e Rendimento são do dinheiro que continua aplicado. A rentabilidade conta desde a primeira aplicação de cada linha, antes dos impostos.')}
        {comImposto && ` ${t('O imposto é uma estimativa para o resgate de tudo hoje: IR e IOF de cada aplicação, pela data em que ela foi feita. Na previdência, usa a tabela regressiva.')}`}
      </p>
    </CardPainel>
  )
}

export function SaldoPorPeriodo() {
  const { dados, periodo } = useDados()
  const [agr, setAgr] = useAgrupamento()
  const [expandido, setExpandido] = useState(false)
  const [rentabilidade, setRentabilidade] = useState(true)
  const { colunas, grupos, total } = useMemo(() => {
    const c = carteira(dados)
    const periodos = chavesDoPeriodo(periodo, agr).map((ch) => ({ ch, ini: inicioDaChave(ch, agr) < periodo.inicio ? periodo.inicio : inicioDaChave(ch, agr), fim: fimDaChave(ch, agr, periodo.fim) }))
    const linha = (id: string, rotulo: string, s: Serie, cor?: string): LinhaTabela => {
      const nota = (ini: string, fim: string) => {
        if (!s.primeiro || s.primeiro > fim) return null
        const v = s.rentabilidade(ini, fim)
        return <div className={`dlt ${v > 0.00005 ? 'good' : v < -0.00005 ? 'bad' : 'neu'}`}>{formatarPct(v, 2, true)}</div>
      }
      return { id, nome: rotulo, cor, boa: 'sobe', valores: periodos.map((p) => s.saldo(p.fim)), total: s.saldo(periodo.fim), notas: [...periodos.map((p) => nota(p.ini, p.fim)), nota(periodo.inicio, periodo.fim)] }
    }
    const tem = (s: Serie) => !!s.primeiro && s.primeiro <= periodo.fim && periodos.some((p) => s.saldo(p.fim) > 0.5)
    return {
      colunas: periodos.map((p) => rotuloPeriodo(p.ch, agr)),
      total: linha('total', t('Total Investido'), c.total),
      grupos: porClasse(dados)
        .filter((x) => tem(x.serie))
        .map((x) => ({ ...linha(x.classe, nome(x.classe), x.serie, corDaClasse(x.cor)), filhos: x.ativos.filter((a) => tem(c.ativo(a.id))).map((a) => linha(a.id, a.nome, c.ativo(a.id))) })),
    }
  }, [dados, periodo, agr])
  return (
    <CardPainel
      titulo={t('Saldo por Período')}
      subtitulo={subtituloGrafico(agr, periodo)}
      controles={
        <>
          <Marcador marcado={rentabilidade} onChange={setRentabilidade}>
            {t('Visualizar Rentabilidade')}
          </Marcador>
          <BotaoExpandir expandido={expandido} onChange={setExpandido} rotulo={t('Classes')} />
          <SeletorAgrupamento valor={agr} onChange={setAgr} />
        </>
      }
    >
      <TabelaPeriodos key={String(expandido)} colunas={colunas} grupos={grupos} totalizador={total} rotuloPrimeira={t('Classe · Ativo')} rotuloTotal={t('No Período')} variacao={rentabilidade} expandidoTodos={expandido} alturaMax={560} />
    </CardPainel>
  )
}

/** Soma os saldos por um atributo do ativo. */
function repartir(ps: Posicao[], de: (p: Posicao) => string) {
  const r = new Map<string, number>()
  for (const p of ps) r.set(de(p), (r.get(de(p)) ?? 0) + p.saldo)
  return [...r.entries()].map(([n, valor]) => ({ nome: n, valor }))
}
const faixaDePrazo = ({ prazo: p }: Posicao) =>
  typeof p !== 'number' ? rotuloPrazo(p) : ehImediato(p) ? t('Até 1 dia útil') : p <= 30 ? t('De 2 a 30 dias') : t('Mais de 30 dias')

export function Diversificacao({ ps, hoje }: { ps: Posicao[]; hoje: string }) {
  const roscas = [
    { titulo: t('Por Indexador'), fatias: repartir(ps, (p) => (p.ativo.indexador ? nome(p.ativo.indexador) : t('Não informado'))) },
    { titulo: t('Por Prazo de Resgate'), fatias: repartir(ps, faixaDePrazo) },
    { titulo: t('Por Finalidade'), fatias: repartir(ps, (p) => (p.ativo.finalidade ? nome(p.ativo.finalidade) : t('Sem finalidade'))) },
    { titulo: t('Por Instituição'), fatias: repartir(ps, (p) => p.ativo.instituicao || t('Não informada')) },
  ]
  return (
    <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(430px, 100%), 1fr))' }}>
      {roscas.map((r) => (
        <CardPainel key={r.titulo} titulo={r.titulo} subtitulo={t('Posição em {data}', { data: dataCurta(hoje) })}>
          <Rosca fatias={r.fatias} paleta={PALETA_ROXA} nomeDemais={t('Demais')} />
        </CardPainel>
      ))}
    </div>
  )
}

export function Vencimentos({ ps }: { ps: Posicao[] }) {
  const anos = [...new Set(ps.map((p) => p.ativo.vencimento.slice(0, 4)))].sort((a, b) => (a && b ? a.localeCompare(b) : a ? -1 : 1))
  const itens = anos.map((ano) => {
    const dele = ps.filter((p) => p.ativo.vencimento.slice(0, 4) === ano)
    return { nome: ano || t('Sem Vencimento'), detalhe: dele.map((p) => p.ativo.nome).join(' · '), valor: soma(dele, (p) => p.saldo), cor: ano ? COR.investimento : COR.resgate }
  })
  // quanto do limite do fundo garantidor cada instituição já usa
  const cobertos = ps.filter(temFgc)
  const garantias = repartir(ps, (p) => (p.tipo?.garantia ? nome(p.tipo.garantia) : t('Não informada'))).sort((a, b) => b.valor - a.valor)
  return (
    <div className="flex flex-wrap gap-4">
      <CardPainel titulo={t('Escada de Vencimentos')} subtitulo={t('Quanto Volta para Você em Cada Ano')} className="flex-[1_1_430px]">
        <RankingBarras itens={itens} cor={COR.investimento} />
      </CardPainel>
      <CardPainel titulo={t('Garantias')} subtitulo={t('Quem Devolve o Dinheiro se a Instituição Quebrar')} className="flex-[1_1_430px]">
        <RankingBarras itens={garantias.map((g) => ({ ...g, detalhe: ps.filter((p) => (p.tipo?.garantia ? nome(p.tipo.garantia) : t('Não informada')) === g.nome).map((p) => p.ativo.nome).join(' · ') }))} cor={COR.investimento} />
        {cobertos.length > 0 && (
          <div className="flex flex-col gap-2.5 border-t border-[#eef1f6] pt-3">
            <span className="text-[12px] font-semibold text-[#4b5563]">{t('Uso do Limite do FGC ({limite} por Instituição)', { limite: R(LIMITE_FGC) })}</span>
            {repartir(cobertos, (p) => p.ativo.instituicao || t('Não informada')).map((x) => (
              <div key={x.nome} className="flex flex-col gap-1 text-[12.5px]">
                <span className="flex justify-between gap-3">
                  <span className="truncate">{x.nome}</span>
                  <b className="num shrink-0 font-semibold">{`${R(x.valor)} ${comPct(x.valor, LIMITE_FGC)}`}</b>
                </span>
                <BarraUso fracao={x.valor / LIMITE_FGC} cor={x.valor > LIMITE_FGC ? COR.despesa : COR.investimento} />
              </div>
            ))}
          </div>
        )}
      </CardPainel>
    </div>
  )
}

export function AlocacaoEAlvo({ ps }: { ps: Posicao[] }) {
  const { dados } = useDados()
  const xs = alocacao(dados, ps)
  const temAlvo = xs.some((x) => x.alvo !== null)
  return (
    <CardPainel titulo={t('Alocação Atual e Alvo')} subtitulo={t('Quanto Cada Classe Pesa e Quanto Você Quer que Pese')} className="flex-[1_1_430px]">
      {!temAlvo ? (
        <Vazio>{t('Sem alvo cadastrado. Diga ao Claude quanto você quer em cada classe: “quero 80% em renda fixa e 20% em renda variável”.')}</Vazio>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
          {xs.map((x) => {
            const dif = x.parte - (x.alvo ?? 0)
            return (
              <li key={x.classe} className="flex flex-col gap-1.5 text-[13px]">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{nome(x.classe)}</span>
                  <span className="num text-[#4b5563]">
                    {t('{atual} · Alvo {alvo}', { atual: formatarPct(x.parte), alvo: formatarPct(x.alvo ?? 0) })}{' '}
                    <b className="font-semibold" style={{ color: Math.abs(dif) > 0.05 ? '#be123c' : COR.receitaTexto }}>
                      {t('({n} p.p.)', { n: formatarPct(dif, 1, true).replace(/\s?%/, '') })}
                    </b>
                  </span>
                </span>
                <BarraUso fracao={x.parte} marca={x.alvo ?? 0} cor={corDaClasse(dados.classes.find((c) => c.classe === x.classe)?.cor)} />
              </li>
            )
          })}
        </ul>
      )}
      {temAlvo && <p className="m-0 mt-auto text-[12px] leading-normal text-[#64748b]">{t('A marca escura é o alvo. Para corrigir sem vender e sem pagar imposto, direcione os próximos aportes para a classe que está abaixo dele.')}</p>}
    </CardPainel>
  )
}

function textoDaAtencao(a: Atencao): string {
  switch (a.tipo) {
    case 'reserva_presa':
      return a.vencimento
        ? t('**{ativo}** é da reserva de emergência, mas só volta em {data}. Numa urgência, esse dinheiro não estaria à mão.', { ativo: a.ativo, data: dataCurta(a.vencimento) })
        : t('**{ativo}** é da reserva de emergência, mas demora mais de um dia útil para cair na conta.', { ativo: a.ativo })
    case 'vence_depois':
      return t('**{ativo}** vence em {data}, depois do prazo da meta {meta} ({prazo}).', { ativo: a.ativo, data: dataCurta(a.vencimento), meta: a.meta, prazo: mesCurto(a.prazo) })
    case 'fgc':
      return t('**{instituicao}** guarda {saldo} em títulos cobertos pelo FGC, que devolve até {limite} por pessoa em cada instituição.', { instituicao: a.instituicao, saldo: R(a.saldo), limite: R(LIMITE_FGC) })
    case 'credito':
      return t('**{ativo}** pesa {parte} da carteira e não tem fundo garantidor: se quem emitiu não pagar, o dinheiro se perde.', { ativo: a.ativo, parte: formatarPct(a.parte) })
    case 'fora_do_alvo':
      return t('**{classe}** está em {parte} da carteira, e o seu alvo é {alvo}.', { classe: nome(a.classe), parte: formatarPct(a.parte), alvo: formatarPct(a.alvo) })
    case 'vence_logo':
      return tn(a.dias, '**{ativo}** vence em {data}, amanhã. Decida para onde o dinheiro vai.', '**{ativo}** vence em {data}, daqui a {n} dias. Decida para onde o dinheiro vai.', { ativo: a.ativo, data: dataCurta(a.vencimento) })
    case 'isento':
      return t('**{ativo}** não paga imposto: {pct} do CDI, isento, rende o mesmo que um CDB de {equivale} do CDI (com IR de {ir}).', { ativo: a.ativo, pct: formatarPct(a.pct, 0), equivale: formatarPct(a.equivale), ir: formatarPct(a.ir) })
    case 'sem_liquidez':
      return t('Falta dizer em quanto tempo dá para resgatar: {ativos}. Peça ao Claude para completar o cadastro.', { ativos: a.ativos.join(', ') })
  }
}

export function PontosDeAtencao({ ps, reserva, hoje }: { ps: Posicao[]; reserva: Set<string>; hoje: string }) {
  const { dados } = useDados()
  const xs = useMemo(() => atencoes(dados, ps, reserva, metas(dados, hoje).abertas, hoje), [dados, ps, reserva, hoje])
  return (
    <CardPainel titulo={t('Pontos de Atenção')} subtitulo={xs.length ? tn(xs.length, '{n} Ponto na Carteira de Hoje', '{n} Pontos na Carteira de Hoje') : t('Carteira de Hoje')} className="flex-[1_1_430px]">
      {xs.length === 0 ? (
        <Vazio>{t('Nada fora do lugar: prazos, garantias e reserva estão coerentes com o cadastro.')}</Vazio>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {xs.map((a) => {
            const aviso = a.tipo !== 'isento' && a.tipo !== 'sem_liquidez'
            return (
              <li key={textoDaAtencao(a)} className="flex items-start gap-2.5 text-[13.5px] leading-normal">
                {aviso ? <AlertTriangle size={16} color="#b45309" className="mt-0.5 shrink-0" aria-hidden /> : <Info size={16} color={COR.balanco} className="mt-0.5 shrink-0" aria-hidden />}
                <span>
                  <Rico texto={textoDaAtencao(a)} />
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </CardPainel>
  )
}
