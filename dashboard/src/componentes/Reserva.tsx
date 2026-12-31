import { useCallback, useMemo } from 'react'
import { Popover } from 'radix-ui'
import { Settings2 } from 'lucide-react'
import { useDados } from '@/dados/contexto'
import { inicioDaChave } from '@/calc/financas'
import { RESERVA_PADRAO, type ConfigReserva, type Reserva } from '@/calc/metas'
import { COR } from '@/lib/cores'
import { fimDoMes, mesDe, mesesEntre, somarMeses } from '@/lib/datas'
import { SIMBOLO, comPct, formatarDecimal, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { t, tn } from '@/lib/idioma'
import { emMeses, tituloProjecao } from '@/lib/nomes'
import { chavesDoPeriodo, fimDaChave, rotuloPeriodo, type Agrupamento, type Periodo } from '@/lib/periodos'
import { CardPainel, LinhaValor, Vazio } from './base'
import { CardGrafico } from './Blocos'
import { CampoNumero, Marcador, Opcoes } from './Campos'
import { TipConteudo, type Ponto, type Serie } from './Grafico'

const R = formatarValorInteiro
const PROJECAO: Agrupamento[] = ['ano', 'trimestre', 'mes']

/** Guardado mês a mês e, em laranja, quando a meta chega no ritmo do aporte. */
export function GraficoReserva({ r, hoje, className }: { r: Reserva; hoje: string; className?: string }) {
  const { periodo } = useDados()
  const mesHoje = mesDe(hoje)
  const projeta = r.falta > 0 && r.aporte > 0
  const intervalo: Periodo = useMemo(() => {
    // até a meta, com uma folga para ver a chegada; no máximo 5 anos
    const ate = projeta && r.chegaEm ? Math.min(60, mesesEntre(mesHoje, r.chegaEm) + 2) : 0
    return { inicio: periodo.inicio < hoje ? periodo.inicio : `${mesHoje}-01`, fim: ate ? fimDoMes(somarMeses(mesHoje, ate)) : hoje }
  }, [periodo.inicio, hoje, mesHoje, projeta, r.chegaEm])
  const montar = useCallback(
    (agr: Agrupamento): Ponto[] =>
      chavesDoPeriodo(intervalo, agr).map((chave) => {
        const [ini, fim] = [inicioDaChave(chave, agr), fimDaChave(chave, agr, intervalo.fim)]
        const ponto = { chave, rotulo: rotuloPeriodo(chave, agr) }
        const atual = ini <= hoje && fim >= hoje
        if (ini <= hoje) return { ...ponto, saldo: r.serie.saldo(fim < hoje ? fim : hoje), ponte: atual ? r.saldo : undefined }
        const projecao = Math.min(r.alvo, r.saldo + r.aporte * mesesEntre(mesHoje, mesDe(fim)))
        return { ...ponto, projecao, ponte: projecao }
      }),
    [r, intervalo, hoje, mesHoje],
  )
  const alvo = tn(r.meses, 'Meta de {n} mês', 'Meta de {n} meses')
  const series: Serie[] = [
    { chave: 'saldo', nome: t('Reserva de Emergência'), cor: COR.balanco, corTexto: COR.balancoTexto, tipo: 'area' },
    ...(projeta
      ? [
          { chave: 'ponte', nome: t('Projeção'), cor: COR.projecao, tipo: 'linha' as const, rotulos: false }, // liga o último saldo à projeção
          { chave: 'projecao', nome: t('Projeção'), cor: COR.projecao, corTexto: '#c2410c', tipo: 'linha' as const },
        ]
      : []),
  ]
  return (
    <CardGrafico
      titulo={t('Evolução da Reserva de Emergência')}
      periodo={intervalo}
      opcoes={PROJECAO}
      hoje={projeta ? hoje : undefined}
      className={className}
      legenda={[
        { nome: t('Reserva de Emergência'), cor: COR.balanco },
        ...(projeta ? [{ nome: t('Projeção'), cor: COR.projecao }] : []),
        ...(r.alvo ? [{ nome: alvo, cor: COR.referencia, tracejado: true }] : []),
      ]}
      montar={montar}
      series={r.serie.primeiro ? series : []}
      vazio={t('Nenhum investimento marcado como reserva. Diga ao Claude onde a sua reserva está, ou escolha os títulos em Configurar Reserva.')}
      referencias={r.alvo ? [{ valor: r.alvo, nome: alvo, cor: COR.referencia }] : undefined}
      tooltip={(p) => {
        const futuro = p.projecao !== undefined
        const v = Number(futuro ? p.projecao : p.saldo) || 0
        return (
          <TipConteudo
            titulo={projeta ? tituloProjecao(p.rotulo, !futuro, futuro) : p.rotulo}
            linhas={[
              { nome: t('Reserva de Emergência'), cor: futuro ? COR.projecao : COR.balanco, valor: R(v) },
              ...(r.custo ? [{ nome: t('Meses de Proteção'), valor: formatarDecimal(v / r.custo) }] : []),
              ...(r.alvo ? [{ nome: alvo, cor: COR.referencia, tracejado: true, valor: `${R(r.alvo)} ${comPct(v, r.alvo)}` }] : []),
            ]}
          />
        )
      }}
    />
  )
}

function Configurar({ r, cfg, setCfg }: { r: Reserva; cfg: ConfigReserva; setCfg: (c: ConfigReserva) => void }) {
  const { dados } = useDados()
  const escolhidos = new Set(r.ativos.map((a) => a.id))
  const abertos = dados.ativos.filter((a) => a.ativo === 'sim' || escolhidos.has(a.id))
  const marcar = (id: string, sim: boolean) => setCfg({ ...cfg, ativos: sim ? [...escolhidos, id] : [...escolhidos].filter((x) => x !== id) })
  const { valor: automatico, origem } = r.automatico
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" className="btn-s">
          <Settings2 size={14} aria-hidden />
          {t('Configurar Reserva')}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} collisionPadding={16} className="z-50 flex max-h-[min(640px,88vh)] w-[min(420px,92vw)] flex-col gap-3.5 overflow-y-auto rounded-2xl border border-[#e2e8f0] bg-white p-4 shadow-[0_12px_32px_rgba(31,41,55,.16)]">
          <h3 className="m-0 text-[15px] font-semibold">{t('Configurar Reserva')}</h3>
          <Opcoes
            rotulo={t('Meta em Meses de Custo')}
            mostrarRotulo
            valor={cfg.meses}
            onChange={(meses) => setCfg({ ...cfg, meses })}
            opcoes={[3, 6, 9, 12].map((n) => ({ valor: n, rotulo: tn(n, '{n} Mês', '{n} Meses') }))}
            dica={t('6 meses para quem tem renda estável; de 9 a 12 para quem é autônomo.')}
          />
          <Opcoes
            rotulo={t('Custo Mensal Considerado')}
            mostrarRotulo
            valor={cfg.custo === null ? 'auto' : 'manual'}
            onChange={(v) => setCfg({ ...cfg, custo: v === 'auto' ? null : Math.round(automatico) })}
            opcoes={[
              { valor: 'auto', rotulo: t('Automático') },
              { valor: 'manual', rotulo: t('Manual') },
            ]}
            dica={
              origem === 'orcado'
                ? t('Automático: os gastos essenciais do orçamento, {valor} por mês.', { valor: R(automatico) })
                : t('Automático: a média dos gastos essenciais nos 3 últimos meses fechados, {valor} por mês.', { valor: R(automatico) })
            }
          />
          {cfg.custo !== null && <CampoNumero rotulo={t('Custo por Mês ({simbolo})', { simbolo: SIMBOLO })} valor={cfg.custo} onChange={(custo) => setCfg({ ...cfg, custo })} max={1e9} />}
          <div className="flex flex-col gap-2">
            <span className="text-[12px] font-semibold text-[#4b5563]">{t('Títulos da Reserva')}</span>
            {abertos.length === 0 && <span className="text-[12.5px] text-[#64748b]">{t('Nenhum investimento cadastrado.')}</span>}
            {abertos.map((a) => (
              <Marcador key={a.id} marcado={escolhidos.has(a.id)} onChange={(v) => marcar(a.id, v)}>
                {a.nome}
              </Marcador>
            ))}
          </div>
          <p className="m-0 text-[12.5px] leading-normal text-[#4b5563]">{t('A escolha vale para todas as páginas e fica guardada só neste navegador.')}</p>
          <div className="flex justify-end">
            <button type="button" className="btn-s" onClick={() => setCfg(RESERVA_PADRAO)}>
              {t('Restaurar Padrão')}
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** Quantos meses de custo essencial a reserva cobre, com marcas em 1 mês, 3 meses e na meta. */
export function CardProtecao({ r, cfg, setCfg, className = 'flex-[1_1_330px]' }: { r: Reserva; cfg?: ConfigReserva; setCfg?: (c: ConfigReserva) => void; className?: string }) {
  const marcas = [...new Set([1, 3, r.meses])].filter((m) => m <= r.meses).sort((a, b) => a - b)
  return (
    <CardPainel titulo={t('Proteção')} subtitulo={t('Quantos Meses de Custo Essencial a Reserva Cobre')} controles={cfg && setCfg && <Configurar r={r} cfg={cfg} setCfg={setCfg} />} className={className}>
      {!r.custo ? (
        <Vazio>{t('Ainda não há um mês fechado de despesas essenciais para calcular a proteção.')}</Vazio>
      ) : (
        <>
          <div className="num text-[30px] leading-[1.1] font-semibold tracking-tight" style={{ color: COR.balancoTexto }}>
            {emMeses(r.protecao)}
          </div>
          <div className="flex flex-col gap-1.5 pb-1">
            <div className="relative h-3 rounded-full bg-[#e8effe]">
              <div className="h-full rounded-full" style={{ width: `${Math.min(1, r.protecao / r.meses) * 100}%`, background: COR.balanco }} />
              {marcas.slice(0, -1).map((m) => (
                <span key={m} aria-hidden className="absolute top-[-3px] bottom-[-3px] w-[2px] rounded bg-[#1f2937]" style={{ left: `${(m / r.meses) * 100}%` }} />
              ))}
            </div>
            <div className="relative h-4 text-[11.5px] text-[#64748b]">
              {marcas.map((m, i) => {
                const ultima = i === marcas.length - 1
                return (
                  <span key={m} className="absolute whitespace-nowrap" style={ultima ? { right: 0 } : { left: `${(m / r.meses) * 100}%`, transform: 'translateX(-50%)' }}>
                    {ultima ? t('Meta: {meses}', { meses: tn(m, '{n} mês', '{n} meses') }) : tn(m, '{n} mês', '{n} meses')}
                  </span>
                )
              })}
            </div>
          </div>
          <div className="flex flex-col gap-2 border-t border-[#eef1f6] pt-3">
            <LinhaValor
              rotulo={t('Custo essencial por mês')}
              detalhe={r.manual ? t('Informado por você') : r.automatico.origem === 'orcado' ? t('Orçado nas categorias essenciais') : t('Média dos 3 últimos meses fechados')}
              valor={R(r.custo)}
            />
            <LinhaValor rotulo={t('Reserva atual')} valor={`${R(r.saldo)} ${comPct(r.saldo, r.alvo)}`} />
            <LinhaValor rotulo={tn(r.meses, 'Meta de {n} mês', 'Meta de {n} meses')} detalhe={r.falta ? t('Faltam {valor}', { valor: R(r.falta) }) : t('Meta completa')} valor={R(r.alvo)} />
            {r.falta > 0 && (
              <LinhaValor
                rotulo={t('Aporte por mês')}
                detalhe={t('Média dos 3 últimos meses fechados')}
                valor={r.aporte ? (r.chegaEm ? t('{valor} · meta em {mes}', { valor: R(r.aporte), mes: mesCurto(r.chegaEm) }) : R(r.aporte)) : t('Sem aporte')}
              />
            )}
          </div>
        </>
      )}
    </CardPainel>
  )
}
