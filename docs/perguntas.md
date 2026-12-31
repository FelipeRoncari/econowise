# EconoWise: mapa das perguntas

<!-- Gerado por extracao/gates.py a partir de gates.json. Não editar à mão. -->

As 40 perguntas que o EconoWise faz, quando aparecem e para onde cada resposta leva. Amarelo = você decide. Borda vermelha = o próprio Claude Code pede a sua autorização na tela.

Toda pergunta com opções aceita também uma resposta escrita. Onde ela é importante, a tabela diz o que escrever em *Campo de texto*.

Cada fase também pode começar sozinha, quando você pede ("importar", "classificar").

**Quem segura:** *Autorização na tela* é a trava mais forte. *Programa* é o script que não faz a ação, ou repete o aviso, até a resposta. *Conversa* é uma instrução ao Claude, sem trava por fora.

## Configurar

```mermaid
flowchart TD
  idioma[/"Which language do you prefer? · Em qual idioma prefere usar? · ¿Qué idioma prefieres? · Quelle langue préférez-vous ?"/]
  idioma -- "English" --> privacidade
  idioma -- "Português" --> idioma_portugues
  idioma -- "Español" --> privacidade
  idioma -- "Français" --> privacidade
  idioma -- "Campo de texto" --> idioma
  idioma_portugues[/"Português do Brasil ou de Portugal?"/]
  idioma_portugues -- "Brasil" --> privacidade
  idioma_portugues -- "Portugal" --> privacidade
  idioma_portugues -- "Campo de texto" --> idioma_portugues
  privacidade[/"Seus arquivos ficam neste computador, mas o que eu ler na conversa (nomes, valores e descrições) é enviado à Anthropic para ser processado. Só escondo o número completo do CPF e do documento de quem mora em Portugal, Espanha, França, Reino Unido ou Estados Unidos. Posso seguir?"/]
  privacidade -- "Pode seguir" --> instalar_ferramentas_c
  privacidade -- "Prefiro não" --> fim
  privacidade -- "Campo de texto" --> privacidade
  instalar_ferramentas_c{"Falta uv, Node.js ou pnpm?"}
  instalar_ferramentas_c -- Sim --> instalar_ferramentas
  instalar_ferramentas_c -- Não --> idioma_arquivos_c
  instalar_ferramentas[/"Para funcionar, o EconoWise precisa instalar neste computador: uv (lê os extratos e faturas; baixa junto o Python e as bibliotecas de leitura), Node.js e pnpm (abrem o dashboard no navegador; baixam junto as bibliotecas dele). Posso instalar?"/]
  instalar_ferramentas -- "Instalar tudo" --> idioma_arquivos_c
  instalar_ferramentas -- "Sem o dashboard por enquanto" --> idioma_arquivos_c
  instalar_ferramentas -- "Eu instalo" --> fim
  instalar_ferramentas -- "Campo de texto" --> instalar_ferramentas
  idioma_arquivos_c{"O idioma não é português do Brasil?"}
  idioma_arquivos_c -- Sim --> idioma_arquivos
  idioma_arquivos_c -- Não --> nome
  idioma_arquivos[/"A tela pode mudar de idioma depois; os arquivos da sua pasta de dados, não. Quer só a tela nesse idioma, ou os arquivos também?"/]
  idioma_arquivos -- "Só a tela" --> nome
  idioma_arquivos -- "Os arquivos também" --> nome
  idioma_arquivos -- "Campo de texto" --> idioma_arquivos
  nome[/"Que nome o dashboard deve mostrar?"/]
  nome -- "O nome deste computador" --> pais
  nome -- "Nenhum" --> pais
  nome -- "Campo de texto" --> pais
  pais[/"As subcategorias, os impostos e os tipos de investimento saem do país, e isso não muda depois. Em que país você mora?"/]
  pais -- "Brasil" --> moeda
  pais -- "Portugal" --> moeda
  pais -- "Estados Unidos" --> moeda
  pais -- "Reino Unido" --> moeda
  pais -- "Campo de texto" --> moeda
  moeda[/"Em qual moeda estão os seus extratos?"/]
  moeda -- "Real (R$)" --> bancos
  moeda -- "Euro (€)" --> bancos
  moeda -- "Dólar americano (US$)" --> bancos
  moeda -- "Libra (£)" --> bancos
  moeda -- "Campo de texto" --> bancos
  bancos[/"Em quais bancos você tem conta no seu nome?"/]
  bancos -- "Nubank" --> cartoes
  bancos -- "Itaú" --> cartoes
  bancos -- "Bradesco" --> cartoes
  bancos -- "Santander" --> cartoes
  bancos -- "Campo de texto" --> cartoes
  cartoes[/"De quais bancos são os cartões de crédito que você usa?"/]
  cartoes -- "Nubank" --> dados_do_cartao_c
  cartoes -- "Itaú" --> dados_do_cartao_c
  cartoes -- "Não uso cartão" --> dados_do_cartao_c
  cartoes -- "Campo de texto" --> dados_do_cartao_c
  dados_do_cartao_c{"A pessoa usa cartão de crédito?"}
  dados_do_cartao_c -- Sim --> dados_do_cartao
  dados_do_cartao_c -- Não --> renda
  dados_do_cartao[/"Em que dia a fatura de cada cartão fecha, em que dia vence e qual é o limite?"/]
  dados_do_cartao -- "Não sei agora" --> renda
  dados_do_cartao -- "Vou olhar no app do banco" --> dados_do_cartao
  dados_do_cartao -- "Campo de texto" --> renda
  renda[/"De onde vem a sua renda, e com que nome ela aparece no extrato?"/]
  renda -- "Salário" --> itens_do_pais_c
  renda -- "Autônomo ou PJ" --> itens_do_pais_c
  renda -- "Aposentadoria ou pensão" --> itens_do_pais_c
  renda -- "Aluguel ou outra" --> itens_do_pais_c
  renda -- "Campo de texto" --> itens_do_pais_c
  itens_do_pais_c{"O país não é o Brasil?"}
  itens_do_pais_c -- Sim --> itens_do_pais
  itens_do_pais_c -- Não --> fase_importar
  itens_do_pais[/"Estes são os impostos, benefícios, contas e investimentos do seu país que já deixei prontos. Falta ou sobra algum?"/]
  itens_do_pais -- "Está completo" --> fase_importar
  itens_do_pais -- "Não sei agora" --> fase_importar
  itens_do_pais -- "Campo de texto" --> fase_importar
  fim([Fim])
  fase_importar(["Fase: Importar"])
  classDef pessoa fill:#fde68a,stroke:#b45309,color:#111827
  class idioma,idioma_portugues,privacidade,instalar_ferramentas,idioma_arquivos,nome,pais,moeda,bancos,cartoes,dados_do_cartao,renda,itens_do_pais pessoa
```

