import { useState } from 'react'
import type { Ponto } from '@/componentes/Grafico'
import { chavesDoPeriodo, fimDaChave, rotuloPeriodo, type Agrupamento, type Periodo } from '@/lib/periodos'
import { inicioDaChave } from './financas'

export function useAgrupamento(inicial: Agrupamento = 'mes') {
  return useState<Agrupamento>(inicial)
}

/** Um ponto por período do filtro (inclusive vazios), com o rótulo do eixo. ini/fim já limitados ao filtro. */
export function pontos(p: Periodo, agr: Agrupamento, valores: (chave: string, ini: string, fim: string) => Record<string, number | undefined>): Ponto[] {
  return periodosDe(p, agr).map(({ chave, ini, fim }) => ({ chave, rotulo: rotuloPeriodo(chave, agr), ...valores(chave, ini, fim) }))
}

/** Primeiro e último dia de cada período do filtro. */
export const periodosDe = (p: Periodo, agr: Agrupamento) =>
  chavesDoPeriodo(p, agr).map((chave) => ({ chave, ini: inicioDaChave(chave, agr) < p.inicio ? p.inicio : inicioDaChave(chave, agr), fim: fimDaChave(chave, agr, p.fim) }))
