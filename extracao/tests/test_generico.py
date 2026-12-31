import io
from datetime import date
from decimal import Decimal as D

import openpyxl
import pytest

from leitores import generico as g


def _v(linhas):
    return [(l.data, l.descricao, l.valor) for l in linhas]


@pytest.mark.parametrize("texto,esperado", [
    ("1.234,56", "1234.56"), ("1,234.56", "1234.56"), ("1234.56", "1234.56"), ("-R$ 10,00", "-10.00"), ("R$ -10,00", "-10.00"),
    ("10,00-", "-10.00"), ("(10,00)", "-10.00"), ("10,00 D", "-10.00"), ("10,00 C", "10.00"), ("1.234", "1234"), ("- 1200.00", "-1200.00")])
def test_valor(texto, esperado):
    assert g.ler_valor(texto)[0] == D(esperado)


def test_data_sem_ano_usa_o_mes_do_documento():
    assert g.ler_data("05/12", "2026-01") == date(2025, 12, 5)
    assert g.ler_data("05 JAN", "2026-01") == date(2026, 1, 5)
    assert g.ler_data("13/25/2026") is None


OFX_SGML = b"""OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><BANKID>0341<ACCTID>1</BANKACCTFROM><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260105100000[-3:GMT]<TRNAMT>-50,25<FITID>1<MEMO>MERCADO P&amp;B
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260110<TRNAMT>100.00<FITID>2<NAME>FULANO<MEMO>PIX RECEBIDO
</BANKTRANLIST><LEDGERBAL><BALAMT>49.75<DTASOF>20260131</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>"""


def test_ofx_sem_fechar_tags():
    assert _v(g.extrair(OFX_SGML, "ofx", "extrato")) == [
        (date(2026, 1, 5), "MERCADO P&B", D("-50.25")), (date(2026, 1, 10), "FULANO PIX RECEBIDO", D("100.00"))]


def test_ofx_identifica_o_banco_pelo_codigo():
    from inventario import identificar

    d = identificar("qualquer nome.ofx", OFX_SGML)
    assert (d.instituicao, d.tipo, d.mes, d.nome) == ("Itaú", "extrato", "2026-01", "2026-01_itau_extrato.ofx")


def test_camt053():
    xml = b"""<?xml version="1.0" encoding="UTF-8"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt>
    <Ntry><Amt Ccy="BRL">30.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><BookgDt><Dt>2026-01-05</Dt></BookgDt><AddtlNtryInf>Tarifa</AddtlNtryInf></Ntry>
    </Stmt></BkToCstmrStmt></Document>"""
    assert _v(g.extrair(xml, "xml", "extrato")) == [(date(2026, 1, 5), "Tarifa", D("-30.00"))]


def test_csv_com_preambulo_e_colunas_de_entrada_e_saida():
    csv = "Extrato\nConta: 1\n\nData;Histórico;Entrada;Saída;Saldo\n05/01/2026;Pix;100,00;;100,00\n06/01/2026;Mercado;;1.050,00;-950,00\n06/01/2026;SALDO DO DIA;;;-950,00\n"
    assert _v(g.extrair(csv.encode("cp1252"), "csv", "extrato")) == [(date(2026, 1, 5), "Pix", D("100.00")), (date(2026, 1, 6), "Mercado", D("-1050.00"))]


def test_fatura_com_compra_positiva_inverte_e_com_compra_negativa_mantem():
    pos = b"data,descricao,valor\n2026-01-05,Loja A,10.00\n2026-01-06,Loja B,20.00\n2026-01-07,Pagamento,-30.00\n"
    neg = b"data,descricao,valor\n2026-01-05,Loja A,-10.00\n2026-01-06,Loja B,-20.00\n2026-01-07,Pagamento,30.00\n"
    assert [l.valor for l in g.extrair(pos, "csv", "fatura")] == [l.valor for l in g.extrair(neg, "csv", "fatura")] == [D("-10.00"), D("-20.00"), D("30.00")]


def test_xlsx_e_html_com_nome_xls():
    wb = openpyxl.Workbook()
    for r in (["Banco X"], ["Data", "Descrição", "Valor (R$)"], [date(2026, 1, 5), "Loja", -12.5], ["Total", None, -12.5]):
        wb.active.append(r)
    b = io.BytesIO()
    wb.save(b)
    esperado = [(date(2026, 1, 5), "Loja", D("-12.50"))]
    assert _v(g.extrair(b.getvalue(), "xlsx", "extrato")) == esperado
    html = b"<table><tr><th>Data</th><th>Descri\xc3\xa7\xc3\xa3o</th><th>Valor</th></tr><tr><td>05/01/2026</td><td>Loja</td><td>-12,50</td></tr></table>"
    assert _v(g.extrair(html, "xls", "extrato")) == esperado


def test_texto_de_pdf():
    texto = "Banco X\n05/01 LOJA EXEMPLO 02/10 1.120,00\n06 JAN PADARIA R$ 8,50\n07/01/2026 MERCADO 50,00- 900,00\nTotal 1.178,50"
    assert _v(g.linhas_de_texto(texto, "2026-01")) == [
        (date(2026, 1, 5), "LOJA EXEMPLO 02/10", D("1120.00")), (date(2026, 1, 6), "PADARIA", D("8.50")), (date(2026, 1, 7), "MERCADO", D("-50.00"))]


