"""Cadastrar pelo programa: o que a pessoa escreve vira a linha certa, e o que está errado não entra. Dados inventados."""

from datetime import date
from decimal import Decimal

import pytest
from apoio import IDIOMAS, PLUGIN, gravar, lancar, ler, montar

import cadastrar
from cadastrar import decimal, preparar


@pytest.fixture(params=IDIOMAS)
def pasta(request, tmp_path, monkeypatch):
    monkeypatch.setattr(cadastrar, "_hoje", lambda: date(2026, 6, 15))
    return montar(tmp_path, monkeypatch, request.param), tmp_path


def cadastra(nome, *pedidos, igual=False):
    r = preparar(nome, list(pedidos), igual)
    assert r.erros == [], r.erros
    cadastrar.gravar(r)
    return r


def recusa(nome, erro, *pedidos):
    r = preparar(nome, list(pedidos))
    assert any(erro in e for e in r.erros), r.erros or "aceitou"


# --- como a pessoa escreve ---


@pytest.mark.parametrize("escrito, valor", [
    ("1234.56", "1234.56"), ("1234,56", "1234.56"), ("1.234,56", "1234.56"), ("1,234.56", "1234.56"), ("R$ 1.234,56", "1234.56"), ("R$1.234.567,89", "1234567.89"),
    ("£1,234,567.89", "1234567.89"), ("US$ 10", "10"), ("1 234,56 €", "1234.56"), ("1’234.50", "1234.5"), ("1.234.567", "1234567"), ("12345", "12345"), ("0,5", "0.5"), ("0.125", "0.125"), ("-10,50", "-10.5"),
    ("1234.567", "1234.567")])
def test_numero(escrito, valor):
    assert decimal(escrito) == Decimal(valor)


@pytest.mark.parametrize("escrito", ["1.234", "1,234", "12.34.56", "1.23,456.7", "mil", "", "1e5", "1.2345,67", "1234.567,89", "=1+1", "12..5"])
def test_numero_que_tem_duas_leituras_ou_nenhuma(escrito):
    with pytest.raises(ValueError):
        decimal(escrito)


def test_porcentagem_nao_confunde_com_milhar(pasta):
    a, p = pasta
    cadastra("dividas", dict(nome="A", credor="Banco", subcategoria="Empréstimo pessoal", saldo_devedor="100", taxa_mensal="1,355%", cet_anual="18"))
    l = ler(a, p, "dividas")[0]
    assert (l["taxa_mensal"], l["cet_anual"]) == ("1.355", "18")
    recusa("dividas", "entre 0 e 100", dict(id="a", taxa_mensal="180"))


# --- conta e cartão ---


def test_conta_e_cartao_ligados_pela_instituicao(pasta):
    a, p = pasta
    cadastra("contas", dict(instituicao="Banco Exemplo", conta_mascarada="12345-6789"))
    cadastra("cartoes", dict(instituicao="banco  exemplo", apelido="Azul", dia_fechamento="3", dia_vencimento="10", limite="R$ 5.000,00", conta_pagamento="Banco Exemplo"))
    conta, cartao = ler(a, p, "contas")[0], ler(a, p, "cartoes")[0]
    assert (conta["id"], conta["tipo"], conta["ativa"], conta["conta_mascarada"]) == ("bancoexemplo-conta", "corrente", "sim", "•••6789")
    assert (cartao["id"], cartao["instituicao"], cartao["conta_pagamento"], cartao["limite"], cartao["ativo"]) == ("bancoexemplo-cartao", "Banco Exemplo", "bancoexemplo-conta", "5000.00", "sim")


def test_cartao_recusa(pasta):
    cadastra("cartoes", dict(instituicao="Banco Exemplo"))
    recusa("cartoes", "por enquanto é um por instituição", dict(instituicao="Banco Exemplo", apelido="Outro"))
    recusa("cartoes", "de 1 a 31", dict(instituicao="Outro", dia_fechamento="32"))
    recusa("cartoes", "4 últimos", dict(instituicao="Outro", final="4111111111111111"))
    recusa("cartoes", "número inteiro de um cartão", dict(instituicao="Outro", apelido="4111 1111 1111 1111"))
    recusa("cartoes", "não existe 'Banco X'", dict(instituicao="Outro", conta_pagamento="Banco X"))
    recusa("cartoes", "não há o campo 'cor'", dict(instituicao="Outro", cor="azul"))
    recusa("cartoes", "falta instituicao", dict(apelido="Sem banco"))


