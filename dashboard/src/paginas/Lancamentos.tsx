import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, FileDown, List, Scale } from 'lucide-react'
import type { Lancamento, TipoLancamento } from '@/dados/carregar'
import { useDados } from '@/dados/contexto'
import { BarraRodape, Cabecalho, CardKpi, CardPainel, Secao, Variacao } from '@/componentes/base'
import { CampoLista, Opcoes } from '@/componentes/Campos'
import { FiltroPeriodo } from '@/componentes/FiltroPeriodo'
import { Chip } from '@/componentes/Listas'
import { NovoLancamento } from '@/componentes/NovoLancamento'
import { BotaoCopiar } from '@/componentes/Pedido'
import { ParaClassificar } from '@/componentes/Revisar'
import { TabelaItens, type ColunaItem } from '@/componentes/TabelaItens'
import { fonteReceita, nomeForma } from '@/calc/fluxos'
import { ehDespesa, ehReceita, mesAnterior, noPeriodo, soma } from '@/calc/financas'
import { normal } from '@/calc/regras'
import { CHIP, COR } from '@/lib/cores'
import { dataCurta, dataLonga, comPct, formatarInteiro, formatarValor, formatarValorInteiro, mesCurto } from '@/lib/formato'
import { t, tn } from '@/lib/idioma'
import { intervalo } from '@/lib/periodos'

const R = formatarValorInteiro
const TIPO: Record<TipoLancamento, { nome: string; cor: string; fundo: string }> = {
  receita: { nome: t('Receita'), ...CHIP.verde }, despesa: { nome: t('Despesa'), ...CHIP.vermelho }, movimentacao: { nome: t('Movimentação'), ...CHIP.cinza }, investimento: { nome: t('Investimento'), ...CHIP.azul },
}
const SEM_CATEGORIA = { nome: t('Para Classificar'), ...CHIP.amarelo }
const chipDe = (l: Lancamento) => (l.status === 'para_classificar' ? SEM_CATEGORIA : TIPO[l.tipo])

function Cards({ ls }: { ls: Lancamento[] }) {
  const { dados, periodo } = useDados()
  const mes = periodo.fim.slice(0, 7)
  const anterior = mesAnterior(mes)
  const [receitas, despesas] = [ls.filter(ehReceita), ls.filter(ehDespesa)]
  const noMes = (f: (l: Lancamento) => boolean, m: string) => soma(dados.lancamentos.filter((l) => f(l) && l.data.startsWith(m)))
  const [rec, des] = [soma(receitas), soma(despesas)]
  const acumulado = t('Acumulado de {inicio} a {fim}', { inicio: dataCurta(periodo.inicio), fim: dataCurta(periodo.fim) })
  const aMao = ls.filter((l) => l.derivado && l.conta === 'dinheiro').length // lancamentos_manuais.csv
  const calculados = ls.filter((l) => l.derivado).length - aMao
  const foraDoBanco = [
    calculados && tn(calculados, '{n} calculado pelo programa', '{n} calculados pelo programa'),
    aMao && tn(aMao, '{n} cadastrado por você', '{n} cadastrados por você'),
  ].filter(Boolean)
  const linhas = (atual: number, antes: number, boa: 'sobe' | 'desce') => [
    { rotulo: t('Mês Atual'), detalhe: mesCurto(mes), valor: R(atual) },
    { rotulo: t('Mês Anterior'), detalhe: mesCurto(anterior), valor: <Variacao atual={atual} anterior={antes} boa={boa} /> },
  ]
  const [ra, rb, da, db] = [noMes(ehReceita, mes), noMes(ehReceita, anterior), noMes(ehDespesa, mes), noMes(ehDespesa, anterior)]
  return (
    <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(262px, 100%), 1fr))' }}>
      <CardKpi
        titulo={t('Lançamentos')}
        icone={<List size={18} color="#4b5563" />}
        fundoIcone="#eef1f6"
        corValor="#1f2937"
        valor={formatarInteiro(ls.length)}
        legenda={intervalo(periodo.inicio, periodo.fim)}
        linhas={[
          { rotulo: t('Receitas'), valor: formatarInteiro(receitas.length) },
          { rotulo: t('Despesas'), valor: formatarInteiro(despesas.length) },
          { rotulo: t('Movimentações'), valor: formatarInteiro(ls.filter((l) => l.tipo === 'movimentacao').length) },
        ]}
        rodape={foraDoBanco.length ? <span className="text-[12px] text-[#4b5563]">{foraDoBanco.join(' · ')}</span> : undefined}
      />
      <CardKpi titulo={t('Receitas')} icone={<ArrowDown size={18} color={COR.receitaTexto} />} fundoIcone="#e3faf2" corValor={COR.receitaTexto} valor={R(rec)} legenda={acumulado} linhas={linhas(ra, rb, 'sobe')} />
      <CardKpi titulo={t('Despesas')} icone={<ArrowUp size={18} color={COR.despesa} />} fundoIcone="#fde8ec" corValor={COR.despesa} valor={R(des)} legenda={acumulado} linhas={linhas(da, db, 'desce')} />
      <CardKpi
        titulo={t('Balanço')}
        icone={<Scale size={18} color={COR.balanco} />}
        fundoIcone="#e8effe"
        corValor={rec - des < 0 ? COR.despesa : COR.balanco}
        valor={R(rec - des)}
        legenda={acumulado}
        linhas={linhas(ra - da, rb - db, 'sobe')}
        rodape={rec > 0 ? <BarraRodape fracao={(rec - des) / rec} cor={COR.balanco} fundo="#e8effe" texto={`${t(rec >= des ? 'Da receita, sobrou' : 'Acima da receita')} ${comPct(Math.abs(rec - des), rec)}`} /> : undefined}
      />
    </div>
  )
}

