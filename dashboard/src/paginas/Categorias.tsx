import { useMemo, useState, type ReactNode } from 'react'
import { AlertTriangle, FolderTree, Lock, Tags, Wand2 } from 'lucide-react'
import { useDados } from '@/dados/contexto'
import { TabelaArvore, type NoArvore } from '@/componentes/Arvore'
import { BarraRodape, Cabecalho, CardKpi, CardPainel, Explicacao, Secao } from '@/componentes/base'
import { Marcador, Opcoes } from '@/componentes/Campos'
import { FiltroPeriodo } from '@/componentes/FiltroPeriodo'
import { Chip } from '@/componentes/Listas'
import { BotaoPedido } from '@/componentes/Pedido'
import { TabelaItens, type ColunaItem } from '@/componentes/TabelaItens'
import { Topicos } from '@/componentes/Texto'
import { ehAporte, ehDespesa, noPeriodo, soma, valorAbs } from '@/calc/financas'
import { orcamentos } from '@/calc/orcamento'
import { posicoes } from '@/calc/posicoes'
import { porRegra } from '@/calc/regras'
import type { Lancamento, Regra } from '@/dados/carregar'
import { CHIP, CORES_PLANO, FUTURO, SEGMENTOS, corDaClasse } from '@/lib/cores'
import { mesDe, mesesDoIntervalo } from '@/lib/datas'
import { SIMBOLO, comPct, dataCurta, formatarInteiro, formatarPct, formatarValor, formatarValorInteiro } from '@/lib/formato'
import { noBrasil, nome, t, tn } from '@/lib/idioma'
import { intervalo } from '@/lib/periodos'

const R = formatarValorInteiro
const CINZA = '#4b5563'
type Aba = 'despesa' | 'receita' | 'investimento' | 'movimentacao'

function NomeComDescricao({ nome: n, descricao, bloqueada }: { nome: string; descricao?: string; bloqueada?: boolean }) {
  return (
    <span className="block min-w-0">
      <span className="flex items-center gap-1.5">
        <span className="truncate">{n}</span>
        {bloqueada && <Lock size={12} color="#94a3b8" role="img" aria-label={t('Item bloqueado')} className="shrink-0" />}
      </span>
      {descricao && (
        <span className="block truncate text-[11.5px] font-normal text-[#64748b]" title={descricao}>
          {descricao}
        </span>
      )}
    </span>
  )
}

type Uso = { n: number; valor: number }
const nada: Uso = { n: 0, valor: 0 }

