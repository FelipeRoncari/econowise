import { useDados } from '@/dados/contexto'
import type { Lancamento } from '@/dados/carregar'
import { soma } from '@/calc/financas'
import { orcamentos } from '@/calc/orcamento'
import { COR } from '@/lib/cores'
import { mesDe } from '@/lib/datas'
import { comPct, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { t } from '@/lib/idioma'
import { BarraRodape } from './base'

const CORES = { receita: { cor: COR.receitaTexto, fundo: '#e3faf2' }, despesa: { cor: COR.despesa, fundo: '#fde8ec' } }

/** Rodapé de card: o cadastrado no período e quanto dele já aconteceu. Compara só os meses que têm valor cadastrado. */
export function RodapeOrcado({ tipo, ls }: { tipo: 'receita' | 'despesa'; ls: Lancamento[] }) {
  const { dados, periodo } = useDados()
  const { valor, meses } = orcamentos(dados).cadastradoEntre(tipo, periodo.inicio, periodo.fim)
  if (!valor) return <span className="text-[12px] text-[#64748b]">{tipo === 'receita' ? t('Previsto: sem receita prevista cadastrada.') : t('Orçamento: sem orçamento cadastrado.')}</span>
  const real = soma(ls.filter((l) => meses.has(mesDe(l.data))))
  const primeiro = [...meses][0]
  const inteiro = primeiro === mesDe(periodo.inicio)
  const campos = { valor: formatarValorInteiro(valor), mes: mesCurto(primeiro) }
  const texto = tipo === 'receita' ? (inteiro ? t('Previsto: {valor}', campos) : t('Previsto desde {mes}: {valor}', campos)) : inteiro ? t('Orçamento: {valor}', campos) : t('Orçamento desde {mes}: {valor}', campos)
  return <BarraRodape fracao={real / valor} {...CORES[tipo]} texto={`${texto} ${comPct(real, valor)}`} />
}
