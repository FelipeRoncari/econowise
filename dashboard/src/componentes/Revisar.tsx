import { useMemo } from 'react'
import { Popover } from 'radix-ui'
import { AlertTriangle, Check, ClipboardCheck } from 'lucide-react'
import type { Dados, Lancamento, TipoLancamento } from '@/dados/carregar'
import { useDados } from '@/dados/contexto'
import { foraDosTotais, noPeriodo, soma } from '@/calc/financas'
import { codigoDestino, pendentes, semConta, type Destino, type Pendente } from '@/calc/pendentes'
import { CHIP } from '@/lib/cores'
import { dataLonga, formatarInteiro, formatarValor } from '@/lib/formato'
import { t, tn } from '@/lib/idioma'
import { usePreferencia } from '@/lib/preferencias'
import { Aviso, CardPainel } from './base'
import { CampoLista, Marcador, type OpcaoLista } from './Campos'
import { Chip } from './Listas'
import { BotaoCopiar } from './Pedido'

/** O que a pessoa respondeu para um grupo. O dashboard não grava: o texto copiado leva as respostas ao Claude. */
type Resposta = { destino: string; regra: boolean; estado: 'aberto' | 'confirmado' | 'ignorado' }
type Respostas = Record<string, Resposta>
const valida = (v: unknown): boolean =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every((r) => !!r && typeof (r as Resposta).destino === 'string' && typeof (r as Resposta).regra === 'boolean' && ['aberto', 'confirmado', 'ignorado'].includes((r as Resposta).estado))

const NOME_TIPO: Record<TipoLancamento, string> = { receita: t('Receita'), despesa: t('Despesa'), movimentacao: t('Movimentação'), investimento: t('Investimento') }
const lerDestino = (codigo: string): Destino => {
  const [tipo, categoria, subcategoria] = codigo.split('|')
  return { tipo: tipo as TipoLancamento, categoria, subcategoria }
}
const textoDestino = (x: Destino) => `${x.categoria} › ${x.subcategoria}`

/** Tudo o que serve para uma entrada ou para uma saída. Movimentação serve para as duas. */
function destinos(d: Dados, entrada: boolean): OpcaoLista[] {
  const tipo = entrada ? 'receita' : 'despesa'
  return [
    ...d.subcategorias.filter((s) => s.tipo === tipo).map((s) => ({ valor: `${tipo}|${s.categoria}|${s.subcategoria}`, rotulo: s.subcategoria, grupo: s.categoria })),
    ...d.movimentacoes.map((m) => ({ valor: `movimentacao|${m.grupo}|${m.movimentacao}`, rotulo: m.movimentacao, grupo: `${m.grupo} · ${NOME_TIPO.movimentacao}` })),
  ]
}

const nomeDoGrupo = (g: Pendente) => semConta(g.linhas[0].descricao)
const quantia = (g: Pendente) => tn(g.linhas.length, '{n} lançamento, {valor}', '{n} lançamentos, {valor}', { valor: formatarValor(g.soma) })

function useRespostas() {
  const { dados } = useDados()
  const grupos = useMemo(() => pendentes(dados), [dados])
  const [todas, setTodas] = usePreferencia<Respostas>('revisar', {}, valida)
  const de = (g: Pendente): Resposta => todas[g.chave] ?? { destino: g.sugestoes[0] ? codigoDestino(g.sugestoes[0]) : '', regra: true, estado: 'aberto' }
  /** Resposta de grupo que já foi gravado sai junto. */
  const mudar = (novas: Respostas) => setTodas(Object.fromEntries(grupos.filter((g) => novas[g.chave] ?? todas[g.chave]).map((g) => [g.chave, novas[g.chave] ?? todas[g.chave]])))
  return { grupos, de, mudar, abertos: grupos.filter((g) => de(g).estado === 'aberto'), prontos: grupos.filter((g) => de(g).estado === 'confirmado') }
}

function pedido(prontos: Pendente[], de: (g: Pendente) => Resposta): string {
  const itens = prontos.map((g, i) => {
    const r = de(g)
    const x = lerDestino(r.destino)
    return [
      `${i + 1}. ${nomeDoGrupo(g)} (${quantia(g)})`,
      `   ${NOME_TIPO[x.tipo]}: ${textoDestino(x)}. ${t(r.regra ? 'Criar regra para os próximos parecidos.' : 'Só estes, sem criar regra.')}`,
      `   ids: ${g.linhas.map((l) => l.id).join(' ')}`,
    ].join('\n')
  })
  return [t('EconoWise, gravar estas classificações:'), ...itens].join('\n')
}

