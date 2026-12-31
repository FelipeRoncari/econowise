import type { Dados, Lancamento, Regra } from '@/dados/carregar'

/** Sem acento e sem diferença de maiúscula: como extracao/classificar.py compara. */
export const normal = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()

const centavos = (v: string | number) => Math.round(Math.abs(Number(v)) * 100)
/** "" = qualquer valor; "3026.00" = exato; "4000.00-8100.00" = faixa, inclusive as pontas. */
function valorCasa(filtro: string, valor: number): boolean {
  if (!filtro) return true
  const [de, ate = de] = filtro.split('-')
  const v = centavos(valor)
  return v >= centavos(de) && v <= centavos(ate)
}

/** Lançamentos que cada regra classificou: a primeira que casa, da maior prioridade para a menor. O que foi confirmado de outro jeito não conta. */
export function porRegra(d: Dados): Map<Regra, Lancamento[]> {
  const regras = [...d.regras].sort((a, b) => (Number(b.prioridade) || 0) - (Number(a.prioridade) || 0)).map((r) => ({ r, textos: r.contem.split(' + ').map((x) => normal(x.trim())) }))
  const textos = new Map<string, typeof regras>() // descrições se repetem: o texto é comparado uma vez só
  const saida = new Map<Regra, Lancamento[]>(d.regras.map((r) => [r, []]))
  for (const l of d.lancamentos) {
    if (l.derivado || l.status !== 'classificado') continue
    if (!textos.has(l.descricaoOriginal)) {
      const alvo = normal(l.descricaoOriginal)
      textos.set(l.descricaoOriginal, regras.filter((x) => x.textos.every((t) => alvo.includes(t))))
    }
    const achou = textos.get(l.descricaoOriginal)!.find(({ r }) => !(r.tipo === 'receita' && l.valor <= 0) && !(r.tipo === 'despesa' && l.valor >= 0) && valorCasa(r.valor.trim(), l.valor))?.r
    if (achou && achou.tipo === l.tipo && achou.categoria === l.categoria && achou.subcategoria === l.subcategoria) saida.get(achou)!.push(l)
  }
  return saida
}
