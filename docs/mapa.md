# EconoWise: mapa do app

Como o app funciona hoje, em diagramas. Mudou o fluxo no código ou na skill, muda aqui também.
As perguntas feitas à pessoa, com cada resposta e o que fica parado, estão em [perguntas.md](perguntas.md).

Para ver os desenhos: abrir o preview deste arquivo no VS Code (`Ctrl+Shift+V`). Se aparecer só texto, instalar a
extensão "Markdown Preview Mermaid Support". No GitHub os desenhos aparecem sozinhos.

## 1. Visão geral

```mermaid
mindmap
  root((EconoWise))
    Entrada
      Extrato da conta
      Fatura do cartão
      Prints de dívidas
    Skill
      Importar
      Classificar
      Cadastrar
      Atualizar mercado
      Fechar o mês
      Gerar sugestões da IA
    Dados em CSV
      Brutos
      Lançamentos
      Cadastros
      Mercado
    Dashboard pronto
      Visão Geral
      Receitas
      Despesas
    Dashboard a fazer
      Orçamento
      Cartões e Parcelas
      Dívidas
      Metas e Sonhos
      Investimentos
      Categorias e Classes
      Lançamentos
```

## 2. Importação: do download ao dashboard

Amarelo = momento em que a pessoa decide.

```mermaid
flowchart TD
  A[Baixar extrato e fatura no app do banco] --> B[Inventário: identifica banco, tipo e mês]
  B --> X{Moeda e ordem da data são claras?}
  X -- Não --> Y[/Perguntar/]
  Y --> C
  X -- Sim --> C{Reconheceu o arquivo?}
  C -- Não --> D[/Perguntar banco, tipo e mês; mostrar prévia/]
  D -- Totais conferem --> E
  C -- Sim --> E{Já existe esse mês?}
  E -- Igual --> F[Ignorar duplicado]
  E -- Diferente --> G[/Mostrar a diferença e perguntar/]
  E -- Não existe --> H[Copiar para dados/brutos]
  G -- Aprovou --> H
  H --> I[Leitor do banco: layout único de colunas]
  I --> J[Remover duplicados pelo id]
  J --> K[Classificar]
  K --> L{Saldo confere com o banco?}
  L -- Não --> M[/Investigar mês ou lançamento faltando/]
  L -- Sim --> SI[Calcular o saldo inicial pelo OFX]
  SI --> N{Sobrou item sem categoria?}
  N -- Sim --> O[/Perguntar: incertos um a um, o resto até 5 por vez/]
  O --> K
  N -- Não --> P[Atualizar mercado e carteira]
  P --> S[Gerar sugestões da IA]
  S --> Q[Recarregar o dashboard]
  classDef pessoa fill:#fde68a,stroke:#b45309,color:#111827
  class D,G,M,O,Y pessoa
```

## 3. Classificação: quem decide a categoria

A primeira que pegar vale.

```mermaid
flowchart TD
  A[Lançamento novo] --> B{Já foi confirmado pela pessoa?}
  B -- Sim --> Z[Classificado]
  B -- Não --> C{É Pix no crédito?}
  C -- Sim --> T[Movimentação: a despesa é a linha da fatura]
  T --> Z
  C -- Não --> D{Alguma regra combina?}
  D -- Sim, maior prioridade --> Z
  D -- Não --> P[Juntar por loja ou pessoa]
  P --> Q{Entrada, pessoa, repete ou pesa no total?}
  Q -- Sim --> E1[/Uma pergunta por grupo/]
  Q -- Não --> E2[/Até 5 grupos por pergunta; os menores, numa lista/]
  E1 --> F{Quantidade e soma batem com o que a pessoa viu?}
  E2 --> F
  F -- Não --> X[Nada é gravado]
  F -- Sim --> G[Confirmação gravada por id]
  G --> Z
  E1 --> R{Vai se repetir?}
  R -- Sim --> H[/Criar a regra?/]
  H -.-> D
  classDef pessoa fill:#fde68a,stroke:#b45309,color:#111827
  class E1,E2,H pessoa
```

## 4. Dados: o que alimenta cada página

Só as páginas prontas. As outras sete entram aqui quando forem feitas.

```mermaid
flowchart LR
  subgraph Arquivos
    L[lancamentos]
    CT[contas]
    DV[dividas]
    OR[orcamento]
    SB[categorias e subcategorias]
    AT[ativos]
    MK[mercado: carteira e taxa de comparação]
    SG[sugestoes]
  end
  subgraph Páginas
    VG[Visão Geral]
    RC[Receitas]
    DS[Despesas]
  end
  L --> VG & RC & DS
  CT --> VG
  DV --> VG
  SG --> VG
  OR --> VG
  AT --> VG & DS
  MK --> VG & DS
  SB --> DS
```

### Arquivos em outro idioma

Por dentro, tudo é em português do Brasil. A tradução acontece só na porta, ao ler e ao gravar.

```mermaid
flowchart LR
  P[perfil.csv: idioma da tela, dos arquivos, moeda e país] -.-> T
  C[CSVs da pessoa, no idioma dela] <--> T[extracao/idioma.py e idiomas/*.json]
  T <--> Y[Programas em Python]
  C --> V[dashboard/servidor/arquivos.ts]
  P -.-> V
  V --> D[Dashboard]
  L[idiomas/*.json, seção tela] --> D
  Y --> S[Sugestões: texto conferido no idioma e na moeda por conferencia.py]
  S --> V
```

### País e moeda

O país decide os cadastros; a moeda, a taxa de comparação. Fontes em [paises.md](paises.md).

```mermaid
flowchart LR
  P[País] --> C[modelos/cadastros + modelos/paises.json]
  C --> S[Subcategorias, investimentos e regras iniciais]
  S --> Q[/Falta ou sobra algum?/]
  Q --> X[taxonomia.py criar ou tirar]
  P --> I[Inflação do país]
  P --> D[Documento escondido]
  M[Moeda] --> F{Tem fonte oficial?}
  F -- Sim --> T[CDI, €STR, SOFR ou SONIA]
  F -- Não --> R[/Com que taxa comparar?/]
  T --> G[Linha tracejada na rentabilidade]
  R --> G
  classDef pessoa fill:#fde68a,stroke:#b45309,color:#111827
  class Q,R pessoa
```

## 5. Configurações: o que dá para mudar

O dashboard é só leitura: toda mudança é pedida na conversa com a skill.

```mermaid
flowchart LR
  S([Skill]) --> E & B
  subgraph E[Editável]
    E1[Contas e cartões]
    E2[Regras de classificação]
    E3[Subcategorias]
    E4[Tipos de investimento]
    E5[Orçamento, metas e dívidas]
    E6[Ativos]
    E7[Idioma da tela, moeda e nome]
  end
  subgraph B[Bloqueado: não renomeia nem exclui]
    B1[Categorias]
    B2[Classes de investimento]
    B3[Movimentações, menos três de Pix e cashback]
    B4[Idioma dos arquivos e país, depois de criados]
  end
```
