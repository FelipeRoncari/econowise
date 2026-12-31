/**
 * As dez páginas abrem com qualquer pasta de dados: quase vazia, completa, com o período no passado e em outra moeda e país.
 * Os CSVs são inventados e passam pelo mesmo leitor do app.
 */
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ConfigTela } from '@/lib/idioma'
import type { Periodo } from '@/lib/periodos'

type Linha = Record<string, string | number>
type Pasta = Record<string, Linha[]>

const csv = (linhas: Linha[]) => [Object.keys(linhas[0]).join(','), ...linhas.map((l) => Object.values(l).map((v) => (/[",]/.test(String(v)) ? `"${v}"` : v)).join(','))].join('\n')
const MESES = Array.from({ length: 16 }, (_, i) => `${2025 + Math.floor((i + 8) / 12)}-${String(((i + 8) % 12) + 1).padStart(2, '0')}`) // 2025-09 a 2026-12
const HOJE = '2026-12-16'

let n = 0
const lanc = (data: string, valor: number, tipo: string, categoria: string, subcategoria: string, extra: Linha = {}): Linha => ({
  id: `00000000-0000-5000-8000-${String(++n).padStart(12, '0')}`, data, descricao_original: `${subcategoria} 01`, descricao: subcategoria, valor, tipo, categoria, subcategoria, segmento: tipo === 'despesa' ? 'Essenciais' : '',
  periodicidade: 'Fixa', instituicao: 'Banco Exemplo', conta_ou_cartao: 'conta', forma_pagamento: 'pix', parcela: '', arquivo_origem: 'x.csv', status: 'classificado', ...extra,
})

const CADASTROS: Pasta = {
  'cadastros/categorias.csv': [
    ['despesa', 'Moradia'], ['despesa', 'Alimentação'], ['despesa', 'Dívidas'], ['despesa', 'Futuro'], ['receita', 'Salário e Trabalho'],
  ].map(([tipo, categoria]) => ({ tipo, categoria, cor: '#be123c', bloqueada: 'sim', descricao: 'Exemplo' })),
  'cadastros/subcategorias.csv': [
    ['despesa', 'Moradia', 'Aluguel', 'Essenciais', 'Fixa', 'sim', ''], ['despesa', 'Alimentação', 'Supermercado e Açougue', 'Essenciais', 'Fixa', 'sim', ''], ['despesa', 'Alimentação', 'Delivery', 'Supérfluos', 'Variável', 'nao', ''],
    ['despesa', 'Dívidas', 'Empréstimo pessoal', 'Dívidas', 'Fixa', 'nao', ''], ['despesa', 'Futuro', 'Reserva de emergência', 'Futuro', 'Fixa', 'nao', ''], ['receita', 'Salário e Trabalho', 'Salário', '', 'Fixa', '', 'Sim'],
  ].map(([tipo, categoria, subcategoria, segmento, periodicidade, custo_essencial, entra_receita_prevista]) => ({
    tipo, categoria, subcategoria, segmento, periodicidade, custo_essencial, tipo_renda: tipo === 'receita' ? 'Ativa' : '', entra_receita_prevista, entra_regua_50_30_20: 'Sim', renda_passiva: '', tratamento_ir: '', bloqueada: 'nao', descricao: 'Exemplo',
  })),
}

const quaseVazia: Pasta = { ...CADASTROS, 'lancamentos/2026-12_exemplo_extrato.csv': [lanc('2026-12-05', 3000, 'receita', 'Salário e Trabalho', 'Salário'), lanc('2026-12-10', -1200, 'despesa', 'Moradia', 'Aluguel')] }

const dias = (de: string, ate: string) => {
  const r: string[] = []
  for (let d = new Date(`${de}T00:00:00Z`); d.toISOString().slice(0, 10) <= ate; d = new Date(d.getTime() + 86_400_000)) r.push(d.toISOString().slice(0, 10))
  return r
}

const completa: Pasta = {
  ...CADASTROS,
  ...Object.fromEntries(
    MESES.map((m, i): [string, Linha[]] => [
      `lancamentos/${m}_exemplo_extrato.csv`,
      [
        lanc(`${m}-05`, 6000 + 40 * i, 'receita', 'Salário e Trabalho', 'Salário'), lanc(`${m}-08`, -1800, 'despesa', 'Moradia', 'Aluguel'), lanc(`${m}-09`, -(700 + 13 * i), 'despesa', 'Alimentação', 'Supermercado e Açougue', { forma_pagamento: 'debito' }),
        lanc(`${m}-10`, -400, 'despesa', 'Dívidas', 'Empréstimo pessoal', { segmento: 'Dívidas' }), lanc(`${m}-12`, -500, 'movimentacao', 'Investimentos', 'Aporte'), lanc(`${m}-14`, -900, 'movimentacao', 'Cartões', 'Pagamento da fatura'),
        ...(m === '2026-12' ? [lanc(`${m}-15`, -77.5, '', '', '', { descricao: 'Loja 0412', status: 'para_classificar', segmento: '', periodicidade: '' })] : []),
      ],
    ]),
  ),
  ...Object.fromEntries(
    MESES.map((m, i): [string, Linha[]] => [
      `lancamentos/${m}_exemplo_fatura.csv`,
      [
        lanc(`${m}-03`, -(120 + 9 * (i % 5)), 'despesa', 'Alimentação', 'Delivery', { conta_ou_cartao: 'cartao', forma_pagamento: 'credito', segmento: 'Supérfluos', periodicidade: 'Variável' }),
        ...(i >= 10 ? [lanc(`${m}-04`, -150, 'despesa', 'Moradia', 'Aluguel', { descricao: 'Geladeira', conta_ou_cartao: 'cartao', forma_pagamento: 'credito', parcela: `${i - 9}/10` })] : []),
      ],
    ]),
  ),
  'cadastros/contas.csv': [{ id: 'conta', instituicao: 'Banco Exemplo', apelido: 'Conta', tipo: 'corrente', agencia: '', conta_mascarada: '', saldo_inicial: 1500, data_saldo_inicial: '2025-09-01', ativa: 'sim' }],
  'cadastros/cartoes.csv': [{ id: 'cartao', instituicao: 'Banco Exemplo', apelido: 'Cartão', bandeira: '', final: '', dia_fechamento: 25, dia_vencimento: 5, limite: 5000, conta_pagamento: 'conta', ativo: 'sim' }],
  'cadastros/dividas.csv': [
    { id: 'emp', nome: 'Empréstimo', credor: 'Banco Exemplo', categoria: 'Dívidas', subcategoria: 'Empréstimo pessoal', valor_contratado: 8000, saldo_devedor: 5200, data_saldo: HOJE, taxa_mensal: 2.1, parcela_valor: 400, parcelas_total: 24, parcelas_pagas: 8, dia_vencimento: 10, inicio: '2026-05', fim: '2028-04', status: 'ativo' },
    { id: 'velha', nome: 'Crediário', credor: 'Loja', categoria: 'Dívidas', subcategoria: 'Empréstimo pessoal', valor_contratado: 1000, saldo_devedor: 0, data_saldo: '2026-06-10', taxa_mensal: 3, parcela_valor: 120, parcelas_total: 10, parcelas_pagas: 10, dia_vencimento: 10, inicio: '2025-09', fim: '2026-06', status: 'quitado' },
  ],
  'cadastros/ativos.csv': [{ id: 'cdb', nome: 'CDB Reserva', classe: 'Renda Fixa', tipo: 'CDB pós-fixado', ticker: '', instituicao: 'Banco Exemplo', indexador: 'CDI', taxa_contrato: '100% CDI', vencimento: '', finalidade: 'Reserva', liquidez: 'D+0', data_inicio: '2025-09-12', ativo: 'sim' }],
  'cadastros/classes_investimento.csv': [{ classe: 'Renda Fixa', cor: '#7c3aed', bloqueada: 'sim', descricao: 'Exemplo' }],
  'cadastros/tipos_investimento.csv': [{ classe: 'Renda Fixa', tipo: 'CDB pós-fixado', indexador: 'CDI', liquidez_tipica: 'Diária', risco: 'Baixo', pode_compor_reserva: 'Sim', tributacao: 'Exemplo', garantia: 'Exemplo', bloqueado: 'nao', descricao: 'Exemplo' }],
  'cadastros/movimentacoes.csv': [{ grupo: 'Investimentos', movimentacao: 'Aporte', tratamento: 'Movimentação', efeito: 'Exemplo', bloqueada: 'sim', descricao_grupo: 'Exemplo' }],
  'cadastros/regras.csv': [{ contem: 'aluguel', valor: '', tipo: 'despesa', categoria: 'Moradia', subcategoria: 'Aluguel', prioridade: 10, criada_em: '2026-01-01', observacao: '' }],
  'cadastros/movimentos_carteira.csv': MESES.map((m) => ({ id: `mov-${m}`, data: `${m}-12`, ativo_id: 'cdb', operacao: 'aplicacao', quantidade: '', preco_unitario: '', valor: 500, taxas: '', lancamento_id: '', observacao: '' })),
  'cadastros/metas.csv': [
    { id: 'viagem', nome: 'Viagem', tipo: 'Sonho', valor_alvo: 9000, valor_atual: 2500, data_alvo: '2027-10', aporte_mensal: 400, ativo_vinculado: '', prioridade: 1, status: 'ativo' },
    { id: 'curso', nome: 'Curso', tipo: 'Educação', valor_alvo: 2000, valor_atual: 2000, data_alvo: '2026-08', aporte_mensal: 200, ativo_vinculado: '', prioridade: 2, status: 'concluida' },
  ],
  'cadastros/orcamento.csv': [
    ['despesa', 'Moradia', 'Aluguel', 1800], ['despesa', 'Alimentação', 'Supermercado e Açougue', 800], ['despesa', 'Alimentação', 'Delivery', 100], ['receita', 'Salário e Trabalho', 'Salário', 6500], ['despesa', 'Futuro', 'Reserva de emergência', 500],
  ].map(([tipo, categoria, subcategoria, valor_mensal]) => ({ tipo, categoria, subcategoria, valor_mensal, vigencia_inicio: '2026-06-01', observacao: '' })),
  'mercado/rentabilidade_diaria.csv': dias('2025-09-12', HOJE).map((data) => {
    const meses = MESES.filter((m) => `${m}-12` <= data).length
    return { data, ativo_id: 'cdb', aporte: data.endsWith('-12') ? 500 : 0, resgate: 0, saldo: (500 * meses * 1.02).toFixed(2), rendimento: 0.4, retorno_dia: 0.0004, cdi_dia: 0.0005 }
  }),
  'sugestoes/sugestoes.csv': [{ mes: '2026-11', chave: 'delivery', titulo: 'Exemplo', aconteceu: 'Exemplo.', fazer: 'Exemplo.', valor: 120, valor_rotulo: 'por mês', lancamentos: '', resposta: '' }],
}
const brasil: Pasta = {
  ...completa,
  'mercado/cdi.csv': dias('2025-09-01', HOJE).map((data) => ({ data, valor: 0.05 })),
  'mercado/ipca.csv': MESES.slice(0, -1).map((m) => ({ data: `${m}-01`, valor: 0.4 })),
}
const reinoUnido: Pasta = {
  ...Object.fromEntries(Object.entries(completa).map(([k, ls]) => [k, ls.map((l) => (l.forma_pagamento === 'pix' ? { ...l, forma_pagamento: 'transferencia' } : l))])),
  'cadastros/ativos.csv': [{ ...completa['cadastros/ativos.csv'][0], nome: 'Easy Saver', tipo: 'Savings account', indexador: '', taxa_contrato: '4.2%' }],
  'mercado/referencia.csv': dias('2025-09-01', HOJE).map((data) => ({ data, valor: 0.011, nome: 'SONIA' })),
  'mercado/inflacao.csv': MESES.slice(0, -1).map((m, i) => ({ data: `${m}-01`, valor: 130 + i * 0.3, nome: 'CPIH' })),
}

const PAGINAS = {
  'Visão Geral': () => import('./VisaoGeral'), Receitas: () => import('./Receitas'), Despesas: () => import('./Despesas'), Orçamento: () => import('./Orcamento'), Cartões: () => import('./Cartoes'),
  Dívidas: () => import('./Dividas'), Metas: () => import('./Metas'), Investimentos: () => import('./Investimentos'), Categorias: () => import('./Categorias'), Lançamentos: () => import('./Lancamentos'),
}

/** Mesma ordem de main.tsx: idioma primeiro, depois dados e páginas. */
async function abrir(pasta: Pasta, config: Partial<ConfigTela> = {}, inicial?: Periodo) {
  vi.resetModules()
  vi.stubGlobal('fetch', (url: string) => {
    const caminho = url.replace('/dados/', '')
    if (caminho.endsWith('/')) return Promise.resolve(Response.json(Object.keys(pasta).filter((k) => k.startsWith(caminho)).map((k) => k.slice(caminho.length))))
    return Promise.resolve(caminho in pasta ? new Response(csv(pasta[caminho])) : new Response('', { status: 404 }))
  })
  const { configurar } = await import('@/lib/idioma')
  configurar({ idioma: 'pt-BR', arquivos: 'pt-BR', moeda: 'BRL', pais: 'BR', nomes: {}, tela: {}, ...config })
  const { carregarDados } = await import('@/dados/carregar')
  const { ComDados } = await import('@/dados/contexto')
  const dados = await carregarDados()
  const telas: Record<string, string> = {}
  for (const [nome, importar] of Object.entries(PAGINAS)) {
    const { default: Pagina } = await importar()
    telas[nome] = renderToString(
      <MemoryRouter>
        <ComDados dados={dados} inicial={inicial}>
          <Pagina />
        </ComDados>
      </MemoryRouter>,
    )
      .replace(/<style[\s\S]*?<\/style>/g, '')
      .replace(/<!-- -->/g, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;|[\u00a0\u202f]/g, ' ')
  }
  return telas
}

/** As bibliotecas carregam antes, com limite próprio: em computador ocupado, só isso passava do limite do primeiro caso. */
beforeAll(() => Promise.all(Object.values(PAGINAS).map((importar) => importar())), 120_000)
afterEach(() => vi.unstubAllGlobals())

/** Conta quebrada aparece na tela como uma destas palavras. */
const QUEBRADO = /.{0,40}(\bNaN\b|undefined|Infinity|\[object|Invalid Date|\{\w+\}).{0,40}/

describe('as dez páginas', () => {
  it.each<[string, Pasta, Partial<ConfigTela>, Periodo | undefined]>([
    ['quase sem dados', quaseVazia, {}, undefined],
    ['com tudo cadastrado', brasil, {}, undefined],
    ['com o período no passado', brasil, {}, { inicio: '2026-03-01', fim: '2026-04-20' }],
    ['em libras, no Reino Unido', reinoUnido, { idioma: 'en', arquivos: 'en', moeda: 'GBP', pais: 'GB' }, undefined],
  ])('abrem %s', async (_, pasta, config, inicial) => {
    const telas = await abrir(pasta, config, inicial)
    for (const [nome, texto] of Object.entries(telas)) {
      expect(texto.length, nome).toBeGreaterThan(300)
      expect(texto.match(QUEBRADO)?.[0], nome).toBeUndefined()
    }
  }, 30_000) // são dez páginas inteiras por caso

  it('o que falta classificar fica fora dos totais, e a tela diz quanto', async () => {
    const telas = await abrir(brasil)
    expect(telas['Visão Geral']).toMatch(/Fora dos totais até você confirmar: R\$ 78/)
    for (const nome of ['Despesas', 'Orçamento']) expect(telas[nome], nome).toMatch(/1 lançamento sem classificação no período \(R\$ 77,50\) está fora dos totais desta página/)
    for (const nome of ['Receitas', 'Cartões']) expect(telas[nome], nome).not.toMatch(/sem classificação no período/) // é uma saída da conta
  }, 30_000)

  it('fora do Brasil, nada de real, CDI, IR, IOF ou FGC na tela', async () => {
    const telas = await abrir(reinoUnido, { idioma: 'en', arquivos: 'en', moeda: 'GBP', pais: 'GB' })
    for (const [nome, texto] of Object.entries(telas)) expect(texto.match(/.{0,60}(R\$|\b(CDI|IPCA|Selic|IR|IOF|FGC|CDC|INSS|FGTS|Pix|CPF)\b).{0,40}/)?.[0], nome).toBeUndefined()
    expect(telas.Investimentos).toMatch(/SONIA/)
    expect(telas.Investimentos).toMatch(/£/)
  }, 30_000)
})
