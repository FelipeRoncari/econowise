import type { Dados, Lancamento, TipoLancamento } from '@/dados/carregar'
import { normal } from './regras'

/** Tira agência e conta de quem pagou ou recebeu: não ajudam a classificar. */
export const semConta = (texto: string) => texto.replace(/\s*-?\s*Ag[êe]ncia:.*$/i, '')

/** Nome para juntar: "Débito · CASA STARK 01" e "Casa Stark" são a mesma loja. Igual a extracao/pendentes.py. */
export function loja(descricao: string): string {
  const limpa = semConta(descricao)
  const i = limpa.indexOf(' · ')
  const letras = normal(i < 0 ? limpa : limpa.slice(i + 3)).replace(/[^a-z]/g, '')
  return letras.length >= 3 ? letras : normal(descricao).trim()
}

export type Destino = { tipo: TipoLancamento; categoria: string; subcategoria: string }
export type Pendente = {
  chave: string // sinal + loja: a mesma enquanto o grupo existir
  entrada: boolean
  linhas: Lancamento[]
  soma: number
  sugestoes: (Destino & { vezes: number })[] // como a mesma loja já foi classificada, da mais comum para a menos
}

const MAX = 3
export const codigoDestino = (x: Destino) => `${x.tipo}|${x.categoria}|${x.subcategoria}`

/** O que falta classificar, junto por loja ou pessoa, do maior valor para o menor. */
export function pendentes(d: Dados): Pendente[] {
  const grupos = new Map<string, Pendente>()
  for (const l of d.lancamentos) {
    if (l.status !== 'para_classificar') continue
    const chave = `${l.valor > 0 ? '+' : '-'}${loja(l.descricao)}`
    if (!grupos.has(chave)) grupos.set(chave, { chave, entrada: l.valor > 0, linhas: [], soma: 0, sugestoes: [] })
    const g = grupos.get(chave)!
    g.linhas.push(l)
    g.soma += l.valor
  }
  if (!grupos.size) return []
  const antes = new Map<string, Map<string, Destino & { vezes: number }>>()
  for (const l of d.lancamentos) {
    if (l.status !== 'classificado' || l.derivado) continue
    const chave = `${l.valor > 0 ? '+' : '-'}${loja(l.descricao)}`
    if (!antes.has(chave)) antes.set(chave, new Map())
    const x = { tipo: l.tipo, categoria: l.categoria, subcategoria: l.subcategoria }
    const m = antes.get(chave)!
    m.set(codigoDestino(x), { ...x, vezes: (m.get(codigoDestino(x))?.vezes ?? 0) + 1 })
  }
  // o banco corta o nome comprido: "mercadolivre" e "mercadolivrebr" são parecidos
  const parecida = (a: string, b: string) => a === b || (a[0] === b[0] && a.length > 5 && b.length > 5 && (a.startsWith(b) || b.startsWith(a)))
  for (const g of grupos.values()) {
    const votos = new Map<string, Destino & { vezes: number }>()
    for (const [chave, m] of antes) if (parecida(chave, g.chave)) for (const [k, x] of m) votos.set(k, { ...x, vezes: (votos.get(k)?.vezes ?? 0) + x.vezes })
    g.sugestoes = [...votos.values()].sort((a, b) => b.vezes - a.vezes).slice(0, MAX)
  }
  return [...grupos.values()].sort((a, b) => Math.abs(b.soma) - Math.abs(a.soma))
}
