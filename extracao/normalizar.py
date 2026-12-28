"""Layout único dos lançamentos e utilitários de leitura/escrita dos CSVs em dados/lancamentos/.

Todo leitor em leitores/ devolve uma lista de Lancamento. Este módulo garante que o CSV gravado
tenha exatamente as colunas de COLUNAS, na ordem, seja qual for o banco de origem.
"""

from __future__ import annotations

import os
import re
import unicodedata
import uuid
from collections import Counter
from dataclasses import asdict, dataclass, field, fields
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Iterable

from idioma import Arquivos, pasta_padrao
from mascara import mascarar

COLUNAS = [
    "id",
    "data",
    "descricao_original",
    "descricao",
    "valor",
    "tipo",
    "categoria",
    "subcategoria",
    "segmento",
    "periodicidade",
    "instituicao",
    "conta_ou_cartao",
    "forma_pagamento",
    "parcela",
    "arquivo_origem",
    "status",
]

TIPOS = {"receita", "despesa", "movimentacao", "investimento"}
STATUS = {"classificado", "para_classificar"}

RAIZ = Path(__file__).resolve().parent.parent
# fora da pasta do plugin: o que fica dentro dela se perde a cada atualização
DADOS = Path(os.environ.get("ECONOWISE_DADOS") or pasta_padrao()).expanduser()
ARQ = Arquivos.da_pasta(DADOS)  # idioma e moeda da pessoa; todo CSV dela é lido e gravado por aqui
LANCAMENTOS = DADOS / ARQ.pasta("lancamentos")
BRUTOS = DADOS / ARQ.pasta("brutos")
CADASTROS = DADOS / ARQ.pasta("cadastros")
MERCADO = DADOS / ARQ.pasta("mercado")
SUGESTOES = DADOS / ARQ.pasta("sugestoes")

_PARCELA_RE = re.compile(r"(?:parcela\s*)?(\d{1,2})\s*/\s*(\d{1,2})", re.IGNORECASE)


@dataclass
class Lancamento:
    data: date
    descricao_original: str
    valor: Decimal  # receita positiva, despesa negativa
    instituicao: str
    conta_ou_cartao: str
    forma_pagamento: str  # pix, debito, credito, boleto, ted, transferencia, ...
    arquivo_origem: str
    descricao: str = ""
    tipo: str = ""
    categoria: str = ""
    subcategoria: str = ""
    segmento: str = ""
    periodicidade: str = ""
    parcela: str = ""
    status: str = "para_classificar"
    id: str = field(default="")
    # n-ésima compra idêntica (data, valor, descrição, conta) no mesmo arquivo; não vai para o CSV
    ocorrencia: int = field(default=1, compare=False)

    def __post_init__(self) -> None:
        if not self.descricao:
            self.descricao = limpar_descricao(self.descricao_original)
        if not self.parcela:
            self.parcela = extrair_parcela(self.descricao_original)
        if not self.id:
            self.id = gerar_id(self.data, self.valor, self.descricao_original, self.conta_ou_cartao, self.ocorrencia)

    def como_linha(self) -> dict[str, str]:
        d = asdict(self)
        d["data"] = self.data.isoformat()
        d["valor"] = f"{self.valor:.2f}"
        for c in ("descricao_original", "descricao"):  # o id já saiu do texto do banco: esconder aqui não duplica nada
            d[c] = mascarar(d[c])
        return {c: str(d.get(c, "") or "") for c in COLUNAS}


# Namespace fixo do EconoWise para UUID v5. Não mudar: mudaria todos os ids já gravados.
NAMESPACE_ID = uuid.uuid5(uuid.NAMESPACE_URL, "https://econowise.local/lancamentos")


