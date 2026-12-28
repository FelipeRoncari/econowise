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

/** Cor de cada nome pelo ranking (maior primeiro); além da paleta, a última cor. */
export function coresPorRanking(nomesOrdenados: string[], paleta: string[]): Map<string, string> {
  return new Map(nomesOrdenados.map((n, i) => [n, paleta[Math.min(i, paleta.length - 1)]]))
}
