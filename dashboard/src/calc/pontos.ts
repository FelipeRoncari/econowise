import { useState } from 'react'
import type { Ponto } from '@/componentes/Grafico'
import { chavesDoPeriodo, fimDaChave, rotuloPeriodo, type Agrupamento, type Periodo } from '@/lib/periodos'
import { inicioDaChave } from './financas'

export function useAgrupamento(inicial: Agrupamento = 'mes') {
  return useState<Agrupamento>(inicial)
}

/** Um ponto por período do filtro (inclusive vazios), com o rótulo do eixo. ini/fim já limitados ao filtro. */
export function pontos(p: Periodo, agr: Agrupamento, valores: (chave: string, ini: string, fim: string) => Record<string, number>): Ponto[] {
  return chavesDoPeriodo(p, agr).map((ch) => {
    const ini = inicioDaChave(ch, agr) < p.inicio ? p.inicio : inicioDaChave(ch, agr)
    return { chave: ch, rotulo: rotuloPeriodo(ch, agr), ...valores(ch, ini, fimDaChave(ch, agr, p.fim)) }
  })
}