def gerar_id(data: date, valor: Decimal, descricao_original: str, conta_ou_cartao: str, ocorrencia: int = 1) -> str:
    """UUID v5 (determinístico) de data + valor + descrição + conta + ocorrência.

    Mesma compra importada de novo gera o mesmo id (dedupe). Compras idênticas no mesmo dia (ex.: 3× Apple R$ 4,90)
    se diferenciam pela ocorrência. É um UUID válido, pronto para uma coluna `uuid` no Postgres/Supabase.
    """
    return str(uuid.uuid5(NAMESPACE_ID, f"{_chave(data, valor, descricao_original, conta_ou_cartao)}|{ocorrencia}"))


def _chave(data: date, valor: Decimal, descricao_original: str, conta_ou_cartao: str) -> str:
    desc = re.sub(r"\s+", " ", descricao_original).strip().lower()
    return f"{data.isoformat()}|{Decimal(valor):.2f}|{desc}|{conta_ou_cartao.strip().lower()}"


def numerar_ocorrencias(lancamentos: list[Lancamento]) -> None:
    """Numera compras idênticas dentro de um arquivo (1ª, 2ª, 3ª...) na ordem em que aparecem e refaz o id."""
    contagem: Counter[str] = Counter()
    for l in lancamentos:
        chave = _chave(l.data, l.valor, l.descricao_original, l.conta_ou_cartao)
        contagem[chave] += 1
        l.ocorrencia = contagem[chave]
        l.id = gerar_id(l.data, l.valor, l.descricao_original, l.conta_ou_cartao, l.ocorrencia)


def limpar_descricao(texto: str) -> str:
    """Descrição legível: tira espaços repetidos, códigos de parcela e ruído comum de extrato."""
    t = _PARCELA_RE.sub("", texto)
    t = re.sub(r"\s+", " ", t).strip(" -*·")
    return t


def extrair_parcela(texto: str) -> str:
    m = _PARCELA_RE.search(texto)
    return f"{int(m.group(1))}/{int(m.group(2))}" if m else ""


def sem_acentos(texto: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", texto) if not unicodedata.combining(c))


def valor_br(texto: str) -> Decimal:
    """Converte "1.234,56", "-R$ 1.234,56", "1234.56" em Decimal."""
    t = texto.strip().replace("R$", "").replace(" ", "")
    negativo = t.startswith("-") or t.startswith("(")
    t = t.strip("-()+")
    if "," in t:
        t = t.replace(".", "").replace(",", ".")
    v = Decimal(t or "0")
    return -v if negativo else v


def validar(l: Lancamento) -> None:
    if l.tipo and l.tipo not in TIPOS:
        raise ValueError(f"tipo inválido: {l.tipo!r}")
    if l.status not in STATUS:
        raise ValueError(f"status inválido: {l.status!r}")


def gravar_csv(caminho: Path, lancamentos: Iterable[Lancamento]) -> int:
    linhas = []
    for l in lancamentos:
        validar(l)
        linhas.append(l.como_linha())
    ARQ.gravar(caminho, COLUNAS, linhas)
    return len(linhas)


def ler_csv(caminho: Path) -> list[dict[str, str]]:
    linhas = ARQ.ler(caminho)
    if linhas and list(linhas[0].keys()) != COLUNAS:
        raise ValueError(f"{caminho.name}: colunas fora do layout único")
    return linhas


def nome_arquivo(mes: str, instituicao: str, origem: str) -> str:
    """AAAA-MM_<instituicao>_<extrato|fatura|ajuste>.csv (ajuste = lançamento derivado de cadastro, não de extrato)"""
    assert origem in {"extrato", "fatura", "ajuste"}
    return f"{mes}_{slug(instituicao)}_{ARQ.sufixo(origem)}.csv"


def slug(instituicao: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", sem_acentos(instituicao).lower())


def lancamentos_de(pasta: Path, origem: str, instituicao: str = "") -> list[Path]:
    """CSVs da pasta de lançamentos que vêm de extrato, fatura ou ajuste (de uma instituição, se informada)."""
    return sorted(pasta.glob(f"*_{f'{slug(instituicao)}_' if instituicao else ''}{ARQ.sufixo(origem)}.csv"))


_CAMPOS = {f.name for f in fields(Lancamento)}
