"""Extrato da conta Nubank.

Lançamentos: CSV do Nubank (`Data,Valor,Identificador,Descrição`; data DD/MM/AAAA, valor com ponto, já com sinal).
Saldo final do mês: OFX do mesmo mês (`<LEDGERBAL><BALAMT>`), usado para conferir a sequência de saldos.
"""

from __future__ import annotations

import csv
import re
from datetime import datetime
from decimal import Decimal
from pathlib import Path

from normalizar import Lancamento

INSTITUICAO = "Nubank"
CONTA = "nubank-conta"

# início da descrição do Nubank -> (rótulo curto, forma de pagamento)
TIPOS = {
    "transferência enviada pelo pix": ("Pix enviado", "pix"),
    "transferência recebida pelo pix": ("Pix recebido", "pix"),
    "reembolso recebido pelo pix": ("Reembolso Pix", "pix"),
    "transferência recebida": ("Transferência recebida", "transferencia"),
    "transferência enviada": ("Transferência enviada", "transferencia"),
    "compra no débito via nupay": ("NuPay", "debito"),
    "compra no débito": ("Débito", "debito"),
    "pagamento de boleto efetuado": ("Boleto", "boleto"),
    "pagamento de fatura": ("Pagamento de fatura", "transferencia"),
    "valor adicionado na conta por cartão de crédito": ("Pix no crédito", "credito"),
    "aplicação rdb": ("Aplicação RDB", "transferencia"),
    "resgate rdb": ("Resgate RDB", "transferencia"),
    "depósito de empréstimo": ("Depósito de empréstimo", "transferencia"),
    "resgate de empréstimo": ("Resgate de empréstimo", "transferencia"),
    "pagamento de parcela de empréstimo": ("Parcela de empréstimo", "debito_automatico"),
    "débito em conta": ("Débito em conta", "debito_automatico"),
    "crédito em conta": ("Crédito em conta", "transferencia"),
    "estorno": ("Estorno", "estorno"),
}


def descricao_curta(original: str) -> tuple[str, str]:
    """"Transferência enviada pelo Pix - FULANO - 000.000.000-00 - BANCO..." -> ("Pix enviado · FULANO", "pix")."""
    partes = [p.strip() for p in original.split(" - ")]
    chave = partes[0].lower()
    rotulo, forma = TIPOS.get(chave, (partes[0], ""))
    nome = partes[1] if len(partes) > 1 else ""
    # nome de pessoa jurídica às vezes vem precedido do CNPJ do MEI ("12.345.678 FULANO")
    nome = re.sub(r"^\d{2}\.\d{3}\.\d{3}\s+", "", nome)
    return (f"{rotulo} · {nome}" if nome and chave != "valor adicionado na conta por cartão de crédito" else rotulo), forma


def ler(caminho_csv: Path, arquivo_origem: str = "") -> list[Lancamento]:
    lancamentos = []
    with caminho_csv.open(encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            original = r["Descrição"].strip()
            descricao, forma = descricao_curta(original)
            lancamentos.append(
                Lancamento(
                    data=datetime.strptime(r["Data"], "%d/%m/%Y").date(),
                    descricao_original=original,
                    descricao=descricao,
                    valor=Decimal(r["Valor"]),
                    instituicao=INSTITUICAO,
                    conta_ou_cartao=CONTA,
                    forma_pagamento=forma,
                    arquivo_origem=arquivo_origem or caminho_csv.name,
                )
            )
            lancamentos[-1].parcela = ""  # extrato não tem parcela; não ler "n/N" de dados bancários
    return lancamentos


def saldo_final(caminho_ofx: Path) -> Decimal | None:
    """Saldo da conta no fim do período do OFX (LEDGERBAL), ou None se o OFX não existir."""
    if not caminho_ofx.exists():
        return None
    texto = caminho_ofx.read_text(encoding="utf-8", errors="replace")
    m = re.search(r"<LEDGERBAL>\s*<BALAMT>\s*(-?[\d.]+)", texto)
    return Decimal(m.group(1)) if m else None
