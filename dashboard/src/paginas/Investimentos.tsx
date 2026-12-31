import { useMemo } from 'react'
import { BadgePercent, Droplets, Landmark, Percent, PiggyBank, Scale, Sunrise, TrendingUp } from 'lucide-react'
import { useDados } from '@/dados/contexto'
import { BarraRodape, Cabecalho, CardKpi, Secao, Variacao, Vazio } from '@/componentes/base'
import { FiltroPeriodo } from '@/componentes/FiltroPeriodo'
import { BotaoPedido } from '@/componentes/Pedido'
import { carteira, rentabilidadeReal } from '@/calc/carteira'
import { antes, ehReceita, noPeriodo, soma } from '@/calc/financas'
import type { Independencia } from '@/calc/independencia'
import { custoEssencial } from '@/calc/metas'
import { patrimonio } from '@/calc/patrimonio'
import { ehImediato, posicoes, type Posicao } from '@/calc/posicoes'
import { COR } from '@/lib/cores'
import { mesDe, mesesDoIntervalo } from '@/lib/datas'
import { SIMBOLO, comPct, dataCurta, formatarDecimal, formatarNumero, formatarPct, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { noBrasil, nome, t, tn } from '@/lib/idioma'
import { useIndependencia } from '@/lib/independencia'
import { useReserva } from '@/lib/reserva'
import { AlocacaoEAlvo, Diversificacao, DetalhesDaCarteira, PontosDeAtencao, SaldoPorPeriodo, Vencimentos } from './InvestimentosCarteira'
import { ExplicaIndependencia, ExplicaRentabilidade } from './InvestimentosExplicacoes'
import { AlocacaoPorClasse, AportesResgatesRendimento, ComposicaoDoPatrimonio, EvolucaoDoSaldo, RentabilidadeAcumulada, RentabilidadeMesAMes, SaldoPorClasse } from './InvestimentosGraficos'
import { PainelIndependencia, ProjecaoDoPatrimonio } from './InvestimentosIndependencia'

const R = formatarValorInteiro
const ROXO = COR.investimentoTexto
const ROXO_CLARO = '#f1ebfe'
const comSinal = (v: number) => `${v > 0.5 ? '+' : ''}${R(v)}`

function Cards({ ps, i, hoje }: { ps: Posicao[]; i: Independencia; hoje: string }) {
  const { dados, periodo } = useDados()
  const s = carteira(dados).total
  const pat = patrimonio(dados)
  const { inicio } = periodo
  const vespera = antes(inicio)
  const mes = mesDe(hoje)
  const [inicial, saldo, rendimento] = [s.saldo(vespera), s.saldo(hoje), s.rendimento(inicio, hoje)]
  // só os meses em que já havia dinheiro aplicado entram na média
  const meses = Math.max(1, mesesDoIntervalo(s.primeiro > inicio ? s.primeiro : inicio, hoje).length)
  const [rent, ref] = [s.rentabilidade(inicio, hoje), s.referencia(inicio, hoje)]
  const real = rentabilidadeReal(dados, s, inicio, hoje)
  const [aportes, resgates] = [s.aportes(inicio, hoje), s.resgates(inicio, hoje)]
  const receita = useMemo(() => soma(dados.lancamentos.filter((l) => ehReceita(l) && noPeriodo(l.data, { inicio, fim: hoje }))), [dados, inicio, hoje])
  const custo = custoEssencial(dados, hoje).valor
  const imediato = ps.filter((p) => ehImediato(p.prazo)).reduce((a, p) => a + p.saldo, 0)
  const caixa = pat.caixa(hoje)
  const imposto = ps.reduce((a, p) => a + (p.imposto ?? 0), 0)
  const isento = ps.filter((p) => p.imposto === 0 && p.rendimento > 0.5).reduce((a, p) => a + p.saldo, 0)
  const referencia = dados.referencia.nome
  const [pl, plAntes] = [pat.pl(hoje), pat.pl(vespera)]
  const exato = hoje === dados.ultimaData

  const icone = (I: typeof Scale) => <I size={18} color={ROXO} />
  const base = { fundoIcone: ROXO_CLARO, corValor: ROXO }
  const barra = (fracao: number, texto: string) => <BarraRodape fracao={fracao} cor={COR.investimento} fundo={ROXO_CLARO} texto={texto} />
  const acumulado = t('Acumulado de {inicio} a {fim}', { inicio: dataCurta(inicio), fim: dataCurta(hoje) })
  const posicao = t('Posição em {data}', { data: dataCurta(hoje) })
  const classes = new Set(ps.map((p) => p.ativo.classe)).size
  const instituicoes = new Set(ps.map((p) => p.ativo.instituicao)).size
  return (
    <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(262px, 100%), 1fr))' }}>
      <CardKpi
        {...base}
        titulo={t('Patrimônio Investido')}
        icone={icone(PiggyBank)}
        valor={R(saldo)}
        legenda={posicao}
        linhas={[
          { rotulo: t('Saldo em {data}', { data: dataCurta(vespera) }), valor: R(inicial) },
          { rotulo: t('Variação'), detalhe: t('No período'), valor: <Variacao atual={saldo} anterior={inicial} boa="sobe" /> },
        ]}
        rodape={
          <span className="text-[12px] text-[#4b5563]">
            {[tn(ps.length, '{n} Ativo', '{n} Ativos'), tn(classes, '{n} Classe', '{n} Classes'), tn(instituicoes, '{n} Instituição', '{n} Instituições')].join(' · ')}
          </span>
        }
      />
      <CardKpi
        {...base}
        titulo={t('Rendimento')}
        icone={icone(TrendingUp)}
        valor={R(rendimento)}
        legenda={acumulado}
        linhas={[
          { rotulo: t('Mês Atual'), detalhe: mesCurto(mes), valor: R(s.rendimento(`${mes}-01` > inicio ? `${mes}-01` : inicio, hoje)) },
          { rotulo: t('Média por Mês'), valor: R(rendimento / meses) },
        ]}
        rodape={custo ? barra(rendimento / meses / custo, `${t('Do custo essencial do mês')} ${comPct(rendimento / meses, custo)}`) : undefined}
      />
      <CardKpi
        {...base}
        titulo={t('Rentabilidade')}
        icone={icone(Percent)}
        valor={formatarPct(rent, 2)}
        legenda={acumulado}
        linhas={[
          ...(referencia
            ? [
                { rotulo: t('{nome} no Período', { nome: referencia }), valor: formatarPct(ref, 2) },
                { rotulo: t('(%) do {nome}', { nome: referencia }), detalhe: t('{n} p.p. de diferença', { n: `${rent > ref ? '+' : ''}${formatarNumero((rent - ref) * 100)}` }), valor: ref > 0.00005 ? formatarPct(rent / ref) : '–' },
              ]
            : []),
          ...(real ? [{ rotulo: t('Acima da Inflação'), detalhe: t('{nome} até {data}', { nome: dados.inflacao.nome, data: mesCurto(real.ate) }), valor: formatarPct(real.valor, 2, true) }] : []),
        ]}
      />
      <CardKpi
        {...base}
        titulo={t('Aportes Líquidos')}
        icone={icone(Landmark)}
        valor={R(aportes - resgates)}
        legenda={acumulado}
        linhas={[
          { rotulo: t('Aportes'), detalhe: t('{valor} por mês', { valor: R(aportes / meses) }), valor: R(aportes) },
          { rotulo: t('Resgates'), valor: R(resgates) },
        ]}
        rodape={receita ? barra((aportes - resgates) / receita, `${t('Da receita, investida')} ${comPct(aportes - resgates, receita)}`) : undefined}
      />
      <CardKpi
        titulo={t('Patrimônio Líquido')}
        icone={<Scale size={18} color="#fff" />}
        fundoIcone="#374151"
        corValor={pl < 0 ? '#fb7185' : '#fff'}
        escuro
        valor={R(pl)}
        legenda={posicao}
        linhas={
          exato
            ? [
                { rotulo: t('Investimentos'), valor: comSinal(pat.composicao.investido) },
                { rotulo: t('Caixa'), valor: comSinal(pat.composicao.caixa) },
                { rotulo: t('Dívidas'), valor: comSinal(-pat.composicao.dividas) },
                { rotulo: t('Faturas e Parcelas'), valor: comSinal(-pat.composicao.cartoes) },
              ]
            : [{ rotulo: t('Variação'), detalhe: t('No período'), valor: <Variacao atual={pl} anterior={plAntes} boa="sobe" escuro /> }]
        }
      />
      <CardKpi
        {...base}
        titulo={t('Liquidez Imediata')}
        icone={icone(Droplets)}
        valor={R(imediato)}
        legenda={t('Volta para a conta em até 1 dia útil')}
        linhas={[
          { rotulo: t('Dinheiro em Conta'), valor: R(caixa) },
          ...(custo ? [{ rotulo: t('Custo Essencial Coberto'), detalhe: t('Com o dinheiro em conta'), valor: tn(2, '{n} mês', '{n} meses', { n: formatarDecimal(Math.max(0, imediato + caixa) / custo) }) }] : []),
        ]}
        rodape={saldo ? barra(imediato / saldo, `${t('Da carteira')} ${comPct(imediato, saldo)}`) : undefined}
      />
      {noBrasil() && (
        <CardKpi
          {...base}
          titulo={t('Imposto Estimado')}
          icone={icone(BadgePercent)}
          valor={R(imposto)}
          legenda={t('Se tudo fosse resgatado em {data}', { data: dataCurta(hoje) })}
          linhas={[
            { rotulo: t('Saldo Líquido'), valor: R(saldo - imposto) },
            ...(isento ? [{ rotulo: t('Saldo Isento'), valor: `${R(isento)} ${comPct(isento, saldo)}` }] : []),
          ]}
          rodape={<span className="text-[12px] text-[#4b5563]">{t('IR e IOF, pela data de cada aplicação')}</span>}
        />
      )}
      <CardKpi
        {...base}
        titulo={t('Independência Financeira')}
        icone={icone(Sunrise)}
        valor={i.meta ? formatarPct(i.atingido) : '—'}
        legenda={i.meta ? t('Da meta de {valor}', { valor: R(i.meta) }) : t('Sem custo de vida para calcular a meta')}
        linhas={
          i.meta
            ? [
                { rotulo: t('Renda Passiva Hoje'), detalhe: t('Retirando 4% ao ano'), valor: t('{valor}/mês', { valor: R(i.rendaHoje) }) },
                { rotulo: t('Chegada'), detalhe: t('No cenário base'), valor: i.cenarios[1].chegaEm ? mesCurto(i.cenarios[1].chegaEm) : t('Não chega') },
              ]
            : []
        }
        rodape={i.meta ? barra(i.atingido, `${t('Atingido')} ${comPct(i.investido, i.meta)}`) : undefined}
      />
    </div>
  )
}

