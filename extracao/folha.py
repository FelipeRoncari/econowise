"""Ajuste de folha: consignado descontado direto do salário .

O salário chega no Nubank já líquido, então a parcela do consignado não aparece em nenhum extrato. Para Despesas e
Renda Comprometida ficarem certas, cada mês com desconto ganha dois lançamentos que NÃO vêm de extrato:
- receita Salário e Trabalho › Salário (+parcela): a parte do salário bruto que foi para o banco;
- despesa Dívidas › Consignado (−parcela), uma por contrato, com "n/N" em `parcela`.
O efeito no saldo da conta é zero. Origem: dados/cadastros/dividas.csv (subcategoria Consignado). Ficam em
dados/lancamentos/AAAA-MM_folha_ajuste.csv, regerados a cada importação, com forma_pagamento = desconto_em_folha.

Mês do desconto: de `inicio` a `fim` do contrato, até o último salário importado. Data = data do salário do mês
(ou o dia de vencimento, se o salário daquele mês não estiver nos extratos).
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal

from classificar import _ler, carregar_subcategorias, preencher
from normalizar import ARQ, LANCAMENTOS, Lancamento, gravar_csv, lancamentos_de, ler_csv, nome_arquivo, numerar_ocorrencias

FORMA = "desconto_em_folha"
CONTA = "folha"
INSTITUICAO = ARQ.texto("Folha de pagamento")
ORIGEM = f"{ARQ.pasta('cadastros')}/{ARQ.arquivo('dividas.csv')}"


def _meses(inicio: str, fim: str) -> list[str]:
    a, m = map(int, inicio.split("-"))
    out = []
    while f"{a}-{m:02d}" <= fim:
        out.append(f"{a}-{m:02d}")
        a, m = (a + 1, 1) if m == 12 else (a, m + 1)
    return out


def gerar() -> int:
    for p in lancamentos_de(LANCAMENTOS, "ajuste", ARQ.texto("Folha")):
        p.unlink()
    salarios = {}
    for p in lancamentos_de(LANCAMENTOS, "extrato"):
        for l in ler_csv(p):
            if l["subcategoria"] == "Salário":
                salarios.setdefault(l["data"][:7], l["data"])
    if not salarios:
        return 0
    ultimo = max(salarios)
    subs = carregar_subcategorias()
    por_mes: dict[str, list[Lancamento]] = {}
    for d in _ler("dividas.csv"):
        if d["subcategoria"] != "Consignado" or d["status"] != "ativo":
            continue
        total = int(d["parcelas_total"])
        for n, mes in enumerate(_meses(d["inicio"], min(d["fim"], ultimo))[:total], start=1):
            dia = salarios.get(mes) or f"{mes}-{int(d['dia_vencimento']):02d}"
            v = Decimal(d["parcela_valor"])
            comum = dict(data=date.fromisoformat(dia), instituicao=INSTITUICAO, conta_ou_cartao=CONTA,
                         forma_pagamento=FORMA, arquivo_origem=ORIGEM)
            despesa = Lancamento(descricao_original=ARQ.texto("Desconto em folha · {nome}", nome=d["nome"]), valor=-v,
                                 descricao=ARQ.texto("{nome} · desconto em folha", nome=d["nome"]), parcela=f"{n}/{total}", **comum)
            preencher(despesa, "despesa", "Dívidas", "Consignado", subs)
            bruto = Lancamento(descricao_original=ARQ.texto("Salário bruto (parte descontada) · {nome}", nome=d["nome"]), valor=v,
                               descricao=ARQ.texto("Salário · parte descontada para {nome}", nome=d["nome"]), **comum)
            preencher(bruto, "receita", "Salário e Trabalho", "Salário", subs)
            por_mes.setdefault(mes, []).extend([bruto, despesa])
    n = 0
    for mes, ls in sorted(por_mes.items()):
        numerar_ocorrencias(ls)  # dois contratos com o mesmo nome e a mesma parcela
        n += gravar_csv(LANCAMENTOS / nome_arquivo(mes, ARQ.texto("Folha"), "ajuste"), ls)
    return n