| Pergunta | Respostas | Parado até responder | Quem segura |
|---|---|---|---|
| Which language do you prefer? · Em qual idioma prefere usar? · ¿Qué idioma prefieres? · Quelle langue préférez-vous ? | **English**: Conversa, dashboard e sugestões em inglês<br>**Português**: Pergunta se é do Brasil ou de Portugal<br>**Español**: Conversa, dashboard e sugestões em espanhol<br>**Français**: Conversa, dashboard e sugestões em francês<br>**Campo de texto** (outro idioma): Avisa que por enquanto são só estes e pergunta de novo | Todas as outras perguntas | Conversa |
| Português do Brasil ou de Portugal? | **Brasil**: Conversa, dashboard, sugestões e arquivos em português do Brasil<br>**Portugal**: Conversa, dashboard e sugestões em português de Portugal<br>**Campo de texto** (sua dúvida): Responde e pergunta de novo | Todas as outras perguntas | Conversa |
| Seus arquivos ficam neste computador, mas o que eu ler na conversa (nomes, valores e descrições) é enviado à Anthropic para ser processado. Só escondo o número completo do CPF e do documento de quem mora em Portugal, Espanha, França, Reino Unido ou Estados Unidos. Posso seguir? | **Pode seguir**: Continua a configuração<br>**Prefiro não**: Para aqui; nada foi lido nem criado<br>**Campo de texto** (sua dúvida ou condição): Responde e pergunta de novo | Ler qualquer extrato ou fatura | Conversa |
| Para funcionar, o EconoWise precisa instalar neste computador: uv (lê os extratos e faturas; baixa junto o Python e as bibliotecas de leitura), Node.js e pnpm (abrem o dashboard no navegador; baixam junto as bibliotecas dele). Posso instalar? | **Instalar tudo**: Instala o que falta de uv, Node.js e pnpm<br>**Sem o dashboard por enquanto**: Instala só o uv, se faltar; dá para importar e classificar<br>**Eu instalo**: Mostra os links e espera<br>**Campo de texto** (outro jeito de instalar ou uma restrição, como computador da empresa): Ajusta o plano e pergunta de novo | Instalar programas no computador | Conversa |
| A tela pode mudar de idioma depois; os arquivos da sua pasta de dados, não. Quer só a tela nesse idioma, ou os arquivos também? | **Só a tela**: Dashboard, conversa e sugestões no idioma; pastas e arquivos ficam em português do Brasil<br>**Os arquivos também**: Pastas, nomes de arquivo, colunas e categorias também ficam no idioma<br>**Campo de texto** (sua dúvida): Responde e pergunta de novo | Criar a pasta de dados | Conversa |
| Que nome o dashboard deve mostrar? | **O nome deste computador**: Usa o nome da conta do sistema; dizer qual é<br>**Nenhum**: O dashboard fica sem nome<br>**Campo de texto** (o nome ou apelido): Grava em perfil.csv | Criar a pasta de dados | Conversa |
| As subcategorias, os impostos e os tipos de investimento saem do país, e isso não muda depois. Em que país você mora? | **Brasil**: Lista brasileira; esconde o CPF<br>**Portugal**: Lista portuguesa; esconde também o NIF<br>**Estados Unidos**: Lista americana; esconde também o SSN<br>**Reino Unido**: Lista britânica; esconde também o National Insurance<br>**Campo de texto** (outro país, pelo nome; ex.: Espanha, França, México): Sem lista própria: avisa que começa com itens neutros, que o documento do país não é escondido e que vai perguntar o que falta | Criar a pasta de dados | Conversa |
| Em qual moeda estão os seus extratos? | **Real (R$)**: Valores em R$<br>**Euro (€)**: Valores em €<br>**Dólar americano (US$)**: Valores em US$<br>**Libra (£)**: Valores em £<br>**Campo de texto** (outra moeda, pelo nome ou código; ex.: peso mexicano, CAD, CHF): Confirma o código da moeda e grava em perfil.csv | Mostrar valores no dashboard e ler arquivos | Conversa |
| Em quais bancos você tem conta no seu nome? | **Nubank**: Cadastra a conta<br>**Itaú**: Cadastra a conta<br>**Bradesco**: Cadastra a conta<br>**Santander**: Cadastra a conta<br>**Campo de texto** (todos os seus bancos, inclusive os da lista; ex.: Nubank, Inter e Caixa): Cadastra uma conta para cada um | Cadastrar as contas | Conversa |
| De quais bancos são os cartões de crédito que você usa? | **Nubank**: Cadastra o cartão<br>**Itaú**: Cadastra o cartão<br>**Não uso cartão**: Segue sem cartão<br>**Campo de texto** (todos os bancos dos seus cartões, inclusive os da lista; ex.: Nubank e Inter): Cadastra um cartão para cada um | Cadastrar os cartões | Conversa |
| Em que dia a fatura de cada cartão fecha, em que dia vence e qual é o limite? | **Não sei agora**: Cadastra só o cartão; o dashboard estima as datas e não mostra o uso do limite<br>**Vou olhar no app do banco**: Espera e pergunta de novo<br>**Campo de texto** (os três dados de cada cartão; ex.: Nubank fecha dia 3, vence dia 10, limite 5.000,00): Cadastra com cadastrar.py | Mostrar o uso do limite e as datas certas da fatura | Conversa |
| De onde vem a sua renda, e com que nome ela aparece no extrato? | **Salário**: Procura o nome no extrato e confirma ao importar<br>**Autônomo ou PJ**: O que a empresa da própria pessoa paga a ela é renda. Procura o nome no extrato e confirma ao importar<br>**Aposentadoria ou pensão**: Procura o nome no extrato e confirma ao importar<br>**Aluguel ou outra**: Procura o nome no extrato e confirma ao importar<br>**Campo de texto** (cada fonte e o nome no extrato; ex.: salário aparece como EMPRESA X LTDA, aluguel vem por Pix do inquilino): Vira regra de receita na primeira importação | Separar renda de transferência entre contas suas | Conversa |
| Estes são os impostos, benefícios, contas e investimentos do seu país que já deixei prontos. Falta ou sobra algum? | **Está completo**: Segue; item novo pode ser criado a qualquer momento<br>**Não sei agora**: Segue e pergunta quando um lançamento não couber em nenhum item<br>**Campo de texto** (o que falta ou sobra, e para que serve; ex.: falta o imposto da igreja, descontado todo mês; não uso PPR): Mostra onde cada item novo vai ficar, confirma e cria ou tira com taxonomia.py | Criar ou tirar item do país | Conversa |

