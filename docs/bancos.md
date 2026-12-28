# EconoWise: formatos de extrato e fatura por banco

Primeira rodada de pesquisa na internet, 27/12/2026. **Só o Nubank foi testado com arquivo real:** 25 meses de
extrato em OFX, CSV e PDF, com o mesmo resultado nos três, e 26 faturas em CSV. O resto vem de sites dos
bancos e de terceiros, alguns antigos. "Não confirmado" quer dizer que a pesquisa não achou, não que o banco não ofereça.
Os outros passam pelo leitor genérico, sempre com prévia para a pessoa conferir.

| Banco | Extrato da conta | Fatura do cartão | Confiança |
|---|---|---|---|
| Nubank | OFX, CSV, PDF | CSV | Alta: arquivos reais |
| Inter | OFX, CSV, PDF | Não confirmado | Média: blog do banco |
| C6 | Enviado por e-mail; formato não confirmado | PDF, CSV, XLSX | Média |
| PagBank | CSV, PDF | Não confirmado | Média: blog do banco |
| Mercado Pago | Planilha, PDF (até 31 dias; guias da conta de negócio) | Não confirmado | Média: blog do banco |
| Itaú | OFX pelo computador; Excel segundo terceiros | Não confirmado | Baixa: terceiros |
| Bradesco | OFX | Não confirmado | Baixa: terceiros |
| Santander | OFX | Não confirmado | Baixa: terceiros |
| Caixa | OFX, sem passo a passo | Não confirmado | Baixa: terceiros |
| Banco do Brasil | Não confirmado | Não confirmado | Nenhuma |
| PicPay | OFX ou planilha, citado por terceiro | Não confirmado | Baixa: terceiros |

## O que isso sugere

- **Extrato:** prefira OFX. É padronizado e traz o saldo para conferência.
- **Fatura:** é o ponto fraco. Só Nubank e C6 têm CSV confirmado. Nos outros pode sobrar só o PDF, que muda de banco para banco.

## Fontes

- Inter: [Super Extrato](https://blog.inter.co/super-extrato-inter)
- C6: [fatura](https://www.c6bank.com.br/blog/como-receber-a-fatura-do-meu-cartao-do-c6-bank-em-pdf), [extrato](https://www.c6bank.com.br/blog/como-receber-o-extrato-da-sua-conta-do-c6-bank-por-e-mail)
- PagBank: [extrato](https://blog.pagbank.com.br/extrato-pagbank)
- Mercado Pago: [extrato](https://www.mercadopago.com.br/blog/como-obter-extrato-mercado-pago)
- Itaú: [OFX](https://www.meucontadoronline.com.br/blog/como-exportar-o-extrato-do-itau-em-arquivo-ofx/), [Excel](https://vocepergunta.com/library/artigo/read/646072-como-baixar-extrato-em-excel), [ajuda oficial](https://www.itau.com.br/atendimento-itau/para-voce/conta-corrente)
- Bradesco: [OFX](https://www.meucontadoronline.com.br/blog/como-exportar-o-extrato-do-bradesco-em-arquivo-ofx/)
- Bradesco, Santander e Caixa: [guia da Facilite](https://www.facilite.co/como-exportar-arquivo-ofx-dos-principais-bancos)
- PicPay: [Omie](https://ajuda.omie.com.br/pt-BR/articles/4112418-conciliacao-bancaria-conciliando-carteiras-virtuais)
