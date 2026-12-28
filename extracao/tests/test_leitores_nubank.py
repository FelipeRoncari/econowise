from decimal import Decimal
from pathlib import Path

from dedupe import sem_duplicados
from leitores import nubank_extrato, nubank_fatura

FIX = Path(__file__).parent / "fixtures"


def test_extrato_csv():
    ls = nubank_extrato.ler(FIX / "nubank_extrato.csv")
    assert len(ls) == 4
    assert [l.valor for l in ls] == [Decimal("-1500.00"), Decimal("212.00"), Decimal("-45.00"), Decimal("-800.00")]
    assert ls[0].descricao == "Pix enviado · LOJA EXEMPLO LTDA"
    assert ls[0].parcela == ""  # "Conta: 1/2" não é parcela
    assert ls[1].descricao == "Pix recebido · FULANO DE TAL"  # tira o CNPJ do MEI do nome
    assert (ls[2].descricao, ls[2].forma_pagamento) == ("NuPay · Loja Exemplo", "debito")
    assert ls[3].descricao == "Pagamento de fatura"
    assert all(l.conta_ou_cartao == "nubank-conta" and l.status == "para_classificar" for l in ls)


def test_extrato_saldo_ofx():
    assert nubank_extrato.saldo_final(FIX / "nubank_extrato.ofx") == Decimal("1048.60")
    assert nubank_extrato.saldo_final(FIX / "nao_existe.ofx") is None


def test_fatura_csv():
    ls = nubank_fatura.ler(FIX / "nubank_fatura.csv")
    # compra vira negativa; pagamento e estorno viram positivos; aceita "4,90" e "- 1200.00"
    assert [l.valor for l in ls] == [Decimal("-4.90"), Decimal("-4.90"), Decimal("-120.00"), Decimal("1200.00"), Decimal("4.90")]
    assert ls[2].parcela == "2/12" and ls[2].descricao == "Curso Exemplo"
    assert [nubank_fatura.eh_pagamento(l) for l in ls] == [False, False, False, True, False]
    novos, dups = sem_duplicados(ls, set())
    assert len(novos) == 5 and not dups  # duas compras iguais no mesmo dia são legítimas
