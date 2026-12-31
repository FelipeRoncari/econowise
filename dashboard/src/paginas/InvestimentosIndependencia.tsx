import { useCallback, useMemo } from 'react'
import { Popover } from 'radix-ui'
import { Settings2 } from 'lucide-react'
import { CardPainel, LinhaValor, Vazio } from '@/componentes/base'
import { CardGrafico } from '@/componentes/Blocos'
import { CampoNumero, Opcoes } from '@/componentes/Campos'
import { TipConteudo, type Ponto, type Serie } from '@/componentes/Grafico'
import { INDEPENDENCIA_PADRAO, RETIRADA, type ConfigIndependencia, type Independencia } from '@/calc/independencia'
import { COR } from '@/lib/cores'
import { fimDoMes, mesDe, mesesEntre, somarMeses } from '@/lib/datas'
import { SIMBOLO, comPct, formatarPct, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { t } from '@/lib/idioma'
import { chavesDoPeriodo, fimDaChave, rotuloPeriodo, type Agrupamento, type Periodo } from '@/lib/periodos'

const R = formatarValorInteiro
const OPCOES: Agrupamento[] = ['ano', 'trimestre', 'mes']
const CORES = { otimista: '#fdba74', base: COR.projecao, conservador: '#c2410c' }
const nomeCenario = (id: keyof typeof CORES) => (id === 'otimista' ? t('Otimista') : id === 'base' ? t('Base') : t('Conservador'))
const comTaxa = (c: Independencia['cenarios'][number]) => t('{cenario} ({taxa} ao ano)', { cenario: nomeCenario(c.id), taxa: formatarPct(c.taxa) })

export function ProjecaoDoPatrimonio({ i, hoje }: { i: Independencia; hoje: string }) {
  const mesHoje = mesDe(hoje)
  const intervalo: Periodo = useMemo(() => {
    // até o cenário mais lento chegar, com um ano de folga; no máximo 45 anos
    const n = Math.min(540, Math.max(60, (i.cenarios[0].meses ?? 528) + 12))
    return { inicio: hoje, fim: fimDoMes(somarMeses(mesHoje, n)) }
  }, [i, hoje, mesHoje])
  const montar = useCallback(
    (agr: Agrupamento): Ponto[] =>
      chavesDoPeriodo(intervalo, agr).map((chave) => {
        const n = mesesEntre(mesHoje, fimDaChave(chave, agr, intervalo.fim))
        return { chave, rotulo: rotuloPeriodo(chave, agr), ...Object.fromEntries(i.cenarios.map((c) => [c.id, c.saldo(n)])), aportado: i.investido + i.aporte * n }
      }),
    [i, intervalo, mesHoje],
  )
  const cenarios = [...i.cenarios].reverse()
  return (
    <CardGrafico
      titulo={t('Projeção do Patrimônio Investido')}
      nota={t('Valores de Hoje')}
      periodo={intervalo}
      opcoes={OPCOES}
      agrInicial="ano"
      doInicio
      larguraMin={12}
      altura={440}
      className="flex-[2_1_560px]"
      legenda={[...cenarios.map((c) => ({ nome: comTaxa(c), cor: CORES[c.id] })), { nome: t('Meta de independência'), cor: COR.pl, tracejado: true }]}
      montar={montar}
      series={cenarios.map((c): Serie => ({ chave: c.id, nome: nomeCenario(c.id), cor: CORES[c.id], corTexto: '#c2410c', tipo: 'linha', rotulos: c.id === 'base' }))}
      referencias={i.meta ? [{ valor: i.meta, nome: t('Meta de independência') }] : undefined}
      tooltip={(p) => (
        <TipConteudo
          titulo={t('{periodo} · Projeção', { periodo: p.rotulo })}
          linhas={[
            ...cenarios.map((c) => ({ nome: comTaxa(c), cor: CORES[c.id], valor: R(Number(p[c.id])) })),
            { nome: t('Investido Hoje + Aportes'), valor: R(Number(p.aportado)) },
            { nome: t('Renda Passiva no Cenário Base'), valor: t('{valor}/mês', { valor: R((Number(p.base) * RETIRADA) / 12) }) },
            { nome: t('Meta de independência'), cor: COR.pl, tracejado: true, valor: `${R(i.meta)} ${comPct(Number(p.base), i.meta)}` },
          ]}
        />
      )}
    />
  )
}

function Configurar({ i, cfg, setCfg }: { i: Independencia; cfg: ConfigIndependencia; setCfg: (c: ConfigIndependencia) => void }) {
  const modos = [
    { valor: 'auto', rotulo: t('Automático') },
    { valor: 'manual', rotulo: t('Manual') },
  ]
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" className="btn-s">
          <Settings2 size={14} aria-hidden />
          {t('Configurar Meta')}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} collisionPadding={16} className="z-50 flex max-h-[min(640px,88vh)] w-[min(420px,92vw)] flex-col gap-3.5 overflow-y-auto rounded-2xl border border-[#e2e8f0] bg-white p-4 shadow-[0_12px_32px_rgba(31,41,55,.16)]">
          <div>
            <h3 className="m-0 text-[15px] font-semibold">{t('Configurar Meta')}</h3>
            <p className="m-0 mt-1 text-[12.5px] leading-normal text-[#4b5563]">{t('Tudo em valores de hoje: a rentabilidade é a que sobra acima da inflação.')}</p>
          </div>
          <Opcoes
            rotulo={t('Custo de Vida Mensal')}
            mostrarRotulo
            valor={cfg.custo === null ? 'auto' : 'manual'}
            onChange={(v) => setCfg({ ...cfg, custo: v === 'auto' ? null : Math.round(i.automatico.valor) })}
            opcoes={modos}
            dica={
              i.automatico.origem === 'orcado'
                ? t('Automático: os gastos essenciais do orçamento, {valor} por mês.', { valor: R(i.automatico.valor) })
                : t('Automático: a média dos gastos essenciais nos 3 últimos meses fechados, {valor} por mês.', { valor: R(i.automatico.valor) })
            }
          />
          {cfg.custo !== null && <CampoNumero rotulo={t('Custo por Mês ({simbolo})', { simbolo: SIMBOLO })} valor={cfg.custo} onChange={(custo) => setCfg({ ...cfg, custo })} max={1e9} />}
          <Opcoes
            rotulo={t('Como Definir a Meta')}
            mostrarRotulo
            valor={cfg.meta === null ? 'regra' : 'valor'}
            onChange={(v) => setCfg({ ...cfg, meta: v === 'regra' ? null : Math.round(i.meta) })}
            opcoes={[
              { valor: 'regra', rotulo: t('25 × o Custo do Ano') },
              { valor: 'valor', rotulo: t('Valor Próprio') },
            ]}
          />
          {cfg.meta !== null && <CampoNumero rotulo={t('Valor da Meta ({simbolo})', { simbolo: SIMBOLO })} valor={cfg.meta} onChange={(meta) => setCfg({ ...cfg, meta })} max={1e12} />}
          <Opcoes
            rotulo={t('Aporte Mensal')}
            mostrarRotulo
            valor={cfg.aporte === null ? 'auto' : 'manual'}
            onChange={(v) => setCfg({ ...cfg, aporte: v === 'auto' ? null : Math.round(i.aporteAutomatico) })}
            opcoes={modos}
            dica={
              i.aportePlanejado
                ? t('Automático: o que o orçamento separa para o futuro, {valor} por mês.', { valor: R(i.aporteAutomatico) })
                : t('Automático: a média dos 3 últimos meses fechados, {valor} por mês.', { valor: R(i.aporteAutomatico) })
            }
          />
          {cfg.aporte !== null && <CampoNumero rotulo={t('Aporte por Mês ({simbolo})', { simbolo: SIMBOLO })} valor={cfg.aporte} onChange={(aporte) => setCfg({ ...cfg, aporte })} max={1e9} />}
          <CampoNumero
            rotulo={t('Rentabilidade Acima da Inflação (% ao Ano)')}
            valor={cfg.real * 100}
            onChange={(v) => setCfg({ ...cfg, real: v / 100 })}
            max={30}
            dica={t('Os cenários conservador e otimista ficam 1,5 ponto abaixo e acima.')}
          />
          <div className="flex justify-end">
            <button type="button" className="btn-s" onClick={() => setCfg(INDEPENDENCIA_PADRAO)}>
              {t('Restaurar Padrão')}
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

export function PainelIndependencia({ i, cfg, setCfg, hoje }: { i: Independencia; cfg: ConfigIndependencia; setCfg: (c: ConfigIndependencia) => void; hoje: string }) {
  const ano = Number(hoje.slice(0, 4))
  return (
    <CardPainel titulo={t('Independência Financeira')} subtitulo={t('Quando os Investimentos Pagam o Custo de Vida')} controles={<Configurar i={i} cfg={cfg} setCfg={setCfg} />} className="flex-[1_1_330px]">
      {!i.meta ? (
        <Vazio>{t('Ainda não há um mês fechado de despesas essenciais. Informe o custo de vida em Configurar Meta.')}</Vazio>
      ) : (
        <div className="flex flex-col gap-2.5">
          <LinhaValor rotulo={t('Meta')} detalhe={cfg.meta === null ? t('25 × o custo do ano ({custo} por mês)', { custo: R(i.custo) }) : t('Definida por você')} valor={R(i.meta)} forte />
          <LinhaValor rotulo={t('Atingido')} valor={`${R(i.investido)} ${comPct(i.investido, i.meta)}`} />
          <LinhaValor rotulo={t('Renda passiva hoje')} detalhe={t('Retirando 4% ao ano')} valor={t('{valor}/mês', { valor: R(i.rendaHoje) })} />
          <LinhaValor
            rotulo={t('Aporte considerado')}
            detalhe={cfg.aporte !== null ? t('Definido por você') : i.aportePlanejado ? t('Futuro planejado no orçamento') : t('Média dos 3 últimos meses fechados')}
            valor={t('{valor}/mês', { valor: R(i.aporte) })}
          />
          <div className="flex flex-col gap-2.5 border-t border-[#eef1f6] pt-3">
            {i.cenarios.map((c) => (
              <LinhaValor
                key={c.id}
                rotulo={
                  <span className="flex items-center gap-2">
                    <span className="sq" style={{ background: CORES[c.id] }} />
                    {comTaxa(c)}
                  </span>
                }
                valor={c.meses === 0 ? t('Meta atingida') : c.chegaEm ? mesCurto(c.chegaEm) : t('Não chega')}
              />
            ))}
          </div>
          <div className="flex flex-col gap-2.5 border-t border-[#eef1f6] pt-3">
            {[20, 15].map((n) => (
              <LinhaValor key={n} rotulo={t('Aporte para chegar em {n} anos', { n })} detalhe={String(ano + n)} valor={t('{valor}/mês', { valor: R(i.aporteEm(n)) })} />
            ))}
          </div>
        </div>
      )}
      <p className="m-0 mt-auto text-[12px] leading-normal text-[#64748b]">{t('Valores de hoje, já descontada a inflação. Retirar 4% ao ano do patrimônio tende a preservá-lo por 30 anos ou mais.')}</p>
    </CardPainel>
  )
}
