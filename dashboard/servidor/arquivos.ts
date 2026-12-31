/**
 * Os arquivos da pessoa podem estar noutro idioma (perfil.csv). O dashboard só conhece os nomes em português do Brasil:
 * aqui o pedido /dados/cadastros/regras.csv vira settings/rules.csv, e as linhas voltam com colunas e valores em português.
 * Mesmas regras de extracao/idioma.py; o teste confere que as listas dos dois são iguais.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Papa from 'papaparse'

type Textos = Record<string, string>
type Dicionario = Record<'pastas' | 'arquivos' | 'colunas' | 'nomes' | 'textos' | 'tela' | 'cadastros', Textos>
export type Resposta = { tipo: 'json' | 'csv'; corpo: string } | { erro: string } | null

const PADRAO = 'pt-BR'
export const IDIOMAS = [PADRAO, 'pt-PT', 'en', 'es', 'fr']
const IDIOMAS_DIR = fileURLToPath(new URL('../../idiomas', import.meta.url))
const PERFIL = 'perfil.csv'
/** O que o dashboard pode pedir. Os originais do banco (brutos) nunca são servidos. */
const PASTAS = ['lancamentos', 'cadastros', 'mercado', 'sugestoes']

/** Colunas cujo valor é do programa; as outras têm texto do banco ou da pessoa. */
export const TRADUZIDAS = new Set(
  (
    'tipo categoria subcategoria segmento periodicidade status forma_pagamento bloqueada bloqueado custo_essencial tipo_renda entra_receita_prevista ' +
    'entra_regua_50_30_20 renda_passiva grupo movimentacao tratamento risco pode_compor_reserva classe indexador finalidade ativa ativo aberto base ' +
    'operacao ativo_id resposta ordem_data'
  ).split(' '),
)
export const COM_CATEGORIA = new Set(['acima_da_media', 'sobe_ha_meses', 'caiu', 'mais_que_a_renda', 'compras_pequenas', 'orcamento'])

const dicionario = (idioma: string): Dicionario => JSON.parse(readFileSync(join(IDIOMAS_DIR, `${idioma}.json`), 'utf-8'))
const inverter = (d: Record<string, string>) => new Map(Object.entries(d).map(([dentro, fora]) => [fora, dentro]))

/** ECONOWISE_DADOS, ou ~/EconoWise/dados com o nome que a pasta tiver no idioma da pessoa. */
export function pastaDosDados(): string {
  if (process.env.ECONOWISE_DADOS) return process.env.ECONOWISE_DADOS
  const casa = join(homedir(), 'EconoWise')
  const nomes = ['dados', ...IDIOMAS.slice(1).map((i) => dicionario(i).pastas.dados)]
  return join(casa, nomes.find((n) => existsSync(join(casa, n, PERFIL))) ?? 'dados')
}

type Perfil = { pessoa: string; tela: string; arquivos: string; moeda: string; pais: string; erro?: string }

function lerPerfil(dados: string): Perfil {
  const perfil = join(dados, PERFIL)
  if (!existsSync(perfil)) return { pessoa: '', tela: PADRAO, arquivos: PADRAO, moeda: 'BRL', pais: 'BR' }
  const l = Papa.parse<Textos>(readFileSync(perfil, 'utf-8').replace(/^\ufeff/, ''), { header: true, skipEmptyLines: true }).data[0] ?? {}
  const moeda = (l.moeda || 'BRL').toUpperCase()
  const p = { pessoa: l.nome ?? '', tela: l.idioma || PADRAO, arquivos: l.idioma_arquivos || PADRAO, moeda, pais: (l.pais || (moeda === 'BRL' ? 'BR' : '')).toUpperCase() }
  if (!IDIOMAS.includes(p.tela)) return { ...p, erro: `perfil.csv: idioma desconhecido: ${p.tela}` }
  if (!IDIOMAS.includes(p.arquivos)) return { ...p, erro: `perfil.csv: idioma_arquivos desconhecido: ${p.arquivos}` }
  if (!/^[A-Z]{3}$/.test(p.moeda)) return { ...p, erro: `perfil.csv: moeda desconhecida: ${p.moeda}` }
  if (!/^([A-Z]{2})?$/.test(p.pais)) return { ...p, erro: `perfil.csv: pais desconhecido: ${p.pais}` }
  return p
}

/**
 * Os lançamentos de ajuste (folha, juros do cartão) têm textos escritos pelo programa no idioma dos arquivos. Se a tela é noutro,
 * eles são reescritos nela. Os outros arquivos têm texto do banco, que não muda.
 */
function ajusteNaTela(csv: string, arquivos: string, tela: string): string {
  const de = arquivos === PADRAO ? {} : dicionario(arquivos).textos
  const para = tela === PADRAO ? {} : dicionario(tela).textos
  const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const modelos = Object.keys(dicionario('en').textos).map((pt) => {
    const campos = [...pt.matchAll(/\{(\w+)\}/g)].map((m) => m[1])
    const fonte = (de[pt] ?? pt).split(/(\{\w+\})/).map((x) => (/^\{\w+\}$/.test(x) ? `(?<${x.slice(1, -1)}>.+)` : escapar(x)))
    return { re: new RegExp(`^${fonte.join('')}$`), novo: para[pt] ?? pt, fixo: campos.length === 0, letras: pt.replace(/\{\w+\}/g, '').length }
  })
  modelos.sort((a, b) => Number(b.fixo) - Number(a.fixo) || b.letras - a.letras) // o mais específico primeiro
  const trocar = (v: string) => {
    for (const { re, novo } of modelos) {
      const m = re.exec(v)
      if (m) return novo.replace(/\{(\w+)\}/g, (_, c: string) => m.groups?.[c] ?? '')
    }
    return v
  }
  const [cabecalho = [], ...linhas] = Papa.parse<string[]>(csv, { skipEmptyLines: true }).data
  const textos = new Set(['descricao', 'instituicao'].map((c) => cabecalho.indexOf(c)))
  return Papa.unparse([cabecalho, ...linhas.map((l) => l.map((v, i) => (textos.has(i) ? trocar(v) : v)))], { newline: '\n' })
}

