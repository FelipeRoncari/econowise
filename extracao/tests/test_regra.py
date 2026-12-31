"""Criar regra a pedido e tirar regra sem bagunçar o que já estava classificado. Dados inventados."""

import pytest
from apoio import IDIOMAS, gravar, lancar, ler, montar

import classificar
import regra
from normalizar import ler_csv

PADARIA = dict(tipo="despesa", categoria="Alimentação", subcategoria="Padaria")


@pytest.fixture(params=IDIOMAS)
def pasta(request, tmp_path, monkeypatch):
    a = montar(tmp_path, monkeypatch, request.param)
    gravar(a, tmp_path, "regras", regra.CAMPOS, [dict(contem="PÃO", prioridade="5", **PADARIA), dict(contem="PÃO DE OURO", prioridade="9", tipo="despesa", categoria="Outros", subcategoria="Outras despesas"),
                                                 dict(contem="Pix", valor="10.00", prioridade="5", **PADARIA), dict(contem="Pix", valor="20.00", prioridade="5", **PADARIA)])
    gravar(a, tmp_path, "confirmacoes", ["id", "tipo", "categoria", "subcategoria", "confirmado_em", "observacao", "nova_descricao"], [dict(id="feito-1", tipo="despesa", categoria="Alimentação", subcategoria="Delivery")])
    lancar(a, tmp_path, f"2026-01_x_{a.sufixo('extrato')}.csv",
           dict(id="a", descricao="PAO DA VILA", valor="-5.00", **PADARIA), dict(id="b", descricao="Pão de Ouro joias", valor="-900.00", tipo="despesa", categoria="Outros", subcategoria="Outras despesas"),
           dict(id="feito-1", descricao="Pão em casa", valor="-7.00", tipo="despesa", categoria="Alimentação", subcategoria="Delivery"), dict(id="d", descricao="Loja nova", valor="-3.00", tipo="", status="para_classificar"))
    lancar(a, tmp_path, f"2026-01_x_{a.sufixo('ajuste')}.csv", dict(id="e", descricao="Juros · PAO", valor="-1.00", **PADARIA))
    return a, tmp_path


def _regras(a, p):
    return [(r["contem"], r["valor"]) for r in ler(a, p, "regras")]


def _conf(a, p):
    return {c["id"]: (c["subcategoria"], c["observacao"]) for c in ler(a, p, "confirmacoes")}


def _reclassificar(p):
    """O que a próxima importação faz com cada lançamento: confirmação antes, regra depois."""
    conf = {c["id"]: c["subcategoria"] for c in classificar._ler("confirmacoes.csv")}
    ls = [l for x in (p / "lancamentos").glob("*_x_*.csv") for l in ler_csv(x)]
    pega = lambda l: next((r["subcategoria"] for r in classificar.carregar_regras() if regra._pega(r, l)), "")  # noqa: E731
    return {l["id"]: conf.get(l["id"]) or pega(l) for l in ls}


def test_tirar_deixa_o_que_ja_foi_classificado_como_esta(pasta, capsys):
    a, p = pasta
    antes = _reclassificar(p)
    assert regra.main(["--tirar", "--contem", "pao"]) == 0
    saida = capsys.readouterr().out
    assert "Ela classificou 1 lançamento(s), que continuam como estão" in saida and "Simulação" in saida and len(_regras(a, p)) == 4 and list(_conf(a, p)) == ["feito-1"]
    assert regra.main(["--tirar", "--contem", "pao", "--aplicar"]) == 0
    assert ("PÃO", "") not in _regras(a, p) and len(_regras(a, p)) == 3
    assert _conf(a, p) == {"feito-1": ("Delivery", ""), "a": ("Padaria", a.texto("Regra retirada: {contem}", contem="PÃO"))}
    depois = _reclassificar(p)
    assert {k: v for k, v in depois.items() if k != "e"} == {k: v for k, v in antes.items() if k != "e"}


def test_tirar_e_soltar(pasta):
    a, p = pasta
    assert regra.main(["--tirar", "--contem", "PÃO", "--soltar", "--aplicar"]) == 0
    assert list(_conf(a, p)) == ["feito-1"] and _reclassificar(p)["a"] == ""


def test_tirar_a_regra_certa(pasta):
    a, p = pasta
    with pytest.raises(SystemExit, match="Mais de uma"):
        regra.main(["--tirar", "--contem", "pix", "--aplicar"])
    with pytest.raises(SystemExit, match="Não há regra"):
        regra.main(["--tirar", "--contem", "nada", "--aplicar"])
    with pytest.raises(SystemExit, match="Com esse texto"):
        regra.main(["--tirar", "--contem", "pix", "--valor", "30.00", "--aplicar"])
    assert regra.main(["--tirar", "--contem", "pix", "--valor", "20.00", "--aplicar"]) == 0
    assert _regras(a, p) == [("PÃO", ""), ("PÃO DE OURO", ""), ("Pix", "10.00")]


def test_regra_pedida_pela_pessoa(pasta, capsys):
    a, p = pasta
    pedido = ["--contem", "Loja nova", "--tipo", "despesa", "--categoria", a.fora("Alimentação"), "--subcategoria", a.fora("Padaria")]
    assert regra.main([*pedido, "--aplicar"]) == 1 and "Nenhum lançamento confirmado" in capsys.readouterr().out
    assert regra.main([*pedido, "--pedido", "--aplicar"]) == 0 and ("Loja nova", "") in _regras(a, p) and _reclassificar(p)["d"] == "Padaria"
    contra = ["--contem", "em casa", *pedido[2:], "--pedido", "--aplicar"]
    assert regra.main(contra) == 1 and "confirmou de outro jeito" in capsys.readouterr().out  # o que a pessoa já disse continua valendo


def test_faltou_o_destino(pasta):
    with pytest.raises(SystemExit):
        regra.main(["--contem", "Loja nova"])
