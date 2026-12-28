import uuid
from datetime import date
from decimal import Decimal

from dedupe import sem_duplicados
from normalizar import COLUNAS, Lancamento, extrair_parcela, gerar_id, limpar_descricao, nome_arquivo, valor_br


def _l(**kw) -> Lancamento:
    base = dict(
        data=date(2026, 3, 5),
        descricao_original="Lojaexemplo*Produto - Parcela 2/2",
        valor=Decimal("-100.10"),
        instituicao="Nubank",
        conta_ou_cartao="cartao-nubank",
        forma_pagamento="credito",
        arquivo_origem="2026-03_nubank_fatura.csv",
    )
    base.update(kw)
    return Lancamento(**base)


def test_layout_unico():
    assert list(_l().como_linha().keys()) == COLUNAS


def test_parcela_e_descricao():
    l = _l()
    assert l.parcela == "2/2"
    assert l.descricao == "Lojaexemplo*Produto"
    assert extrair_parcela("Loja X 03/10") == "3/10"
    assert limpar_descricao("  Uber   *Trip  ") == "Uber *Trip"


def test_id_estavel_e_sensivel():
    a, b = _l(), _l()
    assert a.id == b.id == gerar_id(a.data, a.valor, a.descricao_original, a.conta_ou_cartao)
    assert _l(valor=Decimal("-100.11")).id != a.id
    assert uuid.UUID(a.id).version == 5  # UUID válido (coluna uuid no Postgres/Supabase)


def test_compras_identicas_no_mesmo_dia_nao_sao_duplicadas():
    apple = dict(descricao_original="Apple.Com/Bill", valor=Decimal("-4.90"))
    arquivo = [_l(**apple), _l(**apple), _l(**apple)]
    novos, dups = sem_duplicados(arquivo, set())
    assert len(novos) == 3 and not dups
    assert [l.ocorrencia for l in novos] == [1, 2, 3]

    # reimportar o mesmo arquivo: tudo duplicado; extrato maior com uma 4ª compra: só ela é nova
    existentes = {l.id for l in novos}
    _, dups2 = sem_duplicados([_l(**apple) for _ in range(3)], existentes)
    assert len(dups2) == 3
    novos3, _ = sem_duplicados([_l(**apple) for _ in range(4)], existentes)
    assert [l.ocorrencia for l in novos3] == [4]


def test_valor_br():
    assert valor_br("-R$ 1.234,56") == Decimal("-1234.56")
    assert valor_br("1234.56") == Decimal("1234.56")
    assert valor_br("(10,00)") == Decimal("-10.00")


def test_dedupe():
    a = _l()
    novos, dups = sem_duplicados([_l(), _l(valor=Decimal("-1"))], {a.id})
    assert len(novos) == 1 and len(dups) == 1


def test_nome_arquivo():
    assert nome_arquivo("2026-03", "Banco Inter", "extrato") == "2026-03_bancointer_extrato.csv"


def test_regra_varios_textos_valor_e_sinal():
    from classificar import aplicar_regras

    regras = [
        {"contem": "EMPRESA X + BCO C6", "valor": "3000.00", "tipo": "receita", "categoria": "Empresa Própria",
         "subcategoria": "Pró-labore", "prioridade": "20"},
        {"contem": "EMPRESA X + BCO C6", "valor": "", "tipo": "receita", "categoria": "Autônomo e PJ",
         "subcategoria": "Contrato PJ mensal", "prioridade": "10"},
    ]
    desc = "Transferência recebida pelo Pix - EMPRESA X - BCO C6 S.A. (0336)"
    pro = _l(descricao_original=desc, valor=Decimal("3000.00"))
    pj = _l(descricao_original=desc, valor=Decimal("7000.00"))
    saida = _l(descricao_original=desc, valor=Decimal("-50.00"))
    outro_banco = _l(descricao_original="Transferência recebida - EMPRESA X - ITAÚ", valor=Decimal("100.00"))
    assert aplicar_regras([pro, pj, saida, outro_banco], regras) == 2
    assert (pro.subcategoria, pj.subcategoria) == ("Pró-labore", "Contrato PJ mensal")
    assert saida.status == outro_banco.status == "para_classificar"


def test_valor_faixa():
    from classificar import valor_casa

    assert valor_casa("", Decimal("1"))
    assert valor_casa("3000.00", Decimal("3000")) and not valor_casa("3000.00", Decimal("3000.01"))
    assert valor_casa("4000.00-8000.00", Decimal("4000")) and valor_casa("4000.00-8000.00", Decimal("8000.00"))
    assert not valor_casa("4000.00-8000.00", Decimal("12000.00"))


def test_confirmacao_vale_mais_que_regra(tmp_path, monkeypatch):
    import classificar

    l = _l(descricao_original="Transferência - EMPRESA X - ITAU", valor=Decimal("5000.00"))
    (tmp_path / "confirmacoes.csv").write_text(
        f"id,tipo,categoria,subcategoria,confirmado_em,observacao\n{l.id},receita,Salário e Trabalho,13º salário,2026-11-30,\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(classificar, "CADASTROS", tmp_path)
    regra = [{"contem": "EMPRESA X + ITAU", "valor": "4000.00-8000.00", "tipo": "receita",
              "categoria": "Salário e Trabalho", "subcategoria": "Salário", "prioridade": "10"}]
    assert classificar.aplicar_confirmacoes([l]) == 1
    assert classificar.aplicar_regras([l], regra) == 0
    assert l.subcategoria == "13º salário"


def test_confirmacao_troca_o_nome_sem_mudar_o_id(tmp_path, monkeypatch):
    import classificar

    monkeypatch.setattr(classificar, "CADASTROS", tmp_path)
    l = Lancamento(data=date(2026, 1, 2), descricao_original="Loja X", valor=Decimal("-10.00"), instituicao="Nubank",
                   conta_ou_cartao="cartao", forma_pagamento="credito", arquivo_origem="x.csv")
    antes = l.id
    (tmp_path / "confirmacoes.csv").write_text(
        "id,tipo,categoria,subcategoria,confirmado_em,observacao,nova_descricao\n"
        f"{antes},despesa,Outros,Outras despesas,2026-01-03,,Outro nome\n", encoding="utf-8")
    assert classificar.aplicar_confirmacoes([l]) == 1
    assert (l.descricao, l.descricao_original, l.id) == ("Outro nome", "Outro nome", antes)