function Item({ g, r, opcoes, mudar }: { g: Pendente; r: Resposta; opcoes: OpcaoLista[]; mudar: (r: Resposta) => void }) {
  const datas = g.linhas.map((l) => l.data)
  const parcela = g.linhas.at(-1)!.parcela
  return (
    <li className="flex flex-col gap-2.5 rounded-xl border border-[#e2e8f0] p-3">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-[13.5px] font-semibold break-words">{nomeDoGrupo(g)}</span>
          <span className="block text-[11.5px] text-[#64748b]">
            {[datas[0] === datas.at(-1) ? dataLonga(datas[0]) : t('{inicio} a {fim}', { inicio: dataLonga(datas[0]), fim: dataLonga(datas.at(-1)!) }), g.linhas[0].instituicao, parcela && t('Parcela {n}', { n: parcela }), g.linhas.length > 1 && tn(g.linhas.length, '{n} lançamento', '{n} lançamentos')].filter(Boolean).join(' · ')}
          </span>
        </span>
        <b className="num shrink-0 text-[13.5px] font-semibold">{formatarValor(g.soma)}</b>
      </div>
      {r.estado === 'aberto' ? (
        <>
          {g.sugestoes.length > 0 && (
            <div role="group" aria-label={t('Sugestões')} className="flex flex-col">
              {g.sugestoes.map((s) => (
                <button key={codigoDestino(s)} type="button" className="opt justify-between gap-3" aria-pressed={r.destino === codigoDestino(s)} onClick={() => mudar({ ...r, destino: codigoDestino(s) })}>
                  <span>{textoDestino(s)}</span>
                  <span className="shrink-0 text-[11.5px] font-normal text-[#64748b]">{tn(s.vezes, 'usada {n} vez', 'usada {n} vezes')}</span>
                </button>
              ))}
            </div>
          )}
          <CampoLista rotulo={t(g.sugestoes.length ? 'Outra Categoria e Subcategoria' : 'Categoria e Subcategoria')} valor={r.destino} onChange={(destino) => mudar({ ...r, destino })} opcoes={[...(r.destino ? [] : [{ valor: '', rotulo: t('Escolha') }]), ...opcoes]} />
          <Marcador marcado={r.regra} onChange={(regra) => mudar({ ...r, regra })}>
            {t('Aplicar a Lançamentos Parecidos')}
          </Marcador>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-s" onClick={() => mudar({ ...r, estado: 'ignorado' })}>
              {t('Ignorar')}
            </button>
            <button type="button" className="btn-s" disabled={!r.destino} onClick={() => mudar({ ...r, estado: 'confirmado' })}>
              {t('Confirmar')}
            </button>
          </div>
        </>
      ) : (
        <div className="flex items-center justify-between gap-3 text-[12.5px]">
          <span className={r.estado === 'confirmado' ? 'text-[#047857]' : 'text-[#64748b]'}>{r.estado === 'confirmado' ? textoDestino(lerDestino(r.destino)) : t('Ignorado por enquanto')}</span>
          <button type="button" className="btn-s" onClick={() => mudar({ ...r, estado: 'aberto' })}>
            {t('Desfazer')}
          </button>
        </div>
      )}
    </li>
  )
}

