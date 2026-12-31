import { useState } from 'react'
import { Popover } from 'radix-ui'
import { Check, Copy, Plus } from 'lucide-react'
import { t } from '@/lib/idioma'
import { CampoLista, CampoTexto } from './Campos'

/** Copia o texto; sem permissão do navegador, devolve false e a pessoa copia da caixa. */
async function copiar(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto)
    return true
  } catch {
    return false
  }
}

/** Botão que copia um texto e confirma. */
export function BotaoCopiar({ texto, rotulo, className = 'btn btn-p' }: { texto: string; rotulo: string; className?: string }) {
  const [estado, setEstado] = useState<'' | 'copiado' | 'falhou'>('')
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        className={className}
        onClick={() => {
          void copiar(texto).then((ok) => {
            setEstado(ok ? 'copiado' : 'falhou')
            setTimeout(() => setEstado(''), 2500)
          })
        }}
      >
        {estado === 'copiado' ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
        {estado === 'copiado' ? t('Copiado') : rotulo}
      </button>
      {estado === 'falhou' && (
        <span role="status" className="text-[12px] text-[#b45309]">
          {t('O navegador não deixou copiar. Selecione o texto.')}
        </span>
      )}
    </span>
  )
}

export type CampoPedido = { chave: string; rotulo: string; tipo?: 'text' | 'date'; opcoes?: string[]; dica?: string; opcional?: boolean }

/**
 * Botão "Nova Meta", "Nova Dívida"... O dashboard só lê os arquivos: o formulário monta o pedido, e quem confere e grava é o Claude,
 * na conversa.
 */
export function BotaoPedido({ rotulo, titulo, pedido, campos }: { rotulo: string; titulo: string; pedido: string; campos: CampoPedido[] }) {
  const [v, setV] = useState<Record<string, string>>({})
  const valor = (c: CampoPedido) => v[c.chave] ?? c.opcoes?.[0] ?? ''
  const texto = [pedido, ...campos.filter((c) => valor(c).trim()).map((c) => `${c.rotulo}: ${valor(c).trim()}`)].join('\n')
  const falta = campos.some((c) => !c.opcional && !valor(c).trim())
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" className="btn-s">
          <Plus size={14} aria-hidden />
          {rotulo}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          collisionPadding={16}
          className="z-50 flex max-h-[min(760px,88vh)] w-[min(420px,92vw)] flex-col gap-3 rounded-2xl border border-[#e2e8f0] bg-white p-4 shadow-[0_12px_32px_rgba(31,41,55,.16)]"
        >
          <h3 className="m-0 text-[15px] font-semibold">{titulo}</h3>
          <p className="m-0 text-[12.5px] leading-normal text-[#4b5563]">{t('Preencha, copie o pedido e cole na conversa com o Claude. Ele confere e grava.')}</p>
          <div className="-m-1 grid min-h-0 flex-1 grid-cols-2 gap-2.5 overflow-y-auto p-1">
            {campos.map((c) =>
              c.opcoes ? (
                <CampoLista key={c.chave} rotulo={c.rotulo} valor={valor(c)} onChange={(x) => setV({ ...v, [c.chave]: x })} opcoes={c.opcoes.map((o) => ({ valor: o, rotulo: o }))} dica={c.dica} />
              ) : (
                <CampoTexto key={c.chave} rotulo={c.rotulo} valor={valor(c)} onChange={(x) => setV({ ...v, [c.chave]: x })} tipo={c.tipo} dica={c.dica ?? (c.opcional ? t('Opcional') : undefined)} />
              ),
            )}
          </div>
          <pre className="m-0 max-h-[130px] shrink-0 overflow-auto rounded-xl bg-[#f4f5fa] p-3 font-sans text-[12px] leading-normal whitespace-pre-wrap select-all">{texto}</pre>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] text-[#64748b]">{falta ? t('Faltam campos: o Claude vai perguntar.') : ''}</span>
            <BotaoCopiar texto={texto} rotulo={t('Copiar Pedido')} />
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
