import { Explicacao } from '@/componentes/base'
import { Fontes, Paragrafo, Subtitulo, TabelaExemplo, Topicos } from '@/componentes/Texto'
import { aoAno, aoMes, parcelaPrice, taxaDaParcela, valorPresente } from '@/calc/credito'
import { formatarPct, formatarValor, formatarValorInteiro } from '@/lib/formato'
import { noBrasil, t } from '@/lib/idioma'

const R = formatarValorInteiro
const V = formatarValor
const VALOR = 10000

export function ExplicaParcela() {
  const parcela = parcelaPrice(VALOR, 0.02, 10)
  const mes = (k: number) => {
    const juros = valorPresente(parcela, 0.02, 11 - k) * 0.02
    return { juros, amortizacao: parcela - juros, saldo: valorPresente(parcela, 0.02, 10 - k) }
  }
  return (
    <Explicacao titulo={t('Entenda Sua Parcela: Juros e Amortização')}>
      <Paragrafo texto={t('Cada parcela tem duas partes com funções diferentes. Pense no empréstimo como um aluguel de dinheiro: uma parte da parcela paga o aluguel, e a outra devolve o que você pegou.')} />
      <Subtitulo>{t('Juros: O Preço do Empréstimo')}</Subtitulo>
      <Paragrafo texto={t('É o que o banco cobra por emprestar o dinheiro, calculado todo mês como uma porcentagem do **saldo que você ainda deve**. Essa parte vai para o banco e **não diminui a sua dívida**.')} />
      <Subtitulo>{t('Amortização: A Dívida Diminuindo')}</Subtitulo>
      <Paragrafo texto={t('É o que sobra da parcela depois de pagar os juros. Essa parte **abate o saldo devedor**, ou seja, reduz de verdade o quanto você ainda deve.')} />
      <Subtitulo>{t('Exemplo com Valores Fictícios')}</Subtitulo>
      <Paragrafo texto={t('Empréstimo de **{valor}**, com juros de **2% ao mês**, pago em **10 parcelas iguais** de {parcela}.', { valor: R(VALOR), parcela: V(parcela) })} />
      <TabelaExemplo
        titulos={[t('Mês'), t('Parcela'), t('Juros'), t('Amortização'), t('Saldo que Ainda Falta')]}
        linhas={[
          ...[1, 2, 5, 10].map((k) => [String(k), V(parcela), V(mes(k).juros), V(mes(k).amortizacao), V(mes(k).saldo)]),
          [t('Total'), V(parcela * 10), V(parcela * 10 - VALOR), V(VALOR), ''],
        ]}
        total
      />
      <Paragrafo
        texto={t('No mês 1, os juros são 2% de {valor}: {juros}. O resto da parcela, {amortizacao}, abate a dívida. No mês 2, os juros já são calculados sobre um saldo menor: eles caem, e a amortização sobe. A parcela é sempre a mesma, mas a cada mês uma fatia maior dela vai para a dívida.', {
          valor: R(VALOR),
          juros: V(mes(1).juros),
          amortizacao: V(mes(1).amortizacao),
        })}
      />
      <Subtitulo>{t('Por que Isso Importa')}</Subtitulo>
      <Topicos
        itens={[
          t('**No começo, os juros pesam mais.** O saldo ainda é alto, então boa parte das primeiras parcelas vai para os juros. Isso não significa que a taxa seja maior no início.'),
          t('**Antecipar parcelas economiza juros.** Ao pagar antes, você abate o saldo e deixa de pagar os juros que ele geraria nos meses seguintes.'),
          noBrasil() && t('**Existe outro modelo, o SAC.** Nele a amortização é fixa, e a parcela começa mais alta e vai caindo. É comum em financiamento de imóvel e, no total, gera menos juros que a Tabela Price.'),
        ]}
      />
      {noBrasil() && (
        <Fontes texto={t('Fontes: Banco Central do Brasil, Glossário Simplificado de Termos Financeiros; Serasa, “Tabela Price ou SAC: entenda as diferenças”; Código de Defesa do Consumidor (Lei nº 8.078/1990), art. 52.')} />
      )}
    </Explicacao>
  )
}

