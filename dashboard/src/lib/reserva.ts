import { useMemo } from 'react'
import { RESERVA_PADRAO, reserva, type ConfigReserva, type Reserva } from '@/calc/metas'
import type { Dados } from '@/dados/carregar'
import { usePreferencia } from './preferencias'

const valida = (v: unknown): boolean => {
  const c = v as ConfigReserva
  return !!c && typeof c.meses === 'number' && c.meses > 0 && (c.custo === null || typeof c.custo === 'number') && (c.ativos === null || (Array.isArray(c.ativos) && c.ativos.every((x) => typeof x === 'string')))
}

/** A reserva com as escolhas da pessoa em "Configurar Reserva": as mesmas em todas as páginas. */
export function useReserva(dados: Dados, ref: string): { r: Reserva; cfg: ConfigReserva; setCfg: (c: ConfigReserva) => void } {
  const [cfg, setCfg] = usePreferencia<ConfigReserva>('reserva', RESERVA_PADRAO, valida)
  const r = useMemo(() => reserva(dados, ref, cfg), [dados, ref, cfg])
  return { r, cfg, setCfg }
}