def test_mudar_um_item_nao_apaga_o_resto(pasta):
    a, p = pasta
    cadastra("cartoes", dict(instituicao="Banco Exemplo", apelido="Azul", limite="5000", dia_vencimento="10"))
    antes = ler(a, p, "cartoes")[0]
    r = cadastra("cartoes", dict(id="Azul", limite="8000"))
    assert len(ler(a, p, "cartoes")) == 1 and ler(a, p, "cartoes")[0] == antes | {"limite": "8000.00"} and r.mudancas[0][0] == antes
    cadastra("cartoes", dict(id="bancoexemplo-cartao", limite=""))
    assert ler(a, p, "cartoes")[0]["limite"] == ""
    recusa("cartoes", "não existe 'Verde'", dict(id="Verde", limite="1"))


# --- dívidas ---


def test_divida_como_no_formulario(pasta):
    a, p = pasta
    r = cadastra("dividas", dict(nome="Moto", credor="Banco Exemplo", subcategoria=a.fora("Financiamento de veículo"), valor_contratado="10800", saldo_devedor="8.000,00", parcela_valor="450",
                                 taxa_mensal="1,5", parcelas_total="30", parcelas_restantes="20", proximo_vencimento="2026-07-05"))
    l = ler(a, p, "dividas")[0]
    assert (l["id"], l["categoria"], l["subcategoria"], l["parcelas_pagas"], l["dia_vencimento"], l["inicio"], l["fim"], l["data_saldo"], l["status"]) == (
        "moto", "Dívidas", "Financiamento de veículo", "10", "5", "2025-09", "2028-02", "2026-06-15", "ativo")
    assert "cet_anual" not in l and r.avisos == []


def test_divida_avisa_quando_os_numeros_nao_fecham():
    r = preparar("dividas", [dict(nome="X", credor="B", subcategoria="Empréstimo pessoal", saldo_devedor="9000", parcela_valor="400", parcelas_total="24", parcelas_pagas="4", taxa_mensal="1")])
    assert r.erros == [] and "é maior que as 20 parcelas" in r.avisos[0]


@pytest.fixture(autouse=True)
def _nunca_nos_dados_da_pessoa(request, tmp_path_factory, monkeypatch):
    if "pasta" not in request.fixturenames:
        montar(tmp_path_factory.mktemp("dados"), monkeypatch)


def test_divida_avisa_juros_e_cet_que_nao_batem():
    base = dict(nome="X", credor="B", subcategoria="Empréstimo pessoal", saldo_devedor="8000", parcela_valor="465.96", parcelas_total="20", parcelas_pagas="0")
    assert preparar("dividas", [base | {"taxa_mensal": "1.5"}]).avisos == []
    assert "os juros são 1.50% ao mês, e o informado é 3%" in preparar("dividas", [base | {"taxa_mensal": "3"}]).avisos[0]
    assert "CET por ano é menor" in preparar("dividas", [base | {"taxa_mensal": "1.5", "cet_anual": "12"}]).avisos[0]


def test_divida_com_parcela_adiantada_nao_avisa():
    # 5 parcelas de 135,87 a 6% ao mês. O saldo é o de 16/06, e a próxima só vence em 10/08: a de julho já foi paga
    saldo = 135.87 * (1 - 1.06 ** -5) / 0.06 * 1.06 ** (1 - 55 / (365 / 12))
    base = dict(nome="X", credor="B", subcategoria="Empréstimo pessoal", saldo_devedor=f"{saldo:.2f}", data_saldo="2026-06-16", parcela_valor="135.87",
                parcelas_total="10", parcelas_pagas="5", taxa_mensal="6", dia_vencimento="10")
    assert preparar("dividas", [base | {"fim": "2026-12"}]).avisos == []
    assert "e o informado é 6%" in preparar("dividas", [base | {"fim": "2026-11"}]).avisos[0]  # com o fim errado, os números não fecham


def test_divida_avisa_valor_contratado_que_nao_fecha_com_os_juros():
    base = dict(nome="X", credor="B", subcategoria="Empréstimo pessoal", saldo_devedor="8000", parcela_valor="465.96", parcelas_total="20", parcelas_pagas="0", taxa_mensal="1.5")
    avisos = lambda contratado: preparar("dividas", [base | {"valor_contratado": contratado}]).avisos  # noqa: E731
    assert avisos("8000") == [] and avisos("7000") == []  # a parcela pode embutir tarifa e seguro
    assert "os juros seriam 0.33% ao mês, menos que os 1.5% informados" in avisos("9000")[0]


