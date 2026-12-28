"""Os documentos daqui são inventados ou de exemplo (529.982.247-25 e AB123456C são os usuais de documentação)."""

import csv
from datetime import date
from decimal import Decimal

import pytest

import mascara
from classificar import casa
from normalizar import Lancamento, gerar_id, gravar_csv


@pytest.mark.parametrize("antes, depois", [
    ("Pix enviado - MARIA SOUZA 52998224725 - 12.345.678/0001-90", "Pix enviado - MARIA SOUZA ••• - 12.345.678/0001-90"),
    ("CPF 529.982.247-25", "CPF •••"),
    ("CPF 529982247-25", "CPF •••"),
    ("CPF 111.222.333-44", "CPF •••"),  # verificador errado, mas o formato é de CPF
    ("SOUZA52998224725(NU", "SOUZA•••(NU"),
    ("52998224725,52998224725", "•••,•••"),
])
def test_esconde(antes, depois):
    assert mascara.mascarar(antes) == depois


@pytest.mark.parametrize("t", [
    "Agência: 1234 Conta: 12345678901-2",  # 11 dígitos, mas não é CPF
    "BANCO X (0260) Agência: 1 Conta: 1234567-8",
    "•••.123.456-••",  # o banco já escondeu
    "12.345.678/0001-90",
    "E5299822472520261228",
    "00000000000",
    "1.529.982.247,25",
    "Parcela 3/10 R$ 1.234,56",
])
def test_nao_mexe_no_resto(t):
    assert mascara.mascarar(t) == t


@pytest.mark.parametrize("pais, antes, depois", [
    ("PT", "TRF MARIA SOUSA 123456789", "TRF MARIA SOUSA •••"),
    ("PT", "NIF 123 456 789", "NIF •••"),
    ("PT", "NIF PT123456789", "NIF PT•••"),
    ("ES", "BIZUM DE ANA GIL 12345678Z", "BIZUM DE ANA GIL •••"),
    ("ES", "NIE X1234567L", "NIE •••"),
    ("ES", "DNI 12345678-Z", "DNI •••"),
    ("FR", "CPAM 255081416802538", "CPAM •••"),
    ("FR", "SECU 2 55 08 14 168 025 38", "SECU •••"),
    ("GB", "HMRC AB123456C", "HMRC •••"),
    ("GB", "NI AB 12 34 56 C", "NI •••"),
    ("US", "SSA TREAS 123-45-6789", "SSA TREAS •••"),
    ("US", "CPF 529.982.247-25", "CPF •••"),  # o CPF é escondido em qualquer país
])
def test_esconde_o_documento_do_pais(pais, antes, depois):
    assert mascara.mascarar(antes, pais) == depois


@pytest.mark.parametrize("pais, t", [
    ("PT", "TRF 123456780"),  # verificador errado
    ("PT", "Telefone 912345678 Conta 00123456789"),
    ("PT", "MB WAY 123456789,50"),
    ("ES", "Recibo 12345678A"),  # letra errada
    ("ES", "IBAN ES9121000418450200051332"),
    ("FR", "REF 255081416802539"),  # chave errada
    ("FR", "CB 4970101234567890"),
    ("GB", "REF GB123456A"),  # começo que nunca é usado
    ("GB", "FASTER PAYMENT AB1234567C"),
    ("US", "Card 4111-1111-1111-1111"),
    ("US", "Tel 555-123-4567 Ref 000-12-3456"),
    ("BR", "NIF 123456789 DNI 12345678Z SSN 123-45-6789"),  # só o do país da pessoa
    ("MX", "RFC GODE561231GR8 123-45-6789"),
])
def test_documento_do_pais_nao_mexe_no_resto(pais, t):
    assert mascara.mascarar(t, pais) == t


def test_pais_vem_do_perfil(tmp_path, monkeypatch):
    monkeypatch.setenv("ECONOWISE_DADOS", str(tmp_path))
    for perfil, esperado in ((None, "SSN 123-45-6789"), ("USD,US", "SSN •••"), ("BRL,BR", "SSN 123-45-6789"), ("USD,XX", "SSN 123-45-6789")):
        if perfil:
            (tmp_path / "perfil.csv").write_text(f"nome,idioma,idioma_arquivos,moeda,pais\nAna,pt-BR,pt-BR,{perfil}\n", encoding="utf-8")
        mascara._pais.cache_clear()
        assert mascara.mascarar("SSN 123-45-6789") == esperado, perfil
    mascara._pais.cache_clear()


def _l():
    return Lancamento(data=date(2026, 3, 5), descricao_original="Pix enviado - MARIA SOUZA 52998224725 - BANCO X", valor=Decimal("-10"),
                      instituicao="X", conta_ou_cartao="x", forma_pagamento="pix", arquivo_origem="a.csv")


def test_csv_sai_mascarado_e_o_id_nao_muda(tmp_path):
    l = _l()
    gravar_csv(tmp_path / "a.csv", [l])
    linha = next(csv.DictReader((tmp_path / "a.csv").open(encoding="utf-8")))
    assert linha["descricao_original"] == "Pix enviado - MARIA SOUZA ••• - BANCO X"
    assert "52998224725" not in (tmp_path / "a.csv").read_text(encoding="utf-8")
    assert linha["id"] == gerar_id(l.data, l.valor, l.descricao_original, l.conta_ou_cartao)  # texto do banco: reimportar não duplica


def test_regra_criada_com_o_texto_que_aparece_na_tela_funciona():
    regra = dict(contem="Maria Souza •••", valor="", tipo="despesa")
    assert casa(regra, _l())


def test_abrir_arquivo_do_banco(tmp_path, capsys):
    a = tmp_path / "a.csv"
    a.write_bytes("Data;Histórico\n01/03/2026;MARIA 52998224725\n02/03/2026;JOÃO\n".encode("cp1252"))
    antes = a.read_bytes()
    assert "MARIA •••" in mascara.ler(a) and "JOÃO" in mascara.ler(a)
    assert mascara.main([str(a), "--contem", "maria"]) == 0
    assert capsys.readouterr().out == "01/03/2026;MARIA •••\n"
    assert a.read_bytes() == antes
    assert mascara.main([str(tmp_path / "a.zip")]) == 1
