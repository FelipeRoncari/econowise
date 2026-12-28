import { useState } from 'react'
import { Popover } from 'radix-ui'
import { DayPicker, type DateRange } from 'react-day-picker'
import { enGB, enUS, es, fr, pt, ptBR } from 'react-day-picker/locale'
import { format, parseISO, subMonths } from 'date-fns'
import { CalendarDays, ChevronDown } from 'lucide-react'
import { useDados } from '@/dados/contexto'
import { dataLonga } from '@/lib/formato'
import type { Periodo } from '@/lib/periodos'
import { idiomaDaTela, moeda, t } from '@/lib/idioma'

const CALENDARIO = { 'pt-BR': ptBR, 'pt-PT': pt, en: moeda() === 'USD' ? enUS : enGB, es, fr }[idiomaDaTela()]

const iso = (d: Date) => format(d, 'yyyy-MM-dd')

function atalhos(ultima: string): { rotulo: string; periodo: Periodo }[] {
  const fim = ultima
  const d = parseISO(ultima)
  const inicioMes = (meses: number) => `${iso(subMonths(d, meses)).slice(0, 7)}-01`
  return [
    { rotulo: t('Este Mês'), periodo: { inicio: inicioMes(0), fim } },
    { rotulo: t('Últimos 3 Meses'), periodo: { inicio: inicioMes(2), fim } },
    { rotulo: t('Últimos 6 Meses'), periodo: { inicio: inicioMes(5), fim } },
    { rotulo: t('Últimos 12 Meses'), periodo: { inicio: inicioMes(11), fim } },
    { rotulo: t('Este Ano'), periodo: { inicio: `${ultima.slice(0, 4)}-01-01`, fim } },
  ]
}

export function FiltroPeriodo() {
  const { dados, periodo, setPeriodo } = useDados()
  const [aberto, setAberto] = useState(false)
  const [rascunho, setRascunho] = useState<DateRange | undefined>()
  const opcoes = atalhos(dados.ultimaData)

  const abrir = (v: boolean) => {
    if (v) setRascunho({ from: parseISO(periodo.inicio), to: parseISO(periodo.fim) })
    setAberto(v)
  }
  const aplicar = () => {
    if (rascunho?.from) setPeriodo({ inicio: iso(rascunho.from), fim: iso(rascunho.to ?? rascunho.from) })
    setAberto(false)
  }
  const rIni = rascunho?.from ? iso(rascunho.from) : ''
  const rFim = rascunho?.to ? iso(rascunho.to) : rIni

  return (
    <Popover.Root open={aberto} onOpenChange={abrir}>
      <Popover.Trigger asChild>
        <button type="button" className="btn">
          <CalendarDays size={18} strokeWidth={1.8} aria-hidden />
          <span className="num font-semibold">
            {dataLonga(periodo.inicio)} – {dataLonga(periodo.fim)}
          </span>
          <ChevronDown size={16} aria-hidden />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="z-50 flex w-[min(720px,92vw)] gap-4 rounded-2xl border border-[#e2e8f0] bg-white p-3.5 shadow-[0_12px_32px_rgba(31,41,55,.16)]"
        >
          <div className="flex w-[160px] shrink-0 flex-col gap-1 border-r border-[#e2e8f0] pr-3">
            <span className="px-2.5 py-1 text-[12px] font-semibold text-[#4b5563]">{t('Atalhos')}</span>
            {opcoes.map((o) => (
              <button
                key={o.rotulo}
                type="button"
                className="opt"
                aria-pressed={o.periodo.inicio === rIni && o.periodo.fim === rFim}
                onClick={() => setRascunho({ from: parseISO(o.periodo.inicio), to: parseISO(o.periodo.fim) })}
              >
                {o.rotulo}
              </button>
            ))}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="grid grid-cols-2 gap-2">
              {[
                [t('Início'), rIni],
                [t('Fim'), rFim],
              ].map(([r, v]) => (
                <div key={r} className="flex flex-col gap-0.5 rounded-xl border border-[#e2e8f0] px-3 py-2">
                  <span className="text-[11.5px] font-semibold text-[#4b5563]">{r}</span>
                  <span className="num text-[14px] font-semibold">{v ? dataLonga(v) : '—'}</span>
                </div>
              ))}
            </div>
            <DayPicker
              mode="range"
              locale={CALENDARIO}
              numberOfMonths={2}
              selected={rascunho}
              onSelect={setRascunho}
              defaultMonth={rascunho?.to ? subMonths(rascunho.to, 1) : undefined}
              startMonth={parseISO(dados.lancamentos[0]?.data ?? dados.ultimaData)}
              endMonth={parseISO(dados.ultimaData)}
            />
            <div className="flex justify-end gap-2 border-t border-[#e2e8f0] pt-3">
              <button type="button" className="btn" onClick={() => setAberto(false)}>
                {t('Cancelar')}
              </button>
              <button type="button" className="btn btn-p" onClick={aplicar} disabled={!rascunho?.from}>
                {t('Aplicar')}
              </button>
            </div>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
