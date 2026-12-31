"""A demonstração usa o programa inteiro: se ela sai sem erro e os cadastros conferem, as partes se entendem em cada idioma e moeda."""

import csv
import subprocess
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from pathlib import Path

import pytest
from test_idioma import EXTRACAO, rodar

CASOS = {
    "br": (), "gb": ("--idioma", "en", "--arquivos", "en", "--moeda", "GBP", "--pais", "GB"), "es": ("--idioma", "es", "--moeda", "EUR", "--pais", "ES"),
    "fr": ("--idioma", "fr", "--arquivos", "fr", "--moeda", "EUR", "--pais", "FR"), "pt": ("--idioma", "pt-PT", "--arquivos", "pt-PT", "--moeda", "EUR", "--pais", "PT"),
    "sem_lista": ("--idioma", "en", "--moeda", "CHF", "--pais", "CH")}


@pytest.fixture(scope="module")
def demos(tmp_path_factory) -> dict[str, tuple[Path, str]]:
    base = tmp_path_factory.mktemp("demo")

    def criar(nome: str) -> tuple[Path, str]:
        r = subprocess.run([sys.executable, "demonstracao.py", str(base / nome), "--hoje", "2026-12-16", *CASOS[nome]], cwd=EXTRACAO, capture_output=True, text=True, encoding="utf-8")
        assert r.returncode == 0, r.stdout + r.stderr
        return base / nome, rodar(base / nome, "cadastrar.py", "conferir")

    with ThreadPoolExecutor(3) as e:
        return dict(zip(CASOS, e.map(criar, CASOS)))


@pytest.mark.parametrize("caso", CASOS)
def test_cadastros_da_demonstracao_conferem(caso, demos):
    assert ": 0 erros e 0 avisos" in demos[caso][1], demos[caso][1]


def test_tem_um_pouco_de_tudo(demos):
    br = demos["br"][0]
    assert (br / "lancamentos" / "2026-12_manual_ajuste.csv").exists()
    assert list(demos["gb"][0].rglob("2026-12_manual_adjustment.csv"))
    linhas = [l for p in (br / "lancamentos").glob("*.csv") for l in csv.DictReader(p.open(encoding="utf-8"))]
    duvidas = [l for l in linhas if l["status"] == "para_classificar"]
    assert len(linhas) > 900 and len(duvidas) == 4
    assert all(l["tipo"] == l["categoria"] == l["segmento"] == "" for l in duvidas)  # como sai do importador


def test_cada_fatura_e_paga_pelo_total_dela(demos):
    ler = lambda tipo: [list(csv.DictReader(p.open(encoding="utf-8"))) for p in sorted((demos["br"][0] / "lancamentos").glob(f"*_{tipo}.csv"))]  # noqa: E731
    faturas = Counter(-sum(Decimal(l["valor"]) for l in f if l["subcategoria"] != "Pagamento da fatura") for f in ler("fatura"))
    pagas = Counter(-Decimal(l["valor"]) for e in ler("extrato") for l in e if l["subcategoria"] == "Pagamento da fatura")
    assert not pagas - faturas and sum((faturas - pagas).values()) == 2  # em 16/12 faltam vencer a de dezembro de um cartão e a de janeiro do outro


def test_nunca_escreve_por_cima(demos):
    br = demos["br"][0]
    antes = {p: p.stat().st_mtime_ns for p in br.rglob("*")}
    assert "já existe e não está vazia" in rodar(br, "demonstracao.py", str(br), codigo=1)
    assert {p: p.stat().st_mtime_ns for p in br.rglob("*")} == antes
