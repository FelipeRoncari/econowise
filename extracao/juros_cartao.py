"""Juros de parcelamento e renegociação da fatura do cartão (lançamentos derivados, não vêm de extrato).

Na fatura, um parcelamento aparece como crédito (+X: o valor tirado da fatura) e depois parcelas (−p) com juros.
Crédito e parcelas são movimentação (as compras já são despesa). O custo é a diferença:
    juros do plano = −(soma das parcelas + soma dos créditos)
e vira despesa Dívidas › Juros e rotativo do cartão, rateada pelas parcelas (data de cada parcela). Para não mexer
no saldo, cada juro tem um par de movimentação (+). Arquivos: dados/lancamentos/AAAA-MM_cartaonubank_ajuste.csv,
regerados a cada importação.

Planos: identificados pelo texto entre parênteses ("(12/Agosto)"). Linhas sem chave:
- "outros" na data em que um plano nasce → esse plano; "outros" sem plano naquela data → plano anterior à janela
  dos arquivos (crédito desconhecido; não dá para saber os juros, fica só como movimentação);
- "Encerramento de dívida" e "Estorno de juros" → plano mais recente criado antes daquela data (é a quitação dele).
"""

from __future__ import annotations

import re
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from classificar import carregar_subcategorias, preencher
from normalizar import ARQ, LANCAMENTOS, Lancamento, gravar_csv, lancamentos_de, ler_csv, nome_arquivo, numerar_ocorrencias, sem_acentos

SUBS_FINANCIAMENTO = {"Parcelamento da fatura", "Renegociação ou portabilidade"}
CHAVE = re.compile(r"\((\d{1,2}/[A-Za-zçÇ]+)\)")
ANTERIOR = "anterior à janela"
MESES = {m: i for i, m in enumerate("janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro".split(), 1)}


def _plano_de(l: dict[str, str], criados: dict[str, str]) -> str:
    m = CHAVE.search(l["descricao_original"])
    if m:
        return m.group(1)
    if l["descricao_original"].strip().lower() == "outros":
        return next((k for k, d in criados.items() if d == l["data"]), ANTERIOR)
    anteriores = [(d, k) for k, d in criados.items() if d < l["data"]]
    return max(anteriores)[1] if anteriores else ANTERIOR


def planos() -> dict[str, list[dict[str, str]]]:
    linhas = [l for p in lancamentos_de(LANCAMENTOS, "fatura") for l in ler_csv(p)
              if l["subcategoria"] in SUBS_FINANCIAMENTO]
    criados: dict[str, str] = {}  # chave -> data em que o plano nasceu (o próprio nome: "12/Agosto" = 12/08)
    for l in sorted(linhas, key=lambda l: l["data"]):
        m = CHAVE.search(l["descricao_original"])
        if m and m.group(1) not in criados:
            dia, nome_mes = m.group(1).split("/")
            mes = MESES[sem_acentos(nome_mes).lower()]
            ano = int(l["data"][:4]) - (1 if mes > int(l["data"][5:7]) else 0)
            criados[m.group(1)] = f"{ano}-{mes:02d}-{int(dia):02d}"
    out: dict[str, list[dict[str, str]]] = {}
    for l in linhas:
        out.setdefault(_plano_de(l, criados), []).append(l)
    return out


def gerar() -> tuple[int, Decimal]:
    for p in lancamentos_de(LANCAMENTOS, "ajuste", ARQ.texto("Cartão Nubank")):
        p.unlink()
    subs = carregar_subcategorias()
    por_mes: dict[str, list[Lancamento]] = {}
    total = Decimal(0)
    for chave, ls in planos().items():
        creditos = sum((Decimal(l["valor"]) for l in ls if Decimal(l["valor"]) > 0), Decimal(0))
        parcelas = [l for l in ls if Decimal(l["valor"]) < 0]
        soma_parcelas = sum((Decimal(l["valor"]) for l in parcelas), Decimal(0))
        juros = -(soma_parcelas + creditos)
        if chave == ANTERIOR or creditos == 0 or juros <= 0 or not parcelas:
            continue
        total += juros
        restante = juros
        for i, p in enumerate(parcelas):
            parte = restante if i == len(parcelas) - 1 else (juros * Decimal(p["valor"]) / soma_parcelas).quantize(
                Decimal("0.01"), ROUND_HALF_UP)
            restante -= parte
            comum = dict(data=date.fromisoformat(p["data"]), instituicao="Nubank", conta_ou_cartao="nubank-cartao",
                         forma_pagamento="credito", arquivo_origem=ARQ.texto("{arquivo} (juros derivados)", arquivo=p["arquivo_origem"]))
            desp = Lancamento(descricao_original=ARQ.texto("Juros do plano ({plano}) · parcela de {data}", plano=chave, data=p["data"]), valor=-parte,
                              descricao=ARQ.texto("Juros · {descricao}", descricao=p["descricao"]), **comum)
            preencher(desp, "despesa", "Dívidas", "Juros e rotativo do cartão", subs)
            contra = Lancamento(descricao_original=ARQ.texto("Contrapartida dos juros do plano ({plano}) · {data}", plano=chave, data=p["data"]),
                                valor=parte, descricao=ARQ.texto("Parcela sem os juros · {descricao}", descricao=p["descricao"]), **comum)
            preencher(contra, p["tipo"], p["categoria"], p["subcategoria"], subs)
            for x in (desp, contra):
                x.parcela = ""
            mes = p["arquivo_origem"].split("/")[-1][:7]
            por_mes.setdefault(mes, []).extend([desp, contra])
    for ls in por_mes.values():
        numerar_ocorrencias(ls)  # duas parcelas iguais na mesma fatura, na antecipação
    n = sum(gravar_csv(LANCAMENTOS / nome_arquivo(m, ARQ.texto("Cartão Nubank"), "ajuste"), ls) for m, ls in sorted(por_mes.items()))
    return n, total