function Estrutura({ hoje }: { hoje: string }) {
  const { dados, periodo } = useDados()
  const [aba, setAba] = useState<Aba>('despesa')
  const [soUsados, setSoUsados] = useState(false)
  const uso = useMemo(() => {
    const m = new Map<string, Uso>()
    const mais = (k: string, v: number) => m.set(k, { n: (m.get(k)?.n ?? 0) + 1, valor: (m.get(k)?.valor ?? 0) + v })
    for (const l of dados.lancamentos) {
      if (!l.categoria || !noPeriodo(l.data, periodo)) continue
      mais(`${l.tipo}|${l.categoria}`, valorAbs(l))
      mais(`${l.tipo}|${l.categoria}|${l.subcategoria}`, valorAbs(l))
    }
    return m
  }, [dados, periodo])
  const usoDe = (...k: string[]) => uso.get(k.join('|')) ?? nada
  const ps = useMemo(() => posicoes(dados, hoje), [dados, hoje])
  const plano = useMemo(() => orcamentos(dados).doMes(mesDe(hoje)), [dados, hoje])

  const tabela = (): { colunas: string[]; niveis: string[]; nos: NoArvore[]; total: ReactNode[]; bloqueados: number } => {
    if (aba === 'investimento') {
      const total = ps.reduce((s, p) => s + p.saldo, 0)
      const saldoDe = (f: (p: (typeof ps)[number]) => boolean) => ps.filter(f).reduce((s, p) => s + p.saldo, 0)
      const valor = (v: number) => [v ? R(v) : '–', v ? comPct(v, total) : '–']
      const vazias = ['', '', '', '', '', '']
      return {
        colunas: [t('Saldo ({simbolo})', { simbolo: SIMBOLO }), t('Na Carteira (%)'), t('Risco'), t('Serve para Reserva'), t('Indexador'), t('Liquidez Típica'), t('Tributação'), t('Garantia')],
        niveis: [t('Classe'), t('Tipo'), t('Ativo')],
        total: [R(total), comPct(total, total), ...vazias],
        bloqueados: dados.classes.filter((c) => c.bloqueada === 'sim').length + dados.tipos.filter((x) => x.bloqueado === 'sim').length,
        nos: dados.classes
          .map((c): NoArvore & { usado: boolean } => ({
            id: c.classe, nome: <NomeComDescricao nome={nome(c.classe)} descricao={c.descricao} bloqueada={c.bloqueada === 'sim'} />, rotulo: nome(c.classe), cor: corDaClasse(c.cor), usado: saldoDe((p) => p.ativo.classe === c.classe) > 0,
            celulas: [...valor(saldoDe((p) => p.ativo.classe === c.classe)), ...vazias],
            filhos: dados.tipos
              .filter((x) => x.classe === c.classe && (!soUsados || ps.some((p) => p.ativo.tipo === x.tipo)))
              .map((x) => ({
                id: `${c.classe}|${x.tipo}`, nome: <NomeComDescricao nome={nome(x.tipo)} descricao={x.descricao} bloqueada={x.bloqueado === 'sim'} />, rotulo: nome(x.tipo),
                celulas: [...valor(saldoDe((p) => p.ativo.tipo === x.tipo)), nome(x.risco), nome(x.pode_compor_reserva), nome(x.indexador), x.liquidez_tipica, x.tributacao, x.garantia],
                filhos: ps.filter((p) => p.ativo.tipo === x.tipo).map((p) => ({ id: p.ativo.id, nome: p.ativo.nome, rotulo: p.ativo.nome, celulas: [...valor(p.saldo), ...vazias] })),
              })),
          }))
          .filter((x) => !soUsados || x.usado),
      }
    }
    if (aba === 'movimentacao') {
      const grupos = [...new Set(dados.movimentacoes.map((m) => m.grupo))]
      return {
        colunas: [t('Tratamento'), t('Saldo no Período ({simbolo})', { simbolo: SIMBOLO }), t('Lançamentos')],
        niveis: [t('Grupo'), t('Movimentação')],
        total: ['', '', formatarInteiro(grupos.reduce((s, g) => s + usoDe('movimentacao', g).n, 0))],
        bloqueados: dados.movimentacoes.filter((m) => m.bloqueada === 'sim').length,
        nos: grupos
          .filter((g) => !soUsados || usoDe('movimentacao', g).n)
          .map((g) => ({
            id: g, nome: <NomeComDescricao nome={g} descricao={dados.movimentacoes.find((m) => m.grupo === g)?.descricao_grupo} />, rotulo: g,
            celulas: ['', usoDe('movimentacao', g).n ? R(usoDe('movimentacao', g).valor) : '–', usoDe('movimentacao', g).n || '–'],
            filhos: dados.movimentacoes
              .filter((m) => m.grupo === g && (!soUsados || usoDe('movimentacao', g, m.movimentacao).n))
              .map((m) => {
                const u = usoDe('movimentacao', g, m.movimentacao)
                return { id: `${g}|${m.movimentacao}`, nome: <NomeComDescricao nome={m.movimentacao} descricao={m.efeito} bloqueada={m.bloqueada === 'sim'} />, rotulo: m.movimentacao, celulas: [nome(m.tratamento), u.n ? R(u.valor) : '–', u.n || '–'] }
              }),
          })),
      }
    }
    const despesa = aba === 'despesa'
    const categorias = dados.categorias.filter((c) => c.tipo === aba)
    const total = categorias.reduce((s, c) => s + usoDe(aba, c.categoria).valor, 0)
    const orcado = (categoria: string, sub?: string) => {
      const itens = plano?.itens.filter((i) => i.categoria === categoria) ?? []
      const v = sub === undefined ? itens.reduce((s, i) => s + i.valor, 0) : itens.reduce((s, i) => s + (i.subs.get(sub) ?? 0), 0)
      return v ? R(v) : '–'
    }
    const valores = (u: Uso) => [u.n ? R(u.valor) : '–', u.n ? comPct(u.valor, total) : '–', u.n ? formatarInteiro(u.n) : '–']
    const comImposto = !despesa && noBrasil()
    return {
      colunas: [
        ...(despesa ? [t('Segmento'), t('Periodicidade'), t('Custo Essencial'), t('Orçado por Mês ({simbolo})', { simbolo: SIMBOLO }), t('Gasto no Período ({simbolo})', { simbolo: SIMBOLO })] : [t('Tipo de Renda'), t('Conta como Receita Prevista'), t('Régua 50/30/20'), t('Recebido no Período ({simbolo})', { simbolo: SIMBOLO })]),
        t('Participação (%)'), t('Lançamentos'), ...(comImposto ? [t('Imposto de Renda')] : []),
      ],
      niveis: [t('Categoria'), t('Subcategoria')],
      total: [...(despesa ? ['', '', '', plano ? R(plano.gastos) : '–'] : ['', '', '']), R(total), comPct(total, total), formatarInteiro(categorias.reduce((s, c) => s + usoDe(aba, c.categoria).n, 0)), ...(comImposto ? [''] : [])],
      bloqueados: categorias.filter((c) => c.bloqueada === 'sim').length + dados.subcategorias.filter((s) => s.tipo === aba && s.bloqueada === 'sim').length,
      nos: categorias
        .filter((c) => !soUsados || usoDe(aba, c.categoria).n)
        .map((c) => ({
          id: c.categoria, nome: <NomeComDescricao nome={c.categoria} descricao={c.descricao} bloqueada={c.bloqueada === 'sim'} />, rotulo: c.categoria, cor: c.cor || undefined,
          celulas: [...(despesa ? ['', '', '', orcado(c.categoria)] : ['', '', '']), ...valores(usoDe(aba, c.categoria)), ...(comImposto ? [''] : [])],
          filhos: dados.subcategorias
            .filter((s) => s.tipo === aba && s.categoria === c.categoria && (!soUsados || usoDe(aba, c.categoria, s.subcategoria).n))
            .map((s) => ({
              id: `${c.categoria}|${s.subcategoria}`, nome: <NomeComDescricao nome={s.subcategoria} descricao={s.descricao} bloqueada={s.bloqueada === 'sim'} />, rotulo: s.subcategoria,
              celulas: [
                ...(despesa
                  ? [
                      <span key="s" className="inline-flex items-center gap-1.5">
                        <span className="sq" style={{ background: CORES_PLANO[s.segmento] ?? '#cbd5e1' }} />
                        {nome(s.segmento)}
                      </span>,
                      nome(s.periodicidade), s.custo_essencial === 'sim' ? t('Sim') : t('Não'), orcado(c.categoria, s.subcategoria),
                    ]
                  : [nome(s.tipo_renda), nome(s.entra_receita_prevista), nome(s.entra_regua_50_30_20)]),
                ...valores(usoDe(aba, c.categoria, s.subcategoria)),
                ...(comImposto ? [<span key="i" className="inline-block max-w-[260px] truncate align-bottom" title={s.tratamento_ir}>{s.tratamento_ir}</span>] : []),
              ],
            })),
        })),
    }
  }
  const x = tabela()
  return (
    <CardPainel
      titulo={t('Estrutura de Categorias')}
      subtitulo={aba === 'investimento' ? t('Posição em {data}', { data: dataCurta(hoje) }) : intervalo(periodo.inicio, periodo.fim)}
      controles={
        <>
          <Opcoes
            rotulo={t('Tipo')}
            valor={aba}
            onChange={setAba}
            opcoes={[
              { valor: 'despesa', rotulo: t('Despesas') },
              { valor: 'receita', rotulo: t('Receitas') },
              { valor: 'investimento', rotulo: t('Investimentos') },
              { valor: 'movimentacao', rotulo: t('Movimentações') },
            ]}
          />
          <BotaoPedido
            rotulo={t('Pedir Mudança')}
            titulo={t('Mudar um Item')}
            pedido={t('EconoWise, mudar este item do cadastro:')}
            campos={[
              { chave: 'item', rotulo: t('Item') },
              { chave: 'mudanca', rotulo: t('Mudança'), opcoes: [t('Trocar o nome'), t('Trocar o segmento'), t('Trocar a periodicidade'), t('Contar ou não como custo essencial'), t('Excluir'), t('Outra')] },
              { chave: 'como', rotulo: t('Como Deve Ficar'), opcional: true, dica: t('Para excluir, diga para onde vão os lançamentos.') },
            ]}
          />
        </>
      }
    >
      <TabelaArvore
        key={aba}
        nos={x.nos}
        colunas={x.colunas}
        primeira={x.niveis.join(' · ')}
        niveis={x.niveis}
        total={{ nome: t('Total'), celulas: x.total }}
        altura={640}
        limite={60}
        nivelInicial={1}
        larguraNome={aba === 'movimentacao' ? 520 : 270}
        controles={
          <Marcador marcado={soUsados} onChange={setSoUsados}>
            {aba === 'investimento' ? t('Só Itens com Saldo') : t('Só Itens com Lançamentos')}
          </Marcador>
        }
      />
      <p className="m-0 flex items-start gap-1.5 text-[12px] leading-normal text-[#64748b]">
        <Lock size={12} aria-hidden className="mt-[3px] shrink-0" />
        {tn(x.bloqueados, '{n} item bloqueado nesta aba: não dá para renomear nem excluir. Os outros mudam em Pedir Mudança.', '{n} itens bloqueados nesta aba: não dá para renomear nem excluir. Os outros mudam em Pedir Mudança.')}
      </p>
    </CardPainel>
  )
}

