import { useCallback, useMemo, useState } from 'react'
import { useDados } from '@/dados/contexto'
import { CardPainel, Explicacao, LinhaValor } from '@/componentes/base'
import { CardGrafico } from '@/componentes/Blocos'
import { CampoNumero, Opcoes } from '@/componentes/Campos'
import { TipConteudo, type Ponto } from '@/componentes/Grafico'
import { BotaoCopiar } from '@/componentes/Pedido'
import { Atalhos, ComAtalhos, ComoFeito, Conclusao, Quadro, Quadros } from '@/componentes/Simulador'
import { Fontes, Paragrafo, Subtitulo, TabelaExemplo } from '@/componentes/Texto'
import { referenciaAoAno } from '@/calc/credito'
import { folga, simularMeta, type NovaMeta } from '@/calc/metas'
import { CHIP, COR } from '@/lib/cores'
import { fimDoMes, mesDe, somarMeses } from '@/lib/datas'
import { SIMBOLO, formatarPct, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { noBrasil, t, tn } from '@/lib/idioma'
import { chavePeriodo, chavesDoPeriodo, fimDaChave, rotuloPeriodo, type Agrupamento, type Periodo } from '@/lib/periodos'

const R = formatarValorInteiro
const PROJECAO: Agrupamento[] = ['ano', 'trimestre', 'mes']

/** Onde o dinheiro costuma ficar, pelo tempo até usar. */
function ondeGuardar(meses: number, brasil: boolean): { prazo: string; texto: string } {
  if (meses <= 24)
    return {
      prazo: t('Curto Prazo (até 2 Anos)'),
      texto: brasil ? t('Algo que não oscila e dá para resgatar quando precisar, como Tesouro Selic ou CDB com liquidez diária.') : t('Algo que não oscila e dá para resgatar quando precisar, como uma conta remunerada.'),
    }
  if (meses <= 60)
    return {
      prazo: t('Médio Prazo (de 2 a 5 Anos)'),
      texto: brasil ? t('Títulos que vencem perto da data da meta, como CDB, LCI, LCA ou Tesouro Prefixado.') : t('Depósitos ou títulos que vencem perto da data da meta.'),
    }
  return {
    prazo: t('Longo Prazo (mais de 5 Anos)'),
    texto: brasil ? t('Títulos que protegem da inflação, como o Tesouro IPCA+, e uma parte em investimentos que oscilam, se você aceita esperar.') : t('Títulos que protegem da inflação, e uma parte em investimentos que oscilam, se você aceita esperar.'),
  }
}

export function SimuladorMeta({ hoje }: { hoje: string }) {
  const { dados } = useDados()
  const brasil = noBrasil()
  const ref = useMemo(() => referenciaAoAno(dados), [dados])
  const f = useMemo(() => folga(dados, hoje), [dados, hoje])
  const [s, setS] = useState<NovaMeta>({ valor: 10_000, meses: 24, guardado: 0, taxaAno: Math.round((ref?.ano ?? 0.03) * 1000) / 1000, juros: 'compostos' })
  const mudar = (x: Partial<NovaMeta>) => setS({ ...s, ...x })
  const r = useMemo(() => simularMeta(s), [s])
  const n = r.meses.length - 1
  const fim = somarMeses(mesDe(hoje), n)
  const cabe = r.aporte <= f.valor
  const onde = ondeGuardar(n, brasil)

  const intervalo: Periodo = useMemo(() => ({ inicio: `${mesDe(hoje)}-01`, fim: fimDoMes(fim) }), [hoje, fim])
  const montar = useCallback(
    (agr: Agrupamento): Ponto[] => {
      // o último mês de cada período
      const doPeriodo = new Map(r.meses.map((m) => [chavePeriodo(`${somarMeses(mesDe(hoje), m.k)}-01`, agr), m]))
      return chavesDoPeriodo(intervalo, agr).map((chave) => {
        const m = doPeriodo.get(chave)!
        return { chave, rotulo: rotuloPeriodo(chave, agr), total: m.total, aportado: m.aportado, mes: mesCurto(mesDe(fimDaChave(chave, agr, intervalo.fim))) }
      })
    },
    [r, intervalo, hoje],
  )
  const [NOME_TOTAL, NOME_APORTES] = [t('Aportes + Rendimento'), t('Aportes')]
  return (
    <>
      <div className="flex flex-wrap items-start gap-4">
        <CardPainel titulo={t('Dados da Meta')} subtitulo={t('O primeiro aporte entra em {mes}. O resultado muda enquanto você digita.', { mes: mesCurto(somarMeses(mesDe(hoje), 1)) })} className="flex-[1_1_360px]">
          <ComAtalhos>
            <CampoNumero rotulo={t('Valor da Meta ({simbolo})', { simbolo: SIMBOLO })} valor={s.valor} onChange={(valor) => mudar({ valor })} max={1e9} />
            <Atalhos rotulo={t('Valor da Meta')} valor={s.valor} onChange={(valor) => mudar({ valor })} opcoes={[5_000, 10_000, 20_000, 50_000].map((v) => ({ valor: v, rotulo: R(v) }))} />
          </ComAtalhos>
          <ComAtalhos>
            <CampoNumero rotulo={t('Prazo (Meses)')} valor={s.meses} onChange={(meses) => mudar({ meses })} min={1} max={600} inteiro />
            <Atalhos rotulo={t('Prazo')} valor={s.meses} onChange={(meses) => mudar({ meses })} opcoes={[6, 12, 24, 36, 60, 120].map((v) => ({ valor: v, rotulo: v < 12 ? tn(v, '{n} mês', '{n} meses') : tn(v / 12, '{n} ano', '{n} anos') }))} />
          </ComAtalhos>
          <ComAtalhos>
            <CampoNumero rotulo={t('Já Tenho Guardado ({simbolo})', { simbolo: SIMBOLO })} valor={s.guardado} onChange={(guardado) => mudar({ guardado })} max={1e9} />
            <Atalhos rotulo={t('Já Tenho Guardado')} valor={s.guardado} onChange={(guardado) => mudar({ guardado })} opcoes={[0, 1_000, 2_000, 5_000].map((v) => ({ valor: v, rotulo: v ? R(v) : t('Nada') }))} />
          </ComAtalhos>
          <ComAtalhos>
            <CampoNumero
              rotulo={t('Rendimento Anual (%)')}
              valor={s.taxaAno * 100}
              onChange={(v) => mudar({ taxaAno: v / 100 })}
              max={100}
              dica={t('Suposição para a conta, antes de impostos. Não é promessa de nenhuma aplicação.')}
            />
            <Atalhos
              rotulo={t('Rendimento Anual (%)')}
              valor={s.taxaAno}
              onChange={(taxaAno) => mudar({ taxaAno })}
              opcoes={[
                { valor: 0, rotulo: t('Não Rende') },
                ...(ref ? [{ valor: Math.round(ref.ano * 1000) / 1000, rotulo: t('{x} do {taxa} ({pct})', { x: formatarPct(1, 0), taxa: ref.nome, pct: formatarPct(ref.ano) }) }] : []),
              ]}
            />
          </ComAtalhos>
          <Opcoes
            rotulo={t('Tipo de Juros')}
            mostrarRotulo
            valor={s.juros}
            onChange={(juros) => mudar({ juros })}
            opcoes={[
              { valor: 'compostos', rotulo: t('Compostos') },
              { valor: 'simples', rotulo: t('Simples') },
            ]}
            dica={t('Compostos: o rendimento de cada mês também passa a render. Simples: rende só sobre o valor aportado.')}
          />
        </CardPainel>

        <div className="flex min-w-0 flex-[2_1_560px] flex-col gap-4">
          <CardPainel titulo={t('Resultado da Simulação')} subtitulo={t('Quanto guardar por mês e se a meta cabe no seu orçamento.')}>
            {f.meses > 0 && (
              <Conclusao chip={cabe ? t('Cabe na Folga do Mês') : t('Não Cabe na Folga do Mês')} cores={cabe ? CHIP.verde : CHIP.amarelo}>
                {cabe
                  ? t('Sobram {valor} por mês depois do aporte.', { valor: R(f.valor - r.aporte) })
                  : t('Faltam {valor} por mês. Dá para aumentar o prazo, diminuir a meta ou cortar gastos.', { valor: R(r.aporte - f.valor) })}
              </Conclusao>
            )}
            <Quadros min={260}>
              <Quadro rotulo={t('Guardar por Mês')} valor={R(r.aporte)} detalhe={tn(n, 'Durante {n} mês', 'Durante {n} meses')} cor={COR.balancoTexto} />
              <Quadro rotulo={t('Meta Realizada em')} valor={mesCurto(fim)} />
              <Quadro rotulo={t('Total Aportado')} valor={R(r.aportado)} detalhe={s.guardado ? t('Com os {valor} já guardados', { valor: R(s.guardado) }) : undefined} />
              <Quadro rotulo={t('Rendimento a Seu Favor')} valor={R(r.rendimento)} detalhe={r.total ? `${t('Do valor da meta')} (${formatarPct(r.rendimento / r.total)})` : undefined} cor={COR.receitaTexto} />
            </Quadros>
            <div className="flex flex-col gap-2 rounded-xl bg-[#f4f5fa] px-3.5 py-3">
              <b className="text-[13px] font-semibold">{t('Impacto no Orçamento')}</b>
              <LinhaValor rotulo={t('Balanço médio por mês')} detalhe={tn(f.meses, 'Último mês fechado', 'Últimos {n} meses fechados')} valor={R(f.balanco)} />
              <LinhaValor rotulo={t('Já vai para o futuro')} detalhe={t('Reserva, metas e investimentos')} valor={R(-f.futuro)} />
              <LinhaValor rotulo={t('Aporte desta meta')} valor={R(-r.aporte)} />
              <LinhaValor rotulo={t('Sobra por mês com a meta')} valor={R(f.valor - r.aporte)} cor={cabe ? COR.receitaTexto : COR.despesa} forte />
            </div>
            <LinhaValor rotulo={t('Onde Guardar')} detalhe={onde.texto} valor={onde.prazo} />
            <ComoFeito titulo={t('Como o Cálculo É Feito')}>
              {t('Calcula o aporte mensal fixo que, somado ao que você já tem e ao rendimento, chega ao valor da meta no prazo. Com juros compostos, a taxa anual vira uma taxa mensal equivalente. Com juros simples, cada aporte rende por mês a taxa anual dividida por 12. A folga é o balanço médio menos o que já está planejado para o futuro. É uma simulação: não considera impostos nem uma aplicação específica.')}
            </ComoFeito>
            <div className="flex justify-end">
              <BotaoCopiar
                className="btn-s"
                rotulo={t('Copiar Pedido para Cadastrar Esta Meta')}
                texto={[
                  t('EconoWise, cadastrar esta meta:'),
                  `${t('Valor da Meta ({simbolo})', { simbolo: SIMBOLO })}: ${R(s.valor)}`,
                  `${t('Prazo')}: ${mesCurto(fim)}`,
                  `${t('Já Guardado ({simbolo})', { simbolo: SIMBOLO })}: ${R(s.guardado)}`,
                  `${t('Aporte por Mês ({simbolo})', { simbolo: SIMBOLO })}: ${R(r.aporte)}`,
                ].join('\n')}
              />
            </div>
          </CardPainel>
          <CardGrafico
            titulo={t('Evolução da Nova Meta')}
            periodo={intervalo}
            opcoes={PROJECAO}
            agrInicial={n > 60 ? 'ano' : n > 12 ? 'trimestre' : 'mes'}
            doInicio
            className=""
            legenda={[
              { nome: NOME_TOTAL, cor: COR.projecao },
              { nome: NOME_APORTES, cor: COR.balanco },
              { nome: t('Valor da Meta'), cor: COR.referencia, tracejado: true },
            ]}
            montar={montar}
            series={[
              { chave: 'total', nome: NOME_TOTAL, cor: COR.projecao, corTexto: '#c2410c', tipo: 'area' },
              { chave: 'aportado', nome: NOME_APORTES, cor: COR.balanco, tipo: 'linha', rotulos: false },
            ]}
            referencias={[{ valor: s.valor, nome: t('Valor da Meta'), cor: COR.referencia }]}
            tooltip={(p) => (
              <TipConteudo
                titulo={String(p.rotulo)}
                linhas={[
                  { nome: NOME_TOTAL, cor: COR.projecao, valor: R(Number(p.total)) },
                  { nome: NOME_APORTES, cor: COR.balanco, valor: R(Number(p.aportado)) },
                  { nome: t('Rendimento Acumulado'), valor: R(Number(p.total) - Number(p.aportado)) },
                ]}
              />
            )}
          />
        </div>
      </div>
      <ExplicaJuros />
    </>
  )
}

function ExplicaJuros() {
  const [valor, taxa] = [1_000, 0.1]
  const simples = (anos: number) => valor * (1 + taxa * anos)
  const compostos = (anos: number) => valor * (1 + taxa) ** anos
  return (
    <Explicacao titulo={t('Juros Simples e Compostos: Qual a Diferença?')}>
      <Paragrafo texto={t('A forma como o rendimento é calculado muda bastante o resultado, principalmente em prazos longos.')} />
      <Subtitulo>{t('Juros Simples')}</Subtitulo>
      <Paragrafo texto={t('O rendimento é calculado **sempre sobre o valor inicial**. Se você aplica {valor} a {taxa} ao ano, ganha {ganho} por ano, todo ano, e o valor cresce em linha reta.', { valor: R(valor), taxa: formatarPct(taxa, 0), ganho: R(valor * taxa) })} />
      <Subtitulo>{t('Juros Compostos')}</Subtitulo>
      <Paragrafo
        texto={t('O rendimento de cada período **passa a render também** (são os “juros sobre juros”). No primeiro ano você ganha {um}. No segundo, a taxa incide sobre {base} e rende {dois}, e assim por diante. É assim que funciona a maioria das aplicações de renda fixa.', {
          um: R(valor * taxa),
          base: R(valor * (1 + taxa)),
          dois: R(valor * (1 + taxa) * taxa),
        })}
      />
      <Paragrafo texto={t('**Exemplo com valores fictícios:** {valor} aplicados a {taxa} ao ano, sem novos aportes.', { valor: R(valor), taxa: formatarPct(taxa, 0) })} />
      <TabelaExemplo
        titulos={[t('Tempo'), t('Juros Simples'), t('Juros Compostos'), t('Diferença')]}
        linhas={[1, 5, 10, 20].map((a) => [tn(a, '{n} ano', '{n} anos'), R(simples(a)), R(compostos(a)), R(compostos(a) - simples(a))])}
      />
      <Paragrafo texto={t('No começo a diferença é pequena, mas com o tempo os juros compostos se distanciam muito. Por isso, quanto antes você começa a guardar, menos precisa tirar do bolso.')} />
      {noBrasil() && <Fontes texto={t('Fonte: Banco Central do Brasil, Glossário Simplificado de Termos Financeiros (juros simples, juros compostos e juros sobre juros).')} />}
    </Explicacao>
  )
}
