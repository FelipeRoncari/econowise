/**
 * Todo texto da tela passa por t() e tem tradução nos quatro idiomas. Página nova com frase solta em português reprova aqui.
 */
import { globSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const SRC = fileURLToPath(new URL('../src', import.meta.url))
const IDIOMAS_DIR = new URL('../../idiomas/', import.meta.url)
const TRADUTORAS = new Set(['t', 'tn'])
/** Não são frases: nomes próprios, classes de CSS e chaves de dentro. */
const LIVRES = new Set(['EconoWise', 'CDI', 'BRL', 'pt-BR', 'font-semibold text-[#1f2937]', 'btn btn-p', 'thead tr:first-child > :not(.vao)', 'Sem classificação'])
const DE_DENTRO = /calc\/(fluxos|financas)\.ts$|lib\/(cores|idioma|csv)\.ts$|dados\/carregar\.ts$/
/** Nomes em português que os dados têm por dentro: nos cálculos, só servem para comparar. */
const NOMES = new Set(Object.keys((JSON.parse(readFileSync(new URL('en.json', IDIOMAS_DIR), 'utf-8')) as { nomes: Record<string, string> }).nomes))

const usados = new Map<string, string>()
const soltos: string[] = []
const nomesUsados = new Map<string, string>()

for (const arquivo of globSync('**/*.{ts,tsx}', { cwd: SRC })) {
  const caminho = arquivo.replaceAll('\\', '/')
  if (/\.test\.tsx?$|\.test-util\.ts$/.test(caminho)) continue
  const fonte = ts.createSourceFile(caminho, readFileSync(`${SRC}/${arquivo}`, 'utf-8'), ts.ScriptTarget.Latest, true, caminho.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const linha = (n: ts.Node) => `${caminho}:${fonte.getLineAndCharacterOfPosition(n.getStart()).line + 1}`
  const frase = (s: string) => !LIVRES.has(s.trim()) && (/[À-ÖØ-öø-ú]/.test(s) || /^\s*[A-Z][a-zà-ú]+(\s|$)/.test(s) || /[a-zà-ú]{2,} [a-zà-ú]{2,}/.test(s))
  /** nome('X'), ['X', 'Y'].map(nome), x === 'X', CORES['X'] e, nos cálculos, um nome que os dados têm. */
  const compara = (n: ts.Node) => {
    const p = n.parent
    if (ts.isCallExpression(p) && ts.isIdentifier(p.expression) && p.expression.text === 'nome') return nomesUsados.set((n as ts.StringLiteral).text, linha(n))
    const m = ts.isArrayLiteralExpression(p) && ts.isPropertyAccessExpression(p.parent) && p.parent.name.text === 'map' && p.parent.parent
    if (m && ts.isCallExpression(m) && m.arguments[0].getText() === 'nome') return nomesUsados.set((n as ts.StringLiteral).text, linha(n))
    if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(p.operatorToken.kind)) return true
    if (ts.isElementAccessExpression(p)) return true
    return caminho.startsWith('calc/') && NOMES.has((n as ts.StringLiteral).text)
  }
  const visitar = (n: ts.Node, dentroDeT: boolean, classe: boolean) => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && TRADUTORAS.has(n.expression.text)) {
      const textos = n.expression.text === 't' ? n.arguments.slice(0, 1) : n.arguments.slice(1, 3)
      const achar = (x: ts.Node): void => {
        if (ts.isStringLiteralLike(x)) usados.set(x.text, linha(x))
        else if (ts.isConditionalExpression(x)) [x.whenTrue, x.whenFalse].forEach(achar)
        else if (caminho !== 'lib/idioma.ts') soltos.push(`${linha(x)}: t() com texto montado na hora`)
      }
      textos.forEach(achar)
      n.arguments.forEach((a) => visitar(a, textos.includes(a as never), false))
      return
    }
    if (ts.isImportDeclaration(n) || ts.isTypeNode(n) || ts.isThrowStatement(n)) return
    if (!dentroDeT && !classe && !DE_DENTRO.test(caminho)) {
      if (ts.isJsxText(n) && /[A-Za-zÀ-ú]{2,}/.test(n.text) && !LIVRES.has(n.text.trim())) soltos.push(`${linha(n)}: ${n.text.trim()}`)
      else if ((ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddleOrTemplateTail(n)) && frase(n.text) && !compara(n)) soltos.push(`${linha(n)}: ${n.text}`)
    }
    const estilo = ts.isJsxAttribute(n) && /^(className|style|d|viewBox)$/.test(n.name.getText())
    n.forEachChild((f) => visitar(f, dentroDeT, classe || estilo))
  }
  visitar(fonte, false, false)
}

describe('textos da tela', () => {
  it('toda frase passa por t()', () => expect(soltos).toEqual([]))
  it('todo nome() existe no dicionário', () => expect([...nomesUsados].filter(([k]) => !NOMES.has(k)).map(([k, onde]) => `${onde}: ${k}`)).toEqual([]))

  it.each(['en', 'es', 'fr', 'pt-PT'])('%s tem todos os textos, sem sobra', (idioma) => {
    const { tela } = JSON.parse(readFileSync(new URL(`${idioma}.json`, IDIOMAS_DIR), 'utf-8')) as { tela: Record<string, string> }
    expect([...usados.keys()].filter((k) => !tela[k]).map((k) => `${usados.get(k)}: ${k}`)).toEqual([])
    expect(Object.keys(tela).filter((k) => !usados.has(k))).toEqual([])
    const campos = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort()
    for (const [k, v] of Object.entries(tela)) expect(campos(v), `${idioma}: ${k}`).toEqual(campos(k))
  })
})
