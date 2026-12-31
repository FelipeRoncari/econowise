"""Agrupar o que falta classificar, gravar em lote com conferência e criar regra só do que foi confirmado. Dados inventados."""

import io
from datetime import date
from decimal import Decimal
from types import SimpleNamespace

import apoio
import pytest

import classificar
import confirmar
import pendentes
import regra
from normalizar import Lancamento, gravar_csv, ler_csv

COMPRAS = [("Débito · LOJA AZUL 01", "-60.00", 4), ("Débito · Loja Azul", "-40.00", 9)]


def _l(desc, valor, dia=10, conta="nubank-conta", forma="debito", mes=3, original=""):
    return Lancamento(data=date(2026, mes, dia), descricao_original=original or desc, descricao=desc, valor=Decimal(valor), instituicao="Nubank",
                      conta_ou_cartao=conta, forma_pagamento=forma, arquivo_origem=f"x-{conta}")


@pytest.fixture
def base(tmp_path, monkeypatch):
    a = apoio.montar(tmp_path, monkeypatch)
    lan, cad = tmp_path / "lancamentos", tmp_path / "cadastros"
    apoio.gravar(a, tmp_path, "regras", regra.CAMPOS, [dict.fromkeys(regra.CAMPOS, "") | dict(
        contem="Pagamento de fatura", tipo="movimentacao", categoria="Cartões", subcategoria="Pagamento da fatura", prioridade="10")])

    def gravar(*ls, nome="2026-03_nubank_extrato.csv"):
        gravar_csv(lan / nome, ls)
        return pendentes.pendentes(pendentes.todas())

    return SimpleNamespace(lan=lan, cad=cad, gravar=gravar,
                           linhas=lambda: {l["descricao"]: l for p in sorted(lan.glob("*.csv")) for l in ler_csv(p)})


def _lote(base, texto):
    f = base.cad.parent / "lote.txt"
    f.write_text(texto, encoding="utf-8")
    return confirmar.main(["--lote", str(f)])


# --- agrupar ---------------------------------------------------------------------------------------------------------

def test_mesma_loja_escrita_de_dois_jeitos_e_um_grupo(base):
    gs = base.gravar(*(_l(*c) for c in COMPRAS), _l("Débito · Padaria Sol", "-5.00"))
    assert [(len(g.linhas), g.soma) for g in gs] == [(2, Decimal("-100.00")), (1, Decimal("-5.00"))]


def test_nome_cortado_pelo_banco_junta_mas_nome_curto_nao(base):
    gs = base.gravar(_l("Mercado Boa Compra", "-10.00"), _l("Mercado Boa Compra Centro", "-20.00"), _l("Bar", "-1.00"), _l("Barbearia", "-2.00"))
    assert sorted(len(g.linhas) for g in gs) == [1, 1, 2]


def test_entrada_e_saida_da_mesma_pessoa_ficam_separadas(base):
    gs = base.gravar(_l("Pix · Ana Exemplo", "50.00", forma="pix"), _l("Pix · Ana Exemplo", "-50.00", forma="pix"))
    assert len(gs) == 2 and gs[0].codigo != gs[1].codigo


def test_descricao_so_com_numeros_nao_junta_com_outra(base):
    assert len(base.gravar(_l("123", "-1.00"), _l("456", "-2.00"))) == 2


def test_codigo_nao_muda_quando_entra_outro_lancamento(base):
    antes = base.gravar(_l(*COMPRAS[0]))[0].codigo
    assert base.gravar(*(_l(*c) for c in COMPRAS))[0].codigo == antes


