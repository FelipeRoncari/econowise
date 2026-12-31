import { lerCsv } from '@/lib/csv'
import { moeda, noBrasil, nome, pessoa } from '@/lib/idioma'

export type TipoLancamento = 'receita' | 'despesa' | 'movimentacao' | 'investimento'

export type Lancamento = {
  id: string
  data: string // ISO
  descricao: string
  descricaoOriginal: string
  valor: number // receita +, despesa −
  tipo: TipoLancamento
  categoria: string
  subcategoria: string
  segmento: string
  periodicidade: string
  instituicao: string
  conta: string
  forma: string
  parcela: string
  arquivo: string // nome do CSV em dados/lancamentos/
  derivado: boolean // *_ajuste.csv: não vem de extrato
  status: 'classificado' | 'para_classificar'
}

type Linha = Record<string, string>

export type Categoria = { tipo: string; categoria: string; cor: string; bloqueada: string; descricao: string }
export type Subcategoria = Linha & { tipo: string; categoria: string; subcategoria: string; segmento: string; periodicidade: string; custo_essencial: string }
export type Conta = { id: string; instituicao: string; apelido: string; saldo_inicial: string; data_saldo_inicial: string; ativa: string }
export type Cartao = { id: string; instituicao: string; apelido: string; ativo: string; dia_fechamento: string; dia_vencimento: string; limite: string }
export type Divida = Record<
  | 'id' | 'nome' | 'credor' | 'categoria' | 'subcategoria' | 'valor_contratado' | 'saldo_devedor' | 'data_saldo' | 'taxa_mensal' | 'parcela_valor'
  | 'parcelas_total' | 'parcelas_pagas' | 'dia_vencimento' | 'inicio' | 'fim' | 'status',
  string
> & { cet_anual?: string } // coluna opcional
export type Ativo = Record<
  'id' | 'nome' | 'classe' | 'tipo' | 'instituicao' | 'indexador' | 'taxa_contrato' | 'vencimento' | 'finalidade' | 'liquidez' | 'data_inicio' | 'ativo',
  string
>
export type Meta = Record<'id' | 'nome' | 'tipo' | 'valor_alvo' | 'valor_atual' | 'data_alvo' | 'aporte_mensal' | 'ativo_vinculado' | 'prioridade' | 'status', string> & {
  // colunas opcionais: o motivo da meta e o dia em que ela virou realidade
  observacao?: string
  realizada_em?: string
}
export type Classe = { classe: string; cor: string; bloqueada: string; descricao: string; alocacao_alvo?: string }
export type TipoInvestimento = Record<'classe' | 'tipo' | 'indexador' | 'liquidez_tipica' | 'risco' | 'pode_compor_reserva' | 'tributacao' | 'garantia' | 'bloqueado' | 'descricao', string>
export type Movimentacao = Record<'grupo' | 'movimentacao' | 'tratamento' | 'efeito' | 'bloqueada' | 'descricao_grupo', string>
export type Regra = Record<'contem' | 'valor' | 'tipo' | 'categoria' | 'subcategoria' | 'prioridade' | 'criada_em' | 'observacao', string>
/** Aplicação ou resgate de um ativo, com o valor sempre positivo. */
export type MovimentoCarteira = { data: string; ativo: string; entrada: boolean; valor: number }
export type Orcamento = { tipo: string; categoria: string; subcategoria: string; valor_mensal: string; vigencia_inicio: string }

/** Categoria e subcategoria com o nome da tela. Segmento, periodicidade, classe e códigos ficam em português: o código os compara. */
const comNomes = <T extends { categoria: string; subcategoria?: string }>(ls: T[]): T[] =>
  ls.map((l) => ({ ...l, categoria: nome(l.categoria), ...(l.subcategoria === undefined ? {} : { subcategoria: nome(l.subcategoria) }) }))

/** Linha de dados/sugestoes/sugestoes.csv (extracao/sugestoes.py). */
export type Sugestao = {
  mes: string // AAAA-MM analisado
  chave: string
  titulo: string
  aconteceu: string
  fazer: string
  valor: number
  valorRotulo: string
  lancamentos: string[] // ids que provam
  resposta: '' | 'util' | 'ja_fiz' | 'nao_serve'
}

