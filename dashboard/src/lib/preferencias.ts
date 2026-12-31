import { useSyncExternalStore } from 'react'

/**
 * O que a pessoa escolhe na tela (ex.: meses e custo da reserva, resposta de um item a revisar), guardado só neste navegador.
 * Nada daqui chega aos CSVs sozinho: quem grava é o Python. Mudou o que se guarda, atualizar PRIVACY.md do plugin.
 */
const PREFIXO = 'econowise:'
const lidos = new Map<string, unknown>()
const ouvintes = new Set<() => void>()

function ler(chave: string): unknown {
  if (!lidos.has(chave)) {
    let v: unknown
    try {
      v = JSON.parse(localStorage.getItem(PREFIXO + chave) ?? 'null')
    } catch {
      v = null // sem armazenamento, ou texto estragado: fica o padrão
    }
    lidos.set(chave, v)
  }
  return lidos.get(chave)
}

function assinar(f: () => void) {
  ouvintes.add(f)
  return () => {
    ouvintes.delete(f)
  }
}

/** Como useState, mas guardado e igual em todas as páginas. `valido` recusa o que foi gravado por outra versão. */
export function usePreferencia<T>(chave: string, padrao: T, valido: (v: unknown) => boolean): [T, (v: T) => void] {
  const agora = () => ler(chave)
  const v = useSyncExternalStore(assinar, agora, agora)
  const gravar = (novo: T) => {
    lidos.set(chave, novo)
    try {
      localStorage.setItem(PREFIXO + chave, JSON.stringify(novo))
    } catch {
      // navegador sem armazenamento: vale até fechar a página
    }
    ouvintes.forEach((f) => f())
  }
  return [v !== null && valido(v) ? (v as T) : padrao, gravar]
}

export const ehNumero = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
export const ehTexto = (v: unknown) => typeof v === 'string'