def test_incertos_vao_sozinhos_e_o_resto_em_lotes_de_cinco(base):
    nomes = ["Alfa", "Bravo", "Charlie", "Delta", "Eco", "Foxtrot", "Golfe"]
    comuns = [_l(f"Loja {n}", f"-{40 + i}.00") for i, n in enumerate(nomes)]
    repete = [_l("Lanche Rápido", "-3.00", dia=d) for d in (1, 2, 3)]
    gs = base.gravar(*comuns, *repete, _l("Pix · Beto Exemplo", "-7.00", forma="pix"), _l("Reembolso", "9.00"), _l("Loja Cara", "-900.00"),
                     _l("Bala", "-1.00"))
    sozinhos, lotes, miudos = pendentes.separar(gs)
    assert {g.linhas[0]["descricao"]: g.motivos[0] for g in sozinhos} == {
        "Loja Cara": "pesa no total", "Reembolso": "entrada", "Lanche Rápido": "repete 3 vezes", "Pix · Beto Exemplo": "pessoa ou empresa"}
    assert [g.linhas[0]["descricao"] for g in miudos] == ["Loja Alfa", "Bala"] and len(lotes) == 6  # 1 + 40 cabem em 5% de 1218
    texto = pendentes.listar(pendentes.todas())
    assert "LOTE 1" in texto and "LOTE 2" in texto and "LOTE 3" not in texto and "MIÚDOS (2 grupos" in texto
    assert all(texto.count(g.codigo) == 1 for g in gs)  # todo grupo aparece, e uma vez só


def test_renda_alta_nao_transforma_despesa_em_miudo(base):
    gs = base.gravar(_l("Salário Exemplo", "50000.00"), _l("Loja Cara", "-900.00"), _l("Livraria", "-80.00"), _l("Papelaria", "-45.00"), _l("Bala", "-2.00"))
    assert [g.linhas[0]["descricao"] for g in pendentes.separar(gs)[2]] == ["Papelaria", "Bala"]  # 47 de 1027


def test_lista_mostra_como_a_loja_ja_foi_classificada_e_esconde_a_conta(base):
    original = "Transferência recebida pelo Pix - EMPRESA EXEMPLO - 00.000.000/0001-00 - BCO EXEMPLO S.A. (0999) Agência: 1234 Conta: 56789-0"
    ja = _l("Loja Azul", "-10.00", mes=2)
    classificar.preencher(ja, "despesa", "Outros", "Outras despesas", classificar.carregar_subcategorias())
    base.gravar(ja, _l("Loja Azul", "-60.00"), _l("Pix · Empresa Exemplo", "500.00", forma="pix", original=original))
    texto = pendentes.listar(pendentes.todas())
    assert "antes: Outros › Outras despesas (1x)" in texto and "de: BCO EXEMPLO S.A." in texto
    assert "56789" not in texto and "1234" not in texto


def test_detalhe_e_resumo(base, capsys):
    g = base.gravar(*(_l(*c) for c in COMPRAS))[0]
    pendentes.main(["--codigo", g.codigo])
    out = capsys.readouterr().out
    assert all(l["id"] in out for l in g.linhas)
    pendentes.main(["--resumo"])
    assert "2026-03 | 0.00 | 0.00 | -100.00" in capsys.readouterr().out
    with pytest.raises(SystemExit, match="Rode pendentes.py de novo"):
        pendentes.main(["--codigo", "zzzzzz"])


def test_sem_pendente(base, capsys):
    pendentes.main([])
    assert "Nada para classificar" in capsys.readouterr().out


# --- lote ------------------------------------------------------------------------------------------------------------

def test_lote_grava_o_grupo_inteiro_com_o_motivo(base, capsys):
    a, b = base.gravar(*(_l(*c) for c in COMPRAS), _l("Padaria Sol", "-5.00"))
    assert _lote(base, f"# comentário\n{a.codigo} | 2 | -100.00 | despesa | Outros | Outras despesas | loja\n\n"
                       f"{b.codigo} | 1 | 5,00 | despesa | Outros | Outras despesas\n") == 0
    assert "2 lançamentos: Outros › Outras despesas" in capsys.readouterr().out
    assert not pendentes.pendentes(pendentes.todas())
    assert [c["observacao"] for c in classificar._ler("confirmacoes.csv")].count("loja") == 2


