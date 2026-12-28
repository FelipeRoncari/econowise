"""Fatura do cartão Nubank em CSV (`date,title,amount`).

- `date`: data da compra (AAAA-MM-DD). O mês da fatura vem do nome do arquivo.
- `amount`: positivo = compra; negativo = pagamento recebido, estorno ou crédito. No layout único o sinal inverte
  (compra vira valor negativo).
- O valor vem em dois formatos no mesmo arquivo: "4,90" e "- 1200.00".
- Linhas idênticas no mesmo dia são compras legítimas (a ocorrência no id as separa).
"""

from __future__ import annotations

import csv
from datetime import date
from pathlib import Path

from normalizar import Lancamento, valor_br

INSTITUICAO = "Nubank"
CARTAO = "nubank-cartao"


def ler(caminho_csv: Path, arquivo_origem: str = "") -> list[Lancamento]:
    lancamentos = []
    with caminho_csv.open(encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            titulo = r["title"].strip()
            lancamentos.append(
                Lancamento(
                    data=date.fromisoformat(r["date"]),
                    descricao_original=titulo,
                    valor=-valor_br(r["amount"]),
                    instituicao=INSTITUICAO,
                    conta_ou_cartao=CARTAO,
                    forma_pagamento="credito",
                    arquivo_origem=arquivo_origem or caminho_csv.name,
                )
            )
    return lancamentos


def eh_pagamento(l: Lancamento) -> bool:
    """"Pagamento recebido": quitação da fatura anterior. Movimentação, não entra no total de compras."""
    return l.descricao_original.lower().startswith("pagamento recebido")