## Importar

```mermaid
flowchart TD
  arquivos_e_periodo[/"Onde estão os arquivos e que meses eles cobrem?"/]
  arquivos_e_periodo -- "Respondeu" --> conferir_inventario
  conferir_inventario[/"Achei estes arquivos novos e estes meses faltando. Copio os novos para a sua pasta de dados?"/]
  conferir_inventario -- "Copiar os novos" --> conflito_c
  conferir_inventario -- "Vou baixar os que faltam" --> arquivos_e_periodo
  conflito_c{"O mesmo mês já existe com outro conteúdo?"}
  conflito_c -- Sim --> conflito
  conflito_c -- Não --> arquivo_desconhecido_c
  conflito[/"Já tenho este mês com outro conteúdo, e a diferença é esta. Com qual fico?"/]
  conflito -- "Ficar com o atual" --> arquivo_desconhecido_c
  conflito -- "Trocar pelo novo" --> apagar_dados
  arquivo_desconhecido_c{"Há arquivo que não reconheci?"}
  arquivo_desconhecido_c -- Sim --> arquivo_desconhecido
  arquivo_desconhecido_c -- Não --> moeda_diferente_c
  arquivo_desconhecido[/"Não reconheci este arquivo. O que ele é?"/]
  arquivo_desconhecido -- "Extrato da conta" --> moeda_diferente_c
  arquivo_desconhecido -- "Fatura do cartão" --> moeda_diferente_c
  arquivo_desconhecido -- "Outra coisa" --> moeda_diferente_c
  moeda_diferente_c{"Há arquivo em outra moeda?"}
  moeda_diferente_c -- Sim --> moeda_diferente
  moeda_diferente_c -- Não --> ordem_da_data_c
  moeda_diferente[/"Este arquivo está em outra moeda, e o EconoWise usa uma só, sem converter. O que faço com ele?"/]
  moeda_diferente -- "Deixar de fora" --> ordem_da_data_c
  moeda_diferente -- "A moeda configurada está errada" --> arquivos_e_periodo
  ordem_da_data_c{"A moeda não é real e nenhuma data do arquivo mostra se o dia vem antes do mês?"}
  ordem_da_data_c -- Sim --> ordem_da_data
  ordem_da_data_c -- Não --> conferir_previa_c
  ordem_da_data[/"Neste arquivo não dá para saber se o dia vem antes do mês. 05/11 é que dia?"/]
  ordem_da_data -- "5 de novembro" --> conferir_previa_c
  ordem_da_data -- "11 de maio" --> conferir_previa_c
  ordem_da_data -- "Não sei" --> conferir_previa_c
  conferir_previa_c{"O arquivo passou por prévia?"}
  conferir_previa_c -- Sim --> conferir_previa
  conferir_previa_c -- Não --> saldo_nao_confere_c
  conferir_previa[/"O total da prévia é igual ao que aparece no app do seu banco?"/]
  conferir_previa -- "É igual" --> saldo_nao_confere_c
  conferir_previa -- "É diferente" --> arquivos_e_periodo
  conferir_previa -- "Não consigo conferir" --> saldo_nao_confere_c
  saldo_nao_confere_c{"Aparece 'Saldo confere: NÃO'?"}
  saldo_nao_confere_c -- Sim --> saldo_nao_confere
  saldo_nao_confere_c -- Não --> saldo_inicial_c
  saldo_nao_confere[/"O saldo deste mês não fecha: falta um mês ou um lançamento. Como seguimos?"/]
  saldo_nao_confere -- "Procurar o que falta" --> arquivos_e_periodo
  saldo_nao_confere -- "Seguir assim mesmo" --> saldo_inicial_c
  saldo_inicial_c{"Aparece 'SEM SALDO INICIAL' ou 'SALDO INICIAL DIFERENTE'?"}
  saldo_inicial_c -- Sim --> saldo_inicial
  saldo_inicial_c -- Não --> receita_fora_do_padrao_c
  saldo_inicial[/"Qual era o saldo da conta no dia anterior ao primeiro extrato?"/]
  saldo_inicial -- "Estava zerada" --> receita_fora_do_padrao_c
  saldo_inicial -- "Não sei agora" --> receita_fora_do_padrao_c
  saldo_inicial -- "Campo de texto" --> receita_fora_do_padrao_c
  receita_fora_do_padrao_c{"Aparece 'CONFIRMAR COM VOCÊ' na importação?"}
  receita_fora_do_padrao_c -- Sim --> receita_fora_do_padrao
  receita_fora_do_padrao_c -- Não --> fase_classificar
  receita_fora_do_padrao[/"Esta receita está diferente dos outros meses. Está certa?"/]
  receita_fora_do_padrao -- "Está certa" --> fase_classificar
  receita_fora_do_padrao -- "Está na categoria errada" --> fase_classificar
  receita_fora_do_padrao -- "Não reconheço" --> fase_classificar
  apagar_dados(["A qualquer momento: Isto pode apagar ou trocar arquivos da sua pasta de dados. Autoriza?"])
  fase_classificar(["Fase: Classificar"])
  classDef pessoa fill:#fde68a,stroke:#b45309,color:#111827
  class arquivos_e_periodo,conferir_inventario,conflito,arquivo_desconhecido,moeda_diferente,ordem_da_data,conferir_previa,saldo_nao_confere,saldo_inicial,receita_fora_do_padrao pessoa
  classDef trava fill:#fde68a,stroke:#b91c1c,stroke-width:4px,color:#111827
  class conferir_previa trava
```