def test_texto_de_pdf_agrupado_por_dia_confere_o_total():
    texto = ("Total de entradas +100,00\nTotal de saídas -80,00\nMovimentações\n01 JUL 2026 Total de entradas + 100,00\nPix recebido FULANO 100,00\n"
             "Total de saídas - 80,00\nCompra LOJA A 30,00\nBANCO X (0341)\n1 de 2\nCompra LOJA B 50,00\nSaldo do dia 20,00")
    assert _v(g.linhas_de_texto(texto, "2026-07")) == [(date(2026, 7, 1), "Pix recebido FULANO", D("100.00")),
        (date(2026, 7, 1), "Compra LOJA A", D("-30.00")), (date(2026, 7, 1), "Compra LOJA B", D("-50.00"))]
    with pytest.raises(g.FormatoDesconhecido, match="somam"):
        g.linhas_de_texto(texto.replace("LOJA A 30,00", "LOJA A 31,00"), "2026-07")
    # quebra de página entre o dia e o total: usa a data solta; sem data nenhuma, para
    outro = texto + "\n{}Total de entradas + 5,00\nPix 5,00"
    assert g.linhas_de_texto(outro.format("03 JUL 2026\n"), "2026-07")[-1].data == date(2026, 7, 3)
    with pytest.raises(g.FormatoDesconhecido, match="dois totais"):
        g.linhas_de_texto(outro.format(""), "2026-07")


@pytest.mark.parametrize("dados", [b"a,b,c\n1,2,3\n", b"data,descricao,valor\n05/01/2026,Loja,10\n", b"data,descricao,valor\n05/01/2026,Loja,abc\n"])
def test_na_duvida_para(dados):
    # sem cabeçalho conhecido; extrato sem dizer entrada ou saída; valor ilegível
    with pytest.raises(g.FormatoDesconhecido):
        g.extrair(dados, "csv", "extrato")


def test_adicionar_e_importar_ponta_a_ponta(tmp_path, monkeypatch, capsys):
    import adicionar
    import importar

    arq = tmp_path / "x.ofx"
    arq.write_bytes(OFX_SGML)
    args = [str(arq), "--instituicao", "Itaú", "--tipo", "extrato"]
    assert adicionar.main(args) == 0 and "Simulação" in capsys.readouterr().out
    assert importar.documentos(None, None) == []
    assert adicionar.main([*args, "--aplicar"]) == 0
    (t,) = importar.importar()
    assert (t.arquivo, t.n, t.liquido, t.saldo_ofx) == ("2026-01_itau_extrato.csv", 2, D("49.75"), D("49.75"))


def _fatura(tmp_path, mes, *linhas):
    p = tmp_path / f"{mes}.csv"
    p.write_text("\n".join(["Data da compra;Descrição;Parcela;Valor (R$)", *linhas]) + "\n", encoding="utf-8")
    return [(f"{l.data:%d/%m/%y}", l.descricao, l.parcela) for l in _ler_fatura(p, mes)]


def _ler_fatura(p, mes):
    return g.ler(p, p.name, "Banco Y", "y-cartao", "fatura", mes)


def test_parcela_fica_no_mes_da_fatura_dela(tmp_path):
    # banco que repete o dia da compra em toda fatura: sem isso, a 2ª e a 3ª teriam a data, o texto e o id da 1ª, e sumiriam como duplicadas
    from dedupe import sem_duplicados

    vistos = {}
    for n, mes in enumerate(("2026-05", "2026-06", "2026-07"), 1):
        p = tmp_path / "f.csv"
        p.write_text(f"Data da compra;Descrição;Parcela;Valor (R$)\n12/04/2026;LOJA A;{n}/3;100,00\n20/0{n + 3}/2026;MERCADO;Única;5{n},00\n", encoding="utf-8")
        novos, dups = sem_duplicados(_ler_fatura(p, mes), set(vistos))
        assert not dups
        vistos |= {l.id: l for l in novos}
    assert [(l.data, l.parcela) for l in vistos.values() if l.descricao == "LOJA A"] == [(date(2026, 4, 12), "1/3"), (date(2026, 5, 12), "2/3"), (date(2026, 6, 12), "3/3")]


def test_parcela_com_a_data_do_proprio_mes_nao_anda(tmp_path):
    linhas = ("05/07/2026;LOJA A;4/10;100,00", "05/07/2026;LOJA B;2/6;50,00", "06/07/2026;MERCADO;;51,00", "18/07/2026;PADARIA;;9,00", "31/07/2026;MERCADO;;70,00")
    assert [d for d, *_ in _fatura(tmp_path, "2026-08", *linhas)] == ["05/07/26", "05/07/26", "06/07/26", "18/07/26", "31/07/26"]


def test_parcela_com_a_data_sem_ano_e_antecipada(tmp_path):
    linhas = ("12/11;LOJA A 04/10;;100,00", "31/08;LOJA B 06/08;;50,00", "25/09;LOJA C 17/24;;30,00", "20/12;LOJA D 09/10;;80,00", "10/02;MERCADO;;51,00", "26/02;PADARIA;;9,00")
    # 31/08 + 5 meses = 31/01; a compra de 17 meses antes parece deste ano, e a 9ª de dezembro foi antecipada: as duas ficam no fim desta fatura
    assert _fatura(tmp_path, "2026-03", *linhas) == [
        ("12/02/26", "LOJA A", "4/10"), ("31/01/26", "LOJA B", "6/8"), ("26/02/26", "LOJA C", "17/24"), ("26/02/26", "LOJA D", "9/10"), ("10/02/26", "MERCADO", ""), ("26/02/26", "PADARIA", "")]
