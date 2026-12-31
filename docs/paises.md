# Países, moedas e taxas

Três escolhas, cada uma com um efeito:

| Escolha | O que muda |
|---|---|
| **País** | Subcategorias, tipos de investimento, regras iniciais, índice de inflação e o documento que é escondido. Não muda depois |
| **Moeda** | Como os valores aparecem e a taxa com que a carteira é comparada |
| **Idioma** | Só as palavras |

Categorias, classes de investimento e grupos de movimentação são os mesmos em todo país: as contas do dashboard dependem deles.

## País

A lista do Brasil está em `modelos/cadastros/`. `modelos/paises.json` diz o que tirar, mudar e pôr: primeiro `neutro`, que vale para quem mora fora do Brasil, e depois o país.

| País | Itens próprios (alguns) | Garantia citada | Documento escondido, além do CPF |
|---|---|---|---|
| Brasil | IPTU, IPVA, FGTS, Tesouro, CDB, LCI, PGBL | FGC | |
| Portugal | IMI, IUC, Segurança Social, Certificados de Aforro, PPR | Fundo de Garantia de Depósitos | NIF |
| Espanha | IBI, cuota de autónomos, pagas extra, Letras del Tesoro, PIAS | Fondo de Garantía de Depósitos | DNI e NIE |
| França | Taxe foncière, URSSAF, Livret A, LEP, PEA, assurance vie, PER | FGDR e FGAP | Número de segurança social |
| Reino Unido | Council Tax, State Pension, ISA, Premium Bonds, Gilts, SIPP | FSCS e HM Treasury | National Insurance |
| Estados Unidos | Social Security, CD, Treasuries, 401(k), IRA, HSA, 529 | FDIC ou NCUA | SSN e ITIN |
| Outro | Itens neutros: imposto do imóvel, depósito a prazo, título público, plano de previdência | | Nenhum: o documento aparece |

- **O que falta é perguntado** ao configurar (`itens_do_pais`) e ao classificar, quando nenhum item serve (`nova_subcategoria`). `taxonomia.py` cria, muda e tira.
- **Imposto vai em palavras, sem alíquota.** Porcentagem e limite mudam todo ano, e o número velho seria pior que nenhum. No Brasil as alíquotas aparecem, com a data de quando valem; o cálculo do imposto no resgate também é só daqui. Conferido em 30/12/2026: a [Lei 15.588/2026](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/lei/L15588.htm) cobra 5% de LCI, LCA, LIG, CRI e CRA emitidas a partir de 01/01/2027.
- O documento só é escondido quando tem o dígito verificador certo ou o formato próprio dele. Conta e telefone ficam como estão.
- As descrições de imposto são um resumo, não orientação fiscal. Revisar uma vez por ano.

## Taxa de comparação, pela moeda

| Moeda | Taxa | Fonte |
|---|---|---|
| Real | CDI (e Selic) | Banco Central do Brasil, SGS 12 e 11 |
| Euro | €STR | Banco Central Europeu, `EST/B.EU000A2X2A25.WT` |
| Dólar americano | SOFR | Federal Reserve de Nova York |
| Libra | SONIA | Banco da Inglaterra, `IUDSOIA` |
| Outra | A que a pessoa informar: nome, % ao ano e desde quando | `taxa_referencia.csv`; também dá para ficar sem |

Em real, o rendimento conta os dias úteis. Nas outras moedas, todos os dias; fim de semana, feriado e dia ainda não publicado repetem a última taxa. €STR e SOFR são divididas por 360, SONIA por 365, que é a convenção de cada uma.

## Inflação, pelo país

| País | Índice | Fonte |
|---|---|---|
| Brasil | IPCA | Banco Central do Brasil, SGS 433 |
| União Europeia | IHPC | Eurostat, `prc_hicp_minr` |
| Estados Unidos | CPI-U | Bureau of Labor Statistics, `CUUR0000SA0` |
| Reino Unido | CPI | Office for National Statistics, `D7BT` |
| Outro | Nenhum | |

Aparece em Investimentos: na linha de comparação da rentabilidade e no ganho acima da inflação. Sem índice, as duas somem.

Nenhuma fonte pede cadastro, e nada da pessoa é enviado. Uma fonte fora do ar não para as outras.

## O que ainda não tem

Cotação de ações, ETFs e fundos; leitores próprios de bancos de fora do Brasil (valem OFX, CSV, XLSX e PDF com prévia); conversão de moeda.

## Incluir um país

1. Um bloco novo em `modelos/paises.json`, com `tirar`, `mudar` e `por`. Nome errado para o programa.
2. Nome e descrição de cada item nos quatro `idiomas/*.json`, seções `nomes` e `cadastros`.
3. O documento em `mascara.py`, se ele tiver dígito verificador ou formato próprio, com teste do que esconde e do que não esconde.
4. O país em `gates.json` (pergunta `pais`) e nesta página.

Os testes reprovam o que faltar nos passos 1, 2 e 4.
