---
name: configurar
description: Prepara o EconoWise no computador da pessoa pela primeira vez, numa entrevista curta - idioma, privacidade, programas necessários, pasta de dados, país, moeda, bancos, cartões e renda. Use em "configurar o econowise", "começar a usar o econowise", "primeira vez", "cadastrar meu banco", "adicionar outro banco ou cartão", ou quando a pasta de dados ainda não tem cadastros.
---

# Configurar o EconoWise

Termina quando a pessoa tem a pasta de dados criada, cada conta e cartão cadastrado e sabe quais arquivos baixar do banco.

Comandos: `cd "${CLAUDE_PLUGIN_ROOT}/extracao" && uv run python <script>`. Pasta de dados: `ECONOWISE_DADOS` ou, sem a variável, uma pasta dentro de `~/EconoWise`. Os nomes de arquivo, coluna e categoria deste texto são os de português do Brasil; `idioma.py` mostra o nome real de cada um.

## Antes de perguntar

Descubra sozinho o que dá: se já existe `perfil.csv` na pasta de dados, se `uv`, `node` e `pnpm` respondem, qual é o sistema. Pergunte só o que depende da pessoa.

Arquivo do banco, mesmo no Downloads, só se abre com `mascara.py "<arquivo>" [--contem TEXTO]`, e só depois da `pergunta:privacidade`.

Se já houver, não recomece: mostre o que existe e pule para o que falta, como um banco novo.

## Como mostrar as perguntas

As perguntas estão em `gates.json`. Com `uv` instalado, `gates.py mostrar configurar` lista todas; sem ele, leia o arquivo.

- Use a ferramenta de perguntas do Claude Code (`AskUserQuestion`), com as opções do arquivo. Em `varias`, a pessoa marca mais de uma.
- **Toda pergunta desta fase tem campo de texto.** É a resposta livre que a ferramenta já mostra no fim das opções; não crie uma opção "Outro". Diga na própria pergunta o que escrever ali, com o que está em `texto.pedir`. Exemplo: "Que nome o dashboard deve mostrar? Pode escrever o nome ou apelido."
- Em `varias`, some o que ela marcou e o que escreveu. Nas outras, o texto vale mais que a opção. Se não der para entender, pergunte só o pedaço que faltou.
- Dúvida escrita no campo não é autorização: responda e pergunte de novo.

## Entrevista

1. `pergunta:idioma`, sozinha e sempre, mesmo que a pessoa já esteja escrevendo num dos idiomas. Escolheu Português: `pergunta:idioma_portugues`. Daqui em diante, converse e mostre toda pergunta, opção e aviso no idioma escolhido; o texto de `gates.json` é a versão em português.
2. `pergunta:privacidade`, sozinha. Sem o "pode seguir", nenhum extrato é lido.
3. `pergunta:instalar_ferramentas`, só se faltar algo. A pergunta diz o nome de cada programa que falta, para que serve e o comando que vai rodar. Nada além do que foi dito é instalado.

   | Programa | Para quê | Windows | macOS com Homebrew | Site oficial |
   |---|---|---|---|---|
   | uv | Lê os extratos e faturas. Na primeira vez, baixa o Python e as bibliotecas de leitura | `winget install -e --id astral-sh.uv` | `brew install uv` | docs.astral.sh/uv |
   | Node.js | Faz o dashboard funcionar | `winget install -e --id OpenJS.NodeJS.LTS` | `brew install node` | nodejs.org |
   | pnpm | Baixa as bibliotecas do dashboard e abre no navegador | `winget install -e --id pnpm.pnpm` | `brew install pnpm` | pnpm.io |

   Linux, ou Mac sem Homebrew: o comando do site oficial. Depois de instalar, peça para fechar e abrir o Claude Code: sem isso ele não acha o `uv`, e a autorização na tela antes de apagar dados não funciona. Confira com `uv --version`.
4. Uma rodada com `pergunta:idioma_arquivos` (português do Brasil não tem essa: os arquivos já são assim), `pergunta:nome` e `pergunta:pais`.
5. Outra com `pergunta:moeda`, `pergunta:bancos` e `pergunta:renda`. Depois, `pergunta:cartoes`, com os bancos que ela citou nas opções, e o que ficou em aberto. Tem cartão: `pergunta:dados_do_cartao`.
   - Conta de empresa não se cadastra: o que ela paga à pessoa é renda. Só entra se a pessoa também for importar os extratos da empresa; aí o pagamento vira transferência entre contas próprias, e a renda é o que a empresa recebe.
6. Mostre o resumo do que vai cadastrar, em lista, e peça a confirmação.
7. Com o "sim": `iniciar.py --nome "<nome>" --idioma <tela> --arquivos <idioma dos arquivos> --moeda <código> --pais <código>` cria a pasta (rodar de novo não apaga nada). Idiomas: `pt-BR`, `pt-PT`, `en`, `es`, `fr`. País: o código de 2 letras (`BR`, `PT`, `ES`, `FR`, `GB`, `US`...). O idioma dos arquivos é o da tela ou `pt-BR`; ele e o país não mudam depois.
8. Grave o que ela confirmou, uma vez por banco: `cadastrar.py contas "instituicao=<banco>" --aplicar` e `cadastrar.py cartoes "instituicao=<banco>" "dia_fechamento=3" "dia_vencimento=10" "limite=5000,00" "conta_pagamento=<banco>" --aplicar`. O que ela não sabe fica de fora. `saldo_inicial` também: o programa calcula ao importar.
   - Por enquanto, uma conta e um cartão por banco. Avise se a pessoa citou dois.
   - Outra conta da própria pessoa: transferência entre elas é movimentação, não receita. Anote o nome que aparece no extrato.
9. Fora do Brasil: `taxonomia.py pais` lista os itens próprios do país. Mostre-os em palavras simples e faça a `pergunta:itens_do_pais`. Cada item novo: proponha categoria, segmento e periodicidade, confirme e grave com `taxonomia.py criar` (`--help` mostra os campos). O que não serve sai com `taxonomia.py tirar "<nome>"`.

## Entregar

Diga onde ficou a pasta de dados e que backup dela é por conta da pessoa. Depois, a lista do que baixar: para cada conta, o extrato de cada mês; para cada cartão, a fatura de cada mês. Formato, em ordem de preferência: OFX, CSV, XLSX, PDF.

Com os arquivos em mãos, o próximo passo é "importar" (skill `econowise`).
