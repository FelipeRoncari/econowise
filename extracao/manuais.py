"""O que a pessoa informou e não está em nenhum extrato: gasto em dinheiro, conta paga por outra pessoa, venda recebida em mãos.

Origem: lancamentos_manuais.csv, preenchido com cadastrar.py. Cada linha vira um lançamento em AAAA-MM_manual_ajuste.csv, refeito a cada
importação e sempre que o cadastro muda. O nome "_ajuste" faz o saldo da conta ignorar o arquivo: o dinheiro não passou por ela. O saque que
pagou a compra é movimentação, então a despesa conta uma vez só.

Este arquivo é o mesmo no app e no plugin: mudou num, copiar para o outro.
"""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

from classificar import _ler, aplicar_confirmacoes, carregar_subcategorias, preencher
from normalizar import ARQ, LANCAMENTOS, Lancamento, gravar_csv, lancamentos_de, ler_csv, nome_arquivo, numerar_ocorrencias

CADASTRO = "lancamentos_manuais.csv"
CONTA = "dinheiro"
DIAS = 3  # entre o dia que a pessoa lembra e o dia em que o banco registrou


def gerar() -> int:
    for p in lancamentos_de(LANCAMENTOS, "ajuste", ARQ.texto("Manual")):
        p.unlink()
    subs = carregar_subcategorias()
    origem = f"{ARQ.pasta('cadastros')}/{ARQ.arquivo(CADASTRO)}"
    por_mes: dict[str, list[Lancamento]] = {}
    for m in sorted(_ler(CADASTRO), key=lambda m: (m["data"], m["id"])):
        valor = abs(Decimal(m["valor"]))
        l = Lancamento(data=date.fromisoformat(m["data"]), descricao_original=m["descricao"], descricao=m["descricao"],
                       valor=valor if m["tipo"] == "receita" else -valor, conta_ou_cartao=CONTA, forma_pagamento=m["forma_pagamento"],
                       instituicao=ARQ.texto("Dinheiro" if m["forma_pagamento"] == "dinheiro" else "Fora do extrato"), arquivo_origem=origem)
        l.parcela = ""  # "Feira 12/10" é uma data, não a parcela 12 de 10
        preencher(l, m["tipo"], m["categoria"], m["subcategoria"], subs)
        por_mes.setdefault(m["data"][:7], []).append(l)
    n = 0
    for mes, ls in sorted(por_mes.items()):
        numerar_ocorrencias(ls)
        aplicar_confirmacoes(ls)
        n += gravar_csv(LANCAMENTOS / nome_arquivo(mes, ARQ.texto("Manual"), "ajuste"), ls)
    return n


def do_banco() -> list[dict[str, str]]:
    return [l for origem in ("extrato", "fatura") for p in lancamentos_de(LANCAMENTOS, origem) for l in ler_csv(p)]


def parecidos(manual: dict[str, str], linhas: list[dict[str, str]]) -> list[dict[str, str]]:
    """Lançamentos do banco com o mesmo valor e sinal, em dias próximos: podem ser a mesma compra."""
    dia, valor = date.fromisoformat(manual["data"]), Decimal(manual["valor"]) * (1 if manual["tipo"] == "receita" else -1)
    return [l for l in linhas if Decimal(l["valor"]) == valor and l["tipo"] != "movimentacao"
            and abs(date.fromisoformat(l["data"]) - dia) <= timedelta(days=DIAS)]
