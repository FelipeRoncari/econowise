/** Paleta EconoWise (docs/econowise-dashboard-estado.md, "Cores"). */
export const COR = {
  receita: '#35e0a7',
  receitaTexto: '#059669',
  receitaEscura: '#047857',
  despesa: '#f43f5e',
  balanco: '#2563eb',
  balancoTexto: '#1d4ed8',
  investimento: '#7c3aed',
  investimentoTexto: '#6d28d9',
  aporte: '#5b21b6',
  resgate: '#c4b5fd',
  pl: '#1f2937',
  referencia: '#64748b',
  atencao: '#fbbf24',
  projecao: '#f97316',
} as const

export const PALETA_RECEITAS = ['#047857', '#35e0a7', '#6ee7b7', '#a7f3d0', '#cbd5e1']
export const PALETA_DESPESAS = ['#9f1239', '#be123c', '#e11d48', '#f43f5e', '#fb7185', '#fda4af', '#fecdd3', '#94a3b8', '#cbd5e1']
export const FIXAS_RECEITAS = ['#047857', '#35e0a7']
export const FIXAS_DESPESAS = ['#be123c', '#fda4af']
export const PALETA_INVESTIMENTOS: Record<string, string> = {
  'Renda Fixa': '#4c1d95',
  'Renda Variável': '#7c3aed',
  Previdência: '#c4b5fd',
}

/** Segmentos das despesas, na ordem do gráfico. */
export const SEGMENTOS: [string, string][] = [
  ['Essenciais', '#9f1239'],
  ['Necessários', '#f43f5e'],
  ['Supérfluos', '#fda4af'],
  ['Dívidas', '#94a3b8'],
]

/** Os aportes: ao lado dos segmentos de despesa no plano do mês. */
export const FUTURO = 'Futuro'
export const SEGMENTO_DIVIDAS = 'Dívidas'
export const CORES_PLANO = { ...Object.fromEntries(SEGMENTOS), [FUTURO]: '#2563eb', 'Falta alocar': '#fbbf24' } as Record<string, string>
export const COR_ORCADO = '#94a3b8'

/** Cor de cada nome pelo ranking (maior primeiro); além da paleta, a última cor. */
export function coresPorRanking(nomesOrdenados: string[], paleta: string[]): Map<string, string> {
  return new Map(nomesOrdenados.map((n, i) => [n, paleta[Math.min(i, paleta.length - 1)]]))
}

/** Fundo e texto dos chips de situação. */
export const CHIP = {
  verde: { cor: '#047857', fundo: '#e3faf2' },
  vermelho: { cor: '#be123c', fundo: '#fde8ec' },
  amarelo: { cor: '#92400e', fundo: '#fef3cd' },
  azul: { cor: '#1d4ed8', fundo: '#e8effe' },
  cinza: { cor: '#4b5563', fundo: '#eef1f6' },
}
export const PALETA_CARTOES = ['#e11d48', '#fb7185', '#9f1239', '#fda4af', '#94a3b8', '#cbd5e1']
/** Séries projetadas, na ordem; o realizado fica na cor da série. */
export const PALETA_PROJECAO = ['#c2410c', '#f97316', '#fdba74', '#fed7aa', '#ffedd5']
/** Metas e sonhos: um azul por meta; as que passam da paleta ficam na última cor. */
export const PALETA_METAS = ['#1e40af', '#2563eb', '#93c5fd', '#60a5fa', '#bfdbfe', '#cbd5e1']

/** Repartições da carteira (indexador, prazo, finalidade, instituição), da maior fatia para a menor. */
export const PALETA_ROXA = ['#4c1d95', '#7c3aed', '#a78bfa', '#c4b5fd', '#ddd6fe', '#cbd5e1']
/** Quase brancas no cadastro: sobre o card branco, a barra não apareceria. */
const VISIVEL: Record<string, string> = { '#ede9fe': '#a78bfa', '#f5f3ff': '#cbd5e1' }
export const corDaClasse = (cor: string | undefined) => VISIVEL[(cor ?? '').toLowerCase()] ?? (cor || '#94a3b8')