/** Situação e botão "Revisar", que abre o painel "Itens para Confirmar". `chip={false}`: só o botão. */
export function Revisar({ chip = true }: { chip?: boolean }) {
  const { dados } = useDados()
  const { grupos, de, mudar, abertos, prontos } = useRespostas()
  const opcoes = useMemo(() => ({ entrada: destinos(dados, true), saida: destinos(dados, false) }), [dados])
  if (!grupos.length)
    return (
      <Chip {...CHIP.verde}>
        <Check size={14} strokeWidth={2.6} aria-hidden />
        {t('Tudo Confirmado')}
      </Chip>
    )
  const comSugestao = abertos.filter((g) => de(g).destino)
  return (
    <span className="inline-flex flex-wrap items-center gap-2.5">
      {chip && (
        <Chip cor="#1f2937" fundo={abertos.length ? CHIP.amarelo.fundo : CHIP.azul.fundo}>
          {abertos.length ? <AlertTriangle size={14} aria-hidden /> : <ClipboardCheck size={14} aria-hidden />}
          {abertos.length ? tn(abertos.length, '{n} Item para Confirmar', '{n} Itens para Confirmar') : prontos.length ? tn(prontos.length, '{n} Resposta para Gravar', '{n} Respostas para Gravar') : tn(grupos.length, '{n} Item Ignorado', '{n} Itens Ignorados')}
        </Chip>
      )}
      <Popover.Root>
        <Popover.Trigger asChild>
          <button type="button" className="btn-s">
            {t('Revisar')}
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content align="end" sideOffset={8} collisionPadding={16} className="z-50 flex max-h-[min(720px,88vh)] w-[min(520px,94vw)] flex-col rounded-2xl border border-[#e2e8f0] bg-white shadow-[0_12px_32px_rgba(31,41,55,.16)]">
            <div className="border-b border-[#e2e8f0] p-4">
              <h3 className="m-0 text-[15px] font-semibold">{t('Itens para Confirmar')}</h3>
              <p className="m-0 mt-0.5 text-[12.5px] text-[#4b5563]">
                {t('Itens sem Classificação de Categoria e Subcategoria')} · {tn(abertos.length, '{n} Pendente', '{n} Pendentes')}
                <br />
                {t('Ficam fora dos totais até você confirmar.')}
              </p>
            </div>
            <ul className="m-0 flex min-h-0 flex-1 list-none flex-col gap-2.5 overflow-y-auto p-4">
              {grupos.map((g) => (
                <Item key={g.chave} g={g} r={de(g)} opcoes={g.entrada ? opcoes.entrada : opcoes.saida} mudar={(r) => mudar({ [g.chave]: r })} />
              ))}
            </ul>
            <div className="flex flex-col gap-2.5 border-t border-[#e2e8f0] p-4">
              <span className="text-[12.5px] leading-normal text-[#4b5563]">{t('Ao terminar, copie as respostas e cole na conversa com o Claude. Ele grava, e os números se atualizam.')}</span>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {comSugestao.length > 0 && (
                  <button type="button" className="btn-s" onClick={() => mudar(Object.fromEntries(comSugestao.map((g) => [g.chave, { ...de(g), estado: 'confirmado' as const }])))}>
                    {t('Confirmar Todas as Sugestões')}
                  </button>
                )}
                {prontos.length > 0 && <BotaoCopiar texto={pedido(prontos, de)} rotulo={t('Copiar Respostas ({n})', { n: prontos.length })} />}
              </div>
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </span>
  )
}

/** Avisa que os totais da página não contam o que falta classificar no período. `quais`: só o que mudaria os números dela. `naFatura`: página de cartões, onde a fatura já conta tudo. */
export function AvisoPendentes({ quais, naFatura = false }: { quais: (l: Lancamento) => boolean; naFatura?: boolean }) {
  const { dados, periodo } = useDados()
  const fora = useMemo(() => dados.lancamentos.filter((l) => foraDosTotais(l) && noPeriodo(l.data, periodo) && quais(l)), [dados, periodo, quais])
  if (!fora.length) return null
  const campos = { valor: formatarValor(soma(fora, (l) => Math.abs(l.valor))) }
  return (
    <Aviso acao={<Revisar chip={false} />}>
      {naFatura
        ? tn(fora.length, '{n} compra sem classificação no período ({valor}) está na fatura, mas fora dos gastos por cartão e por categoria até você confirmar o que é.', '{n} compras sem classificação no período ({valor}) estão nas faturas, mas fora dos gastos por cartão e por categoria até você confirmar o que são.', campos)
        : tn(fora.length, '{n} lançamento sem classificação no período ({valor}) está fora dos totais desta página até você confirmar o que é.', '{n} lançamentos sem classificação no período ({valor}) estão fora dos totais desta página até você confirmar o que são.', campos)}
    </Aviso>
  )
}

/** Card com os pendentes; o botão abre o mesmo painel. */
export function ParaClassificar({ className }: { className?: string }) {
  const { dados } = useDados()
  const { grupos, abertos } = useRespostas()
  return (
    <CardPainel titulo={t('Para Classificar')} subtitulo={t('Itens sem Classificação de Categoria e Subcategoria')} controles={grupos.length ? <Revisar /> : undefined} className={className}>
      {grupos.length ? (
        <ul className="m-0 flex max-h-[380px] list-none flex-col overflow-y-auto p-0 text-[13px]">
          {(abertos.length ? abertos : grupos).map((g) => (
            <li key={g.chave} className="flex items-center justify-between gap-3 border-b border-[#eef1f6] py-2.5 last:border-0">
              <span className="min-w-0">
                <span className="block truncate font-medium">{nomeDoGrupo(g)}</span>
                <span className="block truncate text-[11.5px] text-[#64748b]">
                  {dataLonga(g.linhas.at(-1)!.data)} · {g.linhas[0].instituicao}
                  {g.linhas.length > 1 && ` · ${tn(g.linhas.length, '{n} lançamento', '{n} lançamentos')}`}
                </span>
              </span>
              <b className="num shrink-0 font-semibold">{formatarValor(g.soma)}</b>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center">
          <Revisar />
          <span className="text-[13px] text-[#64748b]">{t('Todos os {q} lançamentos estão classificados.', { q: formatarInteiro(dados.lancamentos.length) })}</span>
        </div>
      )}
    </CardPainel>
  )
}
