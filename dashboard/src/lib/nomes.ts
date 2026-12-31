import type { SituacaoMeta } from '@/calc/metas'
import type { Prazo } from '@/calc/posicoes'
import { CHIP } from './cores'
import { formatarDecimal } from './formato'
import { nome, t, tn } from './idioma'

/** "5,5 meses", "1 mês". */
export const emMeses = (n: number) => tn(Math.abs(n - 1) < 0.05 ? 1 : 2, '{n} mês', '{n} meses', { n: formatarDecimal(n) })

/** Nome curto de cada aporte: "Aporte na reserva de emergência" não cabe numa linha de card. */
const APORTES: Record<string, string> = {
  [nome('Aporte na reserva de emergência')]: t('Reserva de emergência'),
  [nome('Aporte em metas e sonhos')]: t('Metas e sonhos'),
  [nome('Aporte em investimentos')]: t('Investimentos'),
  [nome('Contribuição para previdência')]: t('Previdência'),
  [nome('Amortização extra de dívida')]: t('Amortização de dívida'),
  [nome('Carteira de longo prazo')]: t('Longo prazo'),
}
export const aporteCurto = (movimentacao: string) => APORTES[movimentacao] ?? movimentacao

/** Título da dica de um gráfico que junta passado e futuro: "Dez/26 · Realizado e Projeção". */
export const tituloProjecao = (periodo: string, realizado: boolean, projecao: boolean) =>
  realizado && projecao ? t('{periodo} · Realizado e Projeção', { periodo }) : projecao ? t('{periodo} · Projeção', { periodo }) : t('{periodo} · Realizado', { periodo })

export const NOME_META: Record<SituacaoMeta, string> = {
  alcancada: t('Valor Alcançado'), adiantada: t('Adiantada'), no_ritmo: t('No Ritmo'), atrasada: t('Atrasada'), sem_prazo: t('Sem Prazo'), pausada: t('Pausada'), realizada: t('Realizada'), cancelada: t('Cancelada'),
}
export const CHIP_META: Record<SituacaoMeta, { cor: string; fundo: string }> = {
  alcancada: CHIP.verde, adiantada: CHIP.azul, no_ritmo: CHIP.verde, atrasada: CHIP.vermelho, sem_prazo: CHIP.cinza, pausada: CHIP.cinza, realizada: CHIP.azul, cancelada: CHIP.cinza,
}

/** Em quanto tempo o dinheiro de um investimento volta para a conta. */
export const rotuloPrazo = (p: Prazo) => (p === 'vencimento' ? t('No vencimento') : p === 'sem' ? t('Não informada') : `D+${p}`)
