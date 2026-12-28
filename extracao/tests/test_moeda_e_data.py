from datetime import date
from decimal import Decimal as D

import pytest

from leitores import generico as g


def csv(*linhas, cab="date,description,amount"):
    return ("\n".join([cab, *linhas]) + "\n").encode()


def ler(dados, moeda, ordem="", formato="csv", tipo="extrato"):
    return [(l.data, l.valor) for l in g.extrair(dados, formato, tipo, "", ordem, moeda)]


@pytest.mark.parametrize("texto, esperado", [
    ("$1,234.56", "1234.56"), ("US$ 1,234.56", "1234.56"), ("-€10.00", "-10.00"), ("1.234,56 €", "1234.56"), ("1 234,56 €", "1234.56"),
    ("1\u202f234,56\xa0€", "1234.56"), ("1'234.56", "1234.56"), ("£5.00", "5.00"), ("1,234", "1234"), ("12,34", "12.34"), ("EUR 10.00", "10.00"),
    ("10.00 USD", "10.00"), ("($5.00)", "-5.00"), ("10,00 D", "-10.00"), ("R$ 1.234,56", "1234.56"), ("0,123", "0.123")])
def test_valor_com_outras_moedas(texto, esperado):
    assert g.ler_valor(texto)[0] == D(esperado)


# --- moeda ---

@pytest.mark.parametrize("dados, formato", [
    (b"<OFX><CURDEF>USD<STMTTRN><DTPOSTED>20260105<TRNAMT>-5.00<MEMO>X</OFX>", "ofx"),
    (b'<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><Ntry><NtryRef>1</NtryRef><Amt Ccy="USD">5.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><BookgDt><Dt>2026-01-05</Dt></BookgDt></Ntry></Document>', "xml"),
    (csv("2026-01-05,Loja,-US$ 5.00"), "csv"),
    (csv("2026-01-05,Loja,-5.00", cab="date,description,amount (usd)"), "csv"),
    (csv("2026-01-05,Loja,-5.00,USD", cab="date,description,amount,currency"), "csv"),
    (csv("2026-01-05,Loja,-5.00,EUR", "2026-01-06,Loja,-5.00,USD", cab="date,description,amount,currency"), "csv"),  # duas moedas no mesmo arquivo
])
def test_outra_moeda_para_e_a_mesma_passa(dados, formato):
    for moeda in ("BRL", "EUR"):
        with pytest.raises(g.OutraMoeda) as e:
            ler(dados, moeda, formato=formato)
        assert "USD" in e.value.do_arquivo or "US$" in e.value.do_arquivo
    if b"EUR" not in dados:
        assert ler(dados, "USD", formato=formato) == [(date(2026, 1, 5), D("-5.00"))]


def test_cifrao_sozinho_e_da_moeda_configurada_se_ela_usa_cifrao():
    dados = csv("2026-01-05,Loja,-$5.00")
    assert ler(dados, "USD") == ler(dados, "MXN") == [(date(2026, 1, 5), D("-5.00"))]
    for moeda in ("BRL", "EUR"):
        with pytest.raises(g.OutraMoeda):
            ler(dados, moeda)


def test_fatura_brasileira_com_coluna_em_dolar_le_a_coluna_em_real():
    dados = "Data;Descrição;Valor (em US$);Valor (em R$)\n05/01/2026;Loja;1,00;5,50\n06/01/2026;Outra;0;10,00\n".encode()
    assert [v for _, v in ler(dados, "BRL", tipo="fatura")] == [D("-5.50"), D("-10.00")]
    with pytest.raises(g.OutraMoeda):
        ler(dados, "EUR", tipo="fatura")


def test_arquivo_que_nao_diz_a_moeda_usa_a_configurada():
    assert ler(csv("2026-01-05,Loja,-5.00"), "EUR") == [(date(2026, 1, 5), D("-5.00"))]


def test_palavra_de_tres_letras_nao_vira_moeda():
    dados = "Data;Histórico;Valor\n05/01/2026;PIX ALL;-5,00 D\n".encode()
    assert ler(dados, "BRL") == [(date(2026, 1, 5), D("-5.00"))]


def test_pdf_brasileiro_com_uma_compra_em_dolar_continua_sendo_real():
    texto = "05/01 LOJA 10,00\n06/01 SITE US$ 2,00 11,00\n"
    assert len(g.linhas_de_texto(texto, "2026-01")) == 2
    with pytest.raises(g.OutraMoeda):
        g.linhas_de_texto("05/01 LOJA 10,00 €\n06/01 SITE 11,00 €\n", "2026-01")
    assert [(l.data, l.valor) for l in g.linhas_de_texto("25/01 LOJA 1.010,00 €\n06/01 SITE €11.00\n", "2026-01", moeda="EUR")] == [
        (date(2026, 1, 25), D("1010.00")), (date(2026, 1, 6), D("11.00"))]