const DESCRICAO_SEGMENTO: Record<string, [string, string]> = {
  Essenciais: [t('O mínimo para viver: moradia, comida básica, contas da casa, saúde e transporte da rotina. Base do custo essencial e da reserva.'), t('Necessidades')],
  Necessários: [t('Importantes, mas dá para ajustar: manutenção, educação, seguros, animais e serviços.'), t('Necessidades')],
  Supérfluos: [t('Escolhas de conforto e lazer: delivery, restaurantes, viagens, assinaturas e compras por desejo.'), t('Desejos')],
  Dívidas: [t('Parcelas e encargos de empréstimos, financiamentos e cartão.'), t('Necessidades')],
  [FUTURO]: [t('Aportes na reserva, em investimentos, previdência e metas. Não é despesa e não entra no Balanço.'), t('Futuro')],
}

function Segmentos({ hoje }: { hoje: string }) {
  const { dados, periodo } = useDados()
  const ls = dados.lancamentos.filter((l) => noPeriodo(l.data, periodo))
  const meses = mesesDoIntervalo(periodo.inicio, hoje).length || 1
  const despesas = ls.filter(ehDespesa)
  const total = soma(despesas)
  const blocos = [...SEGMENTOS.map(([s]) => s), FUTURO].map((s) => {
    const dele = s === FUTURO ? ls.filter(ehAporte) : despesas.filter((l) => l.segmento === s)
    const valor = s === FUTURO ? -soma(dele) : soma(dele)
    const subs = new Map<string, number>()
    for (const l of dele) subs.set(l.subcategoria, (subs.get(l.subcategoria) ?? 0) + Math.abs(l.valor))
    const cadastradas = s === FUTURO ? dados.movimentacoes.filter((m) => m.grupo === nome('Futuro · Aportes')).length : dados.subcategorias.filter((x) => x.tipo === 'despesa' && x.segmento === s).length
    return { s, valor, cadastradas, usadas: subs.size, maiores: [...subs].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n) }
  })
  return (
    <CardPainel titulo={t('Segmentos de Despesa')} subtitulo={t('Cada subcategoria pertence a um segmento, usado no orçamento, no custo essencial e na régua 50/30/20.')}>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))' }}>
        {blocos.map((b) => (
          <div key={b.s} className="flex flex-col gap-2 rounded-xl border border-[#e2e8f0] p-4 text-[12.5px] leading-normal text-[#4b5563]">
            <span className="flex items-center gap-2 text-[14px] font-semibold text-[#1f2937]">
              <span className="sq" style={{ background: CORES_PLANO[b.s] }} />
              {b.s === FUTURO ? t('Futuro') : nome(b.s)}
            </span>
            <span>{DESCRICAO_SEGMENTO[b.s][0]}</span>
            <span>
              {t('Régua 50/30/20:')} <b className="font-semibold text-[#1f2937]">{DESCRICAO_SEGMENTO[b.s][1]}</b>
            </span>
            <span>{b.s === FUTURO ? tn(b.cadastradas, '{n} movimentação, {k} com valor', '{n} movimentações, {k} com valor', { k: b.usadas }) : tn(b.cadastradas, '{n} subcategoria, {k} com gasto', '{n} subcategorias, {k} com gasto', { k: b.usadas })}</span>
            {b.maiores.length > 0 && <span>{t('Maiores: {nomes}', { nomes: b.maiores.join(', ') })}</span>}
            <span className="num mt-auto flex items-baseline justify-between gap-2 border-t border-[#eef1f6] pt-2">
              <b className="text-[15px] font-semibold text-[#1f2937]">{`${R(b.valor)}${b.s === FUTURO ? '' : ` ${comPct(b.valor, total)}`}`}</b>
              <span>{t('{valor}/mês', { valor: R(b.valor / meses) })}</span>
            </span>
          </div>
        ))}
      </div>
    </CardPainel>
  )
}

