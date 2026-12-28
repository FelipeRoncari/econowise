import zipfile
from pathlib import Path

from inventario import aplicar, inventariar, meses

OFX = "<OFX><DTSERVER>{}[0:GMT]</DTSERVER><STMTTRN><TRNAMT>-10.00</TRNAMT></STMTTRN></OFX>"
FATURA = "date,title,amount\n2025-01-05,Loja Exemplo,\"4,90\"\n2025-01-05,Loja Exemplo,\"4,90\"\n"


def _zip(p: Path, membros: dict[str, str]) -> None:
    with zipfile.ZipFile(p, "w") as z:
        for nome, txt in membros.items():
            z.writestr(nome, txt)


def test_meses():
    assert meses("2024-11", "2025-02") == ["2024-11", "2024-12", "2025-01", "2025-02"]


def test_organiza_dedupe_e_faltantes(tmp_path: Path):
    origem, destino = tmp_path / "Downloads", tmp_path / "brutos" / "Faturas"
    origem.mkdir()
    # mesmo extrato exportado duas vezes (só muda o DTSERVER) + cópia solta idêntica
    _zip(origem / "extrato.zip", {"NU_1_01JAN2025_31JAN2025.ofx": OFX.format("20261129221333")})
    _zip(origem / "extrato (1).zip", {"NU_1_01JAN2025_31JAN2025.ofx": OFX.format("20261129221339")})
    (origem / "NU_1_01JAN2025_31JAN2025.ofx").write_text(OFX.format("20261129220000"))
    (origem / "Nubank_2025-01-12.csv").write_text(FATURA, encoding="utf-8")
    (origem / "anotacoes.txt").write_text("nada")

    r = inventariar(origem, "2024-12", "2025-01", destino)
    assert len(r.novos) == 2
    assert len(r.duplicados) == 2
    assert [a.origem for a in r.desconhecidos] == ["anotacoes.txt"]
    assert r.faltando[("Nubank", "extrato")] == ["2024-12"]
    assert r.faltando[("Nubank", "fatura")] == ["2024-12"]

    aplicar(r)
    assert (destino / "2025/Nubank/Extrato Bancário/2025-01_nubank_extrato.ofx").exists()
    fatura = destino / "2025/Nubank/Cartão de Crédito/2025-01_nubank_fatura.csv"
    assert fatura.read_text(encoding="utf-8") == FATURA  # linhas repetidas legítimas preservadas

    # segunda rodada: tudo já existe; conteúdo diferente no mesmo mês vira conflito, sem sobrescrever
    (origem / "Nubank_2025-01-12.csv").write_text(FATURA + "2025-01-06,Outra,\"1,00\"\n", encoding="utf-8")
    r2 = inventariar(origem, "2024-12", "2025-01", destino)
    assert not r2.novos
    assert len(r2.conflitos) == 1
    assert fatura.read_text(encoding="utf-8") == FATURA