| Pergunta | Respostas | Parado até responder | Quem segura |
|---|---|---|---|
| Onde estão os arquivos e que meses eles cobrem? | Aberta: pasta ou arquivo; mês inicial; mês final | Procurar extratos e faturas | Conversa |
| Achei estes arquivos novos e estes meses faltando. Copio os novos para a sua pasta de dados? | **Copiar os novos**: Copia; os arquivos de origem não mudam<br>**Vou baixar os que faltam**: Espera e procura de novo | inventario.py --aplicar | Conversa |
| Já tenho este mês com outro conteúdo, e a diferença é esta. Com qual fico? | **Ficar com o atual**: Ignora o arquivo novo<br>**Trocar pelo novo**: Pede autorização e substitui o arquivo | Trocar um arquivo original | Programa |
| Não reconheci este arquivo. O que ele é? | **Extrato da conta**: Mostra a prévia com adicionar.py<br>**Fatura do cartão**: Mostra a prévia com adicionar.py<br>**Outra coisa**: Ignora o arquivo | Ler o arquivo | Programa |
| Este arquivo está em outra moeda, e o EconoWise usa uma só, sem converter. O que faço com ele? | **Deixar de fora**: Não copia; o arquivo de origem não muda<br>**A moeda configurada está errada**: Corrige em perfil.csv e procura de novo; valores já importados não são convertidos | Ler o arquivo | Programa |
| Neste arquivo não dá para saber se o dia vem antes do mês. 05/11 é que dia? | **5 de novembro**: Lê como dia/mês, só neste arquivo<br>**11 de maio**: Lê como mês/dia, só neste arquivo<br>**Não sei**: Não copia; o arquivo fica de fora até saber | Ler o arquivo | Programa |
| O total da prévia é igual ao que aparece no app do seu banco? | **É igual**: Copia o arquivo para a pasta de dados<br>**É diferente**: Não copia; pede o arquivo em OFX ou CSV<br>**Não consigo conferir**: Não copia; o arquivo fica de fora até conferir | adicionar.py --aplicar | Autorização na tela |
| O saldo deste mês não fecha: falta um mês ou um lançamento. Como seguimos? | **Procurar o que falta**: Compara os meses e pede o arquivo que falta<br>**Seguir assim mesmo**: Segue e avisa, em cada total, que o mês está incompleto | Classificar e gerar sugestões com número errado | Conversa |
| Qual era o saldo da conta no dia anterior ao primeiro extrato? | **Estava zerada**: Grava saldo zero em contas.csv<br>**Não sei agora**: Segue sem o saldo e avisa que o total da conta fica incompleto<br>**Campo de texto** (o valor e a data; ex.: 1.234,56 em 31/12/2025): Grava saldo e data em contas.csv | Mostrar o saldo certo da conta no dashboard | Programa |
| Esta receita está diferente dos outros meses. Está certa? | **Está certa**: Grava o texto exato do aviso em avisos_confirmados.csv<br>**Está na categoria errada**: Corrige com confirmar.py<br>**Não reconheço**: Vai para Outras receitas, com a observação "não identificado" | Tirar o aviso da lista | Programa |

