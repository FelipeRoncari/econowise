"""O que não está em nenhum extrato: vira lançamento, conta uma vez só e se refaz igual. Dados inventados."""

import pytest
from apoio import IDIOMAS, gravar, lancar, ler, montar

import cadastrar
import manuais
from normalizar import COLUNAS, ler_csv


@pytest.fixture(params=IDIOMAS)
def pasta(request, tmp_path, monkeypatch):
    return montar(tmp_path, monkeypatch, request.param), tmp_path


def feira(a, **mais):
    return dict(data="2026-03-07", descricao="Feira do bairro", valor="18,90", categoria=f"{a.fora('Alimentação')} · {a.fora('Padaria')}") | mais


def cadastra(*pedidos, igual=False):
    r = cadastrar.preparar("lancamentos_manuais", list(pedidos), igual)
    assert r.erros == [], r.erros
    cadastrar.gravar(r)
    return r


def gerados(p):
    return {x.name: ler_csv(x) for x in sorted((p / "lancamentos").glob("*.csv"))}


def test_gasto_em_dinheiro_vira_lancamento(pasta):
    a, p = pasta
    cadastra(feira(a))
    (arquivo, [l]), = gerados(p).items()
    assert arquivo == f"2026-03_manual_{a.sufixo('ajuste')}.csv"  # "_ajuste": fora do saldo da conta
    assert list(l) == COLUNAS and len(l["id"]) == 36
    assert (l["data"], l["descricao"], l["valor"], l["tipo"], l["categoria"], l["subcategoria"], l["segmento"], l["periodicidade"]) == (
        "2026-03-07", "Feira do bairro", "-18.90", "despesa", "Alimentação", "Padaria", "Necessários", "Variável")
    assert (l["conta_ou_cartao"], l["forma_pagamento"], l["status"], l["instituicao"]) == ("dinheiro", "dinheiro", "classificado", a.texto("Dinheiro"))


def test_receita_em_maos_e_pago_por_outra_pessoa(pasta):
    a, p = pasta
    cadastra(dict(data="2026-03-02", descricao="Aula particular", valor="200", categoria=a.fora("Projetos e consultorias")),
             dict(data="2026-04-02", descricao="Aluguel pago pela irmã", valor="1500", categoria=a.fora("Aluguel"), forma_pagamento=a.fora("outra")))
    marco, abril = gerados(p).values()
    assert (marco[0]["tipo"], marco[0]["valor"], abril[0]["valor"], abril[0]["instituicao"]) == ("receita", "200.00", "-1500.00", a.texto("Fora do extrato"))


def test_refaz_igual_e_some_quando_sai(pasta):
    a, p = pasta
    cadastra(feira(a), feira(a, data="2026-04-01"))
    antes = gerados(p)
    assert len(antes) == 2 and manuais.gerar() == 2 and gerados(p) == antes
    cadastrar.gravar(cadastrar.tirar("lancamentos_manuais", dict(data="2026-04-01")))
    assert list(gerados(p)) == list(antes)[:1]
    cadastra(dict(id="2026-03-07-feira-do-bairro", valor="50"))
    assert [l["valor"] for ls in gerados(p).values() for l in ls] == ["-50.00"]


def test_dois_iguais_so_com_confirmacao(pasta):
    a, p = pasta
    cadastra(feira(a))
    assert "já existe um igual" in cadastrar.preparar("lancamentos_manuais", [feira(a)]).erros[0]
    cadastra(feira(a), igual=True)
    ids = [l["id"] for ls in gerados(p).values() for l in ls]
    assert len(set(ids)) == 2 and len({l["id"] for l in ler(a, p, "lancamentos_manuais")}) == 2


def test_avisa_se_ja_esta_no_extrato(pasta):
    a, p = pasta
    lancar(a, p, f"2026-03_x_{a.sufixo('extrato')}.csv", dict(data="2026-03-09", valor="-18.90", descricao="FEIRA LTDA"), dict(data="2026-03-07", valor="18.90", tipo="receita"),
           dict(data="2026-03-07", valor="-18.90", tipo="movimentacao", descricao="Saque"), dict(data="2026-03-20", valor="-18.90", descricao="Longe"))
    r = cadastrar.preparar("lancamentos_manuais", [feira(a)])
    assert r.erros == [] and [x for x in r.avisos if "já existe no extrato" in x] == r.avisos and len(r.avisos) == 1 and "FEIRA LTDA" in r.avisos[0]


@pytest.mark.parametrize("mais, erro", [
    (dict(categoria="Pagamento da fatura"), "só receita e despesa"), (dict(categoria="Alimentação"), "falta a subcategoria"), (dict(valor="0"), "maior que zero"), (dict(valor="-10"), "maior que zero"),
    (dict(data="2099-01-01"), "ainda não chegou"), (dict(data="07/03/2026"), "AAAA-MM-DD"), (dict(tipo="movimentacao"), "não existe"), (dict(descricao=""), "falta descricao")])
def test_recusa(pasta, mais, erro):
    a, p = pasta
    r = cadastrar.preparar("lancamentos_manuais", [feira(a, **{k: a.fora(v) for k, v in mais.items()})])
    assert any(erro in e for e in r.erros), r.erros or "aceitou"


def test_data_na_descricao_nao_vira_parcela(pasta):
    a, p = pasta
    cadastra(feira(a, descricao="Feira 1/2"))
    assert [l["parcela"] for ls in gerados(p).values() for l in ls] == [""]


def test_confirmacao_da_pessoa_vale(pasta):
    a, p = pasta
    cadastra(feira(a))
    id_ = next(iter(gerados(p).values()))[0]["id"]
    gravar(a, p, "confirmacoes", ["id", "tipo", "categoria", "subcategoria", "confirmado_em", "observacao", "nova_descricao"],
           [dict(id=id_, tipo="despesa", categoria="Alimentação", subcategoria="Delivery", nova_descricao="Pastel")])
    manuais.gerar()
    assert [(l["id"], l["subcategoria"], l["descricao"]) for ls in gerados(p).values() for l in ls] == [(id_, "Delivery", "Pastel")]


def test_cpf_nao_vai_para_o_cadastro(pasta):
    a, p = pasta
    cadastra(feira(a, descricao="Pago a 529.982.247-25"))
    assert "529.982.247-25" not in next((p / "cadastros").glob(a.arquivo("lancamentos_manuais.csv"))).read_text(encoding="utf-8")