@pytest.mark.parametrize("linha, motivo", [
    ("{c} | 3 | -100.00 | despesa | Outros | Outras despesas", "não bate"),
    ("{c} | 2 | -99.00 | despesa | Outros | Outras despesas", "não bate"),
    ("{c} | 2 | cem | despesa | Outros | Outras despesas", "soma ilegível"),
    ("{c} | 2 | -100.00 | despesa | Outros | Não existe", "Não existe"),
    ("{c} | 2 | -100.00 | Outros | Outras despesas", "6 ou 7 campos"),
    ("ffffff | 2 | -100.00 | despesa | Outros | Outras despesas", "Não há um grupo"),
    ("{b} | 1 | -5.00 | despesa | Outros | Outras despesas", "repetido"),
])
def test_uma_linha_errada_e_nada_do_lote_e_gravado(base, capsys, linha, motivo):
    a, b = base.gravar(*(_l(*c) for c in COMPRAS), _l("Padaria Sol", "-5.00"))
    assert _lote(base, f"{b.codigo} | 1 | -5.00 | despesa | Outros | Outras despesas\n" + linha.format(c=a.codigo, b=b.codigo)) == 1
    out = capsys.readouterr().out
    assert out.startswith("NADA GRAVADO") and motivo in out
    assert len(pendentes.pendentes(pendentes.todas())) == 2 and not classificar._ler("confirmacoes.csv")


def test_lote_pela_entrada_padrao_e_lote_vazio(base, monkeypatch, capsys):
    g = base.gravar(_l("Padaria Sol", "-5.00"))[0]
    entrada = f"{g.codigo} | 1 | -5.00 | despesa | Outros | Outras despesas | pão".encode()
    monkeypatch.setattr("sys.stdin", SimpleNamespace(buffer=io.BytesIO(entrada)))
    assert confirmar.main(["--lote", "-"]) == 0
    assert _lote(base, "\n# nada\n") == 1 and "lote vazio" in capsys.readouterr().out


def test_lote_nao_mistura_com_as_outras_opcoes(base):
    for args in (["--lote", "x", "--tipo", "despesa"], ["--lote", "x", "--ja-era-meu"], ["--tipo", "despesa"], []):
        with pytest.raises(SystemExit) as e:
            confirmar.main(args)
        assert e.value.code == 2


# --- entrada que viraria transferência ---------------------------------------------------------------------------------

ENTRE = ["--tipo", "movimentacao", "--categoria", "Transferências", "--subcategoria", "Entre contas próprias"]


def test_entrada_sem_a_outra_ponta_nao_vira_transferencia(base, capsys):
    g = base.gravar(_l("Pix · Empresa Exemplo", "3000.00", forma="pix"))[0]
    assert confirmar.main([*ENTRE, "--codigo", g.codigo]) == 1
    assert _lote(base, f"{g.codigo} | 1 | 3000.00 | movimentacao | Transferências | Entre contas próprias") == 1
    out = capsys.readouterr().out
    assert out.count("dinheiro_de_conta_sua") == 2 and base.linhas()["Pix · Empresa Exemplo"]["status"] == "para_classificar"
    assert confirmar.main([*ENTRE, "--codigo", g.codigo, "--ja-era-meu"]) == 0
    assert base.linhas()["Pix · Empresa Exemplo"]["tipo"] == "movimentacao"


@pytest.mark.parametrize("conta, dia, valor, passa", [
    ("banco-b-conta", 8, "-3000.00", True), ("banco-b-conta", 1, "-3000.00", False),
    ("banco-b-conta", 8, "-2999.00", False), ("nubank-conta", 8, "-3000.00", False)])
def test_a_outra_ponta_tem_mesmo_valor_outra_conta_e_data_perto(base, conta, dia, valor, passa):
    base.gravar(_l("Pix enviado", valor, dia=dia, conta=conta), nome="2026-03_bancob_extrato.csv")
    base.gravar(_l("Pix · Eu Mesmo", "3000.00", forma="pix"))
    alvo = base.linhas()["Pix · Eu Mesmo"]["id"]
    assert confirmar.main([*ENTRE, "--id", alvo]) == (0 if passa else 1)