/** Linha de dados/mercado/rentabilidade_diaria.csv (valores convertidos). */
export type DiaCarteira = {
  data: string
  ativo: string
  aporte: number
  resgate: number
  saldo: number
  rendimento: number
  retorno: number
}

export type Dados = {
  lancamentos: Lancamento[]
  arquivos: string[] // CSVs de extrato/fatura (sem os derivados)
  categorias: Categoria[]
  subcategorias: Subcategoria[]
  nome: string // de perfil.csv; vazio se a pessoa não informou
  contas: Conta[]
  cartoes: Cartao[]
  dividas: Divida[]
  ativos: Ativo[]
  orcamento: Orcamento[]
  metas: Meta[]
  classes: Classe[]
  tipos: TipoInvestimento[]
  movimentacoes: Movimentacao[]
  regras: Regra[]
  movimentos: MovimentoCarteira[]
  sugestoes: Sugestao[]
  carteira: DiaCarteira[] // ativo_id = 'carteira' e por ativo
  /** Taxa com que a carteira é comparada: CDI em real; nas outras moedas, a de referencia.csv. */
  referencia: { nome: string; taxas: Map<string, number> } // data ISO -> taxa do dia (fração)
  inflacao: { nome: string; mensal: Map<string, number> } // AAAA-MM -> variação do mês (fração)
  ultimaData: string // último dia com extrato
}

/** Operações que põem dinheiro no ativo (extracao/mercado.py); as outras tiram. */
const ENTRADAS = new Set(['aplicacao', 'aporte', 'compra'])

/** O IPCA vem como variação do mês em %; nos outros países, como número-índice, e a variação sai de um mês contra o anterior. */
function inflacaoMensal(linhas: Linha[]): Dados['inflacao'] {
  if (!linhas.length) return { nome: '', mensal: new Map() }
  if (!linhas[0].nome) return { nome: 'IPCA', mensal: new Map(linhas.map((l) => [l.data.slice(0, 7), Number(l.valor) / 100])) }
  return { nome: linhas[0].nome, mensal: new Map(linhas.slice(1).map((l, i) => [l.data.slice(0, 7), Number(l.valor) / Number(linhas[i].valor) - 1])) }
}

async function listar(pasta: string): Promise<string[]> {
  const resp = await fetch(`/dados/${pasta}/`)
  if (!resp.ok) throw new Error(resp.status === 500 ? await resp.text() : `${resp.status} ao listar dados/${pasta}/`)
  return ((await resp.json()) as string[]).filter((n) => n.endsWith('.csv'))
}

