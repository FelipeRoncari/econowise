import { lerCsv } from '@/lib/csv'
import { moeda, nome } from '@/lib/idioma'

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
export type Cartao = { id: string; instituicao: string; apelido: string; ativo: string }
export type Divida = Linha & { id: string; nome: string; saldo_devedor: string; data_saldo: string; status: string; parcela_valor: string }
export type Ativo = Linha & { id: string; nome: string; classe: string; tipo: string; ativo: string; finalidade: string }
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
  sugestoes: Sugestao[]
  carteira: DiaCarteira[] // ativo_id = 'carteira' e por ativo
  /** Taxa com que a carteira é comparada: CDI em real; nas outras moedas, a de referencia.csv. */
  referencia: { nome: string; taxas: Map<string, number> } // data ISO -> taxa do dia (fração)
  ultimaData: string // último dia com extrato
}

async function lerOpcional<T extends Linha>(url: string): Promise<T[]> {
  try {
    return await lerCsv<T>(url)
  } catch {
    return []
  }
}

export async function carregarDados(): Promise<Dados> {
  const resp = await fetch('/dados/lancamentos/')
  if (!resp.ok) throw new Error(resp.status === 500 ? await resp.text() : `${resp.status} ao listar dados/lancamentos/`)
  const emReal = moeda() === 'BRL'
  const nomes: string[] = (await resp.json()).filter((n: string) => n.endsWith('.csv'))

  const [porArquivo, categorias, subcategorias, contas, cartoes, dividas, ativos, orcamento, sugestoes, diaria, referencia, perfil] = await Promise.all([
    Promise.all(nomes.map((n) => lerCsv<Linha>(`/dados/lancamentos/${n}`).then((ls) => [n, ls] as const))),
    lerCsv<Categoria>('/dados/cadastros/categorias.csv'),
    lerCsv<Subcategoria>('/dados/cadastros/subcategorias.csv'),
    lerOpcional<Conta>('/dados/cadastros/contas.csv'),
    lerOpcional<Cartao>('/dados/cadastros/cartoes.csv'),
    lerOpcional<Divida>('/dados/cadastros/dividas.csv'),
    lerOpcional<Ativo>('/dados/cadastros/ativos.csv'),
    lerOpcional<Orcamento>('/dados/cadastros/orcamento.csv'),
    lerOpcional<Linha>('/dados/sugestoes/sugestoes.csv'),
    lerOpcional<Linha>('/dados/mercado/rentabilidade_diaria.csv'),
    lerOpcional<Linha>(emReal ? '/dados/mercado/cdi.csv' : '/dados/mercado/referencia.csv'),
    lerOpcional<Linha>('/dados/perfil.csv'),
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
    nome: perfil[0]?.nome ?? '',
    contas,
    cartoes,
    dividas,
    ativos,
    orcamento: comNomes(orcamento),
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
    ultimaData,
  }
}
