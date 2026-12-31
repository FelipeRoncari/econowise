# EconoWise

Suas finanças organizadas numa conversa com o Claude Code. Você baixa os extratos e as faturas do banco; o EconoWise importa, classifica com a sua ajuda e mostra tudo num dashboard.

![Visão Geral do dashboard, com dados inventados](docs/imagens/visao-geral.png)

> Versão 0.3, em teste. Confira sempre os totais com o app do seu banco. Não é aconselhamento financeiro.

## Instalar

Precisa do [Claude Code](https://code.claude.com/docs) e do [uv](https://docs.astral.sh/uv/). Para o dashboard, também de [Node.js](https://nodejs.org) e [pnpm](https://pnpm.io).

```
/plugin marketplace add FelipeRoncari/econowise
/plugin install econowise@econowise
```

Se a sua tela não aceitar `/plugin` (como em algumas extensões de editor), rode no terminal e abra o Claude Code de novo:

```
claude plugin marketplace add FelipeRoncari/econowise
claude plugin install econowise@econowise
```

Depois, escreva: **"configurar o econowise"**.

**O aviso da instalação:** o Claude Code avisa que plugins podem rodar programas no seu computador. O aviso é o mesmo para qualquer plugin. No caso do EconoWise, o programa automático ("hook") é [extracao/guarda.py](extracao/guarda.py): antes de um comando que toca nos seus dados, ele pede a sua autorização ou recusa. Ele nunca autoriza nada por você, não muda arquivos e não envia nada para a internet.

**Atualizações:** abra `/plugin`, entre em *Marketplaces*, escolha `econowise` e ligue a atualização automática. Ela vem desligada.

## O que lê

| Formato | Extrato | Fatura |
|---|---|---|
| OFX | sim | sim |
| CSV, TXT, XLSX, XLS | sim, se as colunas forem reconhecidas | sim, se as colunas forem reconhecidas |
| XML (camt.053) | sim | não testado |
| PDF | experimental | experimental |

Só o Nubank foi testado com arquivos reais (OFX, CSV e PDF do extrato; CSV da fatura). Nos outros bancos o EconoWise mostra uma prévia para você conferir. Quando não tem certeza, ele para e pergunta. Veja [docs/bancos.md](docs/bancos.md).

Limites de hoje: uma conta e um cartão por banco; PDF digitalizado (só imagem) não é lido.

## O dashboard

Abre no seu navegador e só lê os seus arquivos. Peça **"abrir dashboard"**.

| Página | Responde |
|---|---|
| Visão Geral | Quanto entrou, saiu e sobrou; saúde financeira, reserva, patrimônio e sugestões do mês |
| Receitas · Despesas | De onde vem, para onde vai, o que se repete e como o mês deve fechar |
| Orçamento | Quanto ainda dá para gastar e onde passou do previsto |
| Cartões e Parcelas | Faturas, limite, parcelas que faltam e o efeito de uma compra nova |
| Dívidas | Quanto falta, quando acaba e o que muda se você antecipar |
| Metas e Sonhos | Quanto guardar por mês para chegar no prazo |
| Investimentos | Rendimento comparado à taxa do país e à inflação, alocação e independência financeira |
| Categorias e Classes · Lançamentos | Como cada coisa está classificada, as regras e a busca em tudo |

![Orçamento do mês, com dados inventados](docs/imagens/orcamento.png)

Para cadastrar uma dívida, uma meta ou um gasto em dinheiro, preencha o formulário da página, copie o pedido e cole na conversa: o Claude confere e grava.

**Quer ver antes de trazer os seus dados?** Peça "abrir o dashboard com dados de exemplo". É uma pessoa inventada, numa pasta separada da sua.

## Idioma, país e moeda

Na primeira conversa você escolhe português do Brasil, português de Portugal, inglês, espanhol ou francês. Fora do português do Brasil, escolhe também se só a tela fica nesse idioma ou se os arquivos também: pastas, colunas, categorias e as descrições delas. A tela pode mudar depois ("mudar idioma"); os arquivos, não. As sugestões do mês também saem no idioma da tela.

O país define as subcategorias, os impostos e os tipos de investimento. Brasil, Portugal, Espanha, França, Reino Unido e Estados Unidos têm lista própria; nos outros você começa com itens neutros, e o EconoWise pergunta o que falta. O país não muda depois, mas dá para criar e tirar itens a qualquer momento.

A moeda é uma só e nada é convertido. Arquivo em outra moeda não entra sem você saber. Seus investimentos são comparados ao CDI (real), à €STR (euro), à SOFR (dólar), à SONIA (libra) ou, em outra moeda, à taxa que você informar. Detalhes e fontes em [docs/paises.md](docs/paises.md).

**Em teste:** os textos em inglês, espanhol, francês e português de Portugal e as listas de impostos de fora do Brasil ainda não foram revisados por pessoas de cada país. Achou um erro? Abra uma issue.

Ainda não há cotação de ações, ETFs e fundos (só entra investimento que rende por taxa) nem leitores próprios de bancos de fora do Brasil. O que as listas dizem sobre imposto é um resumo: confira a regra do ano.

## Seus dados

- Ficam em `~/EconoWise`, no seu computador, numa pasta chamada `dados` (ou `data`, `datos`, `donnees`, conforme o idioma dos arquivos). Para mudar, defina a variável `ECONOWISE_DADOS`.
- Atualizar ou remover o plugin não apaga essa pasta. Faça backup dela.
- O EconoWise não tem servidor. Mas **o que o Claude lê na conversa, como nomes, descrições e valores, é enviado à Anthropic** para ser processado, conforme a sua conta.
- **CPF completo vira `•••`** em tudo que o EconoWise grava ou mostra. O mesmo vale para o NIF em Portugal, DNI e NIE na Espanha, número de segurança social na França, National Insurance no Reino Unido e SSN nos Estados Unidos. Nos outros países, o documento aparece. O arquivo original do banco fica como veio, e o Claude só o abre com esses números escondidos. Agência e conta de quem recebeu ou enviou continuam aparecendo.
- As taxas e a inflação vêm de bancos centrais e institutos de estatística. Nenhum dado seu é enviado nessa consulta.

Mais em [PRIVACY.md](PRIVACY.md).

## Sugestões da IA

Peça **"gerar sugestões do mês"**. O programa calcula os fatos do último mês completo e o Claude escolhe 10 para explicar: o que aconteceu, quanto pesa, o que fazer e quais lançamentos provam. Valor que não está nos fatos e conselho genérico são recusados. Responda útil, já fiz ou não serve: o que não serve não volta, e as próximas se ajustam às suas respostas.

## Você decide

O EconoWise para e pergunta antes de copiar, trocar ou classificar. O que é incerto vem numa pergunta só para ele; o resto, em grupos de até 5, com o motivo de cada sugestão. Os menores valores vêm numa lista única, que você também pode ver de 5 em 5. Regra automática só nasce do que você respondeu item a item. O [mapa das perguntas](docs/perguntas.md) mostra todas, quando aparecem e para onde cada resposta leva.

Em três situações o próprio Claude Code pede a sua autorização na tela: copiar um arquivo que só passou por prévia, apagar ou trocar arquivos da sua pasta de dados e juntar duas subcategorias, que não tem volta. O plugin também recusa editar os originais, ler um original sem esconder os documentos e escrever a senha do PDF na conversa. É uma segunda barreira, que lê o texto do comando e não pega todos os casos: mantenha o backup.

## Como funciona

Diagramas em [docs/mapa.md](docs/mapa.md).

## Seu banco não funcionou?

Abra uma issue com o nome do banco, o formato e **só o cabeçalho** do arquivo. Nunca publique um extrato real. Falha de segurança: siga o [SECURITY.md](SECURITY.md).

## Desenvolver

```
cd extracao && uv sync && uv run pytest
cd extracao && uv run python gates.py desenhar   # depois de mudar gates.json
cd dashboard && pnpm install && pnpm lint && pnpm test
claude plugin validate .
```

## Licença e marcas

[MIT](LICENSE). O programa é entregue como está, sem garantia.

O EconoWise é um projeto independente, sem vínculo com a Anthropic, o Nubank ou qualquer outro banco ou empresa citada. Nomes e marcas são dos seus donos e aparecem só para dizer com o que o plugin funciona.