/** Cadastros que chegam prontos, com descrições escritas pelo programa. */
const COM_DESCRICAO = new Set(['categorias.csv', 'subcategorias.csv', 'movimentacoes.csv', 'classes_investimento.csv', 'tipos_investimento.csv'])

/** A descrição que veio pronta aparece no idioma da tela, mesmo que o arquivo esteja noutro. A que a pessoa escreveu fica como está. */
function descricoesNaTela(csv: string, arquivos: string, tela: string): string {
  const de = arquivos === PADRAO ? new Map<string, string>() : inverter(dicionario(arquivos).cadastros)
  const para = tela === PADRAO ? {} : dicionario(tela).cadastros
  const [cabecalho = [], ...linhas] = Papa.parse<string[]>(csv, { skipEmptyLines: true }).data
  const trocar = (v: string, i: number) => {
    if (TRADUZIDAS.has(cabecalho[i])) return v
    const pt = de.get(v) ?? v
    return para[pt] ?? pt
  }
  return Papa.unparse([cabecalho, ...linhas.map((l) => l.map(trocar))], { newline: '\n' })
}

function paraDentro(csv: string, d: Dicionario): string {
  const colunas = inverter(d.colunas)
  const nomes = inverter(d.nomes)
  // nome da pessoa igual a uma palavra de dentro ganha "=", para não se misturar com ela
  const nome = (v: string) => nomes.get(v) ?? (v in d.nomes || v.startsWith('=') ? `=${v}` : v)
  const chave = (v: string) => {
    const [, tipo, resto = ''] = /^([^:]*)(:[^]*)?$/.exec(v)!
    const dentro = nome(tipo)
    if (!COM_CATEGORIA.has(dentro) || resto.length < 2) return dentro + resto
    const corte = resto.indexOf('/')
    return `${dentro}:${(corte < 0 ? [resto.slice(1)] : [resto.slice(1, corte), resto.slice(corte + 1)]).map(nome).join('/')}`
  }
  const [cabecalho = [], ...linhas] = Papa.parse<string[]>(csv, { skipEmptyLines: true }).data
  const dentro = cabecalho.map((c) => colunas.get(c) ?? c)
  const valor = (v: string, i: number) => (!v ? v : TRADUZIDAS.has(dentro[i]) ? nome(v) : dentro[i] === 'chave' ? chave(v) : v)
  return Papa.unparse([dentro, ...linhas.map((l) => l.map(valor))], { newline: '\n' })
}

/** Responde a /dados/<caminho>. Com barra no fim, a lista da pasta (vazia se ela não existe). null = não existe ou não é para o dashboard. */
export function responder(dados: string, caminho: string): Resposta {
  const { pessoa, tela, arquivos: idioma, moeda, pais, erro } = lerPerfil(dados)
  if (caminho === 'idioma.json') {
    if (erro) return { erro }
    const { nomes = {}, tela: textos = {} } = tela === PADRAO ? {} : dicionario(tela)
    return { tipo: 'json', corpo: JSON.stringify({ pessoa, idioma: tela, arquivos: idioma, moeda, pais, nomes, tela: textos }) }
  }
  const [pasta, arquivo, ...resto] = caminho.split('/')
  if (!PASTAS.includes(pasta) || arquivo === undefined || resto.length || /[\\:]|^\.\.?$/.test(arquivo)) return null

  if (erro) return { erro }
  const d = idioma === PADRAO ? null : dicionario(idioma)
  const real = join(dados, d?.pastas[pasta] ?? pasta)

  // 2026-01_banco_statement.csv -> 2026-01_banco_extrato.csv; rules.csv -> regras.csv
  const parte = pasta === 'lancamentos' ? /[^_.]+(?=\.csv$)/ : /^[^.]+/
  if (!arquivo) {
    const origens = inverter(d?.arquivos ?? {})
    const nomes = existsSync(real) ? readdirSync(real).filter((n) => statSync(join(real, n)).isFile()) : []
    return { tipo: 'json', corpo: JSON.stringify(nomes.map((n) => n.replace(parte, (s) => origens.get(s) ?? s)).sort()) }
  }
  const nome = arquivo.replace(parte, (s) => d?.arquivos[s] ?? s)
  const alvo = join(real, nome)
  if (!existsSync(alvo) || !statSync(alvo).isFile()) return null
  const corpo = readFileSync(alvo, 'utf-8')
  if (!nome.endsWith('.csv')) return { tipo: 'json', corpo }
  const dentro = d ? paraDentro(corpo.replace(/^\ufeff/, ''), d) : corpo
  if (tela === idioma) return { tipo: 'csv', corpo: dentro }
  if (arquivo.endsWith('_ajuste.csv')) return { tipo: 'csv', corpo: ajusteNaTela(dentro, idioma, tela) }
  return { tipo: 'csv', corpo: pasta === 'cadastros' && COM_DESCRICAO.has(arquivo) ? descricoesNaTela(dentro, idioma, tela) : dentro }
}
