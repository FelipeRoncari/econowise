"""Pasta de dados inventada para os testes que gravam cadastros. Troca a pasta em todos os módulos: nada toca nos dados da pessoa.

Este arquivo é o mesmo no app e no plugin, como test_cadastrar.py, test_manuais.py, test_mudar.py, test_pendentes.py e test_regra.py.
"""

import importlib
from pathlib import Path

from idioma import Arquivos
from normalizar import COLUNAS

PLUGIN = (Path(__file__).resolve().parents[2] / "modelos").is_dir()
IDIOMAS = ["pt-BR", "en"] if PLUGIN else ["pt-BR"]  # o app só tem português do Brasil e real
MODULOS = ("normalizar", "classificar", "confirmar", "taxonomia", "manuais", "cadastrar", "folha", "mercado", "pendentes", "regra")

_SUB = ["tipo", "categoria", "subcategoria", "segmento", "periodicidade", "custo_essencial", "tipo_renda", "entra_receita_prevista", "entra_regua_50_30_20",
        "renda_passiva", "tratamento_ir", "bloqueada", "descricao"]
_DESPESAS = """Moradia|Aluguel|Essenciais|Fixa|sim
Moradia|Condomínio|Essenciais|Fixa|sim
Alimentação|Delivery|Supérfluos|Variável|nao
Alimentação|Padaria|Necessários|Variável|sim
Lazer e Entretenimento|Livros|Supérfluos|Variável|nao
Dívidas|Empréstimo pessoal|Dívidas|Fixa|nao
Dívidas|Consignado|Dívidas|Fixa|nao
Dívidas|Financiamento de veículo|Dívidas|Fixa|nao
Outros|Outras despesas|Supérfluos|Variável|nao"""
_RECEITAS = """Salário e Trabalho|Salário|Fixa|Ativa|Sim
Autônomo e PJ|Projetos e consultorias|Variável|Ativa|Pela média
Autônomo e PJ|Comissões|Variável|Ativa|Se recorrente"""
_MOVIMENTACOES = """Futuro · Aportes|Aporte em investimentos|sim
Futuro · Aportes|Aporte na reserva de emergência|sim
Transferências|Pix para terceiros|nao
Transferências|Pix de terceiros|nao
Transferências|Entre contas próprias|sim
Cartões|Pagamento da fatura|sim"""
_TIPOS = """Renda Fixa|CDB pós-fixado
Renda Fixa|CDB IPCA+
Renda Fixa|RDB
Renda Fixa|Poupança
Renda Variável|Ações
Outros|Precatório"""


def linhas(texto: str) -> list[list[str]]:
    return [l.split("|") for l in texto.splitlines()]


def montar(pasta: Path, monkeypatch, idioma: str = "pt-BR", tela: str = "", moeda: str = "BRL", pais: str = "BR") -> Arquivos:
    a = Arquivos(idioma, tela or idioma, moeda, pais=pais)
    onde = dict(ARQ=a, DADOS=pasta, CADASTROS=pasta / "cadastros", LANCAMENTOS=pasta / "lancamentos", MERCADO=pasta / "mercado")
    for m in MODULOS:
        modulo = importlib.import_module(m)
        for nome, v in onde.items():
            if hasattr(modulo, nome):
                monkeypatch.setattr(modulo, nome, v)
    for p in ("cadastros", "lancamentos", "mercado"):
        (pasta / p).mkdir()
    subs = [dict(zip(("categoria", "subcategoria", "segmento", "periodicidade", "custo_essencial"), l), tipo="despesa") for l in linhas(_DESPESAS)]
    subs += [dict(zip(("categoria", "subcategoria", "periodicidade", "tipo_renda", "entra_receita_prevista"), l), tipo="receita", entra_regua_50_30_20="Sim", renda_passiva="Não")
             for l in linhas(_RECEITAS)]
    gravar(a, pasta, "subcategorias", _SUB, [s | dict(bloqueada="nao", descricao="Texto.") for s in subs])
    gravar(a, pasta, "movimentacoes", ["grupo", "movimentacao", "tratamento", "efeito", "bloqueada", "descricao_grupo"],
           [dict(grupo=g, movimentacao=m, tratamento="Transferência", efeito="Neutro.", bloqueada=b, descricao_grupo="Texto.") for g, m, b in linhas(_MOVIMENTACOES)])
    gravar(a, pasta, "classes_investimento", ["classe", "cor", "bloqueada", "descricao"],
           [dict(classe=c, cor="#000000", bloqueada="sim", descricao="Texto.") for c in ("Renda Fixa", "Renda Variável", "Outros")])
    gravar(a, pasta, "tipos_investimento", ["classe", "tipo", "indexador", "liquidez_tipica", "risco", "pode_compor_reserva", "tributacao", "garantia", "bloqueado", "descricao"],
           [dict(classe=c, tipo=t, risco="Baixo", pode_compor_reserva="Não", bloqueado="nao", descricao="Texto.") for c, t in linhas(_TIPOS)])
    return a


def gravar(a: Arquivos, pasta: Path, nome: str, colunas: list[str], linhas: list[dict]) -> None:
    a.gravar(pasta / "cadastros" / a.arquivo(f"{nome}.csv"), colunas, linhas)


def ler(a: Arquivos, pasta: Path, nome: str) -> list[dict[str, str]]:
    return a.ler(pasta / "cadastros" / a.arquivo(f"{nome}.csv"))


def lancar(a: Arquivos, pasta: Path, arquivo: str, *linhas: dict) -> Path:
    """Um CSV de lançamentos com as linhas dadas; o que faltar fica com um valor qualquer."""
    p = pasta / "lancamentos" / arquivo
    padrao = dict(tipo="despesa", instituicao="Banco Exemplo", conta_ou_cartao="exemplo-conta", forma_pagamento="debito", arquivo_origem="x", status="classificado")
    a.gravar(p, COLUNAS, [dict.fromkeys(COLUNAS, "") | padrao | dict(id=f"{arquivo}-{i}", descricao_original=l.get("descricao", "")) | l for i, l in enumerate(linhas)])
    return p