## Classificar

```mermaid
flowchart TD
  dinheiro_de_conta_sua_c{"Entrou dinheiro de uma conta da própria pessoa ou da empresa dela, e essa conta não foi importada?"}
  dinheiro_de_conta_sua_c -- Sim --> dinheiro_de_conta_sua
  dinheiro_de_conta_sua_c -- Não --> classificar_item_c
  dinheiro_de_conta_sua[/"Este dinheiro veio de uma conta sua que não está no EconoWise. Como conto?"/]
  dinheiro_de_conta_sua -- "Conta como renda" --> classificar_item
  dinheiro_de_conta_sua -- "É transferência, e vou importar a outra conta" --> classificar_item_c
  dinheiro_de_conta_sua -- "É dinheiro que eu já tinha guardado" --> classificar_item_c
  dinheiro_de_conta_sua -- "Campo de texto" --> classificar_item
  classificar_item_c{"Há grupo em UM POR UM?"}
  classificar_item_c -- Sim --> classificar_item
  classificar_item_c -- Não --> classificar_lote_c
  classificar_item[/"O que é este lançamento?"/]
  classificar_item -- "Primeira subcategoria provável" --> classificar_lote_c
  classificar_item -- "Segunda subcategoria provável" --> classificar_lote_c
  classificar_item -- "Não reconheço" --> classificar_lote_c
  classificar_item -- "Campo de texto" --> classificar_lote_c
  classificar_lote_c{"Há LOTE?"}
  classificar_lote_c -- Sim --> classificar_lote
  classificar_lote_c -- Não --> classificar_miudos_c
  classificar_lote[/"Estes até 5 itens estão certos?"/]
  classificar_lote -- "Todos certos" --> classificar_miudos_c
  classificar_lote -- "Algum está errado" --> classificar_item
  classificar_lote -- "Não reconheço algum" --> classificar_miudos_c
  classificar_lote -- "Campo de texto" --> classificar_miudos_c
  classificar_miudos_c{"Há MIÚDOS?"}
  classificar_miudos_c -- Sim --> classificar_miudos
  classificar_miudos_c -- Não --> nova_subcategoria_c
  classificar_miudos[/"Estes são os menores valores, com a categoria que sugiro para cada um. Estão certos?"/]
  classificar_miudos -- "Todos certos" --> nova_subcategoria_c
  classificar_miudos -- "Quero ver de 5 em 5" --> classificar_lote
  classificar_miudos -- "Campo de texto" --> nova_subcategoria_c
  nova_subcategoria_c{"Nenhuma subcategoria serve para o lançamento?"}
  nova_subcategoria_c -- Sim --> nova_subcategoria
  nova_subcategoria_c -- Não --> virar_regra_c
  nova_subcategoria[/"Nenhuma subcategoria serve para este lançamento. Crio uma nova?"/]
  nova_subcategoria -- "Criar a sugerida" --> virar_regra_c
  nova_subcategoria -- "Usar a mais próxima" --> virar_regra_c
  nova_subcategoria -- "Campo de texto" --> nova_subcategoria
  virar_regra_c{"Um grupo respondido em classificar_item se repete?"}
  virar_regra_c -- Sim --> virar_regra
  virar_regra_c -- Não --> fase_mercado
  virar_regra[/"Quais destes quer que eu classifique sempre assim, sem perguntar?"/]
  virar_regra -- "Uma opção por regra" --> fase_mercado
  virar_regra -- "Nenhuma" --> fase_mercado
  fase_mercado(["Fase: Atualizar mercado"])
  classDef pessoa fill:#fde68a,stroke:#b45309,color:#111827
  class dinheiro_de_conta_sua,classificar_item,classificar_lote,classificar_miudos,nova_subcategoria,virar_regra pessoa
```

