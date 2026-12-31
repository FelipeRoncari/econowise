import { Explicacao } from '@/componentes/base'
import { Contas, Fontes, Paragrafo, Subtitulo, TabelaExemplo, Topicos } from '@/componentes/Texto'
import { irRegressivo } from '@/calc/credito'
import { RETIRADA, aportePara, mesesAte, saldoFuturo } from '@/calc/independencia'
import { formatarDecimal, formatarNumero, formatarPct, formatarValor, formatarValorInteiro } from '@/lib/formato'
import { noBrasil, t } from '@/lib/idioma'

const R = formatarValorInteiro
const V = formatarValor
const P = formatarPct

// exemplo fictício, sempre o mesmo: 1% em cada mês, com um aporte no meio
const INICIO = 10_000
const APORTE = 5_000
const TAXA = 0.01
const GANHO_1 = INICIO * TAXA
const BASE_2 = INICIO + GANHO_1 + APORTE
const GANHO_2 = BASE_2 * TAXA
const FINAL = BASE_2 + GANHO_2
const CERTO = (1 + TAXA) ** 2 - 1
const INDICE = 0.021
const INFLACAO = 0.008

export function ExplicaRentabilidade({ referencia, inflacao }: { referencia: string; inflacao: string }) {
  const br = noBrasil()
  const ref = referencia || t('Referência')
  const inf = inflacao || t('Inflação')
  const real = (1 + CERTO) / (1 + INFLACAO) - 1
  const ir = irRegressivo(60)
  const ganho = GANHO_1 + GANHO_2
  return (
    <Explicacao titulo={t('Entenda o Cálculo da Rentabilidade')}>
      <Paragrafo texto={t('Como a rentabilidade de uma carteira é calculada do jeito certo e como comparar o resultado. Os valores são um **exemplo fictício**, sempre o mesmo, só para ilustrar as contas.')} />

      <Subtitulo>{t('1. O que É Rentabilidade')}</Subtitulo>
      <Paragrafo texto={t('É o quanto o seu dinheiro rendeu, em porcentagem, sobre o valor que estava aplicado. **Dinheiro que você coloca (aporte) ou tira (resgate) não é ganho nem perda:** ele muda o saldo, mas não muda a rentabilidade.')} />

      <Subtitulo>{t('2. Por que Não Basta Comparar o Saldo Inicial com o Final')}</Subtitulo>
      <Topicos
        itens={[
          t('Você começa com {valor} aplicados.', { valor: R(INICIO) }),
          t('No mês 1, a carteira rende {taxa}: ganho de {ganho}, e o saldo vai para {saldo}.', { taxa: P(TAXA, 0), ganho: R(GANHO_1), saldo: R(INICIO + GANHO_1) }),
          t('No começo do mês 2, você aporta {aporte}. O saldo passa a {saldo}.', { aporte: R(APORTE), saldo: R(BASE_2) }),
          t('No mês 2, a carteira rende {taxa} de novo: ganho de {ganho}, e o saldo termina em {saldo}.', { taxa: P(TAXA, 0), ganho: R(GANHO_2), saldo: R(FINAL) }),
        ]}
      />
      <Contas linhas={[`(${R(FINAL)} − ${R(INICIO)}) ÷ ${R(INICIO)} = ${P((FINAL - INICIO) / INICIO)}`]} />
      <Paragrafo texto={t('Esse número está **errado**. Dos {diferenca} de diferença, {aporte} foram dinheiro que você mesmo colocou. O que rendeu foram {ganho}.', { diferenca: R(FINAL - INICIO), aporte: R(APORTE), ganho: R(ganho) })} />

      <Subtitulo>{t('3. Como Calcular do Jeito Certo')}</Subtitulo>
      <Paragrafo texto={t('É o mesmo caminho dos fundos de investimento: calcular a taxa de cada período separadamente e depois juntar os períodos.')} />
      <Contas
        linhas={[
          t('Base aplicada = saldo inicial + aportes − resgates'),
          t('Taxa do período = rendimento ÷ base aplicada'),
          t('Rentabilidade acumulada = (1 + taxa do período 1) × (1 + taxa do período 2) × … − 1'),
        ]}
      />
      <TabelaExemplo
        titulos={[t('Mês'), t('Base Aplicada'), t('Rendimento'), t('Taxa do Mês'), t('Acumulado')]}
        linhas={[
          ['1', R(INICIO), R(GANHO_1), P(TAXA, 2), P(TAXA, 2)],
          ['2', `${R(INICIO + GANHO_1)} + ${R(APORTE)} = ${R(BASE_2)}`, R(GANHO_2), P(TAXA, 2), P(CERTO, 2)],
        ]}
      />
      <Paragrafo texto={t('A rentabilidade correta é **{certa}**, e não {errada}.', { certa: P(CERTO, 2), errada: P((FINAL - INICIO) / INICIO) })} />

      <Subtitulo>{t('4. Por que Multiplicar e Não Somar')}</Subtitulo>
      <Paragrafo
        texto={t('O que rende em um mês passa a fazer parte do saldo e também rende nos meses seguintes: são os **juros sobre juros**. Em poucos meses a diferença é pequena, mas ela cresce com o tempo. Com {taxa} ao mês durante 10 anos, somar daria {soma}; o correto, multiplicando, é cerca de {certo}.', {
          taxa: P(TAXA, 0), soma: P(TAXA * 120, 0), certo: P((1 + TAXA) ** 120 - 1, 0),
        })}
      />

      <Subtitulo>{t('5. Comparando com uma Referência ({nome})', { nome: ref })}</Subtitulo>
      <Paragrafo
        texto={
          br
            ? t('O CDI é a principal referência da renda fixa no Brasil: mostra quanto renderia, no mesmo período, uma aplicação conservadora atrelada à taxa de juros.')
            : t('A taxa de referência mostra quanto renderia, no mesmo período, uma aplicação conservadora na sua moeda.')
        }
      />
      <Contas
        linhas={[
          t('(%) da referência = {carteira} ÷ {referencia} = {resultado}', { carteira: P(CERTO, 2), referencia: P(INDICE, 2), resultado: P(CERTO / INDICE) }),
          t('Diferença = {carteira} − {referencia} = {resultado} p.p.', { carteira: P(CERTO, 2), referencia: P(INDICE, 2), resultado: formatarNumero((CERTO - INDICE) * 100) }),
        ]}
      />
      <Paragrafo texto={t('**Acima de 100%**, a carteira rendeu mais que a referência; **abaixo de 100%**, rendeu menos. Compare sempre as mesmas datas: aqui, a referência só conta os dias em que você tinha dinheiro aplicado.')} />

      <Subtitulo>{t('6. Rentabilidade Real: Descontando a Inflação ({nome})', { nome: inf })}</Subtitulo>
      <Paragrafo texto={t('Mostra se o seu **poder de compra** aumentou. A inflação também se desconta por divisão:')} />
      <Contas
        linhas={[
          t('Rentabilidade real = (1 + rentabilidade) ÷ (1 + inflação) − 1'),
          `(1 + ${P(CERTO, 2)}) ÷ (1 + ${P(INFLACAO, 2)}) − 1 = ${P(real, 2)}`,
        ]}
      />
      <Paragrafo texto={t('Subtrair direto daria {subtracao}: parece mais simples, mas exagera o ganho, e o erro aumenta com as taxas.', { subtracao: P(CERTO - INFLACAO, 2) })} />

      <Subtitulo>{t('7. Antes e Depois dos Impostos')}</Subtitulo>
      {br ? (
        <>
          <Paragrafo texto={t('A rentabilidade do painel é **bruta**, antes dos impostos. Na renda fixa, o Imposto de Renda é cobrado só sobre o rendimento, no resgate, e a alíquota cai com o tempo:')} />
          <TabelaExemplo
            titulos={[t('Tempo Aplicado'), t('Alíquota de IR')]}
            linhas={[
              [t('Até 180 dias'), P(irRegressivo(180))],
              [t('De 181 a 360 dias'), P(irRegressivo(360))],
              [t('De 361 a 720 dias'), P(irRegressivo(720))],
              [t('Acima de 720 dias'), P(irRegressivo(721))],
            ]}
          />
          <Topicos
            itens={[
              t('**LCI, LCA, LIG, CRI e CRA** emitidos até 31/12/2026 são isentos para pessoa física. Os emitidos a partir de 01/01/2027 pagam 5% sobre o rendimento. A poupança e as debêntures incentivadas seguem isentas.'),
              t('Resgate com menos de 30 dias também paga **IOF** sobre o rendimento, que diminui a cada dia e zera no 30º.'),
            ]}
          />
          <Contas
            linhas={[
              t('Rendimento líquido, resgatando antes de 180 dias: {ganho} × (1 − {ir}) = {liquido}', { ganho: R(ganho), ir: P(ir), liquido: V(ganho * (1 - ir)) }),
              t('Rentabilidade líquida: {bruta} × (1 − {ir}) = {liquida}', { bruta: P(CERTO, 2), ir: P(ir), liquida: P(CERTO * (1 - ir), 2) }),
            ]}
          />
        </>
      ) : (
        <Paragrafo texto={t('A rentabilidade do painel é **bruta**, antes dos impostos. As regras mudam de país para país e com o tipo de conta em que o dinheiro está: confira as suas antes de resgatar.')} />
      )}

      <Subtitulo>{t('8. Como Este Painel Calcula')}</Subtitulo>
      <Paragrafo texto={t('A taxa é calculada **dia a dia**, sobre o saldo já com o aporte ou o resgate do dia, e os dias são multiplicados. A referência e a inflação usam as mesmas datas. O rendimento de cada título vem da taxa do contrato e dos índices oficiais guardados no seu computador: por isso pode diferir alguns centavos do extrato do banco.')} />
      <Fontes
        texto={
          br
            ? t('Fontes: Resolução CVM nº 175/2022 (fundos apuram a rentabilidade período a período); GIPS, do CFA Institute (padrão internacional de medição de desempenho); B3, Taxa DI; IBGE, IPCA; Lei nº 11.033/2004 (IR da renda fixa); Lei nº 15.588/2026 (LCI, LCA, LIG, CRI e CRA); Decreto nº 6.306/2007 (IOF).')
            : t('Fonte: GIPS, do CFA Institute, padrão internacional de medição de desempenho de carteiras.')
        }
      />
    </Explicacao>
  )
}