export async function carregarDados(): Promise<Dados> {
  const emReal = moeda() === 'BRL'
  const [nomes, ...outras] = await Promise.all(['lancamentos', 'cadastros', 'mercado', 'sugestoes'].map(listar))
  const existe = new Set(['cadastros', 'mercado', 'sugestoes'].flatMap((p, i) => outras[i].map((n) => `${p}/${n}`)))
  /** Arquivo que a pessoa pode ainda não ter: sem ele, lista vazia. */
  const opcional = async <T extends object>(caminho: string) => (existe.has(caminho) ? ((await lerCsv(`/dados/${caminho}`)) as T[]) : [])

  const [porArquivo, categorias, subcategorias, contas, cartoes, dividas, ativos, orcamento, sugestoes, diaria, referencia, metas, classes, tipos, movimentacoes, regras, movimentos, inflacao] =
    await Promise.all([
      Promise.all(nomes.map((n) => lerCsv<Linha>(`/dados/lancamentos/${n}`).then((ls) => [n, ls] as const))),
      lerCsv<Categoria>('/dados/cadastros/categorias.csv'),
      lerCsv<Subcategoria>('/dados/cadastros/subcategorias.csv'),
      opcional<Conta>('cadastros/contas.csv'),
      opcional<Cartao>('cadastros/cartoes.csv'),
      opcional<Divida>('cadastros/dividas.csv'),
      opcional<Ativo>('cadastros/ativos.csv'),
      opcional<Orcamento>('cadastros/orcamento.csv'),
      opcional<Linha>('sugestoes/sugestoes.csv'),
      opcional<Linha>('mercado/rentabilidade_diaria.csv'),
      opcional<Linha>(emReal ? 'mercado/cdi.csv' : 'mercado/referencia.csv'),
      opcional<Meta>('cadastros/metas.csv'),
      opcional<Classe>('cadastros/classes_investimento.csv'),
      opcional<TipoInvestimento>('cadastros/tipos_investimento.csv'),
      opcional<Movimentacao>('cadastros/movimentacoes.csv'),
      opcional<Regra>('cadastros/regras.csv'),
      opcional<Linha>('cadastros/movimentos_carteira.csv'),
      opcional<Linha>(noBrasil() ? 'mercado/ipca.csv' : 'mercado/inflacao.csv'),
    ])

  const lancamentos: Lancamento[] = []
  for (const [arquivo, linhas] of porArquivo) {
    const derivado = arquivo.endsWith('_ajuste.csv')
    for (const l of linhas) {
      lancamentos.push({
        id: l.id,
        data: l.data,
        descricao: l.descricao,
        descricaoOriginal: l.descricao_original,
        valor: Number(l.valor),
        tipo: l.tipo as TipoLancamento,
        categoria: nome(l.categoria),
        subcategoria: nome(l.subcategoria),
        segmento: l.segmento,
        periodicidade: l.periodicidade,
        instituicao: l.instituicao,
        conta: l.conta_ou_cartao,
        forma: l.forma_pagamento,
        parcela: l.parcela,
        arquivo,
        derivado,
        status: l.status as Lancamento['status'],
      })
    }
  }
  lancamentos.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0))

  const extratos = lancamentos.filter((l) => !l.derivado && l.arquivo.includes('_extrato'))
  const ultimaData = extratos.length ? extratos[extratos.length - 1].data : lancamentos.at(-1)?.data ?? ''

  return {
    lancamentos,
    arquivos: nomes.filter((n) => !n.endsWith('_ajuste.csv')),
    categorias: comNomes(categorias),
    subcategorias: comNomes(subcategorias),
    nome: pessoa(),
    contas,
    cartoes,
    dividas: comNomes(dividas),
    ativos,
    orcamento: comNomes(orcamento),
    metas,
    classes,
    tipos,
    movimentacoes: movimentacoes.map((m) => ({ ...m, grupo: nome(m.grupo), movimentacao: nome(m.movimentacao) })),
    regras: comNomes(regras),
    movimentos: movimentos.map((m) => ({ data: m.data, ativo: m.ativo_id, entrada: ENTRADAS.has(m.operacao), valor: Number(m.valor) + (ENTRADAS.has(m.operacao) ? 1 : -1) * (Number(m.taxas) || 0) })),
    sugestoes: sugestoes.map((l) => ({
      mes: l.mes,
      chave: l.chave,
      titulo: l.titulo,
      aconteceu: l.aconteceu,
      fazer: l.fazer,
      valor: Number(l.valor),
      valorRotulo: l.valor_rotulo,
      lancamentos: l.lancamentos.split(' ').filter(Boolean),
      resposta: l.resposta as Sugestao['resposta'],
    })),
    carteira: diaria.map((l) => ({
      data: l.data,
      ativo: l.ativo_id,
      aporte: Number(l.aporte),
      resgate: Number(l.resgate),
      saldo: Number(l.saldo),
      rendimento: Number(l.rendimento),
      retorno: Number(l.retorno_dia),
    })),
    referencia: {
      nome: emReal && referencia.length ? 'CDI' : referencia[0]?.nome ?? '',
      taxas: new Map(referencia.map((l) => [l.data, Number(l.valor) / 100])),
    },
    inflacao: inflacaoMensal(inflacao),
    ultimaData,
  }
}
