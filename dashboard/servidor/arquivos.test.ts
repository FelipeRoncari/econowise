import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { COM_CATEGORIA, IDIOMAS, responder, TRADUZIDAS } from './arquivos.ts'

function pasta(arquivos: Record<string, string>): string {
  const d = mkdtempSync(join(tmpdir(), 'econowise-'))
  for (const [nome, texto] of Object.entries(arquivos)) {
    mkdirSync(dirname(join(d, nome)), { recursive: true })
    writeFileSync(join(d, nome), texto)
  }
  return d
}
const corpo = (d: string, caminho: string) => {
  const r = responder(d, caminho)
  return r && 'corpo' in r ? r.corpo : r
}

describe('arquivos da pessoa noutro idioma', () => {
  const en = pasta({
    'perfil.csv': 'nome,idioma,idioma_arquivos,moeda\nAna,fr,en,USD\n',
    'transactions/2026-01_bank_x_statement.csv': 'date,original_description,amount,type,category,subcategory\n2026-01-05,"Expense, Food",-5.00,expense,Food,Delivery\n',
    'transactions/2026-01_payroll_adjustment.csv': 'date\n',
    'settings/categories.csv': 'type,category\nexpense,Delivery\nexpense,My club\nexpense,=x\n',
    'bank-files/x.csv': 'a\n1\n',
  })

  it('lista e lê com os nomes em português', () => {
    expect(JSON.parse(corpo(en, 'lancamentos/') as string)).toContain('2026-01_bank_x_extrato.csv')
    expect((JSON.parse(corpo(en, 'lancamentos/') as string) as string[]).some((n) => n.endsWith('_ajuste.csv'))).toBe(true)
    // o texto do banco não é traduzido, mesmo igual a uma palavra do programa
    expect(corpo(en, 'lancamentos/2026-01_bank_x_extrato.csv')).toMatch(/^data,descricao_original,valor,tipo,categoria,subcategoria\n2026-01-05,"Expense, Food",-5.00,despesa,Alimentação,/)
  })

  it('perfil fica como está e o que é do banco não é servido', () => {
    expect(corpo(en, 'perfil.csv')).toContain('Ana,fr,en,USD')
    for (const c of ['brutos/x.csv', 'bank-files/x.csv', '../x.csv', 'cadastros/../perfil.csv', 'cadastros/..', 'cadastros/..\\perfil.csv', 'cadastros', '', 'cadastros/nada.csv'])
      expect(responder(en, c), c).toBeNull()
  })

  it('português do Brasil sai byte a byte igual, com ou sem perfil', () => {
    const texto = 'tipo,categoria\ndespesa,=x\n'
    expect(corpo(pasta({ 'cadastros/categorias.csv': texto }), 'cadastros/categorias.csv')).toBe(texto)
  })

  it('idioma desconhecido dá erro, não arquivo vazio', () => {
    expect(responder(pasta({ 'perfil.csv': 'nome,idioma,idioma_arquivos,moeda\nAna,en,xx,USD\n' }), 'lancamentos/')).toEqual({ erro: 'perfil.csv: idioma_arquivos desconhecido: xx' })
  })

  it('configuração da tela: idioma, moeda e textos', () => {
    const c = JSON.parse(corpo(en, 'idioma.json') as string)
    expect([c.idioma, c.arquivos, c.moeda, c.nomes.Delivery, c.tela.Despesas]).toEqual(['fr', 'en', 'USD', 'Livraison de Repas', 'Dépenses'])
    expect(JSON.parse(corpo(pasta({}), 'idioma.json') as string)).toEqual({ idioma: 'pt-BR', arquivos: 'pt-BR', moeda: 'BRL', nomes: {}, tela: {} })
    for (const [linha, erro] of [['Ana,xx,en,USD', 'idioma desconhecido: xx'], ['Ana,en,en,dinheiro', 'moeda desconhecida: DINHEIRO']])
      expect(responder(pasta({ 'perfil.csv': `nome,idioma,idioma_arquivos,moeda\n${linha}\n` }), 'idioma.json')).toEqual({ erro: `perfil.csv: ${erro}` })
  })

  it('texto do programa nos ajustes sai no idioma da tela; o do banco, não', () => {
    const textos = (i: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../idiomas/${i}.json`, import.meta.url)), 'utf-8')).textos as Record<string, string>
    const comCampo = Object.keys(textos('en')).find((k) => /\{\w+\}/.test(k) && !k.includes(':') && textos('en')[k] !== textos('fr')[k])!
    const preencher = (s: string) => s.replace(/\{\w+\}/g, 'Banco Z')
    const ajuste = (perfil: string) => {
      const d = pasta({
        'perfil.csv': `nome,idioma,idioma_arquivos,moeda\n${perfil}\n`,
        'transactions/2026-01_payroll_adjustment.csv': `date,original_description,description\n2026-01-05,Loja X,"${preencher(textos('en')[comCampo])}"\n2026-01-06,Loja X,Loja X\n`,
      })
      return corpo(d, `lancamentos/${JSON.parse(corpo(d, 'lancamentos/') as string)[0]}`) as string
    }
    expect(ajuste('Ana,fr,en,USD')).toContain(preencher(textos('fr')[comCampo]))
    expect(ajuste('Ana,pt-BR,en,USD')).toContain(preencher(comCampo))
    expect(ajuste('Ana,en,en,USD')).toContain(preencher(textos('en')[comCampo]))
    expect(ajuste('Ana,fr,en,USD')).toContain('2026-01-06,Loja X,Loja X')
  })

  it('mesmas listas do Python', () => {
    const py = readFileSync(fileURLToPath(new URL('../../extracao/idioma.py', import.meta.url)), 'utf-8')
    const lista = (nome: string) => [...py.match(new RegExp(`^${nome} = \\{([^}]+)\\}`, 'm'))![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort()
    expect([...TRADUZIDAS].sort()).toEqual(lista('TRADUZIDAS'))
    expect([...COM_CATEGORIA].sort()).toEqual(lista('COM_CATEGORIA'))
    expect(IDIOMAS.every((i) => py.includes(`"${i}": "`))).toBe(true)
  })
})