def test_divida_recusa(pasta):
    base = dict(nome="X", credor="B", subcategoria="Empréstimo pessoal", saldo_devedor="100")
    recusa("dividas", "5 parcelas pagas de 3", base | dict(parcelas_total="3", parcelas_pagas="5"))
    recusa("dividas", "falta credor, subcategoria, saldo_devedor", dict(nome="X"))
    recusa("dividas", "não existe 'Aluguel'", base | dict(subcategoria="Aluguel"))
    recusa("dividas", "o dia 2026-02-30 não existe", base | dict(proximo_vencimento="2026-02-30"))
    recusa("dividas", "só serve com parcelas_total", base | dict(parcelas_restantes="3"))
    recusa("dividas", "desconto em folha", base | dict(subcategoria="Consignado"))


def test_quitar_e_atualizar_o_saldo(pasta, monkeypatch):
    a, p = pasta
    cadastra("dividas", dict(nome="X", credor="B", subcategoria="Empréstimo pessoal", saldo_devedor="100", data_saldo="2026-01-31"))
    cadastra("dividas", dict(id="x", taxa_mensal="2"))
    assert ler(a, p, "dividas")[0]["data_saldo"] == "2026-01-31"  # o saldo não mudou
    cadastra("dividas", dict(id="x", saldo_devedor="80"))
    assert ler(a, p, "dividas")[0]["data_saldo"] == "2026-06-15"
    cadastra("dividas", dict(id="x", status=a.fora("quitado")))
    assert (ler(a, p, "dividas")[0]["saldo_devedor"], ler(a, p, "dividas")[0]["status"]) == ("0.00", "quitado")


def test_nome_repetido_pede_o_id(pasta):
    cadastra("dividas", dict(nome="Carro", credor="B", subcategoria="Empréstimo pessoal", saldo_devedor="100"))
    recusa("dividas", "dois itens com o nome", dict(nome="carro", credor="B", subcategoria="Empréstimo pessoal", saldo_devedor="100"))


# --- metas ---


def test_meta_criada_e_realizada(pasta):
    a, p = pasta
    cadastra("metas", dict(nome="Viagem para a praia", valor_alvo="6000", valor_atual="500", data_alvo="2027-01", aporte_mensal="450", observacao="Férias da família"))
    m = ler(a, p, "metas")[0]
    assert (m["id"], m["status"], m["data_alvo"], m["observacao"]) == ("viagem-para-a-praia", "ativo", "2027-01", "Férias da família") and "realizada_em" not in m
    recusa("metas", "falta realizada_em", dict(id="Viagem para a praia", status=a.fora("concluida")))
    cadastra("metas", dict(id="Viagem para a praia", status=a.fora("concluida"), realizada_em="2026-06-10"))
    m = ler(a, p, "metas")[0]
    assert (m["status"], m["realizada_em"], m["valor_alvo"]) == ("concluida", "2026-06-10", "6000.00")
    recusa("metas", "só serve com status=concluida", dict(id=m["id"], status=a.fora("ativo")))


def test_meta_recusa_e_avisa(pasta):
    recusa("metas", "maior que zero", dict(nome="X", valor_alvo="0"))
    assert "já passou" in preparar("metas", [dict(nome="X", valor_alvo="10", data_alvo="2026-05")]).avisos[0]
    assert preparar("metas", [dict(nome="X", valor_alvo="10", data_alvo="2026-06")]).avisos == []


# --- investimentos ---


def _cdb(a, **mais):
    return dict(nome="CDB do banco", tipo=a.fora("CDB pós-fixado"), instituicao="Banco Exemplo", indexador="CDI", taxa_contrato="110% CDI", liquidez="D+0", data_inicio="2026-01-05") | mais


def test_investimento_com_a_aplicacao(pasta):
    a, p = pasta
    r = cadastra("ativos", _cdb(a, valor_aplicado="1.000,00", finalidade=a.fora("Reserva")))
    ativo, mov = ler(a, p, "ativos")[0], ler(a, p, "movimentos_carteira")[0]
    assert (ativo["id"], ativo["classe"], ativo["tipo"], ativo["finalidade"], ativo["ativo"]) == ("cdb-do-banco", "Renda Fixa", "CDB pós-fixado", "Reserva", "sim")
    assert (mov["ativo_id"], mov["data"], mov["operacao"], mov["valor"]) == ("cdb-do-banco", "2026-01-05", "aplicacao", "1000.00") and len(mov["id"]) == 36 and r.avisos == []
    recusa("ativos", "só para investimento novo", dict(id="CDB do banco", valor_aplicado="10"))
    assert "ainda sem dinheiro aplicado" in preparar("ativos", [_cdb(a, nome="Outro")]).avisos[0]


