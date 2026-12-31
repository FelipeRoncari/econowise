import { useMemo, useState } from 'react'
import { useDados } from '@/dados/contexto'
import { CardPainel, Legenda, LinhaValor } from '@/componentes/base'
import { CampoNumero, Opcoes } from '@/componentes/Campos'
import { Grafico, TipConteudo, type Ponto } from '@/componentes/Grafico'
import { Atalhos, ComAtalhos, ComoFeito, Conclusao, Quadro, Quadros } from '@/componentes/Simulador'
import type { MesComprometido } from '@/calc/compromissos'
import { aoMes, irRegressivo, referenciaAoAno } from '@/calc/credito'
import { SEM_ANTECIPAR, anteciparOuInvestir, ordenar, retornoDaAntecipacao, simular, type DividaCalculada, type Estrategia, type Simulacao } from '@/calc/dividas'
import { CHIP } from '@/lib/cores'
import { mesDe } from '@/lib/datas'
import { SIMBOLO, formatarPct, formatarValor, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { noBrasil, t, tn } from '@/lib/idioma'
import { nomeAgrupamento } from '@/lib/periodos'

const R = formatarValorInteiro
const COM = '#9f1239'
const SEM = '#94a3b8'

/** Mês em que a última dívida acaba; null se tudo foi quitado hoje. */
const acabaEm = (s: Simulacao) => s.meses.at(-1)?.mes ?? null

/** Saldo hoje e no fim de cada mês, sem antecipar e com a estratégia. */
function montar(sem: Simulacao, com: Simulacao, devido: number): (Ponto & { sem: number; com: number })[] {
  return [
    { chave: 'hoje', rotulo: t('Hoje'), sem: devido, com: devido - com.hoje },
    ...sem.meses.map((m, i) => ({ chave: m.mes, rotulo: mesCurto(m.mes), sem: m.saldo, com: com.meses[i]?.saldo ?? 0 })),
  ]
}

export function EstrategiaDeQuitacao({ abertas, proximo, hoje }: { abertas: DividaCalculada[]; proximo: MesComprometido; hoje: string }) {
  const { dados } = useDados()
  const taxa = useMemo(() => referenciaAoAno(dados), [dados])
  const [e, setE] = useState<Estrategia>({ extra: 500, agora: 0, ordem: 'juros', reduzir: 'prazo', rolar: true })
  const [rendimentoAno, setRendimentoAno] = useState(taxa?.ano ?? 0)
  const mudar = (x: Partial<Estrategia>) => setE({ ...e, ...x })
  const semPrazo = abertas.filter((x) => !x.restantes || !x.proxima)

  const plano = { ...e, rolar: e.rolar && e.reduzir === 'prazo' }
  const lista = ordenar(abertas, e.ordem)
  const sem = simular(lista, SEM_ANTECIPAR)
  const com = simular(lista, plano)
  if (!lista.length) return null

  const antecipa = e.extra > 0 || e.agora > 0
  const economia = sem.juros - com.juros
  const devido = lista.reduce((s, x) => s + x.saldo, 0)
  const parcelas = lista.reduce((s, x) => s + x.parcela, 0)
  const [fimSem, fimCom] = [acabaEm(sem)!, acabaEm(com)]
  const mesesAntes = sem.meses.length - com.meses.length

  // o dinheiro que não vai para a dívida ficaria aplicado até o fim do prazo original
  const imposto = noBrasil() ? irRegressivo(30 * sem.meses.length) : 0
  const rendimentoMes = aoMes(rendimentoAno) * (1 - imposto)
  const retorno = antecipa ? retornoDaAntecipacao(sem, com) : 0
  const vantagem = antecipa ? anteciparOuInvestir(sem, com, rendimentoMes) : 0
  const outra = e.ordem === 'juros' ? 'saldo' : 'juros'
  const economiaOutra = antecipa ? sem.juros - simular(ordenar(abertas, outra), { ...plano, ordem: outra }).juros : 0

  const saida = com.parcelaDepois + e.extra
  const renda = proximo.receita || 0
  const pontos = montar(sem, com, devido)
  const daReceita = (v: number) => (renda ? formatarPct(v / renda) : '—')

  return (
    <div className="flex flex-wrap items-start gap-4">
      <CardPainel titulo={t('Dados da Antecipação')} subtitulo={t('A próxima parcela vence em {mes}. O resultado muda enquanto você digita.', { mes: mesCurto(sem.meses[0].mes) })} className="flex-[1_1_360px]">
        <ComAtalhos>
          <CampoNumero rotulo={t('Valor Extra por Mês ({simbolo})', { simbolo: SIMBOLO })} valor={e.extra} onChange={(extra) => mudar({ extra })} max={1e8} dica={t('Quanto você consegue pagar além das parcelas, todo mês, para antecipar.')} />
          <Atalhos rotulo={t('Valor Extra por Mês')} valor={e.extra} onChange={(extra) => mudar({ extra })} opcoes={[0, 300, 500, 1000, 2000].map((v) => ({ valor: v, rotulo: v ? `+${R(v)}` : t('Sem Extra') }))} />
        </ComAtalhos>
        <ComAtalhos>
          <CampoNumero
            rotulo={t('Valor para Antecipar Agora ({simbolo})', { simbolo: SIMBOLO })}
            valor={e.agora}
            onChange={(agora) => mudar({ agora })}
            max={1e9}
            dica={noBrasil() ? t('Um valor único usado hoje, como 13º salário, bônus ou restituição do IR.') : t('Um valor único usado hoje, como um bônus ou uma restituição de imposto.')}
          />
          <Atalhos rotulo={t('Valor para Antecipar Agora')} valor={e.agora} onChange={(agora) => mudar({ agora })} opcoes={[0, 1000, 3000, 5000, 10000].map((v) => ({ valor: v, rotulo: v ? R(v) : t('Nenhum') }))} />
        </ComAtalhos>
        <Opcoes
          rotulo={t('Ordem de Quitação')}
          mostrarRotulo
          valor={e.ordem}
          onChange={(ordem) => mudar({ ordem })}
          opcoes={[
            { valor: 'juros', rotulo: t('Maior Juro Primeiro') },
            { valor: 'saldo', rotulo: t('Menor Saldo Primeiro') },
          ]}
          dica={
            e.ordem === 'juros'
              ? t('Método avalanche: antecipa a dívida mais cara e paga menos juros no total.')
              : t('Método bola de neve: quita uma dívida inteira mais cedo, o que ajuda a manter a motivação.')
          }
        />
        <Opcoes
          rotulo={t('Ao Antecipar, Reduzir')}
          mostrarRotulo
          valor={e.reduzir}
          onChange={(reduzir) => mudar({ reduzir })}
          opcoes={[
            { valor: 'prazo', rotulo: t('Prazo') },
            { valor: 'parcela', rotulo: t('Valor da Parcela') },
          ]}
          dica={
            e.reduzir === 'prazo'
              ? t('A parcela continua igual e a dívida acaba antes, o que economiza mais juros. Peça ao banco essa opção na hora de antecipar.')
              : t('O prazo continua o mesmo e a parcela diminui, o que alivia o orçamento. Peça ao banco essa opção na hora de antecipar.')
          }
        />
        {e.reduzir === 'prazo' && (
          <Opcoes
            rotulo={t('Quando uma Dívida Acabar, a Parcela Dela')}
            mostrarRotulo
            valor={e.rolar ? 'sim' : 'nao'}
            onChange={(v) => mudar({ rolar: v === 'sim' })}
            opcoes={[
              { valor: 'sim', rotulo: t('Antecipa a Próxima') },
              { valor: 'nao', rotulo: t('Fica Livre no Orçamento') },
            ]}
            dica={t('Usar a parcela que sobrou para antecipar a dívida seguinte acelera a quitação.')}
          />
        )}
        <ComAtalhos>
          <CampoNumero
            rotulo={t('Rendimento se Investir (% ao Ano)')}
            valor={rendimentoAno * 100}
            onChange={(v) => setRendimentoAno(v / 100)}
            max={100}
            dica={
              rendimentoMes
                ? imposto
                  ? t('Cerca de {pct} ao mês, já sem o IR de {ir}. Serve para comparar antecipar com investir o mesmo dinheiro.', { pct: formatarPct(rendimentoMes, 2), ir: formatarPct(imposto) })
                  : t('Cerca de {pct} ao mês. Serve para comparar antecipar com investir o mesmo dinheiro.', { pct: formatarPct(rendimentoMes, 2) })
                : t('O dinheiro ficaria parado, sem render.')
            }
          />
          <Atalhos
            rotulo={t('Rendimento se Investir (% ao Ano)')}
            valor={rendimentoAno}
            onChange={setRendimentoAno}
            opcoes={[
              { valor: 0, rotulo: t('Não Rende') },
              ...(taxa ? [1, 1.1].map((x) => ({ valor: taxa.ano * x, rotulo: t('{x} do {taxa} ({pct})', { x: formatarPct(x, 0), taxa: taxa.nome, pct: formatarPct(taxa.ano * x) }) })) : [{ valor: 0.03, rotulo: formatarPct(0.03, 0) }]),
            ]}
          />
        </ComAtalhos>
      </CardPainel>

      <div className="flex min-w-0 flex-[2_1_560px] flex-col gap-4">
        <CardPainel titulo={t('Resultado da Estratégia')} subtitulo={t('Comparado com pagar só as parcelas, sem antecipar.')}>
          {!antecipa ? (
            <Conclusao chip={t('Sem Antecipação')} cores={CHIP.cinza}>
              {t('Informe um valor extra por mês ou um valor para antecipar agora, para ver quanto você economiza e quando fica livre das dívidas.')}
            </Conclusao>
          ) : vantagem >= 0 ? (
            <Conclusao chip={t('Antecipar Compensa')} cores={CHIP.verde}>
              {t('Antecipar rende {a} ao mês garantidos: é o juro que você deixa de pagar. Investir esse dinheiro renderia {b} ao mês.', { a: formatarPct(retorno, 2), b: formatarPct(rendimentoMes, 2) })}
            </Conclusao>
          ) : (
            <Conclusao chip={t('Investir Rende Mais')} cores={CHIP.azul}>
              {t('O investimento renderia {b} ao mês, mais que os {a} ao mês que você deixa de pagar de juros. Mantenha as parcelas em dia e invista a diferença.', { a: formatarPct(retorno, 2), b: formatarPct(rendimentoMes, 2) })}
            </Conclusao>
          )}
          {economiaOutra - economia > 1 && (
            <p className="m-0 text-[12.5px] text-[#4b5563]">
              {outra === 'juros' ? t('Pela ordem Maior Juro Primeiro, a economia seria {valor} maior.', { valor: R(economiaOutra - economia) }) : t('Pela ordem Menor Saldo Primeiro, a economia seria {valor} maior.', { valor: R(economiaOutra - economia) })}
            </p>
          )}
          <Quadros>
            <Quadro
              rotulo={t('Livre de Dívidas em')}
              valor={fimCom ? mesCurto(fimCom) : t('Hoje')}
              detalhe={mesesAntes > 0 ? tn(mesesAntes, '{n} mês antes de {mes}', '{n} meses antes de {mes}', { mes: mesCurto(fimSem) }) : t('Mesma data de hoje: {mes}', { mes: mesCurto(fimSem) })}
            />
            <Quadro rotulo={t('Juros até Quitar')} valor={R(com.juros)} detalhe={t('Sem antecipar: {valor}', { valor: R(sem.juros) })} />
            <Quadro rotulo={t('Economia de Juros')} valor={R(economia)} cor={economia > 0.5 ? '#059669' : undefined} detalhe={antecipa && sem.juros ? t('{pct} dos juros previstos', { pct: formatarPct(economia / sem.juros) }) : t('Sem antecipação')} />
            <Quadro
              rotulo={t('Total Antecipado')}
              valor={R(com.antecipado)}
              detalhe={
                antecipa
                  ? [e.agora > 0 && t('{valor} agora', { valor: R(e.agora) }), e.extra > 0 && t('{valor} por mês', { valor: R(e.extra) }), plano.rolar && lista.length > 1 && t('parcelas das dívidas quitadas')].filter(Boolean).join(' + ')
                  : t('Nenhum valor antecipado')
              }
            />
            <Quadro rotulo={t('Retorno da Antecipação')} valor={com.antecipado > 0 ? formatarValor(economia / com.antecipado) : '—'} detalhe={t('De juros evitados para cada {um} antecipado', { um: R(1) })} />
            <Quadro
              rotulo={t('Antecipar × Investir (% ao Mês)')}
              valor={antecipa ? `${formatarPct(retorno, 2)} × ${formatarPct(rendimentoMes, 2)}` : '—'}
              detalhe={
                !antecipa
                  ? t('Sem antecipação')
                  : vantagem >= 0
                    ? t('{valor} a mais no fim do prazo original, antecipando', { valor: R(vantagem) })
                    : t('{valor} a mais no fim do prazo original, investindo', { valor: R(-vantagem) })
              }
            />
          </Quadros>
          <div className="flex flex-col gap-2 border-t border-[#e2e8f0] pt-3">
            <h3 className="m-0 text-[14px] font-semibold">{t('Impacto no Orçamento')}</h3>
            <LinhaValor
              rotulo={t('Saída Mensal com Dívidas')}
              detalhe={
                com.parcelaDepois < parcelas - 0.5
                  ? t('Parcelas caem de {a} para {b}', { a: R(parcelas), b: R(com.parcelaDepois) }) + (e.extra ? ` + ${t('{valor} de extra', { valor: R(e.extra) })}` : '')
                  : t('Parcelas de {valor}', { valor: R(parcelas) }) + (e.extra ? ` + ${t('{valor} de extra', { valor: R(e.extra) })}` : '')
              }
              valor={R(saida)}
            />
            <LinhaValor rotulo={t('Renda Comprometida com Dívidas')} detalhe={t('Hoje: {pct} da Receita Prevista ({valor})', { pct: daReceita(parcelas), valor: R(renda) })} valor={daReceita(saida)} />
          </div>
          <div className="flex flex-col gap-1 border-t border-[#e2e8f0] pt-3">
            <h3 className="m-0 text-[14px] font-semibold">{t('Ordem para Antecipar')}</h3>
            <ol className="m-0 flex max-h-[330px] list-none flex-col overflow-y-auto p-0">
              {lista.map((x, i) => {
                const [fim, antes] = [com.fim.get(x.id), sem.fim.get(x.id)]
                return (
                  <li key={x.id} className="flex items-center justify-between gap-3 border-b border-[#eef1f6] py-2.5 text-[13px] last:border-0">
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="num inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#eef1f6] text-[12px] font-semibold">{i + 1}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{x.nome}</span>
                        <span className="block text-[11.5px] text-[#64748b]">{t('Juros de {pct} ao mês · saldo {valor}', { pct: formatarPct(x.juros, 2), valor: R(x.saldo) })}</span>
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <b className="num block font-semibold">{fim ? t('Quita em {mes}', { mes: mesCurto(fim) }) : t('Quitada Agora')}</b>
                      <span className="block text-[11.5px] text-[#64748b]">{fim === antes ? t('Sem mudança') : t('Antes: {mes}', { mes: mesCurto(antes!) })}</span>
                    </span>
                  </li>
                )
              })}
            </ol>
            {semPrazo.length > 0 && (
              <p className="m-0 text-[12px] text-[#64748b]">
                {t('Fora da simulação, por não ter parcela nem prazo: {nomes}. Se os juros forem altos, é a primeira a quitar.', { nomes: semPrazo.map((x) => x.nome).join(', ') })}
              </p>
            )}
          </div>
          <ComoFeito titulo={t('Como o Cálculo É Feito')}>
            {t('Mês a mês, cada dívida cobra juros sobre o saldo e recebe a parcela. O valor para antecipar agora entra hoje, e o extra entra todo mês, sempre na dívida que vem primeiro na ordem escolhida. Reduzindo a parcela, ela é recalculada sobre o saldo e as parcelas que faltam. A taxa usada é a que faz as parcelas restantes darem exatamente o saldo de hoje.')}{' '}
            {noBrasil() && t('O investimento paga o IR da tabela regressiva, pelo prazo até a última parcela.')}
          </ComoFeito>
        </CardPainel>

        <CardPainel
          titulo={t('Saldo Devedor: Sem Antecipar × Com a Estratégia')}
          subtitulo={[nomeAgrupamento('mes'), t('De Hoje Até {mes}', { mes: mesCurto(fimSem) }), e.ordem === 'juros' ? t('Maior Juro Primeiro') : t('Menor Saldo Primeiro'), e.reduzir === 'prazo' ? t('Reduzir o Prazo') : t('Reduzir a Parcela')].join(' · ')}
        >
          <Legenda
            itens={[
              { nome: t('Com a estratégia'), cor: COM },
              { nome: t('Sem antecipar'), cor: SEM, tracejado: true },
            ]}
          />
          <Grafico
            dados={pontos}
            altura={250}
            doInicio
            series={[
              { chave: 'sem', nome: t('Sem antecipar'), cor: SEM, tipo: 'linha', tracejada: true, rotulos: false },
              { chave: 'com', nome: t('Com a estratégia'), cor: COM, tipo: 'linha', rotuloAbaixo: () => true },
            ]}
            tooltip={(p) => (
              <TipConteudo
                titulo={p.chave === 'hoje' ? `${p.rotulo} · ${mesCurto(mesDe(hoje))}` : p.rotulo}
                linhas={[
                  { nome: t('Com a estratégia'), cor: COM, valor: R(Number(p.com)) },
                  { nome: t('Sem antecipar'), cor: SEM, valor: R(Number(p.sem)), tracejado: true },
                  { nome: t('Diferença'), valor: R(Number(p.sem) - Number(p.com)) },
                ]}
              />
            )}
          />
        </CardPainel>
      </div>
    </div>
  )
}
