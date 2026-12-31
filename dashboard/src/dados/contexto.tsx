import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { carregarDados, type Dados } from './carregar'
import { t } from '@/lib/idioma'
import type { Periodo } from '@/lib/periodos'

type Estado = { dados: Dados; periodo: Periodo; setPeriodo: (p: Periodo) => void }

const Contexto = createContext<Estado | null>(null)

/** Dados já lidos, para as páginas. O período começa no 1º dia do ano dos últimos dados e vai até o último dia com extrato. */
export function ComDados({ dados, inicial, children }: { dados: Dados; inicial?: Periodo; children: ReactNode }) {
  const [periodo, setPeriodo] = useState<Periodo>(inicial ?? { inicio: `${dados.ultimaData.slice(0, 4)}-01-01`, fim: dados.ultimaData })
  const valor = useMemo(() => ({ dados, periodo, setPeriodo }), [dados, periodo])
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>
}

export function DadosProvider({ children }: { children: ReactNode }) {
  const [dados, setDados] = useState<Dados | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    carregarDados()
      .then(setDados)
      .catch((e: unknown) => setErro(String(e)))
  }, [])

  if (erro)
    return (
      <div className="p-8 text-sm text-rose-700">
        {t('Erro ao ler os dados: {erro}. Confira se o dashboard foi aberto com “pnpm dev”.', { erro })}
      </div>
    )
  if (!dados) return <div className="p-8 text-sm text-slate-500">{t('Carregando os dados…')}</div>
  if (!dados.ultimaData)
    return <div className="p-8 text-sm text-slate-500">{t('Nenhum lançamento ainda. Peça ao Claude para importar um extrato e recarregue a página.')}</div>
  return <ComDados dados={dados}>{children}</ComDados>
}

export function useDados(): Estado {
  const c = useContext(Contexto)
  if (!c) throw new Error('useDados fora do DadosProvider')
  return c
}
