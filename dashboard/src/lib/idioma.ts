/**
 * Idioma e moeda da tela, escolhidos pela pessoa em perfil.csv.
 *
 * main.tsx chama `carregarIdioma` antes de importar o resto do app: por isso textos e formatos podem ser constantes de módulo.
 * A chave de cada texto é a própria frase em português do Brasil; as traduções ficam em idiomas/<idioma>.json, seção `tela`.
 */
export type ConfigTela = {
  pessoa?: string // nome em perfil.csv; vazio se não informado
  idioma: string // da tela
  arquivos: string // idioma dos arquivos
  moeda: string // ISO 4217
  pais: string // ISO 3166-1; vazio se não informado
  nomes: Record<string, string> // categorias, segmentos... do português de dentro para o idioma da tela
  tela: Record<string, string>
}

let config: ConfigTela = { idioma: 'pt-BR', arquivos: 'pt-BR', moeda: 'BRL', pais: 'BR', nomes: {}, tela: {} }
let traduzidos = new Set<string>()

export function configurar(nova: ConfigTela) {
  config = nova
  traduzidos = new Set(Object.values(nova.nomes))
}

/** Sem resposta, fica em português: o erro de verdade aparece em seguida, ao carregar os dados. */
export async function carregarIdioma() {
  const resp = await fetch('/dados/idioma.json').catch(() => null)
  if (resp?.ok) configurar(await resp.json())
}

export const pessoa = () => config.pessoa ?? ''
export const idiomaDaTela = () => config.idioma
export const moeda = () => config.moeda
/** Regra brasileira (IR, IOF, FGC, CDC) só aparece e só entra em conta quando a pessoa é do Brasil. */
export const noBrasil = () => config.pais === 'BR'

type Campos = Record<string, string | number>
const preencher = (texto: string, campos: Campos) => texto.replace(/\{(\w+)\}/g, (m, c: string) => (c in campos ? String(campos[c]) : m))

/** Texto da tela: t('Dados atualizados até {data}', { data }). */
export const t = (texto: string, campos: Campos = {}) => preencher(config.tela[texto] ?? texto, campos)

/** Texto com quantidade: tn(3, '{n} conta', '{n} contas'). Em francês, zero é singular. */
export const tn = (n: number, um: string, varios: string, campos: Campos = {}) =>
  t(n === 1 || (n === 0 && config.idioma === 'fr') ? um : varios, { n, ...campos })

/**
 * Nome de categoria, subcategoria, segmento ou classe na tela. Nome criado pela pessoa não é traduzido; se ficar igual ao de um
 * nome do programa, ganha "(2)", para os dois não virarem um só nos totais.
 */
export function nome(v: string): string {
  if (v in config.nomes) return config.nomes[v]
  // "=X": nos arquivos em outro idioma, nome da pessoa igual a uma palavra em português do programa
  const meu = config.arquivos !== 'pt-BR' && v.startsWith('=') ? v.slice(1) : v
  return traduzidos.has(meu) || (config.idioma === 'pt-BR' && meu !== v) ? `${meu} (2)` : meu
}

/**
 * Idioma + país da moeda, para o Intl: "es-MX" escreve 1,234.50 e "es-ES", 1.234,50. As duas primeiras letras da moeda são o país,
 * menos em EUR e nas que começam com X. Português já diz o país.
 */
export function localidade(): string {
  if (config.idioma.includes('-')) return config.idioma
  const pais = config.moeda.slice(0, 2)
  if (pais === 'EU' || pais[0] === 'X') return { en: 'en-IE', es: 'es-ES', fr: 'fr-FR' }[config.idioma] ?? config.idioma
  return `${config.idioma}-${pais}`
}
