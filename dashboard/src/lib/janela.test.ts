import { describe, expect, it } from 'vitest'
import { janela } from './janela'

describe('janela', () => {
  it('o que está à vista é sempre desenhado, com folga dos dois lados, em qualquer ponto da rolagem', () => {
    for (const total of [13, 53, 365, 800])
      for (const visiveis of [1, 2.4, 7, 18, 40.5])
        for (const passo of [1, 3, 7])
          for (let primeiro = 0; primeiro <= Math.max(0, total - visiveis); primeiro += 0.37) {
            const [de, ate] = janela(total, visiveis, primeiro, passo)
            expect(de % passo).toBe(0)
            expect(de).toBeLessThanOrEqual(Math.max(0, primeiro - visiveis / 2))
            expect(ate).toBeGreaterThanOrEqual(Math.min(total, primeiro + visiveis * 1.5))
          }
  })

  it('um ano por dia desenha uma parte pequena; doze meses, tudo', () => {
    const [de, ate] = janela(365, 18, 347)
    expect([de, ate]).toEqual([333, 365])
    expect(janela(12, 8, 4)).toEqual([0, 12])
  })
})
