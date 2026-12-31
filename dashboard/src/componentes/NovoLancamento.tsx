import { useDados } from '@/dados/contexto'
import { SIMBOLO } from '@/lib/formato'
import { t } from '@/lib/idioma'
import { BotaoPedido } from './Pedido'

const ROTULO = { receita: t('Nova Receita'), despesa: t('Nova Despesa') }
const TITULO = { receita: t('Cadastrar Receita'), despesa: t('Cadastrar Despesa') }

/** Pedido de cadastro do que não está em nenhum extrato, como um gasto em dinheiro. Sem `tipo`, a pessoa escolhe. */
export function NovoLancamento({ tipo }: { tipo?: 'receita' | 'despesa' }) {
  const { dados } = useDados()
  return (
    <BotaoPedido
      rotulo={tipo ? ROTULO[tipo] : t('Novo Lançamento')}
      titulo={tipo ? TITULO[tipo] : t('Cadastrar Lançamento')}
      pedido={t('EconoWise, cadastrar este lançamento, que não está em nenhum extrato:')}
      campos={[
        { chave: 'tipo', rotulo: t('Tipo'), opcoes: tipo ? [t(tipo === 'receita' ? 'Receita' : 'Despesa')] : [t('Despesa'), t('Receita')] },
        { chave: 'data', rotulo: t('Data'), tipo: 'date' },
        { chave: 'valor', rotulo: t('Valor ({simbolo})', { simbolo: SIMBOLO }) },
        { chave: 'descricao', rotulo: t('Descrição') },
        { chave: 'categoria', rotulo: t('Categoria · Subcategoria'), opcoes: dados.subcategorias.filter((s) => !tipo || s.tipo === tipo).map((s) => `${s.categoria} · ${s.subcategoria}`) },
        { chave: 'forma', rotulo: t('Forma de Pagamento'), opcoes: [t('Dinheiro'), t('Outra')] },
      ]}
    />
  )
}
