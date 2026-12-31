import { describe, expect, it } from 'vitest'
import { fatiasComCor } from './Rosca'

const f = (nome: string, valor: number) => ({ nome, valor })
const de = (fatias: ReturnType<typeof f>[], paleta: string[], ordenar?: boolean) => fatiasComCor(fatias, paleta, 'Demais', ordenar).map((x) => `${x.nome} ${x.valor} ${x.cor}`)

describe('cores da rosca', () => {
  it('pelo ranking: a maior fica com a primeira cor, e o que passa da paleta vira uma fatia só', () => {
    expect(de([f('a', 1), f('b', 5), f('c', 3), f('d', 2)], ['1ª', '2ª', '3ª'])).toEqual(['b 5 1ª', 'c 3 2ª', 'Demais 3 3ª'])
  })
  it('sem ordenar: cada fatia tem a cor dela, mesmo quando outra está zerada', () => {
    expect(de([f('Fixas', 0), f('Variáveis', 5)], ['azul', 'rosa'], false)).toEqual(['Variáveis 5 rosa'])
    expect(de([f('Fixas', 2), f('Variáveis', 5)], ['azul', 'rosa'], false)).toEqual(['Fixas 2 azul', 'Variáveis 5 rosa'])
  })
})