export default function Investimentos() {
  const { dados, periodo } = useDados()
  const hoje = periodo.fim < dados.ultimaData ? periodo.fim : dados.ultimaData
  const ps = useMemo(() => posicoes(dados, hoje), [dados, hoje])
  const { i, cfg, setCfg } = useIndependencia(dados, hoje)
  const { r } = useReserva(dados, hoje)
  const reserva = useMemo(() => new Set(r.ativos.map((a) => a.id)), [r])
  const pat = patrimonio(dados)
  const ativos = useMemo(() => (dia: string) => pat.investimentos.saldo(dia) + pat.caixa(dia), [pat])
  const { primeiro } = carteira(dados).total
  const temHistorico = !!primeiro && primeiro <= hoje
  return (
    <>
      <Cabecalho titulo={t('Investimentos e Patrimônio')} subtitulo={t('Composição, rentabilidade, risco e projeção da carteira de investimentos e do patrimônio líquido.')}>
        <BotaoPedido
          rotulo={t('Novo Investimento')}
          titulo={t('Cadastrar Investimento')}
          pedido={t('EconoWise, cadastrar este investimento:')}
          campos={[
            { chave: 'nome', rotulo: t('Nome do Investimento') },
            { chave: 'tipo', rotulo: t('Tipo'), opcoes: dados.tipos.map((x) => nome(x.tipo)) },
            { chave: 'onde', rotulo: t('Instituição') },
            { chave: 'data', rotulo: t('Data da Aplicação'), tipo: 'date' },
            { chave: 'valor', rotulo: t('Valor Aplicado ({simbolo})', { simbolo: SIMBOLO }) },
            { chave: 'taxa', rotulo: t('Taxa do Contrato'), dica: noBrasil() ? t('Ex.: 110% do CDI, IPCA + 6% ou 12,5% ao ano.') : undefined },
            { chave: 'vencimento', rotulo: t('Vencimento'), tipo: 'date', opcional: true },
            { chave: 'liquidez', rotulo: t('Quando Dá para Resgatar'), opcoes: [t('No mesmo dia'), t('No dia útil seguinte'), t('Só no vencimento'), t('Outro prazo')] },
            { chave: 'para', rotulo: t('Para que É'), opcoes: [t('Reserva de emergência'), t('Uma meta'), t('Longo prazo'), t('Aposentadoria')] },
          ]}
        />
        <FiltroPeriodo />
      </Cabecalho>
      <ExplicaRentabilidade referencia={dados.referencia.nome} inflacao={dados.inflacao.nome} />
      <Cards ps={ps} i={i} hoje={hoje} />

      {temHistorico ? (
        <>
          <Secao titulo={t('Evolução da Carteira')} />
          <div className="flex flex-wrap gap-4">
            <SaldoPorClasse />
            <AlocacaoPorClasse ps={ps} hoje={hoje} />
          </div>
          <div className="flex flex-wrap gap-4">
            <AportesResgatesRendimento />
            <EvolucaoDoSaldo hoje={hoje} />
          </div>

          <Secao titulo={t('Rentabilidade')} />
          <RentabilidadeAcumulada />
          <RentabilidadeMesAMes hoje={hoje} />

          <Secao titulo={t('Carteira')} />
          {ps.length > 0 && <DetalhesDaCarteira ps={ps} hoje={hoje} />}
          <SaldoPorPeriodo />

          {ps.length > 0 && (
            <>
              <Secao titulo={t('Diversificação e Risco')} />
              <Diversificacao ps={ps} hoje={hoje} />
              <Vencimentos ps={ps} />
              <div className="flex flex-wrap gap-4">
                <AlocacaoEAlvo ps={ps} />
                <PontosDeAtencao ps={ps} reserva={reserva} hoje={hoje} />
              </div>
            </>
          )}
        </>
      ) : (
        <Vazio>{t('Nenhum investimento cadastrado até esta data. Clique em Novo Investimento, ou peça ao Claude: “cadastrar um investimento”.')}</Vazio>
      )}

      <Secao titulo={t('Patrimônio Líquido')} />
      <ComposicaoDoPatrimonio ativos={ativos} pl={pat.pl} />

      <Secao titulo={t('Projeção e Independência Financeira')} />
      <div className="flex flex-wrap gap-4">
        {i.meta > 0 && <ProjecaoDoPatrimonio i={i} hoje={hoje} />}
        <PainelIndependencia i={i} cfg={cfg} setCfg={setCfg} hoje={hoje} />
      </div>
      <ExplicaIndependencia inflacao={dados.inflacao.nome} />
    </>
  )
}
