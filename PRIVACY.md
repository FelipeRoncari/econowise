# Privacidade

Vale para o plugin EconoWise. Atualizado em 31/12/2026.

**Quem mantém o EconoWise não recebe nenhum dado seu.** Não há servidor, conta, anúncio nem medição de uso.

## O que fica no seu computador

Os originais do banco, os lançamentos, os cadastros e as sugestões ficam na sua pasta de dados (`~/EconoWise`, se você não escolheu outra). O dashboard roda no seu computador e só lê essa pasta. O EconoWise não criptografa os arquivos: proteja o computador e o backup.

O navegador guarda, também só no seu computador, o que você escolhe na tela: as respostas dos itens a revisar (com o nome da loja ou da pessoa), as da saúde financeira e os valores que você digitar nas configurações da reserva e da independência.

## O que sai dele

| Para onde | O quê | Quando |
|---|---|---|
| Anthropic | O que o Claude lê na conversa: descrições, nomes de quem pagou ou recebeu, valores, datas e o que você escreve | Sempre que você usa o plugin |
| Bancos centrais e institutos de estatística (Brasil, zona do euro, Estados Unidos e Reino Unido) | Só o pedido da taxa e o período. Nenhum lançamento seu | Ao atualizar as taxas |
| PyPI, npm e GitHub | O pedido de download de programas e bibliotecas | Ao instalar e atualizar |

Como em qualquer acesso à internet, esses serviços veem o seu endereço IP. O uso que a Anthropic faz da conversa segue os termos e as configurações da sua conta: veja a [política de privacidade](https://www.anthropic.com/legal/privacy).

## Documentos e senhas

Os números de documento dos países listados no [README](README.md#seus-dados) viram `•••` no que o EconoWise grava ou mostra. O arquivo original não muda. Nomes, agência e conta continuam aparecendo. A senha do PDF fica só numa variável do seu sistema, definida por você.

## Dados de outras pessoas

Extratos trazem nomes de quem pagou ou recebeu. Use só arquivos seus ou de quem autorizou.

## Apagar

Remover o plugin não apaga seus dados. Para isso, apague a pasta de dados e, no navegador, os dados do site `localhost`. O que já foi enviado na conversa segue as regras da sua conta da Anthropic.

## Dúvidas

Abra uma issue, sem dados pessoais. Para falha de segurança, siga o [SECURITY.md](SECURITY.md).
