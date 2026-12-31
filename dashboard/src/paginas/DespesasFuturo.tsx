import { useCallback, useMemo } from 'react'
import { useDados } from '@/dados/contexto'
import { BarraPartes, CardPainel, LinhaValor } from '@/componentes/base'
import { CardGrafico } from '@/componentes/Blocos'
import { TipConteudo, type Ponto } from '@/componentes/Grafico'
import { compromissos, type MesComprometido } from '@/calc/compromissos'
import { COR } from '@/lib/cores'
import { fimDoMes } from '@/lib/datas'
import { comPct, formatarPct, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { t } from '@/lib/idioma'
import { chavePeriodo, chavesDoPeriodo, rotuloPeriodo, type Agrupamento, type Periodo } from '@/lib/periodos'

const R = formatarValorInteiro
const PROJECAO: Agrupamento[] = ['ano', 'trimestre', 'mes']
const LIMITE = 0.3 // referência usual para parcelas e dívidas
const [FIXAS, DIVIDAS, PARCELAS] = ['#9f1239', '#f43f5e', '#fda4af']
const SO_CREDITO = '#4b5563'

/** O que já está comprometido nos próximos meses: contas fixas, dívidas e parcelas do cartão, contra a receita prevista. */
export function RendaComprometida({ hoje }: { hoje: string }) {
  const { dados } = useDados()
  const { proximo: p, meses, receitaCadastrada } = useMemo(() => compromissos(dados, hoje), [dados, hoje])
  const intervalo: Periodo = useMemo(() => ({ inicio: `${meses[0].mes}-01`, fim: fimDoMes(meses.at(-1)!.mes) }), [meses])
  const montar = useCallback(
    (agr: Agrupamento): Ponto[] =>
      chavesDoPeriodo(intervalo, agr).map((chave) => {
        const dentro = meses.filter((m) => chavePeriodo(`${m.mes}-01`, agr) === chave)
        const total = (f: (m: MesComprometido) => number) => dentro.reduce((s, m) => s + f(m), 0)
        const [fixas, dividas, parcelas, receita] = [total((m) => m.fixas), total((m) => m.dividas), total((m) => m.parcelas), total((m) => m.receita)]
        return { chave, rotulo: rotuloPeriodo(chave, agr), fixas, dividas, parcelas, receita, tudo: receita ? (fixas + dividas + parcelas) / receita : 0, credito: receita ? (dividas + parcelas) / receita : 0 }
      }),
    [meses, intervalo],
  )
  const comprometido = p.fixas + p.dividas + p.parcelas
  const partes = [
    { nome: t('Contas Fixas'), cor: FIXAS, valor: p.fixas },
    { nome: t('Dívidas'), cor: DIVIDAS, valor: p.dividas },
    { nome: t('Parcelas do Cartão'), cor: PARCELAS, valor: p.parcelas },
  ]
  const livre = p.receita - comprometido
  const media = receitaCadastrada ? undefined : t('Receita prevista: média dos últimos 3 meses')
  return (
    <div className="flex flex-wrap gap-4">
      <CardPainel titulo={t('Próximo Mês')} subtitulo={mesCurto(p.mes)} className="flex-[1_1_300px]">
        <LinhaValor rotulo={t('Receita Prevista')} valor={R(p.receita)} detalhe={receitaCadastrada ? undefined : t('Média dos últimos 3 meses fechados')} forte />
        <LinhaValor rotulo={t('Comprometido')} valor={`${R(comprometido)} ${comPct(comprometido, p.receita)}`} cor={COR.despesa} forte />
        <BarraPartes partes={[...partes, { nome: t('Renda Livre'), cor: COR.receita, valor: Math.max(0, livre) }]} total={Math.max(p.receita, comprometido)} altura={20} />
        <div className="flex flex-col gap-2.5">
          <LinhaValor
            rotulo={
              <span className="inline-flex items-center gap-2">
                <span className="sq" style={{ background: COR.receita }} />
                {t('Renda Livre')}
              </span>
            }
            valor={`${R(livre)} ${comPct(livre, p.receita)}`}
            cor={livre < 0 ? COR.despesa : COR.receitaTexto}
          />
          {partes.map((x) => (
            <LinhaValor
              key={x.nome}
              rotulo={
                <span className="inline-flex items-center gap-2">
                  <span className="sq" style={{ background: x.cor }} />
                  {x.nome}
                </span>
              }
              valor={`${R(x.valor)} ${comPct(x.valor, p.receita)}`}
            />
          ))}
        </div>
      </CardPainel>
      <CardGrafico
        titulo={t('Compromissos dos Próximos Meses')}
        className="flex-[2_1_560px]"
        periodo={intervalo}
        opcoes={PROJECAO}
        doInicio
        legenda={partes}
        montar={montar}
        corTotalPilha={COR.despesa}
        series={[
          { chave: 'fixas', nome: partes[0].nome, cor: FIXAS, tipo: 'barra', pilha: 'c' },
          { chave: 'dividas', nome: partes[1].nome, cor: DIVIDAS, tipo: 'barra', pilha: 'c' },
          { chave: 'parcelas', nome: partes[2].nome, cor: PARCELAS, tipo: 'barra', pilha: 'c' },
        ]}
        tooltip={(x) => {
          const total = Number(x.fixas) + Number(x.dividas) + Number(x.parcelas)
          return (
            <TipConteudo
              titulo={x.rotulo}
              linhas={[
                { nome: partes[0].nome, cor: FIXAS, valor: R(Number(x.fixas)) },
                { nome: partes[1].nome, cor: DIVIDAS, valor: R(Number(x.dividas)) },
                { nome: partes[2].nome, cor: PARCELAS, valor: R(Number(x.parcelas)) },
                { nome: t('Total'), valor: R(total) },
                { nome: t('Receita Prevista'), valor: R(Number(x.receita)) },
                { nome: t('Comprometido (%)'), valor: formatarPct(Number(x.tudo)) },
              ]}
            />
          )
        }}
      />
      <CardGrafico
        titulo={t('Renda Comprometida (%)')}
        className="flex-[1_1_100%]"
        periodo={intervalo}
        nota={media}
        opcoes={PROJECAO}
        doInicio
        formato="pct"
        legenda={[
          { nome: t('Com Contas Fixas'), cor: FIXAS },
          { nome: t('Só Crédito (Dívidas e Parcelas)'), cor: SO_CREDITO },
          { nome: t('Referência de {pct} para o Crédito', { pct: formatarPct(LIMITE, 0) }), cor: COR.referencia, tracejado: true },
        ]}
        montar={montar}
        series={[
          { chave: 'tudo', nome: t('Com Contas Fixas'), cor: FIXAS, tipo: 'linha' },
          { chave: 'credito', nome: t('Só Crédito (Dívidas e Parcelas)'), cor: SO_CREDITO, tipo: 'linha', corPonto: (v) => (v > LIMITE ? COR.despesa : SO_CREDITO), rotuloAbaixo: () => true },
        ]}
        referencias={[{ valor: LIMITE, nome: 'limite', cor: COR.referencia }]}
        tooltip={(x) => (
          <TipConteudo
            titulo={x.rotulo}
            linhas={[
              { nome: t('Com Contas Fixas'), cor: FIXAS, valor: formatarPct(Number(x.tudo)) },
              { nome: t('Só Crédito (Dívidas e Parcelas)'), cor: SO_CREDITO, valor: formatarPct(Number(x.credito)) },
              { nome: t('Receita Prevista'), valor: R(Number(x.receita)) },
            ]}
          />
        )}
      />
    </div>
  )
}