const TIPO: Record<string, { nome: string; cor: string; fundo: string }> = {
  despesa: { nome: t('Despesa'), ...CHIP.vermelho }, receita: { nome: t('Receita'), ...CHIP.verde }, movimentacao: { nome: t('Movimentação'), ...CHIP.cinza }, investimento: { nome: t('Investimento'), ...CHIP.azul },
}

function Regras({ contagem }: { contagem: Map<Regra, Lancamento[]> }) {
  const { dados, periodo } = useDados()
  const [soUsadas, setSoUsadas] = useState(false)
  const itens = useMemo(() => dados.regras.map((r, i) => ({ r, i, n: contagem.get(r)!.filter((l) => noPeriodo(l.data, periodo)).length })).sort((a, b) => b.n - a.n), [dados.regras, contagem, periodo])
  const cores = useMemo(() => new Map(dados.categorias.map((c) => [c.categoria, c.cor])), [dados.categorias])
  const lista = soUsadas ? itens.filter((x) => x.n) : itens
  const total = lista.reduce((s, x) => s + x.n, 0)
  const colunas: ColunaItem<(typeof itens)[number]>[] = [
    { titulo: t('Quando a Descrição Contém'), celula: ({ r }) => <code className="block max-w-[340px] truncate font-sans text-[12.5px] font-medium" title={r.contem}>{r.contem}</code>, ordem: ({ r }) => r.contem, total: tn(lista.length, '{n} Regra', '{n} Regras') },
    { titulo: t('Valor ({simbolo})', { simbolo: SIMBOLO }), celula: ({ r }) => (r.valor ? r.valor.split('-').map((v) => formatarValor(Number(v))).join(' a ') : t('Qualquer')), total: '' },
    { titulo: t('Tipo'), celula: ({ r }) => <Chip cor={TIPO[r.tipo]?.cor ?? CINZA} fundo={TIPO[r.tipo]?.fundo ?? '#eef1f6'}>{TIPO[r.tipo]?.nome ?? r.tipo}</Chip>, ordem: ({ r }) => r.tipo, esquerda: true, total: '' },
    {
      titulo: t('Categoria · Subcategoria'), esquerda: true, ordem: ({ r }) => `${r.categoria} ${r.subcategoria}`, total: '',
      celula: ({ r }) => (
        <span className="inline-flex items-center gap-2">
          <span className="sq" style={{ background: cores.get(r.categoria) ?? '#94a3b8' }} />
          {r.categoria} · {r.subcategoria}
        </span>
      ),
    },
    { titulo: t('Lançamentos no Período'), celula: (x) => (x.n ? formatarInteiro(x.n) : '–'), ordem: (x) => x.n, total: formatarInteiro(total) },
  ]
  return (
    <CardPainel
      titulo={t('Regras de Classificação Automática')}
      subtitulo={t('Quando a descrição do banco contém o texto, o lançamento vai direto para a categoria e a subcategoria.')}
      controles={
        <>
          <Marcador marcado={soUsadas} onChange={setSoUsadas}>
            {t('Só Regras com Lançamentos')}
          </Marcador>
          <BotaoPedido
            rotulo={t('Nova Regra')}
            titulo={t('Cadastrar Regra')}
            pedido={t('EconoWise, criar esta regra:')}
            campos={[
              { chave: 'contem', rotulo: t('Quando a Descrição Contém'), dica: t('Um pedaço do texto do banco, como PADARIA SOL.') },
              { chave: 'destino', rotulo: t('Categoria · Subcategoria'), opcoes: [...dados.subcategorias.map((s) => `${s.categoria} · ${s.subcategoria}`), ...dados.movimentacoes.map((m) => `${m.grupo} · ${m.movimentacao}`)] },
              { chave: 'valor', rotulo: t('Só com Este Valor ({simbolo})', { simbolo: SIMBOLO }), opcional: true },
            ]}
          />
        </>
      }
    >
      <TabelaItens itens={lista} colunas={colunas} chave={(x) => String(x.i)} altura={520} porVez={80} primeira={260} vazio={t('Nenhuma regra cadastrada. Ao confirmar um lançamento, o Claude pergunta se vira regra.')} />
      <p className="m-0 text-[12px] leading-normal text-[#64748b]">{t('Ao excluir uma regra, o que já foi classificado fica como está. Os próximos parecidos passam a aparecer em Para Classificar.')}</p>
    </CardPainel>
  )
}