# --- ordem da data ---

AMBIGUO = csv("05/11/2026,Loja,-5.00", "06/11/2026,Loja,-6.00")


def test_data_ambigua_pergunta_so_fora_do_real():
    assert ler(AMBIGUO, "BRL")[0][0] == date(2026, 11, 5)
    with pytest.raises(g.OrdemDaData) as e:
        ler(AMBIGUO, "USD")
    assert e.value.exemplo == "05/11/2026"
    assert ler(AMBIGUO, "USD", "dia_mes")[0][0] == date(2026, 11, 5)
    assert ler(AMBIGUO, "USD", "mes_dia")[0][0] == date(2026, 5, 11)


@pytest.mark.parametrize("prova, esperado", [("01/25/2026", date(2026, 5, 11)), ("25/01/2026", date(2026, 11, 5))])
def test_um_numero_maior_que_12_prova_a_ordem(prova, esperado):
    assert ler(csv("05/11/2026,Loja,-5.00", f"{prova},Loja,-6.00"), "USD")[0][0] == esperado


def test_dia_igual_ao_mes_iso_e_nome_do_mes_nao_perguntam():
    assert ler(csv("05/05/2026,Loja,-5.00"), "USD") == [(date(2026, 5, 5), D("-5.00"))]
    assert ler(csv("2026-05-11,Loja,-5.00"), "USD")[0][0] == date(2026, 5, 11)
    for t, d in (("05 Feb 2026", date(2026, 2, 5)), ("5-Apr-2026", date(2026, 4, 5)), ("5 août 2026", date(2026, 8, 5)), ("5 juillet 2026", date(2026, 7, 5)),
                 ("5 juin 2026", date(2026, 6, 5)), ("5 dic 2026", date(2026, 12, 5)), ("5 de mayo 2026", date(2026, 5, 5)), ("05 NOV 2026", date(2026, 11, 5))):
        assert g.ler_data(t) == d, t
    assert g.ler_data("Feb 5, 2026") == date(2026, 2, 5)


@pytest.mark.parametrize("dados, moeda", [
    (csv("01/25/2026,Loja,-5.00"), "BRL"),  # antes a linha sumia sem aviso
    (csv("01/25/2026,Loja,-5.00", "25/01/2026,Loja,-5.00"), "EUR"),
    (csv("25/01/2026,Loja,-5.00", "31/02/2026,Loja,-5.00"), "BRL"),
    (csv("01/25/2026,Loja,-5.00", "05/11/2026,Loja,-5.00"), "BRL"),
])
def test_data_que_nao_fecha_para_em_vez_de_perder_a_linha(dados, moeda):
    with pytest.raises(g.FormatoDesconhecido):
        ler(dados, moeda)


def test_resposta_fica_gravada_e_vale_ao_reimportar(tmp_path):
    from test_idioma import rodar

    dados, arq = tmp_path / "d", tmp_path / "f.csv"
    arq.write_bytes(AMBIGUO)
    rodar(dados, "iniciar.py", "--idioma", "en", "--arquivos", "en", "--moeda", "USD", "--pais", "US")
    base = ["adicionar.py", str(arq), "--instituicao", "Bank X", "--tipo", "extrato"]
    assert "ORDEM DA DATA" in rodar(dados, *base, codigo=1)
    assert "2026-05" in rodar(dados, *base, "--ordem-data", "mes_dia") and not (dados / "settings" / "file_reading.csv").exists()
    rodar(dados, *base, "--ordem-data", "mes_dia", "--aplicar")
    assert "2026-05_bankx_statement.csv,month_day," in (dados / "settings" / "file_reading.csv").read_text(encoding="utf-8")
    for _ in range(2):
        rodar(dados, "importar.py")
    assert ",2026-05-11," in (dados / "transactions" / "2026-05_bankx_statement.csv").read_text(encoding="utf-8")


def test_inventario_separa_o_arquivo_em_outra_moeda(tmp_path):
    from test_idioma import OFX, rodar

    (tmp_path / "in").mkdir()
    (tmp_path / "in" / "x.ofx").write_text(OFX.format(moeda="USD"), encoding="utf-8")
    dados = tmp_path / "d"
    rodar(dados, "iniciar.py")
    s = rodar(dados, "inventario.py", str(tmp_path / "in"), "--de", "2026-01", "--ate", "2026-01", "--aplicar")
    assert "Em outra moeda (a configurada é BRL; não copiados): 1" in s and "x.ofx: USD" in s
    assert not [p for p in (dados / "brutos").rglob("*") if p.is_file()]
    assert "não foram convertidos" in rodar(dados, "idioma.py", "mudar", "--moeda", "USD")
    assert "Novos: 1 (copiados)" in rodar(dados, "inventario.py", str(tmp_path / "in"), "--de", "2026-01", "--ate", "2026-01", "--aplicar")
