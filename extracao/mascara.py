"""Esconde o número de documento da pessoa em tudo que o EconoWise grava ou mostra, e abre um arquivo do banco já sem ele.

    uv run python mascara.py <arquivo> [--contem TEXTO]

O arquivo original não muda. Só vira "•••" o número que é mesmo um documento. CPF: 11 dígitos com os dois verificadores certos, ou
escrito 000.000.000-00. Conta, telefone, CNPJ e código de operação ficam como estão.

O CPF é escondido sempre. O documento de outro país, só quando ele é o país em perfil.csv: nove dígitos podem ser um NIF em Portugal e uma
conta qualquer no Brasil. Cada um tem dígito verificador ou formato próprio; país fora de DOCUMENTOS não tem o documento escondido.

O CPF aparece no extrato sem ninguém pedir: no nome de quem é MEI, o registro junta nome e CPF.
"""

from __future__ import annotations

import argparse
import io
import os
import re
import sys
from functools import lru_cache
from pathlib import Path
from typing import Callable

ESCONDIDO = "•••"
_CPF = re.compile(r"(?<!\d)(?<!\d\.)(\d{3})(\.?)(\d{3})\2(\d{3})-?(\d{2})(?!\.?\d)")


def cpf_valido(n: str) -> bool:
    if len(set(n)) == 1:
        return False
    return all(sum(int(n[i]) * (k + 1 - i) for i in range(k)) * 10 % 11 % 10 == int(n[k]) for k in (9, 10))


def nif_valido(n: str) -> bool:
    """Portugal, pessoa singular."""
    r = sum(int(n[i]) * (9 - i) for i in range(8)) % 11
    return int(n[8]) == (0 if r < 2 else 11 - r)


def dni_valido(n: str) -> bool:
    """Espanha: DNI (8 dígitos e letra) ou NIE (X, Y ou Z, 7 dígitos e letra)."""
    numero = n[:-1].translate(str.maketrans("XYZ", "012"))
    return "TRWAGMYFPDXBNJZSQVHLCKE"[int(numero) % 23] == n[-1]


def nir_valido(n: str) -> bool:
    """França: número de segurança social com a chave de dois dígitos."""
    corpo = int(n[:13].replace("2A", "19").replace("2B", "18"))
    return int(n[13:]) == 97 - corpo % 97


# país -> (nome, formato, conferência). Sem número colado antes ou depois, nem centavos: valor e conta não são documento
_ANTES, _DEPOIS = r"(?<![\dA-Z])(?<!\d[.,])", r"(?![\dA-Z])(?![.,]\d)"
DOCUMENTOS: dict[str, tuple[str, re.Pattern, Callable[[str], bool]]] = {
    "PT": ("NIF", re.compile(rf"(?:(?<=PT)|{_ANTES})(?:[123]\d\d|45\d)([ .]?)\d{{3}}\1\d{{3}}{_DEPOIS}"), nif_valido),
    "ES": ("DNI e NIE", re.compile(rf"{_ANTES}(?:\d{{8}}|[XYZ][ -]?\d{{7}})[ -]?[A-Z]{_DEPOIS}"), dni_valido),
    "FR": ("número de segurança social", re.compile(
        rf"{_ANTES}[12][ ]?\d\d[ ]?(?:0[1-9]|1[0-2]|[2-9]\d)[ ]?(?:\d\d|2[AB])[ ]?\d{{3}}[ ]?\d{{3}}[ ]?\d\d{_DEPOIS}"), nir_valido),
    "GB": ("National Insurance", re.compile(
        rf"{_ANTES}(?!BG|GB|NK|KN|TN|NT|ZZ)[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z] ?\d\d ?\d\d ?\d\d ?[A-D]{_DEPOIS}"), lambda n: True),
    "US": ("SSN e ITIN", re.compile(rf"{_ANTES}(?!000)\d{{3}}-(?!00)\d\d-(?!0000)\d{{4}}(?!-?\d)"), lambda n: True),
}


@lru_cache
def _pais() -> str:
    """País da pessoa. Lido aqui, e não em normalizar.py, que importa este módulo. Perfil com erro: só o CPF, e quem ler os dados avisa."""
    from idioma import Arquivos, pasta_padrao

    return Arquivos.da_pasta(Path(os.environ.get("ECONOWISE_DADOS") or pasta_padrao()).expanduser()).pais


def mascarar(texto: str, pais: str | None = None) -> str:
    def trocar(m: re.Match) -> str:
        com_pontos = m[2] and "-" in m[0]
        return ESCONDIDO if com_pontos or cpf_valido(re.sub(r"\D", "", m[0])) else m[0]

    texto = _CPF.sub(trocar, texto)
    if documento := DOCUMENTOS.get(_pais() if pais is None else pais):
        _, formato, vale = documento
        texto = formato.sub(lambda m: ESCONDIDO if vale(re.sub(r"[ .-]", "", m[0])) else m[0], texto)
    return texto


def ler(caminho: Path) -> str:
    """Texto do arquivo, com os documentos escondidos."""
    dados, ext = caminho.read_bytes(), caminho.suffix.lower()
    if ext == ".pdf":
        import pdfplumber

        with pdfplumber.open(io.BytesIO(dados), password=os.environ.get("ECONOWISE_PDF_SENHA") or "") as pdf:
            return mascarar("\n".join(p.extract_text() or "" for p in pdf.pages))
    if ext in {".xlsx", ".xls"}:
        from leitores.generico import _linhas_planilha

        return mascarar("\n".join(" | ".join("" if c is None else str(c) for c in l) for aba in _linhas_planilha(dados) for l in aba))
    if ext not in {".csv", ".ofx", ".xml", ".txt"}:
        raise ValueError(f"Não sei abrir {ext or 'arquivo sem extensão'}.")
    try:
        return mascarar(dados.decode("utf-8-sig"))
    except UnicodeDecodeError:
        return mascarar(dados.decode("cp1252", "replace"))


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("arquivo", type=Path)
    ap.add_argument("--contem", default="", help="só as linhas com este texto")
    a = ap.parse_args(argv)
    try:
        texto = ler(a.arquivo)
    except Exception as e:  # PDF com senha, arquivo corrompido, planilha num ambiente sem o leitor
        print(f"NÃO CONSEGUI ABRIR {a.arquivo.name}: {type(e).__name__} {e}. PDF com senha: defina ECONOWISE_PDF_SENHA.", file=sys.stderr)
        return 1
    print("\n".join(l for l in texto.splitlines() if a.contem.lower() in l.lower()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
