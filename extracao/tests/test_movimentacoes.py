import shutil
from datetime import date
from decimal import Decimal
from pathlib import Path

import classificar
import juros_cartao
from normalizar import CADASTROS, Lancamento, gravar_csv, ler_csv


def _l(desc, valor, d=date(2026, 3, 10), conta="nubank-conta", origem="x"):
    return Lancamento(data=d, descricao_original=desc, valor=Decimal(valor), instituicao="Nubank",
                      conta_ou_cartao=conta, forma_pagamento="", arquivo_origem=origem)


def test_pix_no_credito_vira_movimentacao():
    credito = _l("Valor adicionado na conta por cartão de crédito - Valor adicionado para Pix no Crédito", "150.00")
    pix = _l("Transferência enviada pelo Pix - EMPRESA EXEMPLO - 00.000.000/0001-00", "-150.00")
    outro_pix = _l("Transferência enviada pelo Pix - Loja", "-10.00")
    assert classificar.parear_pix_no_credito([credito, pix, outro_pix]) == 1
    assert (pix.tipo, pix.subcategoria) == ("movimentacao", "Entre contas próprias")
    assert outro_pix.status == "para_classificar"


def test_juros_do_parcelamento(tmp_path: Path, monkeypatch):
    lan = tmp_path / "lancamentos"
    lan.mkdir()
    subs = classificar.carregar_subcategorias()
    origem = "Faturas/2026/Nubank/Cartão de Crédito/2026-04_nubank_fatura.csv"
    linhas = [_l("Parcelamento de Fatura (10/Março) - 1/3", "2400.00", conta="nubank-cartao", origem=origem)]
    linhas += [_l(f"Parcelamento de Fatura (10/Março) - {i}/3", "-1000.00", date(2026, 3 + i, 5), "nubank-cartao", origem)
               for i in range(1, 4)]
    for l in linhas:
        classificar.preencher(l, "movimentacao", "Cartões", "Parcelamento da fatura", subs)
    gravar_csv(lan / "2026-04_nubank_fatura.csv", linhas)
    monkeypatch.setattr(juros_cartao, "LANCAMENTOS", lan)

    n, juros = juros_cartao.gerar()
    assert juros == Decimal("600.00") and n == 6
    ajuste = ler_csv(lan / "2026-04_cartaonubank_ajuste.csv")
    assert sum(Decimal(l["valor"]) for l in ajuste) == 0  # não mexe no saldo
    assert sum(Decimal(l["valor"]) for l in ajuste if l["tipo"] == "despesa") == Decimal("-600.00")


def test_parcelas_iguais_na_mesma_fatura_tem_ids_diferentes(tmp_path: Path, monkeypatch):
    # quem antecipa paga duas parcelas do mesmo plano no mesmo dia
    subs, origem = classificar.carregar_subcategorias(), "Faturas/2026/Nubank/Cartão de Crédito/2026-04_nubank_fatura.csv"
    linhas = [_l("Parcelamento de Fatura (10/Março)", v, date(2026, 4, 5), "nubank-cartao", origem) for v in ("1800.00", "-1000.00", "-1000.00")]
    for l in linhas:
        classificar.preencher(l, "movimentacao", "Cartões", "Parcelamento da fatura", subs)
    gravar_csv(tmp_path / "2026-04_nubank_fatura.csv", linhas)
    monkeypatch.setattr(juros_cartao, "LANCAMENTOS", tmp_path)
    assert juros_cartao.gerar() == (4, Decimal("200.00"))
    assert len({l["id"] for l in ler_csv(tmp_path / "2026-04_cartaonubank_ajuste.csv")}) == 4