| Pergunta | Respostas | Parado até responder | Quem segura |
|---|---|---|---|
| Este dinheiro veio de uma conta sua que não está no EconoWise. Como conto? | **Conta como renda**: Pergunta que renda é e grava como receita<br>**É transferência, e vou importar a outra conta**: Fica pendente até o extrato da outra conta entrar<br>**É dinheiro que eu já tinha guardado**: Grava como transferência, com --ja-era-meu; não entra na renda<br>**Campo de texto** (o que é, se não for nenhuma das três): Classifica pelo que a pessoa disse | Gravar uma entrada como transferência entre contas próprias | Programa |
| O que é este lançamento? | **Primeira subcategoria provável**: Grava o grupo nela<br>**Segunda subcategoria provável**: Grava o grupo nela<br>**Não reconheço**: Vai para Outras despesas ou Outras receitas, com a observação "não identificado"<br>**Campo de texto** (o que foi, nas suas palavras; ex.: conserto do carro, presente para a minha irmã): Mostra a subcategoria escolhida e grava | Gravar o grupo com confirmar.py | Conversa |
| Estes até 5 itens estão certos? | **Todos certos**: Grava o lote; quantidade e soma têm de bater com o que foi mostrado<br>**Algum está errado**: Pergunta qual e o que é; grava os outros<br>**Não reconheço algum**: Pergunta qual; ele vai para Outras despesas, com a observação "não identificado", e os outros são gravados<br>**Campo de texto** (o que corrigir; ex.: a segunda é presente): Corrige o que foi escrito e grava o lote | Gravar o lote com confirmar.py --lote | Conversa |
| Estes são os menores valores, com a categoria que sugiro para cada um. Estão certos? | **Todos certos**: Grava a lista<br>**Quero ver de 5 em 5**: Pergunta em lotes de 5<br>**Campo de texto** (o que corrigir; ex.: a padaria é lanche do trabalho): Corrige o que foi escrito e grava o resto | Gravar os miúdos com confirmar.py --lote | Conversa |
| Nenhuma subcategoria serve para este lançamento. Crio uma nova? | **Criar a sugerida**: Cria com taxonomia.py e classifica nela<br>**Usar a mais próxima**: Classifica na que já existe<br>**Campo de texto** (outro nome ou outra categoria): Mostra como fica e pergunta de novo | taxonomia.py criar | Conversa |
| Quais destes quer que eu classifique sempre assim, sem perguntar? | **Uma opção por regra**: Cria a regra marcada, reimporta e mostra o que ela pegou<br>**Nenhuma**: Fica gravado só nestes lançamentos | Criar regra com regra.py --aplicar | Conversa |

## Atualizar mercado