export function ExplicaCet() {
  const parcela = parcelaPrice(VALOR, 0.02, 12)
  const custos = 500
  return (
    <Explicacao titulo={t('Entenda o CET: O Custo Real da Sua Dívida')}>
      <Paragrafo texto={t('A taxa de juros não é tudo o que você paga num empréstimo. O **CET (Custo Efetivo Total)** junta, numa única taxa anual, todos os custos do contrato. É o número que mostra quanto a dívida custa de verdade.')} />
      {noBrasil() && <Paragrafo texto={t('O Banco Central obriga o banco a informar o CET antes da contratação.')} />}
      <Subtitulo>{t('O que Entra no CET')}</Subtitulo>
      <Topicos
        itens={[
          t('**Juros** do contrato.'),
          noBrasil() && t('**IOF**, o imposto sobre operações de crédito.'),
          t('**Tarifas**, como cadastro, avaliação do bem e registro do contrato.'),
          t('**Seguros** exigidos no contrato, como o prestamista ou o do bem financiado.'),
          t('**Outras despesas** cobradas de você, mesmo que sejam de terceiros.'),
        ]}
      />
      <Subtitulo>{t('Juros × CET')}</Subtitulo>
      <Paragrafo texto={t('A taxa de juros mostra só o preço do dinheiro. O CET mostra o preço do contrato inteiro. Dois bancos com os mesmos juros podem ter CETs bem diferentes, por causa de tarifas e seguros. Para comparar propostas, **compare sempre pelo CET**, e não pela taxa de juros nem pelo valor da parcela.')} />
      <Subtitulo>{t('Exemplo com Valores Fictícios')}</Subtitulo>
      <TabelaExemplo
        titulos={['', t('Banco A'), t('Banco B')]}
        linhas={[
          [t('Valor Contratado'), R(VALOR), R(VALOR)],
          [t('Juros (% ao Mês)'), formatarPct(0.02, 2), formatarPct(0.02, 2)],
          [t('Parcelas'), `12 × ${V(parcela)}`, `12 × ${V(parcela)}`],
          [t('Tarifas, Impostos e Seguro'), R(0), R(custos)],
          [t('Valor que Cai na Conta'), R(VALOR), R(VALOR - custos)],
          [t('CET (% ao Ano)'), formatarPct(aoAno(0.02)), formatarPct(aoAno(taxaDaParcela(VALOR - custos, parcela, 12)))],
        ]}
      />
      <Paragrafo texto={t('A parcela é igual nos dois, mas no Banco B você recebe menos dinheiro para pagar o mesmo valor. A taxa de juros sozinha não mostraria essa diferença.')} />
      <Subtitulo>{t('De Onde Vem o CET Desta Página')}</Subtitulo>
      <Topicos
        itens={[
          t('Se você informou o CET do contrato ao cadastrar a dívida, é ele que aparece. Ele já inclui tarifas, impostos e seguros: não é preciso lançar cada um.'),
          t('Sem ele, o programa estima pelo valor contratado, pela parcela e pelo número de parcelas. Essa conta não enxerga os custos cobrados à parte, então o CET do contrato pode ser maior.'),
          t('Para informar, procure o CET no contrato ou no aplicativo do banco e peça ao Claude: “atualizar o CET da dívida”.'),
        ]}
      />
      {noBrasil() && (
        <Fontes texto={t('Fontes: Banco Central do Brasil, Resolução CMN nº 4.881/2020 (cálculo e informação do CET); Serasa, “O que é Custo Efetivo Total (CET) e como calcular”.')} />
      )}
    </Explicacao>
  )
}

export function ExplicaCusto() {
  const [valor, longa] = [2000, parcelaPrice(2000, 0.015, 24)]
  const curta = valor * 1.08 ** 2 - valor
  return (
    <Explicacao titulo={t('Entenda o Custo sobre o Contratado: Quanto Cada Dívida Custou')}>
      <Paragrafo
        texto={t('O **Custo sobre o Contratado** mostra quanto você pagou de juros e encargos, no total, para cada {cem} que pegou emprestado. Ele responde à pergunta “quanto essa dívida me custou, no fim das contas?”.', { cem: R(100) })}
      />
      <Subtitulo>{t('Como É Calculado')}</Subtitulo>
      <Paragrafo texto={t('**Custo = Juros Pagos ÷ Valor Contratado**, onde Juros Pagos = Total Pago − Valor Contratado.')} />
      <Paragrafo
        texto={t('Exemplo fictício: você pegou {valor} e pagou {total} no total. Os juros foram {juros}, e o custo é **{pct}**: para cada {cem} emprestados, você pagou {parte} de juros e encargos.', {
          valor: R(5000),
          total: R(5900),
          juros: R(900),
          pct: formatarPct(0.18),
          cem: R(100),
          parte: R(18),
        })}
      />
      <Subtitulo>{t('Cuidado: Ele Não Substitui o CET')}</Subtitulo>
      <Paragrafo texto={t('O Custo sobre o Contratado é o custo do contrato inteiro, sem considerar o tempo, e não é um indicador oficial. O CET é uma taxa anual, então compara dívidas de prazos diferentes. Veja duas dívidas fictícias do mesmo valor:')} />
      <TabelaExemplo
        titulos={['', t('Dívida A · 2 Meses'), t('Dívida B · 24 Parcelas')]}
        linhas={[
          [t('Valor Contratado'), R(valor), R(valor)],
          [t('Juros (% ao Mês)'), formatarPct(0.08, 2), formatarPct(0.015, 2)],
          [t('Juros Pagos'), V(curta), V(longa * 24 - valor)],
          [t('Custo sobre o Contratado'), formatarPct(curta / valor), formatarPct((longa * 24 - valor) / valor)],
          [t('CET (% ao Ano)'), formatarPct(aoAno(0.08)), formatarPct(aoAno(0.015))],
        ]}
      />
      <Paragrafo texto={t('Pelo Custo sobre o Contratado, a Dívida A parece mais barata. Mas ela durou só 2 meses: pela taxa ao ano, é muito mais cara. Use o Custo sobre o Contratado para saber **quanto pagou** e o CET para saber **qual crédito é mais caro**.')} />
    </Explicacao>
  )
}