def test_investimento_recusa(pasta):
    a, _ = pasta
    recusa("ativos", "não sei", _cdb(a, taxa_contrato="o que o banco pagar"))
    recusa("ativos", "não existe 'Bolsa'", _cdb(a, tipo="Bolsa"))
    recusa("ativos", 'escreva "D+0"', _cdb(a, liquidez="rápido"))
    recusa("ativos", "antes de começar", _cdb(a, vencimento="2025-01-05"))
    recusa("ativos", "falta tipo, instituicao, indexador, taxa_contrato", dict(nome="X"))
    recusa("ativos", "pede data_inicio", _cdb(a, valor_aplicado="10", data_inicio=""))
    assert "só devolve o dinheiro no vencimento" in preparar("ativos", [_cdb(a, finalidade=a.fora("Reserva"), liquidez="", vencimento="2027-01-05", valor_aplicado="1")]).avisos[0]


@pytest.mark.parametrize("indexador, taxa", [("CDI", "CDI + 1,5%"), ("IPCA", "IPCA + 6,2%"), ("Prefixado", "12% a.a."), ("Selic", "100% Selic")])
def test_taxas_que_o_programa_calcula(pasta, indexador, taxa):
    a, _ = pasta
    assert preparar("ativos", [_cdb(a, indexador=a.fora(indexador), taxa_contrato=taxa, valor_aplicado="1")]).erros == []


@pytest.mark.skipif(not PLUGIN, reason="o app é só em real")
def test_investimento_em_outra_moeda(tmp_path, monkeypatch):
    a = montar(tmp_path, monkeypatch, "en", moeda="GBP", pais="GB")
    cadastra("ativos", dict(nome="Savings", tipo=a.fora("Poupança"), instituicao="Example Bank", indexador="Variable rate", taxa_contrato="4%", liquidez="D+0", data_inicio="2026-01-05", valor_aplicado="£1,000.00"))
    assert ler(a, tmp_path, "ativos")[0]["indexador"] == "Taxa variável"
    recusa("ativos", "não existe 'CDI'", dict(nome="X", tipo=a.fora("Poupança"), instituicao="B", indexador="CDI", taxa_contrato="100%"))


def test_movimentos_iguais_so_com_confirmacao(pasta):
    a, p = pasta
    cadastra("ativos", _cdb(a, valor_aplicado="1000"))
    mais = dict(data="2026-02-05", ativo_id="CDB do banco", operacao=a.fora("aplicacao"), valor="200")
    cadastra("movimentos_carteira", mais)
    recusa("movimentos_carteira", "já existe um igual", mais)
    cadastra("movimentos_carteira", mais, igual=True)
    movs = ler(a, p, "movimentos_carteira")
    assert [m["valor"] for m in movs] == ["1000.00", "200.00", "200.00"] and len({m["id"] for m in movs}) == 3
    recusa("movimentos_carteira", "ainda não chegou", mais | dict(data="2026-07-01"))
    recusa("movimentos_carteira", "não existe 'Tesouro'", mais | dict(ativo_id="Tesouro"))


def test_alvo_por_classe(pasta):
    a, p = pasta
    r = cadastra("classes_investimento", dict(classe=a.fora("Renda Fixa"), alocacao_alvo="70"), dict(classe=a.fora("Renda Variável"), alocacao_alvo="30%"))
    linhas = ler(a, p, "classes_investimento")
    assert [(l["classe"], l["alocacao_alvo"], l["bloqueada"]) for l in linhas] == [("Renda Fixa", "70", "sim"), ("Renda Variável", "30", "sim"), ("Outros", "", "sim")] and r.avisos == []
    recusa("classes_investimento", "os alvos somam 110%", dict(classe=a.fora("Outros"), alocacao_alvo="10"))
    recusa("classes_investimento", "não existe 'Cripto'", dict(classe="Cripto", alocacao_alvo="1"))


# --- orçamento ---


