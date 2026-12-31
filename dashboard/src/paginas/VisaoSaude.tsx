import { useMemo, useState } from 'react'
import { useDados } from '@/dados/contexto'
import { CardPainel, LinhaValor, Vazio } from '@/componentes/base'
import { Opcoes } from '@/componentes/Campos'
import { Chip } from '@/componentes/Listas'
import type { Reserva } from '@/calc/metas'
import { saude, type Marco, type Nivel, type Respostas, type StatusMarco } from '@/calc/saude'
import { CHIP } from '@/lib/cores'
import { comPct, dataLonga, emLista, formatarPct } from '@/lib/formato'
import { noBrasil, t, tn } from '@/lib/idioma'
import { useIndependencia } from '@/lib/independencia'
import { emMeses } from '@/lib/nomes'
import { usePreferencia } from '@/lib/preferencias'

const NIVEIS: { nome: string; cor: string; fundo: string }[] = [
  { nome: t('Crítico'), cor: '#f43f5e', fundo: '#fde8ec' },
  { nome: t('Sobrevivência'), cor: '#fbbf24', fundo: '#fef3cd' },
  { nome: t('Estabilidade'), cor: '#35e0a7', fundo: '#e3faf2' },
  { nome: t('Acumulação'), cor: '#2563eb', fundo: '#e8effe' },
  { nome: t('Independência'), cor: '#7c3aed', fundo: '#f0e9fe' },
]
const STATUS: Record<StatusMarco, { nome: string; cor: string; fundo: string }> = {
  concluido: { nome: t('Concluído'), ...CHIP.verde }, andamento: { nome: t('Em Andamento'), ...CHIP.azul }, confirmar: { nome: t('A Confirmar'), cor: '#1f2937', fundo: CHIP.amarelo.fundo }, pendente: { nome: t('Pendente'), ...CHIP.cinza },
}
const feitos = (marcos: Marco[]) => marcos.filter((m) => m.status === 'concluido').length
const respostasValidas = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every((x) => typeof x === 'boolean')

function resumo(marcos: Marco[]): string {
  const conta = (s: StatusMarco) => marcos.filter((m) => m.status === s).length
  return [
    tn(marcos.length, '{k} de {n} concluído', '{k} de {n} concluídos', { k: conta('concluido') }),
    conta('andamento') && t('{n} em andamento', { n: conta('andamento') }),
    conta('confirmar') && t('{n} a confirmar', { n: conta('confirmar') }),
    conta('pendente') && tn(conta('pendente'), '{n} pendente', '{n} pendentes'),
  ]
    .filter(Boolean)
    .join(' · ')
}