export function ExplicaAntecipar({ referencia }: { referencia: { nome: string; ano: number } | null }) {
  const brasil = noBrasil()
  return (
    <Explicacao titulo={t('Antes de Antecipar: Seus Direitos e a Melhor Forma de Quitar')}>
      <Paragrafo texto={t('Antecipar parcelas é uma das formas mais seguras de economizar, porque cada valor antecipado deixa de pagar os juros do contrato. Antes, vale conhecer seus direitos e escolher a forma certa.')} />
      <Subtitulo>{t('Seus Direitos')}</Subtitulo>
      {brasil ? (
        <Topicos
          itens={[
            t('**Desconto dos juros:** ao quitar ou antecipar, no todo ou em parte, você tem direito à redução proporcional dos juros e demais acréscimos (Código de Defesa do Consumidor, art. 52, § 2º).'),
            t('**Sem tarifa:** o banco não pode cobrar tarifa por liquidação antecipada de pessoa física em contratos assinados desde 10/12/2007 (Resolução CMN nº 3.516/2007).'),
            t('**Portabilidade:** você pode levar a dívida para outro banco que cobre juros menores, sem custo de transferência (Resolução CMN nº 5.057/2022).'),
          ]}
        />
      ) : (
        <Paragrafo texto={t('As regras mudam de país para país. Confira no contrato se há tarifa para antecipar e como o desconto dos juros é calculado.')} />
      )}
      <Subtitulo>{t('Como Antecipar na Prática')}</Subtitulo>
      <Topicos
        itens={[
          t('Peça ao banco, pelo aplicativo ou pela central, o **valor para antecipação** ou o **saldo para quitação**. Ele já vem com o desconto dos juros futuros.'),
          t('Escolha entre **reduzir o prazo** e **reduzir a parcela**. Reduzir o prazo economiza mais juros.'),
          t('Para reduzir o prazo, o comum é antecipar as **últimas parcelas**. São as que têm mais juros embutidos, então o desconto é maior.'),
          t('Guarde o **comprovante** e confira se o saldo e as parcelas foram atualizados.'),
        ]}
      />
      <Subtitulo>{t('Qual Dívida Antecipar Primeiro')}</Subtitulo>
      <Topicos
        itens={[
          t('**Maior juro primeiro (avalanche):** é o mais barato na conta, porque ataca a dívida que mais cresce. Compare pela taxa ou pelo CET, não pelo valor da parcela.'),
          t('**Menor saldo primeiro (bola de neve):** paga um pouco mais de juros, mas elimina uma dívida mais rápido e libera a parcela dela para a próxima.'),
        ]}
      />
      <Subtitulo>{t('Antecipar ou Investir?')}</Subtitulo>
      <Paragrafo texto={t('Antecipar rende a taxa de juros do contrato, sem risco. Compare com o rendimento de um investimento já sem imposto: se a taxa da dívida for maior, antecipar compensa.')} />
      {referencia && (
        <Paragrafo texto={t('Hoje, o {taxa} rende {ano} ao ano, perto de {mes} ao mês antes do imposto.', { taxa: referencia.nome, ano: formatarPct(referencia.ano), mes: formatarPct(aoMes(referencia.ano), 2) })} />
      )}
      <Paragrafo texto={t('Antes de antecipar, mantenha uma **reserva de emergência**, para não precisar de crédito caro num imprevisto.')} />
      {brasil && (
        <Fontes texto={t('Fontes: Código de Defesa do Consumidor (Lei nº 8.078/1990), art. 52, § 2º; Banco Central do Brasil, Resolução CMN nº 3.516/2007 (tarifa na liquidação antecipada) e Resolução CMN nº 5.057/2022 (portabilidade de crédito).')} />
      )}
    </Explicacao>
  )
}