```mermaid
flowchart TD
  caixinha_c{"Uma aplicação não tem caixinha definida?"}
  caixinha_c -- Sim --> caixinha
  caixinha_c -- Não --> taxa_referencia_c
  caixinha[/"Esta aplicação entrou em qual caixinha?"/]
  caixinha -- "Uma que já existe" --> taxa_referencia_c
  caixinha -- "Uma nova" --> taxa_referencia_c
  taxa_referencia_c{"Aparece 'SEM TAXA DE REFERÊNCIA'?"}
  taxa_referencia_c -- Sim --> taxa_referencia
  taxa_referencia_c -- Não --> fase_fechar
  taxa_referencia[/"Não tenho fonte oficial para a sua moeda. Com que taxa quer comparar os seus investimentos?"/]
  taxa_referencia -- "Ficar sem comparação" --> fase_fechar
  taxa_referencia -- "Não sei agora" --> fase_fechar
  taxa_referencia -- "Campo de texto" --> fase_fechar
  fase_fechar(["Fase: Conferir o mês"])
  classDef pessoa fill:#fde68a,stroke:#b45309,color:#111827
  class caixinha,taxa_referencia pessoa
```

| Pergunta | Respostas | Parado até responder | Quem segura |
|---|---|---|---|
| Esta aplicação entrou em qual caixinha? | **Uma que já existe**: Reabre em ativos.csv e roda de novo<br>**Uma nova**: Pergunta nome, rendimento contratado e finalidade e cadastra | Calcular a rentabilidade | Programa |
| Não tenho fonte oficial para a sua moeda. Com que taxa quer comparar os seus investimentos? | **Ficar sem comparação**: Grava com mercado taxa --pular; o dashboard mostra só a carteira<br>**Não sei agora**: Segue sem a linha e pergunta de novo na próxima atualização<br>**Campo de texto** (nome da taxa, % ao ano e desde quando; ex.: TIIE, 7,25% desde 01/01/2026): Grava com mercado taxa e atualiza; quando ela mudar, basta dizer a nova e a data | Mostrar a linha de comparação na rentabilidade | Programa |

## Conferir o mês

```mermaid
flowchart TD
  saldo_final[/"O saldo da Visão Geral é igual ao do app do banco?"/]
  saldo_final -- "É igual" --> fase_insights
  saldo_final -- "É diferente" --> saldo_nao_confere
  fase_insights(["Fase: Sugestões da IA"])
  saldo_nao_confere(["Importar: O saldo deste mês não fecha: falta um mês ou um lançamento. Como seguimos?"])
  classDef pessoa fill:#fde68a,stroke:#b45309,color:#111827
  class saldo_final pessoa
```

| Pergunta | Respostas | Parado até responder | Quem segura |
|---|---|---|---|
| O saldo da Visão Geral é igual ao do app do banco? | **É igual**: Segue para as sugestões<br>**É diferente**: Volta a procurar o que falta | Gerar as sugestões do mês | Conversa |

## Sugestões da IA

```mermaid
flowchart TD
  resposta_sugestao[/"O que achou de cada sugestão?"/]
  resposta_sugestao -- "Útil" --> fim
  resposta_sugestao -- "Já fiz" --> fim
  resposta_sugestao -- "Não serve" --> motivo_da_recusa
  motivo_da_recusa[/"Por que não serve?"/]
  motivo_da_recusa -- "Eu já sabia" --> fim
  motivo_da_recusa -- "Não me importo" --> fim
  motivo_da_recusa -- "Não dá para mudar" --> fim
  motivo_da_recusa -- "O número está errado" --> fim
  fim([Fim])
  classDef pessoa fill:#fde68a,stroke:#b45309,color:#111827
  class resposta_sugestao,motivo_da_recusa pessoa
```

| Pergunta | Respostas | Parado até responder | Quem segura |
|---|---|---|---|
| O que achou de cada sugestão? | **Útil**: Fica no dashboard e entra no acompanhamento<br>**Já fiz**: Fica marcada no dashboard<br>**Não serve**: Sai do dashboard e não volta | Ajustar as próximas sugestões | Conversa |
| Por que não serve? | **Eu já sabia**: Assunto perde peso; as próximas cruzam mais dados<br>**Não me importo**: Assunto perde peso<br>**Não dá para mudar**: Assunto perde peso<br>**O número está errado**: Investiga o cálculo e os lançamentos | Escrever a substituta | Conversa |

## Cadastrar e mudar