function Importar() {
  const passo = (n: number, texto: string) => (
    <li className="flex items-start gap-3">
      <span className="num inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e8effe] text-[12px] font-semibold text-[#1d4ed8]">{n}</span>
      <span className="pt-0.5">{texto}</span>
    </li>
  )
  return (
    <CardPainel titulo={t('Importar Extratos e Faturas')} subtitulo={t('Contas Correntes e Cartões de Crédito')} className="flex-[1_1_430px]">
      <ol className="m-0 flex list-none flex-col gap-2.5 p-0 text-[13px] leading-normal">
        {passo(1, t('Baixe o extrato e a fatura no site ou no aplicativo do banco.'))}
        {passo(2, t('Deixe os arquivos na pasta de downloads, sem abrir nem mudar.'))}
        {passo(3, t('Cole a frase abaixo na conversa com o Claude. Ele organiza, confere e importa.'))}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#f4f5fa] px-4 py-3">
        <span className="flex items-center gap-2 text-[13px] select-all">
          <FileDown size={16} aria-hidden className="shrink-0 text-[#4b5563]" />
          {t('EconoWise, importar meus extratos e faturas.')}
        </span>
        <BotaoCopiar texto={t('EconoWise, importar meus extratos e faturas.')} rotulo={t('Copiar')} className="btn-s" />
      </div>
      <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-[12.5px] leading-normal text-[#4b5563]">
        <li>{t('Cada lançamento é classificado pelas regras automáticas.')}</li>
        <li>{t('Importar o mesmo arquivo de novo não duplica nada.')}</li>
        <li>{t('O que não tiver categoria segura aparece em Para Classificar.')}</li>
      </ul>
    </CardPainel>
  )
}

type Arquivo = { nome: string; fatura: boolean; instituicao: string; de: string; ate: string; n: number; pendentes: number }

function ArquivosImportados() {
  const { dados, periodo } = useDados()
  const arquivos = useMemo(() => {
    const m = new Map<string, Arquivo>()
    for (const l of dados.lancamentos) {
      if (l.derivado) continue
      const a = m.get(l.arquivo) ?? { nome: l.arquivo, fatura: /_fatura\.csv$/.test(l.arquivo), instituicao: l.instituicao, de: l.data, ate: l.data, n: 0, pendentes: 0 }
      m.set(l.arquivo, { ...a, de: l.data < a.de ? l.data : a.de, ate: l.data > a.ate ? l.data : a.ate, n: a.n + 1, pendentes: a.pendentes + (l.status === 'para_classificar' ? 1 : 0) })
    }
    return [...m.values()].filter((a) => a.ate >= periodo.inicio && a.de <= periodo.fim).sort((a, b) => (a.nome < b.nome ? 1 : -1))
  }, [dados, periodo])
  const colunas: ColunaItem<Arquivo>[] = [
    { titulo: t('Arquivo'), celula: (a) => <span className="block max-w-[250px] truncate font-medium" title={a.nome}>{a.nome}</span>, ordem: (a) => a.nome, total: tn(arquivos.length, '{n} Arquivo', '{n} Arquivos') },
    { titulo: t('Tipo'), celula: (a) => (a.fatura ? t('Fatura') : t('Extrato')), ordem: (a) => String(a.fatura), esquerda: true, total: '' },
    { titulo: t('Instituição'), celula: (a) => a.instituicao, ordem: (a) => a.instituicao, esquerda: true, total: '' },
    { titulo: t('Período'), celula: (a) => t('{inicio} a {fim}', { inicio: dataCurta(a.de), fim: dataCurta(a.ate) }), ordem: (a) => a.de, esquerda: true, total: '' },
    { titulo: t('Lançamentos'), celula: (a) => formatarInteiro(a.n), ordem: (a) => a.n, total: formatarInteiro(arquivos.reduce((s, a) => s + a.n, 0)) },
    { titulo: t('Status'), celula: (a) => (a.pendentes ? <Chip {...CHIP.amarelo}>{tn(a.pendentes, '{n} para Classificar', '{n} para Classificar')}</Chip> : <Chip {...CHIP.verde}>{t('Classificado')}</Chip>), ordem: (a) => a.pendentes, esquerda: true, total: '' },
  ]
  return (
    <CardPainel titulo={t('Arquivos Importados')} subtitulo={t('Com Lançamentos no Período · {intervalo}', { intervalo: intervalo(periodo.inicio, periodo.fim) })}>
      <TabelaItens itens={arquivos} colunas={colunas} chave={(a) => a.nome} altura={400} vazio={t('Nenhuma importação no período.')} />
      <p className="m-0 text-[12px] leading-normal text-[#64748b]">{t('Cada arquivo é contado inteiro, mesmo quando parte dele fica fora do período: assim dá para conferir com o banco.')}</p>
    </CardPainel>
  )
}

const VER: { valor: '' | TipoLancamento; rotulo: string }[] = [
  { valor: '', rotulo: t('Todos') },
  { valor: 'receita', rotulo: t('Receitas') },
  { valor: 'despesa', rotulo: t('Despesas') },
  { valor: 'movimentacao', rotulo: t('Movimentações') },
]

const origem = (l: Lancamento) => (l.tipo === 'receita' ? fonteReceita(l) : nomeForma(l.forma))
/** Texto em uma linha só; inteiro ao passar o mouse. */
const cortado = (texto: string, largura: number | string) => (
  <span className="block truncate" style={{ maxWidth: largura }} title={texto}>
    {texto}
  </span>
)

function Todos({ ls }: { ls: Lancamento[] }) {
  const { dados, periodo } = useDados()
  const [tipo, setTipo] = useState<'' | TipoLancamento>('')
  const [instituicao, setInstituicao] = useState('')
  const [busca, setBusca] = useState('')
  const instituicoes = useMemo(() => [...new Set(ls.map((l) => l.instituicao))].filter(Boolean).sort(), [ls])
  const cores = useMemo(() => new Map(dados.categorias.map((c) => [c.categoria, c.cor])), [dados.categorias])
  const visiveis = useMemo(() => {
    const alvo = normal(busca.trim())
    // do mais novo para o mais antigo; o texto procurado pode estar em qualquer coluna de texto
    return ls.filter((l) => (!tipo || l.tipo === tipo) && (!instituicao || l.instituicao === instituicao) && (!alvo || normal(`${l.descricao} ${l.categoria} ${l.subcategoria}`).includes(alvo))).reverse()
  }, [ls, tipo, instituicao, busca])
  const [rec, des] = [soma(visiveis.filter(ehReceita)), soma(visiveis.filter(ehDespesa))]
  const colunas: ColunaItem<Lancamento>[] = [
    { titulo: t('Data'), celula: (l) => <span className="font-normal">{dataLonga(l.data)}</span>, ordem: (l) => l.data },
    { titulo: t('Tipo'), celula: (l) => <Chip cor={chipDe(l).cor} fundo={chipDe(l).fundo}>{chipDe(l).nome}</Chip>, ordem: (l) => chipDe(l).nome, esquerda: true },
    {
      titulo: t('Categoria'), esquerda: true, ordem: (l) => l.categoria,
      celula: (l) =>
        l.categoria ? (
          <span className="flex max-w-[146px] items-center gap-2" title={l.categoria}>
            <span className="sq" style={{ background: cores.get(l.categoria) ?? '#94a3b8' }} />
            <span className="truncate">{l.categoria}</span>
          </span>
        ) : (
          '–'
        ),
    },
    { titulo: t('Subcategoria'), celula: (l) => (l.subcategoria ? cortado(l.subcategoria, 144) : '–'), ordem: (l) => l.subcategoria, esquerda: true },
    { titulo: t('Fonte · Forma de Pagamento'), celula: (l) => cortado(origem(l), 112), ordem: origem, esquerda: true },
    { titulo: t('Instituição'), celula: (l) => cortado(l.instituicao, 96), ordem: (l) => l.instituicao, esquerda: true },
    { titulo: t('Descrição'), celula: (l) => cortado(`${l.descricao}${l.parcela ? ` · ${l.parcela}` : ''}`, 'max(150px, 100vw - 1290px)'), ordem: (l) => l.descricao, esquerda: true },
    { titulo: t('Valor'), celula: (l) => <span style={{ color: l.tipo === 'movimentacao' ? '#4b5563' : l.valor > 0 ? COR.receitaTexto : COR.despesa }}>{`${l.valor > 0 ? '+' : ''}${formatarValor(l.valor)}`}</span>, ordem: (l) => l.valor },
  ]
  return (
    <CardPainel
      titulo={t('Todos os Lançamentos')}
      subtitulo={`${intervalo(periodo.inicio, periodo.fim)} · ${tn(visiveis.length, '{q} Lançamento', '{q} Lançamentos', { q: formatarInteiro(visiveis.length) })}`}
      controles={<Opcoes rotulo={t('Tipo')} valor={tipo} onChange={setTipo} opcoes={VER} />}
    >
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))' }}>
        <label className="flex min-w-0 flex-col gap-1 text-[12px] font-semibold text-[#4b5563]">
          {t('Buscar na Descrição, Categoria ou Subcategoria')}
          <input className="campo" type="search" autoComplete="off" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        <CampoLista rotulo={t('Instituição')} valor={instituicao} onChange={setInstituicao} opcoes={[{ valor: '', rotulo: t('Todas') }, ...instituicoes.map((i) => ({ valor: i, rotulo: i }))]} />
      </div>
      <TabelaItens key={`${tipo}|${instituicao}|${busca}`} itens={visiveis} colunas={colunas} chave={(l) => l.id} altura={640} porVez={100} primeira={92} compacta vazio={t('Nenhum lançamento no período e nos filtros escolhidos.')} />
      <div className="num flex flex-wrap gap-x-6 gap-y-1.5 text-[13px] text-[#4b5563]">
        <span>
          {t('Receitas:')} <b className="font-semibold" style={{ color: COR.receitaTexto }}>{formatarValor(rec)}</b>
        </span>
        <span>
          {t('Despesas:')} <b className="font-semibold" style={{ color: COR.despesa }}>{formatarValor(des)}</b>
        </span>
        <span>
          {t('Balanço:')} <b className="font-semibold" style={{ color: rec - des < 0 ? COR.despesa : COR.balanco }}>{formatarValor(rec - des)}</b>
        </span>
      </div>
    </CardPainel>
  )
}

export default function Lancamentos() {
  const { dados, periodo } = useDados()
  const ls = useMemo(() => dados.lancamentos.filter((l) => noPeriodo(l.data, periodo)), [dados, periodo])
  return (
    <>
      <Cabecalho titulo={t('Lançamentos')} subtitulo={t('Receitas, despesas e movimentações em uma só tabela, com a importação de extratos e faturas.')}>
        <NovoLancamento />
        <FiltroPeriodo />
      </Cabecalho>
      <Cards ls={ls} />
      <Secao titulo={t('Importação')} />
      <div className="flex flex-wrap gap-4">
        <Importar />
        <ParaClassificar className="flex-[1_1_430px]" />
      </div>
      <ArquivosImportados />
      <Secao titulo={t('Lançamentos')} />
      <Todos ls={ls} />
    </>
  )
}