export function SecaoSaude({ r, hoje }: { r: Reserva; hoje: string }) {
  const { dados } = useDados()
  const { i } = useIndependencia(dados, hoje)
  const [respostas, setRespostas] = usePreferencia<Respostas>('saude', {}, respostasValidas)
  const s = useMemo(() => saude(dados, hoje, r, i, respostas), [dados, hoje, r, i, respostas])
  const [escolhida, setEscolhida] = useState<number | null>(null)
  const [perguntando, setPerguntando] = useState<Marco | null>(null)

  if (s.nivel === null)
    return (
      <CardPainel titulo={t('Nível de Saúde Financeira')} subtitulo={t('Os 5 Níveis de Evolução')}>
        <Vazio>{t('O nível aparece quando houver um mês fechado de lançamentos.')}</Vazio>
      </CardPainel>
    )

  const nivel: Nivel = s.nivel
  const atual = NIVEIS[nivel - 1]
  const proximo = nivel < 5 ? { n: nivel + 1, nome: NIVEIS[nivel].nome, marcos: s.passagens[nivel - 1] } : null
  const aba = escolhida ?? Math.min(3, nivel - 1)
  const marcos = s.passagens[aba]
  const responder = (valor: boolean) => {
    setRespostas({ ...respostas, [perguntando!.id]: valor })
    setPerguntando(null)
  }
  const pct = (v: number | null) => (v === null ? '–' : formatarPct(v))
  return (
    <div className="flex flex-wrap gap-4">
      <CardPainel titulo={t('Nível de Saúde Financeira')} subtitulo={t('Os 5 Níveis de Evolução · Posição em {data}', { data: dataLonga(hoje) })} className="flex-[4_1_320px]">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] text-[20px] font-bold" style={{ background: atual.fundo }}>
            {nivel}
          </span>
          <span className="flex flex-col gap-0.5">
            <span className="text-[21px] leading-tight font-semibold">{atual.nome}</span>
            <span className="text-[12.5px] text-[#4b5563]">{proximo ? t('Próximo: Nível {n} · {nome}', { n: proximo.n, nome: proximo.nome }) : t('O nível mais alto. Agora, é manter.')}</span>
          </span>
        </div>
        <div role="img" aria-label={t('Nível {n} de 5: {nome}', { n: nivel, nome: atual.nome })} className="flex gap-1.5">
          {NIVEIS.map((x, k) => (
            <div key={x.nome} className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="h-2.5 rounded-md" style={{ background: k < nivel ? x.cor : '#eef1f6', boxShadow: k === nivel - 1 ? '0 0 0 2px #ffffff, 0 0 0 4px #1f2937' : undefined }} />
              <span className={`text-center text-[11.5px] ${k === nivel - 1 ? 'font-bold' : 'text-[#4b5563]'}`}>{k + 1}</span>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-[12px] text-[#4b5563]">
          {NIVEIS.map((x, k) => (
            <span key={x.nome} className={k === nivel - 1 ? 'font-bold text-[#1f2937]' : undefined}>
              {k + 1} · {x.nome}
            </span>
          ))}
        </div>
        {proximo && (
          <div className="flex flex-col gap-1.5">
            <LinhaValor rotulo={t('Marcos para o Nível {n}', { n: proximo.n })} valor={`${t('{a} de {b}', { a: feitos(proximo.marcos), b: proximo.marcos.length })} ${comPct(feitos(proximo.marcos), proximo.marcos.length)}`} />
            <div className="h-2 rounded-md bg-[#e3faf2]">
              <div className="h-full rounded-md bg-[#047857]" style={{ width: `${(feitos(proximo.marcos) / proximo.marcos.length) * 100}%` }} />
            </div>
          </div>
        )}
        <div className="flex flex-col gap-2 border-t border-[#e2e8f0] pt-2.5">
          {proximo && s.faltam.length > 0 && (
            <div className="text-[13px] leading-normal text-[#4b5563]">
              {t('Falta para o Nível {n}:', { n: proximo.n })} <b className="font-semibold text-[#1f2937]">{emLista(s.faltam.map((m) => m.titulo))}</b>
            </div>
          )}
          <LinhaValor rotulo={t('Balanço sobre a Receita')} detalhe={t('3 últimos meses fechados')} valor={pct(s.indicadores.sobra)} />
          <LinhaValor rotulo={t('Reserva de Emergência')} valor={r.custo ? emMeses(r.protecao) : '–'} />
          <LinhaValor rotulo={t('Renda Comprometida com Crédito')} detalhe={t('Dívidas e parcelas do próximo mês')} valor={pct(s.indicadores.credito)} />
          <LinhaValor rotulo={t('Renda Passiva sobre o Custo de Vida')} detalhe={t('4% ao ano do investido, mais aluguéis')} valor={pct(s.indicadores.passiva)} />
        </div>
        <span className="mt-auto text-[12px] leading-normal text-[#64748b]">{t('O nível é o maior estágio com todos os marcos de entrada concluídos. Itens a confirmar não seguram o nível: responda em Informar, na tabela ao lado.')}</span>
      </CardPainel>

      <CardPainel
        titulo={t('Marcos de Cada Nível')}
        subtitulo={`${t('Para Chegar ao Nível {n} · {nome}', { n: aba + 2, nome: NIVEIS[aba + 1].nome })} · ${resumo(marcos)}`}
        controles={
          <Opcoes
            rotulo={t('Passagem de Nível')}
            valor={aba}
            onChange={(k) => {
              setEscolhida(k)
              setPerguntando(null)
            }}
            opcoes={s.passagens.map((p, k) => ({ valor: k, rotulo: t('Nível {a} → {b} ({k}/{n})', { a: k + 1, b: k + 2, k: feitos(p), n: p.length }) }))}
          />
        }
        className="flex-[8_1_520px]"
      >
        {perguntando && (
          <div role="group" aria-label={perguntando.titulo} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1f2937] px-4 py-3.5">
            <div className="min-w-0 flex-[1_1_280px]">
              <h3 className="m-0 text-[14.5px] font-semibold">{perguntando.titulo}</h3>
              <p className="m-0 mt-0.5 text-[12.5px] leading-normal text-[#4b5563]">{perguntando.pergunta}</p>
            </div>
            <span className="inline-flex flex-wrap gap-2">
              <button type="button" className="btn-s" onClick={() => setPerguntando(null)}>
                {t('Cancelar')}
              </button>
              <button type="button" className="btn-s" onClick={() => responder(false)}>
                {t('Não')}
              </button>
              <button type="button" className="btn-s" onClick={() => responder(true)}>
                {t('Sim')}
              </button>
            </span>
          </div>
        )}
        <div className="tscroll">
          <table className="dt">
            <thead>
              <tr>
                <th className="c0" scope="col" style={{ minWidth: 240 }}>
                  {t('Marco')}
                </th>
                <th scope="col" style={{ textAlign: 'left', minWidth: 230 }}>
                  {t('Nos Seus Dados')}
                </th>
                <th scope="col" style={{ textAlign: 'left' }}>
                  {t('Status')}
                </th>
              </tr>
            </thead>
            <tbody>
              {marcos.map((m, k) => (
                <tr key={m.id}>
                  <th className="c0" scope="row" style={{ whiteSpace: 'normal' }}>
                    <span className="flex items-start gap-2.5">
                      <span className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[7px] bg-[#eef1f6] text-[12px] font-semibold">{k + 1}</span>
                      <span className="flex flex-col gap-0.5">
                        <span className="font-semibold">{m.titulo}</span>
                        <span className="text-[12px] leading-snug text-[#4b5563]">{m.descricao}</span>
                      </span>
                    </span>
                  </th>
                  <td style={{ textAlign: 'left', whiteSpace: 'normal' }}>{m.dados}</td>
                  <td style={{ textAlign: 'left' }}>
                    <span className="inline-flex flex-col items-start gap-1.5">
                      <Chip cor={STATUS[m.status].cor} fundo={STATUS[m.status].fundo}>
                        {STATUS[m.status].nome}
                      </Chip>
                      {m.pergunta && (
                        <button type="button" className="btn-s" style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }} aria-label={`${t(m.status === 'confirmar' ? 'Informar' : 'Alterar')}: ${m.titulo}`} onClick={() => setPerguntando(m)}>
                          {t(m.status === 'confirmar' ? 'Informar' : 'Alterar')}
                        </button>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <span className="text-[12px] leading-normal text-[#64748b]">
          {noBrasil()
            ? t('Modelo de planejamento, não norma: para o diagnóstico de crédito, veja também o Registrato, do Banco Central. As suas respostas ficam guardadas só neste navegador.')
            : t('Modelo de planejamento, não norma. As suas respostas ficam guardadas só neste navegador.')}
        </span>
      </CardPainel>
    </div>
  )
}