def test_uma_saida_nao_explica_duas_entradas(base):
    base.gravar(_l("Pix enviado", "-3000.00", dia=9, conta="banco-b-conta"), nome="2026-03_bancob_extrato.csv")
    base.gravar(_l("Pix · Eu Mesmo", "3000.00", dia=9, forma="pix"), _l("Pix · Eu Mesmo", "3000.00", dia=10, forma="pix"))
    linhas = pendentes.todas()
    ids = {l["id"] for l in linhas if l["valor"].startswith("3000")}
    assert len(confirmar.sem_outra_ponta(ids, *confirmar.ENTRE_CONTAS, linhas)) == 1
    assert confirmar.sem_outra_ponta(ids, "Salário e Trabalho", "Salário", linhas) == []


# --- regra -------------------------------------------------------------------------------------------------------------

DESTINO = ["--tipo", "despesa", "--categoria", "Outros", "--subcategoria", "Outras despesas"]


def _regras(base):
    return [r["contem"] for r in classificar._ler("regras.csv")]


def test_regra_so_do_que_foi_confirmado(base, capsys):
    base.gravar(*(_l(*c) for c in COMPRAS))
    assert regra.main(["--contem", "Loja Azul", *DESTINO, "--aplicar"]) == 1
    assert "Nenhum lançamento confirmado" in capsys.readouterr().out and "Loja Azul" not in _regras(base)
    confirmar.main([*DESTINO, "--id", pendentes.todas()[0]["id"]])
    assert regra.main(["--contem", "Loja Azul", *DESTINO]) == 0
    out = capsys.readouterr().out
    assert "pega 2 lançamento(s)" in out and "Simulação" in out and "Loja Azul" not in _regras(base)
    assert regra.main(["--contem", "Loja Azul", *DESTINO, "--aplicar"]) == 0 and "Loja Azul" in _regras(base)
    assert regra.main(["--contem", "LOJA AZUL", *DESTINO, "--aplicar"]) == 1 and "Já existe" in capsys.readouterr().out


def test_regra_que_contraria_uma_confirmacao_e_recusada(base, capsys):
    base.gravar(_l("Mercado Bom", "-10.00"), _l("Mercado Pago", "-20.00"))
    ids = {d: l["id"] for d, l in base.linhas().items()}
    confirmar.main([*DESTINO, "--id", ids["Mercado Bom"]])
    confirmar.main(["--tipo", "movimentacao", "--categoria", "Cartões", "--subcategoria", "Pagamento da fatura", "--id", ids["Mercado Pago"]])
    assert regra.main(["--contem", "Mercado", *DESTINO, "--aplicar"]) == 1
    assert "confirmou de outro jeito" in capsys.readouterr().out
    assert regra.main(["--contem", "Mercado", "--valor", "10.00", *DESTINO, "--aplicar"]) == 0


def test_regra_nova_passa_na_frente_da_que_erra_o_mesmo_lancamento(base):
    base.gravar(_l("Pagamento de fatura outro banco", "-20.00"))  # a regra inicial "Pagamento de fatura" tem prioridade 10
    confirmar.main([*DESTINO, "--id", pendentes.todas()[0]["id"]])
    assert regra.main(["--contem", "fatura outro banco", *DESTINO, "--aplicar"]) == 0
    r = classificar.carregar_regras()
    assert int(next(x["prioridade"] for x in r if x["contem"] == "fatura outro banco")) > int(next(x["prioridade"] for x in r if x["contem"] == "Pagamento de fatura"))


def test_regra_vazia_ou_para_lugar_que_nao_existe(base):
    for args in (["--contem", " ", *DESTINO], ["--contem", "x", "--tipo", "despesa", "--categoria", "Outros", "--subcategoria", "Nada"]):
        with pytest.raises(SystemExit):
            regra.main(args)
