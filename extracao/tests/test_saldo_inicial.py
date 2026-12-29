"""Saldo inicial da conta calculado pelo saldo final do OFX. Dados inventados."""

import shutil
from datetime import date
from decimal import Decimal

import pytest

import classificar
import importar
from importar import Totais, abertura, gravar_saldo_inicial
from leitores import generico
from normalizar import ARQ, CADASTROS, Lancamento


def _l(valor, dia):
    return Lancamento(data=date(2026, 1, dia), descricao_original="x", valor=Decimal(valor), instituicao="Nubank", conta_ou_cartao="nubank-conta",
                      forma_pagamento="", arquivo_origem="x")


def _mes(mes, *ab):
    return Totais(arquivo="", instituicao="Nubank", tipo="extrato", mes=mes, n=1, entradas=Decimal(0), saidas=Decimal(0), para_classificar=0,
                  duplicados=0, conta="nubank-conta", abertura=(date.fromisoformat(ab[0]), Decimal(ab[1])) if ab else None)


JAN, FEV = _mes("2026-01", "2026-01-04", "100.00"), _mes("2026-02", "2026-02-02", "250.00")


@pytest.fixture
def conta(tmp_path, monkeypatch):
    cad = tmp_path / "cadastros"
    shutil.copytree(CADASTROS, cad)
    for m in (classificar, importar):
        monkeypatch.setattr(m, "CADASTROS", cad)
    monkeypatch.setattr(importar, "documentos", lambda de, ate: [])
    colunas = ["id", "instituicao", "apelido", "tipo", "agencia", "conta_mascarada", "saldo_inicial", "data_saldo_inicial", "ativa"]

    def gravar(saldo="", dia=""):
        ARQ.gravar(cad / "contas.csv", colunas, [dict(id="nubank-conta", instituicao="Nubank", saldo_inicial=saldo, data_saldo_inicial=dia, ativa="sim"),
                                                 dict(id="outro-conta", instituicao="Outro", ativa="sim")])

    gravar()
    gravar.ler = lambda: tuple(classificar._ler("contas.csv")[0][c] for c in ("saldo_inicial", "data_saldo_inicial"))
    return gravar


def test_abertura_e_o_saldo_final_menos_o_que_passou():
    lidos = [_l("3000.00", 5), _l("-90.00", 10)]
    assert abertura(lidos, "2026-01", Decimal("3010.00"), date(2026, 1, 31)) == (date(2026, 1, 4), Decimal("100.00"))


@pytest.mark.parametrize("saldo, dia", [(None, date(2026, 1, 31)), (Decimal(1), None), (Decimal(1), date(2026, 1, 9)), (Decimal(1), date(2026, 3, 2))])
def test_saldo_que_nao_e_do_fim_do_extrato_nao_serve(saldo, dia):
    assert abertura([_l("3000.00", 5), _l("-90.00", 10)], "2026-01", saldo, dia) is None
    assert abertura([], "2026-01", Decimal(1), date(2026, 1, 31)) is None


def test_data_do_saldo_no_ofx(tmp_path):
    f = tmp_path / "a.ofx"
    assert generico.data_saldo_ofx(f) is None
    f.write_text("<LEDGERBAL>\n<BALAMT>10.00\n<DTASOF>20260131000000[-3:BRT]</LEDGERBAL>", encoding="utf-8")
    assert generico.data_saldo_ofx(f) == date(2026, 1, 31)
    f.write_text("<LEDGERBAL><BALAMT>10.00<DTASOF>00000000</LEDGERBAL>", encoding="utf-8")
    assert generico.data_saldo_ofx(f) is None


def test_preenche_o_que_esta_vazio_e_nao_repete(conta):
    assert "calculado pelo OFX" in gravar_saldo_inicial([JAN, FEV])[0]
    assert conta.ler() == ("100.00", "2026-01-04")
    assert gravar_saldo_inicial([JAN, FEV]) == []


def test_mes_mais_antigo_leva_a_abertura_para_tras(conta):
    gravar_saldo_inicial([FEV])
    assert conta.ler() == ("250.00", "2026-02-02")
    gravar_saldo_inicial([JAN, FEV])
    assert conta.ler() == ("100.00", "2026-01-04")


@pytest.mark.parametrize("saldo, dia, avisa", [("80.00", "2026-01-04", True), ("80.00", "", True), ("80.00", "2025-12-01", False), ("100.00", "2026-01-04", False)])
def test_valor_da_pessoa_nunca_e_trocado(conta, saldo, dia, avisa):
    conta(saldo, dia)
    avisos = gravar_saldo_inicial([JAN, FEV])
    assert conta.ler() == (saldo, dia) and [a[:22] for a in avisos] == (["SALDO INICIAL DIFERENTE"[:22]] if avisa else [])


def test_sem_ofx_no_primeiro_mes_ou_valor_ilegivel_avisa(conta):
    assert "SEM SALDO INICIAL" in gravar_saldo_inicial([_mes("2026-01"), FEV])[0] and conta.ler() == ("", "")
    conta("cem reais")
    assert "ILEGÍVEL" in gravar_saldo_inicial([JAN])[0] and conta.ler()[0] == "cem reais"


def test_importar_so_os_meses_novos_nao_calcula_do_mes_errado(conta, monkeypatch):
    monkeypatch.setattr(importar, "documentos", lambda de, ate: [(None, "Nubank", "extrato", "2026-01"), (None, "Nubank", "extrato", "2026-02")])
    assert gravar_saldo_inicial([FEV]) == [] and conta.ler() == ("", "")
    gravar_saldo_inicial([JAN, FEV])
    assert conta.ler() == ("100.00", "2026-01-04")
