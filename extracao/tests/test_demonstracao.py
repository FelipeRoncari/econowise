"""A demonstração usa o programa inteiro: se ela sai sem erro e os cadastros conferem, as partes se entendem em cada idioma e moeda."""

import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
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
    linhas = [l for p in (br / "lancamentos").glob("*.csv") for l in p.read_text(encoding="utf-8").splitlines()[1:]]
    assert len(linhas) > 900 and sum(l.endswith("para_classificar") for l in linhas) == 4


def test_nunca_escreve_por_cima(demos):
    br = demos["br"][0]
    antes = {p: p.stat().st_mtime_ns for p in br.rglob("*")}
    assert "já existe e não está vazia" in rodar(br, "demonstracao.py", str(br), codigo=1)
    assert {p: p.stat().st_mtime_ns for p in br.rglob("*")} == antes