export default function Categorias() {
  const { dados, periodo } = useDados()
  const hoje = periodo.fim < dados.ultimaData ? periodo.fim : dados.ultimaData
  const contagem = useMemo(() => porRegra(dados), [dados])
  const classificados = [...contagem.values()].reduce((s, ls) => s + ls.length, 0)
  const doBanco = dados.lancamentos.filter((l) => !l.derivado).length
  const pendentes = dados.lancamentos.filter((l) => l.status === 'para_classificar').length
  const conta = (tipo: string) => dados.categorias.filter((c) => c.tipo === tipo).length
  const contaSub = (tipo: string) => dados.subcategorias.filter((s) => s.tipo === tipo).length
  const base = { fundoIcone: '#eef1f6', corValor: '#1f2937' }
  const icone = (I: typeof Lock) => <I size={18} color={CINZA} />
  return (
    <>
      <Cabecalho titulo={t('Categorias e Classes')} subtitulo={t('Estrutura de classificação das receitas, despesas, investimentos e movimentações, com segmentos, bloqueios e regras automáticas.')}>
        <BotaoPedido
          rotulo={t('Nova Subcategoria')}
          titulo={t('Cadastrar Subcategoria')}
          pedido={t('EconoWise, criar esta subcategoria:')}
          campos={[
            { chave: 'categoria', rotulo: t('Categoria'), opcoes: dados.categorias.map((c) => c.categoria) },
            { chave: 'nome', rotulo: t('Nome da Subcategoria') },
            { chave: 'segmento', rotulo: t('Segmento'), opcoes: [t('Não se aplica (receita)'), ...SEGMENTOS.slice(0, 3).map(([s]) => nome(s))] },
            { chave: 'periodicidade', rotulo: t('Periodicidade'), opcoes: ['Fixa', 'Variável', 'Sazonal'].map(nome) },
            { chave: 'essencial', rotulo: t('Custo Essencial'), opcoes: [t('Não'), t('Sim')] },
            { chave: 'descricao', rotulo: t('O que Entra Nela'), opcional: true },
          ]}
        />
        <FiltroPeriodo />
      </Cabecalho>
      <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(262px, 100%), 1fr))' }}>
        <CardKpi
          {...base}
          titulo={t('Categorias')}
          icone={icone(FolderTree)}
          valor={formatarInteiro(dados.categorias.length)}
          legenda={t('Despesas e receitas')}
          linhas={[
            { rotulo: t('Despesas'), valor: conta('despesa') },
            { rotulo: t('Receitas'), valor: conta('receita') },
            { rotulo: t('Classes de Investimento'), valor: dados.classes.length },
          ]}
        />
        <CardKpi
          {...base}
          titulo={t('Subcategorias')}
          icone={icone(Tags)}
          valor={formatarInteiro(contaSub('despesa') + contaSub('receita'))}
          legenda={t('O nível abaixo da categoria')}
          linhas={[
            { rotulo: t('Despesas'), valor: contaSub('despesa') },
            { rotulo: t('Receitas'), valor: contaSub('receita') },
            { rotulo: t('Tipos de Investimento'), valor: dados.tipos.length },
          ]}
        />
        <CardKpi
          {...base}
          titulo={t('Regras Automáticas')}
          icone={icone(Wand2)}
          valor={formatarInteiro(dados.regras.length)}
          legenda={t('Classificam pela descrição do banco')}
          linhas={[{ rotulo: t('Lançamentos Classificados'), detalhe: t('Em todo o histórico'), valor: formatarInteiro(classificados) }]}
          rodape={doBanco ? <BarraRodape fracao={classificados / doBanco} cor={CINZA} fundo="#eef1f6" texto={`${t('Do que veio do banco')} ${comPct(classificados, doBanco)}`} /> : undefined}
        />
        <CardKpi
          {...base}
          titulo={t('Sem Classificação')}
          icone={<AlertTriangle size={18} color={pendentes ? '#b45309' : CINZA} />}
          corValor={pendentes ? '#b45309' : '#047857'}
          valor={formatarInteiro(pendentes)}
          legenda={t('Lançamentos sem categoria, em todo o histórico')}
          linhas={[
            { rotulo: t('Confirmados ou Automáticos'), detalhe: t('Por você ou pelo extrato'), valor: formatarInteiro(doBanco - classificados - pendentes) },
            { rotulo: t('Já Classificado'), valor: formatarPct(doBanco ? (doBanco - pendentes) / doBanco : 1) },
          ]}
        />
      </div>

      <Secao titulo={t('Estrutura')} />
      <Estrutura hoje={hoje} />
      <Segmentos hoje={hoje} />
      <Explicacao titulo={t('Entenda a Classificação: Segmentos, Bloqueios e Movimentações')}>
        <Topicos
          itens={[
            t('**Segmento:** é da subcategoria, e uma categoria pode misturar vários. Em Alimentação, o supermercado é Essencial, e o delivery é Supérfluo.'),
            t('**Periodicidade:** Fixa (repete todo mês), Variável (muda conforme o uso) ou Sazonal (vem em alguns meses, como impostos anuais e matrícula). As sazonais pedem dinheiro separado antes do mês em que vencem.'),
            t('**Custo essencial:** soma só as subcategorias marcadas como essenciais. É a base da reserva de emergência e do custo de vida.'),
            t('**Régua 50/30/20:** Necessidades são Essenciais, Necessários e Dívidas. Desejos são Supérfluos. Futuro são os aportes. A base é a renda recorrente.'),
            t('**Bloqueados:** as categorias, as classes de investimento e quase todas as movimentações são fixas, porque as contas do programa dependem delas. Subcategorias, tipos e ativos podem mudar.'),
            t('**Movimentações:** transferências, pagamento de fatura, aportes, resgates, empréstimos recebidos e estornos não são receita nem despesa. Assim nada é contado duas vezes.'),
            noBrasil() && t('**Imposto de renda:** o tratamento de cada receita e investimento é uma referência geral e muda de um ano para outro. Não substitui o informe de rendimentos nem um contador.'),
          ]}
        />
      </Explicacao>

      <Secao titulo={t('Automação')} />
      <Regras contagem={contagem} />
    </>
  )
}