```mermaid
flowchart TD
  dados_do_cadastro_c{"Falta um dado que o cadastro exige?"}
  dados_do_cadastro_c -- Sim --> dados_do_cadastro
  dados_do_cadastro_c -- Não --> conferir_cadastro_c
  dados_do_cadastro[/"Para cadastrar, ainda preciso destes dados. Quais são?"/]
  dados_do_cadastro -- "Respondeu" --> conferir_cadastro_c
  conferir_cadastro_c{"O programa avisou algo, ou um dado não veio da pessoa?"}
  conferir_cadastro_c -- Sim --> conferir_cadastro
  conferir_cadastro_c -- Não --> mudar_item_c
  conferir_cadastro[/"Vou gravar assim. Está certo?"/]
  conferir_cadastro -- "Está certo" --> mudar_item_c
  conferir_cadastro -- "Não grave" --> fim
  conferir_cadastro -- "Campo de texto" --> conferir_cadastro
  mudar_item_c{"A pessoa quer mudar ou excluir um item?"}
  mudar_item_c -- Sim --> mudar_item
  mudar_item_c -- Não --> juntar_item_c
  mudar_item[/"Isto muda também o que já está gravado com este item. Faço?"/]
  mudar_item -- "Pode mudar" --> juntar_item_c
  mudar_item -- "Juntar com outra" --> juntar_item
  mudar_item -- "Deixar como está" --> fim
  mudar_item -- "Campo de texto" --> mudar_item
  juntar_item_c{"Duas subcategorias vão virar uma?"}
  juntar_item_c -- Sim --> juntar_item
  juntar_item_c -- Não --> tirar_regra_c
  juntar_item[/"Isto junta duas subcategorias, e depois não dá para saber o que era de cada uma. Autoriza?"/]
  juntar_item -- "Não autorizo" --> fim
  juntar_item -- "Autorizo" --> tirar_regra_c
  tirar_regra_c{"A pessoa quer tirar uma regra?"}
  tirar_regra_c -- Sim --> tirar_regra
  tirar_regra_c -- Não --> fim
  tirar_regra[/"O que esta regra já classificou fica como está, ou volta para você confirmar?"/]
  tirar_regra -- "Fica como está" --> fim
  tirar_regra -- "Volta para confirmar" --> fim
  tirar_regra -- "Campo de texto" --> fim
  fim([Fim])
  classDef pessoa fill:#fde68a,stroke:#b45309,color:#111827
  class dados_do_cadastro,conferir_cadastro,mudar_item,juntar_item,tirar_regra pessoa
  classDef trava fill:#fde68a,stroke:#b91c1c,stroke-width:4px,color:#111827
  class juntar_item trava
```

| Pergunta | Respostas | Parado até responder | Quem segura |
|---|---|---|---|
| Para cadastrar, ainda preciso destes dados. Quais são? | Aberta: cada campo obrigatório que faltou, com o nome que ele tem na tela | cadastrar.py --aplicar | Programa |
| Vou gravar assim. Está certo? | **Está certo**: Grava com cadastrar.py --aplicar<br>**Não grave**: Nada muda<br>**Campo de texto** (o que corrigir; ex.: o saldo é 4.200,00): Corrige e mostra de novo | cadastrar.py --aplicar | Conversa |
| Isto muda também o que já está gravado com este item. Faço? | **Pode mudar**: Grava, nos cadastros e nos lançamentos<br>**Juntar com outra**: Pergunta com qual e pede a sua autorização<br>**Deixar como está**: Nada muda<br>**Campo de texto** (outro nome): Mostra como fica e pergunta de novo | taxonomia.py mudar --aplicar, taxonomia.py tirar e cadastrar.py tirar --aplicar | Conversa |
| Isto junta duas subcategorias, e depois não dá para saber o que era de cada uma. Autoriza? | **Não autorizo**: Nada muda<br>**Autorizo**: Passa tudo para a outra e tira a primeira | taxonomia.py mudar --juntar-em --aplicar | Autorização na tela |
| O que esta regra já classificou fica como está, ou volta para você confirmar? | **Fica como está**: Tira a regra; só os próximos lançamentos deixam de ser classificados por ela<br>**Volta para confirmar**: Tira com --soltar e reimporta: os lançamentos passam pelas outras regras ou voltam para a lista<br>**Campo de texto** (a subcategoria certa, se a regra estava errada): Tira a regra com --soltar, cria a certa e reimporta | regra.py --tirar --aplicar | Conversa |

## A qualquer momento

```mermaid
flowchart TD
  apagar_dados_c{"Um comando apaga, move ou troca arquivo da pasta de dados?"}
  apagar_dados_c -- Sim --> apagar_dados
  apagar_dados_c -- Não --> fim
  apagar_dados[/"Isto pode apagar ou trocar arquivos da sua pasta de dados. Autoriza?"/]
  apagar_dados -- "Não autorizo" --> fim
  apagar_dados -- "Autorizo" --> fim
  fim([Fim])
  classDef pessoa fill:#fde68a,stroke:#b45309,color:#111827
  class apagar_dados pessoa
  classDef trava fill:#fde68a,stroke:#b91c1c,stroke-width:4px,color:#111827
  class apagar_dados trava
```

| Pergunta | Respostas | Parado até responder | Quem segura |
|---|---|---|---|
| Isto pode apagar ou trocar arquivos da sua pasta de dados. Autoriza? | **Não autorizo**: Nada muda<br>**Autorizo**: Executa só este comando | O comando inteiro | Autorização na tela |