const CUSTO = 4_000
const TEM = 150_000
const POR_MES = 3_000
const REAL = 0.045

export function ExplicaIndependencia({ inflacao }: { inflacao: string }) {
  const meta = (CUSTO * 12) / RETIRADA
  const n = mesesAte(meta, TEM, POR_MES, REAL)!
  const mensal = (1 + REAL) ** (1 / 12) - 1
  return (
    <Explicacao titulo={t('Entenda o Cálculo da Independência Financeira')}>
      <Paragrafo texto={t('Como a meta e a data de chegada são calculadas. Os valores são um **exemplo fictício**, sempre o mesmo, só para ilustrar as contas.')} />

      <Subtitulo>{t('1. O que É Independência Financeira')}</Subtitulo>
      <Paragrafo texto={t('É o ponto em que a **renda dos seus investimentos paga o seu custo de vida**, sem depender do salário. A partir daí, trabalhar vira escolha.')} />

      <Subtitulo>{t('2. Quanto Preciso Juntar: A Regra dos 4%')}</Subtitulo>
      <Paragrafo texto={t('Estudos com dados históricos mostraram que retirar **4% do patrimônio no primeiro ano**, corrigindo o valor pela inflação nos seguintes, tende a fazer o dinheiro durar 30 anos ou mais. A meta é o patrimônio que gera, em 4%, o custo de um ano:')} />
      <Contas
        linhas={[
          t('Meta = custo do ano ÷ 4% = custo do ano × 25'),
          t('Custo do ano: {mes} × 12 = {ano}', { mes: R(CUSTO), ano: R(CUSTO * 12) }),
          t('Meta: {ano} × 25 = {meta}', { ano: R(CUSTO * 12), meta: R(meta) }),
        ]}
      />

      <Subtitulo>{t('3. Quanto Já Tenho')}</Subtitulo>
      <Contas
        linhas={[
          t('Atingido: {tem} ÷ {meta} = {pct}', { tem: R(TEM), meta: R(meta), pct: P(TEM / meta) }),
          t('Renda passiva hoje: {tem} × 4% ÷ 12 = {renda} por mês', { tem: R(TEM), renda: R((TEM * RETIRADA) / 12) }),
        ]}
      />

      <Subtitulo>{t('4. Quando Vou Chegar')}</Subtitulo>
      <Paragrafo texto={t('A projeção é feita mês a mês: o saldo rende e recebe o aporte. Com {aporte} por mês e {taxa} ao ano acima da inflação:', { aporte: R(POR_MES), taxa: P(REAL) })} />
      <Contas
        linhas={[
          t('Taxa do mês: (1 + {ano})^(1/12) − 1 = {mes}', { ano: P(REAL), mes: t('{n}%', { n: (mensal * 100).toFixed(3).replace('.', formatarNumero(1.5).slice(1, 2)) }) }),
          t('1º mês: {tem} × (1 + taxa do mês) + {aporte} = {saldo}', { tem: R(TEM), aporte: R(POR_MES), saldo: R(saldoFuturo(TEM, POR_MES, REAL, 1)) }),
          t('A meta chega em {n} meses: {anos} anos e {meses} meses', { n, anos: Math.floor(n / 12), meses: n % 12 }),
        ]}
      />
      <Paragrafo texto={t('São três cenários porque ninguém sabe a rentabilidade futura. A data de chegada é o primeiro mês em que o saldo passa da meta.')} />

      <Subtitulo>{t('5. Quanto Aportar para Chegar em um Prazo')}</Subtitulo>
      <Contas
        linhas={[
          t('Aporte = (meta − patrimônio × (1 + i)ⁿ) × i ÷ ((1 + i)ⁿ − 1), em que i é a taxa do mês e n, o número de meses'),
          t('Para chegar em 20 anos: {valor} por mês', { valor: R(aportePara(meta, TEM, REAL, 240)) }),
        ]}
      />

      <Subtitulo>{t('6. Por que Tudo em Valores de Hoje')}</Subtitulo>
      <Paragrafo texto={t('A meta e os aportes estão em dinheiro de hoje, e a rentabilidade é a **real**, acima da inflação. Assim, {meta} no futuro compram o mesmo que {meta} hoje, e a meta não precisa ser corrigida todo ano.', { meta: R(meta) })} />

      <Subtitulo>{t('7. Cuidados')}</Subtitulo>
      <Topicos
        itens={[
          t('A regra dos 4% vem de estudos com dados dos Estados Unidos. Para ter mais margem, muita gente usa 3,5%: uma meta de cerca de {n} vezes o custo do ano.', { n: formatarDecimal(1 / 0.035) }),
          t('A rentabilidade da projeção é antes dos impostos, que reduzem a renda disponível.'),
          t('Se o custo de vida mudar, a meta muda junto: revise sempre que as suas despesas mudarem.'),
        ]}
      />
      <Fontes
        texto={
          t('Fontes: Bengen, W. (1994), “Determining Withdrawal Rates Using Historical Data”, Journal of Financial Planning; Cooley, Hubbard e Walz (1998), “Retirement Savings: Choosing a Withdrawal Rate That Is Sustainable”, AAII Journal.') +
          (inflacao ? ` ${t('Índice de inflação: {nome}.', { nome: inflacao })}` : '')
        }
      />
    </Explicacao>
  )
}
