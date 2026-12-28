import type { Lancamento } from '@/dados/carregar'
import type { LinhaTabela, NoDetalhe } from '@/componentes/Tabelas'
import { chavePeriodo, rotuloPeriodo, type Agrupamento } from '@/lib/periodos'
import { valorAbs } from './financas'

/** Totais por categoria, do maior para o menor. */
export function rankingCategorias(ls: Lancamento[], campo: 'categoria' | 'subcategoria' = 'categoria') {
  const m = new Map<string, number>()
  for (const l of ls) m.set(l[campo], (m.get(l[campo]) ?? 0) + valorAbs(l))
  return [...m.entries()].sort((a, b) => b[1] - a[1])
}

/** Uma linha de tabela por grupo (ex.: categoria), com os filhos (ex.: subcategorias). */
export function linhasAgrupadas(
  ls: Lancamento[],
  chaves: string[],
  agr: Agrupamento,
  grupo: (l: Lancamento) => string,
  filho: (l: Lancamento) => string,
  cores: Map<string, string>,
  boa: 'sobe' | 'desce',
  prefixo: string,
  valor: (l: Lancamento) => number = valorAbs,
): LinhaTabela[] {
  const idx = new Map(chaves.map((c, i) => [c, i]))
  const cats = new Map<string, { valores: number[]; subs: Map<string, number[]> }>()
  for (const l of ls) {
    const i = idx.get(chavePeriodo(l.data, agr))
    if (i === undefined) continue
    const g = grupo(l)
    let c = cats.get(g)
    if (!c) cats.set(g, (c = { valores: chaves.map(() => 0), subs: new Map() }))
    c.valores[i] += valor(l)
    const f = filho(l)
    let s = c.subs.get(f)
    if (!s) c.subs.set(f, (s = chaves.map(() => 0)))
    s[i] += valor(l)
  }
  const somar = (v: number[]) => v.reduce((a, b) => a + b, 0)
  return [...cats.entries()]
    .map(([nome, c]) => ({
      id: `${prefixo}:${nome}`,
      nome,
      cor: cores.get(nome),
      valores: c.valores,
      total: somar(c.valores),
      boa,
      filhos: [...c.subs.entries()]
        .map(([sub, v]) => ({ id: `${prefixo}:${nome}:${sub}`, nome: sub, valores: v, total: somar(v), boa }))
        .sort((a, b) => b.total - a.total),
    }))
    .sort((a, b) => b.total - a.total)
}

export function linhasPorCategoria(ls: Lancamento[], chaves: string[], agr: Agrupamento, cores: Map<string, string>, boa: 'sobe' | 'desce', prefixo: string): LinhaTabela[] {
  return linhasAgrupadas(ls, chaves, agr, (l) => l.categoria, (l) => l.subcategoria, cores, boa, prefixo)
}

/** Soma das linhas por coluna (para o totalizador). */
export function totalizador(linhas: LinhaTabela[], nome: string, boa: 'sobe' | 'desce', n: number): LinhaTabela {
  const valores = Array.from({ length: n }, (_, i) => linhas.reduce((s, l) => s + l.valores[i], 0))
  return { id: `tot:${nome}`, nome, valores, total: valores.reduce((a, b) => a + b, 0), boa }
}

/** Ranking genérico por uma função de agrupamento. */
export function rankingPor(ls: Lancamento[], chave: (l: Lancamento) => string) {
  const m = new Map<string, number>()
  for (const l of ls) m.set(chave(l), (m.get(chave(l)) ?? 0) + valorAbs(l))
  return [...m.entries()].sort((a, b) => b[1] - a[1])
}

/** Categoria → Período → Subcategoria (períodos com valor zero não aparecem). */
export function nosDetalhamento(ls: Lancamento[], chaves: string[], agr: Agrupamento, cores: Map<string, string>): NoDetalhe[] {
  const linhas = linhasPorCategoria(ls, chaves, agr, cores, 'sobe', 'd')
  const geral = linhas.reduce((s, l) => s + l.total, 0)
  return linhas.map((cat) => ({
    id: cat.id,
    nome: cat.nome,
    cor: cat.cor,
    valor: cat.total,
    pct: geral ? cat.total / geral : 0,
    filhos: chaves
      .map((ch, i) => ({ ch, i }))
      .filter(({ i }) => Math.abs(cat.valores[i]) >= 0.005)
      .map(({ ch, i }) => ({
        id: `${cat.id}:${ch}`,
        nome: rotuloPeriodo(ch, agr),
        valor: cat.valores[i],
        anterior: i > 0 ? cat.valores[i - 1] : undefined,
        pct: cat.total ? cat.valores[i] / cat.total : 0,
        filhos: (cat.filhos ?? [])
          .filter((s) => Math.abs(s.valores[i]) >= 0.005)
          .sort((a, b) => b.valores[i] - a.valores[i])
          .map((s) => ({
            id: `${s.id}:${ch}`,
            nome: s.nome,
            valor: s.valores[i],
            anterior: i > 0 ? s.valores[i - 1] : undefined,
            pct: cat.valores[i] ? s.valores[i] / cat.valores[i] : 0,
          })),
      })),
  }))
}
