import { useMemo, useState } from 'react'
import { useDados } from '@/dados/contexto'
import { CardPainel, Legenda, LinhaValor } from '@/componentes/base'
import { CampoLista, CampoNumero, Opcoes } from '@/componentes/Campos'
import { Grafico, TipConteudo, type Ponto } from '@/componentes/Grafico'
import { Atalhos, ComAtalhos, ComoFeito, Conclusao, Quadro, Quadros } from '@/componentes/Simulador'
import { Chip } from '@/componentes/Listas'
import { comparar, type Compra } from '@/calc/compra'
import type { MesComprometido, compromissos } from '@/calc/compromissos'
import { aoAno, referenciaAoAno } from '@/calc/credito'
import { CHIP } from '@/lib/cores'
import { fimDoMes, mesesDoIntervalo, somarMeses } from '@/lib/datas'
import { SIMBOLO, comPct, formatarNumero, formatarPct, formatarValor, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { noBrasil, t, tn } from '@/lib/idioma'
import { rotuloPeriodo, subtituloGrafico } from '@/lib/periodos'

const R = formatarValorInteiro
const LIMITE_RENDA = 0.3
const pct = (v: number) => t('{n}%', { n: formatarNumero(v) })

/** Renda comprometida com crédito em cada mês, sem e com a nova parcela. */
function projetar(meses: MesComprometido[], primeira: string, ultima: string, valor: number): (Ponto & { sem: number; com: number; parcela: number })[] {
  const fim = meses.at(-1)!
  return mesesDoIntervalo(meses[0].mes, ultima > fim.mes ? ultima : fim.mes).map((mes, i) => {
    const m = meses[i] ?? { ...fim, dividas: 0, parcelas: 0 } // depois da projeção não há dívida nem parcela
    const parcela = mes >= primeira && mes <= ultima ? valor : 0
    const base = m.receita || 1
    return { chave: mes, rotulo: rotuloPeriodo(mes, 'mes'), sem: (m.dividas + m.parcelas) / base, com: (m.dividas + m.parcelas + parcela) / base, parcela }
  })
}

export function SimuladorCompra({ comp }: { comp: ReturnType<typeof compromissos> }) {
  const { dados } = useDados()
  const brasil = noBrasil()
  const ref = useMemo(() => referenciaAoAno(dados), [dados])
  const [c, setC] = useState<Compra>({ comJuros: false, pelaParcela: false, valor: 2000, parcela: 200, vezes: 10, jurosMes: 0.0299, desconto: 0.05, rendimentoAno: ref?.ano ?? 0, cashback: 0 })
  const mudar = (x: Partial<Compra>) => setC({ ...c, ...x })
  const cartoes = comp.cartoes.ativos
  const [idCartao, setIdCartao] = useState(cartoes[0]?.id ?? '')
  const cartao = cartoes.find((x) => x.id === idCartao)

  const r = comparar(c, brasil)
  const n = Math.max(1, Math.round(c.vezes))
  const primeira = cartao?.aberta.mes ?? comp.proximo.mes
  const ultima = somarMeses(primeira, n - 1)
  const diferenca = r.guardar - r.aVista
  const temValor = r.valor > 0

  const pontos = projetar(comp.meses, primeira, ultima, r.parcela)
  const pico = (k: 'sem' | 'com') => Math.max(0, ...pontos.map((p) => p[k]))
  const acima = pontos.filter((p) => p.com > LIMITE_RENDA).length
  const ocupa = c.comJuros ? r.valor + r.iof : r.valor
  const usoDepois = cartao?.limite ? (cartao.usado + ocupa) / cartao.limite : null
  const situacao =
    usoDepois !== null && usoDepois > 1
      ? { texto: t('Sem Limite Suficiente'), cores: CHIP.vermelho }
      : pico('com') > LIMITE_RENDA
        ? { texto: t('Acima da Referência (30%)'), cores: CHIP.amarelo }
        : { texto: t('Dentro da Referência (30%)'), cores: CHIP.verde }

  const opcoesRendimento = [
    { valor: 0, rotulo: t('Não Rende') },
    ...(ref ? [1, 1.1].map((x) => ({ valor: ref.ano * x, rotulo: t('{x} do {taxa} ({pct})', { x: formatarPct(x, 0), taxa: ref.nome, pct: formatarPct(ref.ano * x) }) })) : [{ valor: 0.03, rotulo: formatarPct(0.03, 0) }]),
  ]

  return (
    <div className="flex flex-wrap items-start gap-4">
      <CardPainel titulo={t('Dados da Compra')} subtitulo={t('A primeira parcela entra na fatura de {mes}. O resultado muda enquanto você digita.', { mes: mesCurto(primeira) })} className="flex-[1_1_360px]">
        <Opcoes
          rotulo={t('Forma de Parcelamento')}
          mostrarRotulo
          valor={c.comJuros ? 'com' : 'sem'}
          onChange={(v) => mudar({ comJuros: v === 'com' })}
          opcoes={[
            { valor: 'sem', rotulo: t('Sem Juros') },
            { valor: 'com', rotulo: t('Com Juros') },
          ]}
        />
        <Opcoes
          rotulo={t('Calcular a Partir do')}
          mostrarRotulo
          valor={c.pelaParcela ? 'parcela' : 'valor'}
          onChange={(v) => mudar({ pelaParcela: v === 'parcela' })}
          opcoes={[
            { valor: 'valor', rotulo: t('Valor da Compra') },
            { valor: 'parcela', rotulo: t('Valor da Parcela') },
          ]}
        />
        {(!c.pelaParcela || c.comJuros) && (
          <ComAtalhos>
            <CampoNumero rotulo={c.pelaParcela ? t('Preço à Vista ({simbolo})', { simbolo: SIMBOLO }) : t('Valor da Compra ({simbolo})', { simbolo: SIMBOLO })} valor={c.valor} onChange={(valor) => mudar({ valor })} max={1e9} />
            <Atalhos rotulo={t('Valor da Compra')} valor={c.valor} onChange={(valor) => mudar({ valor })} opcoes={[1000, 3000, 5000, 10000].map((v) => ({ valor: v, rotulo: R(v) }))} />
          </ComAtalhos>
        )}
        {c.pelaParcela && (
          <CampoNumero
            rotulo={t('Valor da Parcela ({simbolo})', { simbolo: SIMBOLO })}
            valor={c.parcela}
            onChange={(parcela) => mudar({ parcela })}
            max={1e9}
            dica={
              c.comJuros
                ? t('Juros calculados pela parcela: {pct} ao mês. Total com juros: {total}.', { pct: formatarPct(r.jurosMes, 2), total: formatarValor(r.total) })
                : t('Valor da compra pela parcela: {valor}.', { valor: formatarValor(r.valor) })
            }
          />
        )}
        <ComAtalhos>
          <CampoNumero rotulo={t('Número de Parcelas')} valor={c.vezes} onChange={(vezes) => mudar({ vezes })} min={1} max={120} inteiro />
          <Atalhos rotulo={t('Número de Parcelas')} valor={c.vezes} onChange={(vezes) => mudar({ vezes })} opcoes={[2, 3, 6, 10, 12, 24].map((v) => ({ valor: v, rotulo: `${v}×` }))} />
        </ComAtalhos>
        {c.comJuros && !c.pelaParcela && (
          <ComAtalhos>
            <CampoNumero
              rotulo={t('Juros do Parcelamento (% ao Mês)')}
              valor={c.jurosMes * 100}
              onChange={(v) => mudar({ jurosMes: v / 100 })}
              max={99}
              dica={brasil ? t('Use a taxa informada pela loja ou pelo banco. O IOF (0,38% + 0,0082% ao dia) já entra no cálculo.') : t('Use a taxa informada pela loja ou pelo banco.')}
            />
            <Atalhos rotulo={t('Juros do Parcelamento (% ao Mês)')} valor={c.jurosMes * 100} onChange={(v) => mudar({ jurosMes: v / 100 })} opcoes={[1.99, 2.99, 4.99, 8.99].map((v) => ({ valor: v, rotulo: pct(v) }))} />
          </ComAtalhos>
        )}
        <ComAtalhos>
          <CampoNumero rotulo={t('Desconto para Pagar à Vista (%)')} valor={c.desconto * 100} onChange={(v) => mudar({ desconto: v / 100 })} max={100} dica={brasil ? t('Pergunte na loja: Pix e boleto costumam ter desconto.') : t('Pergunte na loja se há desconto.')} />
          <Atalhos rotulo={t('Desconto para Pagar à Vista (%)')} valor={c.desconto * 100} onChange={(v) => mudar({ desconto: v / 100 })} opcoes={[0, 3, 5, 10].map((v) => ({ valor: v, rotulo: pct(v) }))} />
        </ComAtalhos>
        <ComAtalhos>
          <CampoNumero
            rotulo={t('Rendimento do Dinheiro Enquanto Paga (% ao Ano)')}
            valor={c.rendimentoAno * 100}
            onChange={(v) => mudar({ rendimentoAno: v / 100 })}
            max={100}
            dica={t('Se você parcela, o dinheiro que pagaria à vista pode ficar aplicado: todo mês sai só a parcela, e o resto segue rendendo. Escolha “Não Rende” se ele ficar parado ou for usado em outra coisa.')}
          />
          <Atalhos rotulo={t('Rendimento do Dinheiro Enquanto Paga (% ao Ano)')} valor={c.rendimentoAno} onChange={(rendimentoAno) => mudar({ rendimentoAno })} opcoes={opcoesRendimento} />
        </ComAtalhos>
        <ComAtalhos>
          <CampoNumero rotulo={t('Cashback do Cartão (%)')} valor={c.cashback * 100} onChange={(v) => mudar({ cashback: v / 100 })} max={100} />
          <Atalhos rotulo={t('Cashback do Cartão (%)')} valor={c.cashback * 100} onChange={(v) => mudar({ cashback: v / 100 })} opcoes={[0, 1, 2].map((v) => ({ valor: v, rotulo: pct(v) }))} />
        </ComAtalhos>
        {cartoes.length > 1 && <CampoLista rotulo={t('Cartão')} valor={idCartao} onChange={setIdCartao} opcoes={cartoes.map((x) => ({ valor: x.id, rotulo: x.nome }))} />}
      </CardPainel>

      <div className="flex min-w-0 flex-[2_1_560px] flex-col gap-4">
        <CardPainel titulo={t('À Vista ou Parcelado')} subtitulo={t('Comparação Considerando o que o Dinheiro Rende Enquanto Você Paga as Parcelas')}>
          {!temValor ? (
            <Conclusao chip={t('Informe o Valor')} cores={CHIP.cinza}>
              {t('Digite o valor da compra para comparar à vista e parcelado.')}
            </Conclusao>
          ) : diferenca > 0.5 ? (
            <Conclusao chip={t('À Vista Compensa')} cores={CHIP.verde}>
              {t('Pagar à vista economiza {valor}.', { valor: formatarValor(diferenca) })} {r.custoReal > 0 && t('Parcelar custa {pct} ao mês.', { pct: formatarPct(r.custoReal, 2) })}{' '}
              {r.custoReal > 0 && r.rendimentoMes > 0 && t('O dinheiro renderia {pct} ao mês.', { pct: formatarPct(r.rendimentoMes, 2) })}
            </Conclusao>
          ) : diferenca < -0.5 ? (
            <Conclusao chip={t('Parcelar Compensa')} cores={CHIP.azul}>
              {t('Basta guardar {valor} hoje para pagar todas as parcelas: {menos} a menos que pagar à vista.', { valor: formatarValor(r.guardar), menos: formatarValor(-diferenca) })}
            </Conclusao>
          ) : (
            <Conclusao chip={t('Empate')} cores={CHIP.cinza}>
              {t('À vista e parcelado custam praticamente o mesmo.')}
            </Conclusao>
          )}
          <Quadros>
            <Quadro rotulo={t('Parcela')} valor={`${n}× ${formatarValor(r.parcela)}`} detalhe={t('Primeira em {a} · Última em {b}', { a: mesCurto(primeira), b: mesCurto(ultima) })} />
            <Quadro
              rotulo={t('Total Parcelado')}
              valor={formatarValor(r.total)}
              detalhe={!c.comJuros ? t('Sem juros · Mesmo valor da compra') : r.iof ? t('Juros {juros} · IOF {iof}', { juros: formatarValor(r.juros), iof: formatarValor(r.iof) }) : t('Juros {juros}', { juros: formatarValor(r.juros) })}
            />
            <Quadro rotulo={t('Preço à Vista')} valor={formatarValor(r.aVista)} detalhe={c.desconto ? t('Desconto de {valor}', { valor: `${formatarValor(r.valor - r.aVista)} ${comPct(c.desconto, 1)}` }) : t('Sem desconto à vista')} />
            <Quadro
              rotulo={t('Quanto Guardar Hoje para Pagar as Parcelas')}
              valor={formatarValor(r.guardar)}
              detalhe={
                <>
                  {r.rendimentoMes ? t('Rendendo {pct} ao mês, já sem imposto', { pct: formatarPct(r.rendimentoMes, 2) }) : t('Sem rendimento, é preciso guardar o total')}
                  {r.cashback > 0 && ` · ${t('Já descontado o cashback de {valor}', { valor: formatarValor(r.cashback) })}`}
                </>
              }
            />
            <Quadro
              rotulo={t('Custo Real do Parcelamento')}
              valor={t('{pct} a.m.', { pct: formatarPct(r.custoReal, 2) })}
              detalhe={r.custoReal > 0 ? t('{pct} ao ano, contra o preço à vista', { pct: formatarPct(aoAno(r.custoReal)) }) : t('Sem juros embutidos')}
            />
            <Quadro
              rotulo={t('Desconto Mínimo para Valer à Vista')}
              valor={r.descontoMinimo <= 0 ? t('Qualquer Desconto') : formatarPct(r.descontoMinimo)}
              detalhe={r.descontoMinimo <= 0 ? t('Mesmo sem desconto, pagar à vista compensa') : t('Acima disso, pagar à vista compensa')}
            />
          </Quadros>
          <div className="flex flex-col gap-2 border-t border-[#e2e8f0] pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="m-0 text-[14px] font-semibold">{t('Impacto no Orçamento')}</h3>
              <Chip {...situacao.cores}>{situacao.texto}</Chip>
            </div>
            <LinhaValor
              rotulo={t('Pico da Renda Comprometida')}
              detalhe={acima ? tn(acima, '{n} mês acima de 30%', '{n} meses acima de 30%') : t('Nenhum mês acima de 30%')}
              valor={t('De {a} para {b}', { a: formatarPct(pico('sem')), b: formatarPct(pico('com')) })}
            />
            {cartao &&
              (cartao.limite ? (
                <LinhaValor
                  rotulo={t('Limite do Cartão Usado')}
                  detalhe={`${cartao.nome} · ${t('{a} de {b}', { a: R(cartao.usado + ocupa), b: R(cartao.limite) })}`}
                  valor={t('De {a} para {b}', { a: formatarPct(cartao.usado / cartao.limite), b: formatarPct(usoDepois!) })}
                />
              ) : (
                <LinhaValor rotulo={t('Limite do Cartão Usado')} detalhe={t('Limite não cadastrado')} valor="—" />
              ))}
          </div>
          <ComoFeito titulo={t('Como o Cálculo É Feito')}>
            {t('Calcula quanto é preciso guardar hoje, rendendo, para pagar todas as parcelas, já descontado o cashback, e compara com o preço à vista. O custo real é a taxa mensal que iguala o preço à vista às parcelas. A primeira parcela vence em 30 dias.')}{' '}
            {brasil && t('O rendimento paga o IR da tabela regressiva (22,5% a 15%), pelo tempo que o dinheiro de cada parcela fica guardado. Com juros, a parcela segue a Tabela Price e inclui o IOF.')}
          </ComoFeito>
        </CardPainel>

        <CardPainel
          titulo={t('Renda Comprometida com a Nova Compra')}
          subtitulo={`${subtituloGrafico('mes', { inicio: `${pontos[0].chave}-01`, fim: fimDoMes(pontos.at(-1)!.chave) })} · ${t('Só Crédito (Parcelas + Dívidas)')}`}
        >
          <Legenda
            itens={[
              { nome: t('Com a compra'), cor: '#f43f5e' },
              { nome: t('Sem a compra'), cor: '#94a3b8', tracejado: true },
              { nome: t('Referência (30%)'), cor: '#1f2937', tracejado: true },
            ]}
          />
          <Grafico
            dados={pontos}
            formato="pct"
            altura={250}
            doInicio
            referencias={[{ valor: LIMITE_RENDA, nome: t('Referência (30%)') }]}
            series={[
              { chave: 'sem', nome: t('Sem a compra'), cor: '#94a3b8', tipo: 'linha', tracejada: true, rotulos: false },
              { chave: 'com', nome: t('Com a compra'), cor: '#f43f5e', tipo: 'linha', corPonto: (v) => (v > LIMITE_RENDA ? '#be123c' : '#f43f5e') },
            ]}
            tooltip={(p) => (
              <TipConteudo
                titulo={p.rotulo}
                linhas={[
                  { nome: t('Com a compra (%)'), cor: '#f43f5e', valor: formatarPct(Number(p.com)) },
                  { nome: t('Sem a compra (%)'), cor: '#94a3b8', valor: formatarPct(Number(p.sem)) },
                  { nome: t('Parcela simulada'), valor: formatarValor(Number(p.parcela)) },
                ]}
              />
            )}
          />
        </CardPainel>
      </div>
    </div>
  )
}
