import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { carregarDados, type Dados } from './carregar'
import { t } from '@/lib/idioma'
import type { Periodo } from '@/lib/periodos'

type Estado = { dados: Dados; periodo: Periodo; setPeriodo: (p: Periodo) => void }

const Contexto = createContext<Estado | null>(null)

export function DadosProvider({ children }: { children: ReactNode }) {
  const [dados, setDados] = useState<Dados | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [periodo, setPeriodo] = useState<Periodo | null>(null)

  useEffect(() => {
    carregarDados()
      .then((d) => {
        setDados(d)
        // padrão: do 1º dia do ano dos últimos dados até o último dia com extrato
        setPeriodo({ inicio: `${d.ultimaData.slice(0, 4)}-01-01`, fim: d.ultimaData })
      })
      .catch((e: unknown) => setErro(String(e)))
  }, [])

  const valor = useMemo(() => (dados && periodo ? { dados, periodo, setPeriodo } : null), [dados, periodo])

  if (erro)
    return (
      <div className="p-8 text-sm text-rose-700">
        {t('Erro ao ler os dados: {erro}. Confira se o dashboard foi aberto com “pnpm dev”.', { erro })}
      </div>
    )
  if (dados && !dados.ultimaData)
    return <div className="p-8 text-sm text-slate-500">{t('Nenhum lançamento ainda. Peça ao Claude para importar um extrato e recarregue a página.')}</div>
  if (!valor) return <div className="p-8 text-sm text-slate-500">{t('Carregando os dados…')}</div>
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>
}

export function useDados(): Estado {
  const c = useContext(Contexto)
  if (!c) throw new Error('useDados fora do DadosProvider')
  return c
}
