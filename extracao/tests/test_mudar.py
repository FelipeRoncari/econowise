"""Mudar, juntar e tirar uma subcategoria: o que já foi gravado acompanha. Dados inventados."""

import pytest
from apoio import IDIOMAS, gravar, lancar, ler, montar

import taxonomia
from normalizar import ler_csv


@pytest.fixture(params=IDIOMAS)
def pasta(request, tmp_path, monkeypatch):
    a = montar(tmp_path, monkeypatch, request.param)
    par = dict(categoria="Lazer e Entretenimento", subcategoria="Livros")
    gravar(a, tmp_path, "regras", ["contem", "valor", "tipo", "categoria", "subcategoria", "prioridade", "criada_em", "observacao"], [dict(contem="LIVRARIA", tipo="despesa", prioridade="5", **par)])
    gravar(a, tmp_path, "confirmacoes", ["id", "tipo", "categoria", "subcategoria", "confirmado_em", "observacao", "nova_descricao"], [dict(id="1", tipo="despesa", **par)])
    lancar(a, tmp_path, f"2026-01_x_{a.sufixo('fatura')}.csv", dict(valor="-50.00", segmento="Supérfluos", periodicidade="Variável", **par),
           dict(valor="-9.00", categoria="Alimentação", subcategoria="Padaria", segmento="Necessários", periodicidade="Variável"))
    return a, tmp_path


def _orcar(a, pasta, *linhas):
    campos = ("categoria", "subcategoria", "valor_mensal", "vigencia_inicio")
    gravar(a, pasta, "orcamento", ["tipo", *campos, "observacao"], [dict(zip(campos, l), tipo="despesa") for l in linhas])


def _lancados(a, pasta):
    return ler_csv(next((pasta / "lancamentos").glob("*.csv")))


def test_trocar_o_nome_leva_tudo_junto(pasta):
    a, p = pasta
    _orcar(a, p, ("Lazer e Entretenimento", "Livros", "80.00", "2026-01-01"))
    antes, _ = _lancados(a, p), taxonomia.mudar(a.fora("Livros"), novo_nome="Livros e quadrinhos")
    assert _lancados(a, p) == antes  # sem --aplicar, nada muda
    taxonomia.mudar(a.fora("Livros"), novo_nome="Livros e quadrinhos", aplicar=True)
    assert "Livros" not in {l["subcategoria"] for l in ler(a, p, "subcategorias")}
    for nome in ("subcategorias", "regras", "confirmacoes", "orcamento"):
        assert "Livros e quadrinhos" in {l["subcategoria"] for l in ler(a, p, nome)}, nome
    livro, pao = _lancados(a, p)
    assert (livro["subcategoria"], pao["subcategoria"]) == ("Livros e quadrinhos", "Padaria")


def test_segmento_e_periodicidade_mudam_nos_lancamentos(pasta):
    a, p = pasta
    taxonomia.mudar(a.fora("Livros"), segmento=a.fora("Necessários"), periodicidade=a.fora("Sazonal"), essencial=a.fora("sim"), aplicar=True)
    s = next(l for l in ler(a, p, "subcategorias") if l["subcategoria"] == "Livros")
    assert (s["segmento"], s["periodicidade"], s["custo_essencial"]) == ("Necessários", "Sazonal", "sim")
    livro, pao = _lancados(a, p)
    assert (livro["segmento"], livro["periodicidade"], pao["periodicidade"]) == ("Necessários", "Sazonal", "Variável")


def test_renda_que_muda_de_periodicidade_muda_a_previsao(pasta):
    a, p = pasta
    taxonomia.mudar(a.fora("Comissões"), periodicidade=a.fora("Fixa"), aplicar=True)
    assert next(l for l in ler(a, p, "subcategorias") if l["subcategoria"] == "Comissões")["entra_receita_prevista"] == "Sim"


def test_juntar_soma_o_orcamento_mes_a_mes(pasta):
    a, p = pasta
    _orcar(a, p, ("Lazer e Entretenimento", "Livros", "80.00", "2026-01-01"), ("Alimentação", "Padaria", "100.00", "2026-02-01"), ("Lazer e Entretenimento", "Livros", "30.00", "2026-03-01"),
           ("Moradia", "", "2000.00", "2026-01-01"))
    taxonomia.mudar(a.fora("Livros"), juntar_em=a.fora("Padaria"), aplicar=True)
    orc = {(l["subcategoria"], l["vigencia_inicio"]): l["valor_mensal"] for l in ler(a, p, "orcamento")}
    assert orc == {("", "2026-01-01"): "2000.00", ("Padaria", "2026-01-01"): "80.00", ("Padaria", "2026-02-01"): "180.00", ("Padaria", "2026-03-01"): "130.00"}
    assert "Livros" not in {l["subcategoria"] for l in ler(a, p, "subcategorias")}
    assert {(l["categoria"], l["subcategoria"], l["segmento"]) for l in _lancados(a, p)} == {("Alimentação", "Padaria", "Necessários")}


