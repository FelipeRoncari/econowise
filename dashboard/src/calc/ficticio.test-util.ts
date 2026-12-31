/** Dados inventados para os testes das contas. */
import type { Ativo, Dados, Divida, Lancamento, Meta, Subcategoria } from '@/dados/carregar'

let n = 0
export function lanc(l: Partial<Lancamento> & { data: string; valor: number }): Lancamento {
  const despesa = l.valor < 0
  return {
    id: `l${++n}`, descricao: l.subcategoria ?? 'x', descricaoOriginal: l.descricao ?? l.subcategoria ?? 'x', tipo: despesa ? 'despesa' : 'receita', categoria: despesa ? 'Moradia' : 'Salário e Trabalho',
    subcategoria: despesa ? 'Aluguel' : 'Salário', segmento: despesa ? 'Essenciais' : '', periodicidade: 'Fixa', instituicao: 'Banco Exemplo', conta: 'conta', forma: 'pix', parcela: '',
    arquivo: `${l.data.slice(0, 7)}_bancoexemplo_extrato.csv`, derivado: false, status: 'classificado', ...l,
  }
}

export const sub = (tipo: string, categoria: string, subcategoria: string, extra: Record<string, string> = {}): Subcategoria => ({
  tipo, categoria, subcategoria, segmento: '', periodicidade: 'Fixa', custo_essencial: 'nao', entra_receita_prevista: '', ...extra,
})

export const SUBS: Subcategoria[] = [
  sub('despesa', 'Moradia', 'Aluguel', { segmento: 'Essenciais', custo_essencial: 'sim' }),
  sub('despesa', 'Moradia', 'Móveis e utilidades do lar', { segmento: 'Necessários', periodicidade: 'Variável' }),
  sub('despesa', 'Alimentação', 'Supermercado e Açougue', { segmento: 'Essenciais', custo_essencial: 'sim' }),
  sub('despesa', 'Alimentação', 'Delivery', { segmento: 'Supérfluos', periodicidade: 'Variável' }),
  sub('despesa', 'Dívidas', 'Empréstimo pessoal', { segmento: 'Dívidas' }),
  sub('receita', 'Salário e Trabalho', 'Salário', { entra_receita_prevista: 'Sim' }),
  sub('receita', 'Salário e Trabalho', '13º salário', { entra_receita_prevista: 'Sim, à parte' }),
  sub('receita', 'Entradas Extraordinárias', 'Venda de bens usados', { entra_receita_prevista: 'Não' }),
]

export function dados(d: Partial<Dados>): Dados {
  const lancamentos = [...(d.lancamentos ?? [])].sort((a, b) => (a.data < b.data ? -1 : 1))
  return {
    arquivos: [], categorias: [], subcategorias: SUBS, nome: '', contas: [], cartoes: [], dividas: [], ativos: [], orcamento: [], metas: [], classes: [], tipos: [], movimentacoes: [], regras: [],
    movimentos: [], sugestoes: [], carteira: [], referencia: { nome: 'CDI', taxas: new Map() }, inflacao: { nome: 'IPCA', mensal: new Map() }, ultimaData: lancamentos.at(-1)?.data ?? '2026-12-16', ...d, lancamentos,
  }
}

export const divida = (d: Partial<Divida>): Divida => ({
  id: 'd', nome: 'Empréstimo', credor: 'Banco Exemplo', categoria: 'Dívidas', subcategoria: 'Empréstimo pessoal', valor_contratado: '', saldo_devedor: '', data_saldo: '2026-12-16', taxa_mensal: '', parcela_valor: '',
  parcelas_total: '', parcelas_pagas: '', dia_vencimento: '', inicio: '', fim: '', status: 'ativo', ...d,
})

export const meta = (m: Partial<Meta>): Meta => ({ id: 'm', nome: 'Viagem', tipo: '', valor_alvo: '', valor_atual: '', data_alvo: '', aporte_mensal: '', ativo_vinculado: '', prioridade: '', status: 'ativo', ...m })

export const ativo = (a: Partial<Ativo>): Ativo => ({
  id: 'a', nome: 'Reserva', classe: 'Renda Fixa', tipo: 'CDB pós-fixado', instituicao: 'Banco Exemplo', indexador: 'CDI', taxa_contrato: '100% CDI', vencimento: '', finalidade: 'Reserva', liquidez: 'D+0', data_inicio: '2026-01-10',
  ativo: 'sim', ...a,
})

/** Uma linha por mês, no mesmo dia: conta recorrente. */
export const todoMes = (de: string, ate: string, l: Partial<Lancamento> & { valor: number }, dia = '10'): Lancamento[] => {
  const r: Lancamento[] = []
  for (let [a, m] = de.split('-').map(Number); `${a}-${String(m).padStart(2, '0')}` <= ate; m === 12 ? (a++, (m = 1)) : m++) r.push(lanc({ ...l, data: `${a}-${String(m).padStart(2, '0')}-${dia}` }))
  return r
}