def test_orcamento_em_lote(pasta):
    a, p = pasta
    f = a.fora
    cadastra("orcamento", dict(categoria=f"{f('Alimentação')} · {f('Padaria')}", valor_mensal="300", vigencia_inicio="2026-07"), dict(categoria=f("Moradia"), valor_mensal="2.000,00", vigencia_inicio="2026-07"),
             dict(categoria=f("Aporte em investimentos"), valor_mensal="500", vigencia_inicio="2026-07-01"), dict(categoria=f("Salário e Trabalho"), subcategoria=f("Salário"), valor_mensal="5000", vigencia_inicio="2026-07"))
    assert [(l["tipo"], l["categoria"], l["subcategoria"], l["valor_mensal"], l["vigencia_inicio"]) for l in ler(a, p, "orcamento")] == [
        ("despesa", "Alimentação", "Padaria", "300.00", "2026-07-01"), ("despesa", "Moradia", "", "2000.00", "2026-07-01"),
        ("movimentacao", "Futuro · Aportes", "Aporte em investimentos", "500.00", "2026-07-01"), ("receita", "Salário e Trabalho", "Salário", "5000.00", "2026-07-01")]


def test_orcamento_do_mesmo_mes_troca_o_valor(pasta):
    a, p = pasta
    cadastra("orcamento", dict(categoria="Moradia", valor_mensal="2000", vigencia_inicio="2026-01", observacao="Primeiro"))
    cadastra("orcamento", dict(categoria=a.fora("Moradia"), valor_mensal="2100", vigencia_inicio="2026-01"), dict(categoria=a.fora("Moradia"), valor_mensal="2200", vigencia_inicio="2026-07"))
    assert [(l["valor_mensal"], l["vigencia_inicio"], l["observacao"]) for l in ler(a, p, "orcamento")] == [("2100.00", "2026-01-01", "Primeiro"), ("2200.00", "2026-07-01", "")]


def test_orcamento_recusa_e_avisa(pasta):
    a, p = pasta
    recusa("orcamento", "não existe 'Foguetes'", dict(categoria="Foguetes", valor_mensal="1", vigencia_inicio="2026-07"))
    recusa("orcamento", "só as de", dict(categoria=a.fora("Pagamento da fatura"), valor_mensal="1", vigencia_inicio="2026-07"))
    recusa("orcamento", "falta valor_mensal, vigencia_inicio", dict(categoria="Moradia"))
    r = preparar("orcamento", [dict(categoria="Alimentação", valor_mensal="100", vigencia_inicio="2026-07"), dict(categoria="Alimentação", subcategoria="Padaria", valor_mensal="300", vigencia_inicio="2026-07")])
    assert "Vale a soma" in r.avisos[0]


def test_lote_com_um_erro_nao_grava_nada(pasta, tmp_path, capsys):
    a, p = pasta
    lote = tmp_path / "lote.txt"
    lote.write_text(f"categoria={a.fora('Moradia')} | valor_mensal=2000 | vigencia_inicio=2026-07\n\ncategoria=Foguetes | valor_mensal=1 | vigencia_inicio=2026-07\n", encoding="utf-8")
    assert cadastrar.main(["orcamento", "--lote", str(lote), "--aplicar"]) == 1
    assert "linha 2: não existe 'Foguetes'" in "".join(capsys.readouterr()) and ler(a, p, "orcamento") == []


def test_rdb_do_nubank_ja_vem_do_extrato(pasta):
    """Cadastrar a aplicação à mão e importar o extrato contaria o mesmo dinheiro duas vezes: o programa avisa."""
    a, p = pasta
    novo = _cdb(a, nome="Caixinha", tipo=a.fora("RDB"), instituicao="Nubank")
    assert cadastra("ativos", novo).avisos == []  # sem valor_aplicado não há o que avisar: o dinheiro chega pelo extrato
    r = cadastrar.preparar("movimentos_carteira", [dict(ativo_id="Caixinha", data="2026-02-10", operacao=a.fora("aplicacao"), valor="100")])
    assert not r.erros and "já vem do extrato" in r.avisos[0]
    assert "já vem do extrato" in cadastrar.preparar("ativos", [novo | dict(nome="Outra", valor_aplicado="100")]).avisos[0]


# --- conferir e tirar ---