@pytest.mark.parametrize("nome, mudanca, erro", [
    ("Delivery", dict(novo_nome="Entregas"), "é fixo"), ("Pagamento da fatura", dict(novo_nome="Conta do cartão"), "é fixo"), ("Delivery", dict(juntar_em="Padaria"), "é fixo"),
    ("Livros", dict(novo_nome="Padaria"), "Já existe"), ("Livros", {}, "Diga o que muda"), ("Livros", dict(juntar_em="Comissões"), "mesmo tipo"), ("Livros", dict(juntar_em="Livros"), "diferentes"),
    ("Livros", dict(segmento="Luxo"), "não existe"), ("Empréstimo pessoal", dict(segmento="Essenciais"), "menos as dívidas"), ("Comissões", dict(essencial="sim"), "só das despesas"),
    ("Poupança", dict(periodicidade="Fixa"), "só das subcategorias"), ("Livros", dict(tributacao="Isento"), "só dos tipos de investimento"), ("Foguete", dict(novo_nome="Barco"), "Não existe")])
def test_mudar_recusa(pasta, nome, mudanca, erro):
    a, p = pasta
    antes = [ler(a, p, n) for n in ("subcategorias", "regras", "tipos_investimento")]
    with pytest.raises(SystemExit, match=erro):
        taxonomia.mudar(a.fora(nome), **{k: a.fora(v) for k, v in mudanca.items()}, aplicar=True)
    assert [ler(a, p, n) for n in ("subcategorias", "regras", "tipos_investimento")] == antes


def test_divida_so_junta_com_divida(pasta):
    a, p = pasta
    gravar(a, p, "dividas", ["id", "nome", "categoria", "subcategoria"], [dict(id="x", nome="X", categoria="Dívidas", subcategoria="Empréstimo pessoal")])
    with pytest.raises(SystemExit, match="só junta com outra"):
        taxonomia.mudar(a.fora("Empréstimo pessoal"), juntar_em=a.fora("Livros"), aplicar=True)
    taxonomia.mudar(a.fora("Empréstimo pessoal"), juntar_em=a.fora("Financiamento de veículo"), aplicar=True)
    assert ler(a, p, "dividas")[0]["subcategoria"] == "Financiamento de veículo"


def test_investimento_muda_de_nome_nos_ativos(pasta):
    a, p = pasta
    gravar(a, p, "ativos", ["id", "nome", "classe", "tipo"], [dict(id="x", nome="X", classe="Outros", tipo="Precatório")])
    taxonomia.mudar("Precatório", novo_nome="Precatórios federais", aplicar=True)
    assert ler(a, p, "ativos")[0]["tipo"] == "Precatórios federais"


def test_imposto_de_um_investimento_muda_quando_a_lei_muda(pasta):
    a, p = pasta
    taxonomia.mudar(a.fora("Poupança"), tributacao="Isento até 2026", garantia="FGC", aplicar=True)
    t = next(l for l in ler(a, p, "tipos_investimento") if l["tipo"] == "Poupança")
    assert (t["tributacao"], t["garantia"], t["descricao"]) == ("Isento até 2026", "FGC", "Texto.")


def test_movimentacao_livre_muda_de_nome(pasta):
    a, p = pasta
    lancar(a, p, "2026-02_y_extrato.csv", dict(valor="-10.00", tipo="movimentacao", categoria="Transferências", subcategoria="Pix para terceiros"))
    taxonomia.mudar(a.fora("Pix para terceiros"), novo_nome="Pix para a família", aplicar=True)
    assert ler_csv(p / "lancamentos" / "2026-02_y_extrato.csv")[0]["subcategoria"] == "Pix para a família"


def test_tirar_o_que_esta_em_uso(pasta):
    a, p = pasta
    with pytest.raises(SystemExit, match="em uso.*juntar-em"):
        taxonomia.tirar(a.fora("Livros"))
    taxonomia.tirar(a.fora("Condomínio"))
    assert "Condomínio" not in {l["subcategoria"] for l in ler(a, p, "subcategorias")}
    with pytest.raises(SystemExit, match="movimentação"):
        taxonomia.tirar(a.fora("Pix para terceiros"))


def test_comando_mostra_antes_de_gravar(pasta, capsys):
    a, p = pasta
    assert taxonomia.main(["mudar", a.fora("Livros"), "--segmento", a.fora("Necessários")]) == 0
    saida = capsys.readouterr().out
    assert f"{a.fora('Supérfluos')} → {a.fora('Necessários')}" in saida and "Simulação" in saida and f"{a.arquivo('regras.csv')} (1)" in saida
    assert taxonomia.main(["mudar", a.fora("Livros"), "--segmento", a.fora("Necessários"), "--aplicar"]) == 0
    assert "Gravado" in capsys.readouterr().out and _lancados(a, p)[0]["segmento"] == "Necessários"
