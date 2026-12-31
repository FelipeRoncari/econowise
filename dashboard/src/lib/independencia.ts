import { useMemo } from 'react'
import { INDEPENDENCIA_PADRAO, independencia, type ConfigIndependencia, type Independencia } from '@/calc/independencia'
import type { Dados } from '@/dados/carregar'
import { ehNumero, usePreferencia } from './preferencias'

const valida = (v: unknown): boolean => {
  const c = v as ConfigIndependencia
  return !!c && ehNumero(c.real) && [c.custo, c.meta, c.aporte].every((x) => x === null || ehNumero(x))
}

/** A meta de independência com as escolhas da pessoa em "Configurar Meta": as mesmas em todas as páginas. */
export function useIndependencia(dados: Dados, ref: string): { i: Independencia; cfg: ConfigIndependencia; setCfg: (c: ConfigIndependencia) => void } {
  const [cfg, setCfg] = usePreferencia<ConfigIndependencia>('independencia', INDEPENDENCIA_PADRAO, valida)
  const i = useMemo(() => independencia(dados, ref, cfg), [dados, ref, cfg])
  return { i, cfg, setCfg }
}