def test_conferir_acha_o_que_esta_errado_no_arquivo(pasta):
    a, p = pasta
    gravar(a, p, "dividas", ["id", "nome", "credor", "categoria", "subcategoria", "saldo_devedor", "status"],
           [dict(id="x", nome="X", credor="B", categoria="Dívidas", subcategoria="Empréstimo pessoal", saldo_devedor="1.000,00", status="ativo"),
            dict(id="x", nome="Y", credor="B", categoria="Dívidas", subcategoria="Agiota", saldo_devedor="10.00", status="ativo")])
    erros, _, n = cadastrar.conferir()
    tudo = "\n".join(erros)
    assert n == 5 and "não é um número que o programa lê" in tudo and "linha repetida: x" in tudo and "Agiota" in tudo


def test_problema_antigo_nao_impede_a_mudanca(pasta):
    a, p = pasta
    gravar(a, p, "cartoes", ["id", "instituicao", "apelido", "ativo"], [dict(id="a", instituicao="B", apelido="Um", ativo="sim"), dict(id="b", instituicao="B", apelido="Dois", ativo="nao")])
    cadastra("cartoes", dict(id="Um", limite="100"))
    assert any("um por instituição" in e for e in cadastrar.conferir()[0])


def test_orcamento_sem_valor_e_aviso(pasta):
    a, p = pasta
    gravar(a, p, "orcamento", ["tipo", "categoria", "subcategoria", "valor_mensal", "vigencia_inicio", "observacao"], [dict(tipo="despesa", categoria="Moradia"), dict(tipo="despesa", categoria="Alimentação")])
    erros, avisos, _ = cadastrar.conferir()
    assert erros == [] and any("2 linhas sem valor" in x for x in avisos)
    cadastra("orcamento", dict(categoria="Moradia", valor_mensal="2000", vigencia_inicio="2026-07"))  # preenche a linha que esperava
    assert [(l["categoria"], l["valor_mensal"], l["vigencia_inicio"]) for l in ler(a, p, "orcamento")] == [("Moradia", "2000.00", "2026-07-01"), ("Alimentação", "", "")]


def test_tirar(pasta):
    a, p = pasta
    cadastra("contas", dict(instituicao="Banco Exemplo"))
    cadastra("ativos", _cdb(a, valor_aplicado="1000"))
    cadastra("orcamento", dict(categoria="Moradia", valor_mensal="1", vigencia_inicio="2026-01"), dict(categoria="Moradia", valor_mensal="2", vigencia_inicio="2026-02"))
    lancar(a, p, "2026-01_x_extrato.csv", dict(data="2026-01-02", valor="-1.00", conta_ou_cartao="bancoexemplo-conta"))
    assert "tem 1 lançamentos" in cadastrar.tirar("contas", dict(id="Banco Exemplo")).erros[0]
    assert "tem 1 movimentos" in cadastrar.tirar("ativos", dict(id="CDB do banco")).erros[0]
    assert "2 linhas" in cadastrar.tirar("orcamento", dict(categoria=a.fora("Moradia"))).erros[0]
    assert "0 linhas" in cadastrar.tirar("orcamento", {}).erros[0]
    r = cadastrar.tirar("orcamento", dict(categoria=a.fora("Moradia"), vigencia_inicio="2026-01"))
    cadastrar.gravar(r)
    assert [l["valor_mensal"] for l in ler(a, p, "orcamento")] == ["2.00"]


def test_comando(pasta, capsys):
    a, p = pasta
    pedido = ["metas", "nome=Violão", "valor_alvo=900"]
    assert cadastrar.main(pedido) == 0
    saida = capsys.readouterr().out
    assert "+ novo: Violão" in saida and "valor_alvo: 900.00" in saida and "Simulação" in saida and ler(a, p, "metas") == []
    assert cadastrar.main([*pedido, "--aplicar"]) == 0 and len(ler(a, p, "metas")) == 1
    assert cadastrar.main(["metas", "nome"]) == 1 and cadastrar.main(["campos", "metas"]) == 0
    assert "valor_alvo*" in capsys.readouterr().out
    assert cadastrar.main(["tirar", "metas", "id=Violão", "--aplicar"]) == 0 and ler(a, p, "metas") == []
    assert "valor_alvo: 900.00" in capsys.readouterr().out  # mostra tudo o que tirou: dá para cadastrar de novo


def test_campo_pelo_nome_da_coluna_no_arquivo(pasta):
    a, p = pasta
    cadastra("metas", {a._colunas.get(k, k): v for k, v in dict(nome="Bicicleta", valor_alvo="900").items()})
    assert ler(a, p, "metas")[0]["nome"] == "Bicicleta"
