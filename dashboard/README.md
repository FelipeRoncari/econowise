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
- Patrimônio líquido hoje = caixa + investido − dívidas − cartões (faturas em aberto e parcelas que faltam). Para trás: varia com receitas − despesas + rendimentos + a parte das parcelas que abateu dívida.
- Receitas: fonte = categoria (CLT, PJ, Empresa própria…); instituição = banco de origem lido da descrição do extrato (Itaú, C6 Bank…), "Folha de pagamento" para o ajuste de consignado.
- Recorrentes (A Receber, A Pagar, Próximos, Recorrentes e Assinaturas): `Fixa`, sem parcela, em ≥ 2 dos 3 últimos meses fechados; valor = mediana mensal; dia = última ocorrência. Despesas: no máximo ~1,5 cobrança por mês (mercado e feira semanais ficam de fora). É estimativa. A parcela de dívida cadastrada vem do cadastro, com a data e o fim certos.
- Orçamento do mês = a linha mais recente de cada item que já começou a valer. Gasto fixo é esperado inteiro; o variável, no ritmo do mês.
- Fatura = mês do vencimento, que está no nome do arquivo. Limite usado = faturas em aberto + parcelas que faltam.
- Dívida: a taxa das contas é a que faz o saldo informado bater com as parcelas que faltam, então o saldo termina em zero.
- Custo essencial = orçado das subcategorias com `custo_essencial = sim`; sem orçamento, média dos 3 últimos meses fechados.
- Carteira: rentabilidade pelos retornos diários, comparada à taxa de referência. Imposto no resgate só no Brasil, pela idade de cada aplicação.
- Pedidos ("Nova Meta", "Copiar Sugestão"...) só montam um texto: o dashboard não grava nada. Escolhas dos simuladores ficam no navegador (`src/lib/preferencias.ts`).
- Muitos períodos (um ano por dia): gráfico e tabela desenham só o que está à vista e uma folga (`src/lib/janela.ts`). Desenhar tudo travava a página por segundos.
- Projeção do fim do mês = gasto até a última data + variáveis/dia × dias restantes + recorrentes ainda não lançadas.
- Sem orçamento cadastrado: "Mês Atual e Média por Categoria" compara com a média dos 3 meses fechados anteriores.
- Aviso em Despesas quando a última compra de fatura importada é anterior à última data do extrato.
