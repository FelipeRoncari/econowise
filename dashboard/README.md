# EconoWise · dashboard

Vite + React + TypeScript, só leitura dos CSVs em `~/EconoWise/dados` (ou na pasta de `ECONOWISE_DADOS`), servidos em `/dados/*` no modo dev.

```
pnpm install
pnpm dev      # http://localhost:5173
pnpm lint     # eslint
pnpm test     # vitest
pnpm build
```

Regras de design e conteúdo: seguir os componentes que já existem em `src/componentes/`.

## Regras de cálculo com os dados reais

- Receitas e despesas = `tipo` receita/despesa (inclui os derivados `*_ajuste.csv`); movimentações ficam fora.
- Fixas × variáveis = `periodicidade` da subcategoria (`Fixa` × `Variável`/`Sazonal`).
- Caixa = `saldo_inicial` de `contas.csv` + lançamentos de extrato (sem derivados). Investido = `dados/mercado/rentabilidade_diaria.csv`.
- Patrimônio líquido hoje = caixa + investido − saldo de `dividas.csv` (fatura aberta e parcelas futuras do cartão ainda fora). Para trás: varia com receitas − despesas + rendimentos (doc).
- Receitas: fonte = categoria (CLT, PJ, Empresa própria…); instituição = banco de origem lido da descrição do extrato (Itaú, C6 Bank…), "Folha de pagamento" para o ajuste de consignado.
- Recorrentes (A Receber, A Pagar, Próximos, Recorrentes e Assinaturas): `Fixa`, sem parcela, em ≥ 2 dos 3 últimos meses fechados; valor = mediana mensal; dia = última ocorrência. Despesas: no máximo ~1,5 cobrança por mês (mercado e feira semanais ficam de fora). É estimativa.
- Projeção do fim do mês = gasto até a última data + variáveis/dia × dias restantes + recorrentes ainda não lançadas.
- Sem orçamento cadastrado: "Mês Atual e Média por Categoria" compara com a média dos 3 meses fechados anteriores.
- Aviso em Despesas quando a última compra de fatura importada é anterior à última data do extrato.
