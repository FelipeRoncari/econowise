import shutil
from decimal import Decimal
from pathlib import Path

import classificar
import folha
from normalizar import CADASTROS, COLUNAS, ler_csv

LINHA_SAL = "id1,2026-03-27,x,x,5000.00,receita,Salário e Trabalho,Salário,,Fixa,Nubank,nubank-conta,transferencia,,x,classificado"


def test_ajuste_de_folha_soma_zero(tmp_path: Path, monkeypatch):
    cad, lan = tmp_path / "cadastros", tmp_path / "lancamentos"
    cad.mkdir(), lan.mkdir()
    shutil.copy(CADASTROS / "subcategorias.csv", cad)  # taxonomia (sem dados pessoais)
    (cad / "dividas.csv").write_text(
        "id,nome,credor,categoria,subcategoria,valor_contratado,saldo_devedor,data_saldo,taxa_mensal,parcela_valor,"
        "parcelas_total,parcelas_pagas,dia_vencimento,inicio,fim,status\n"
        "c1,Consignado X,Banco X,Dívidas,Consignado,1000,500,2026-11-30,3,100.00,12,0,25,2026-03,2027-02,ativo\n"
        "c2,Consignado X,Banco X,Dívidas,Consignado,1000,500,2026-11-30,3,100.00,12,0,25,2026-03,2027-02,ativo\n",
        encoding="utf-8",
    )
    (lan / "2026-03_nubank_extrato.csv").write_text(",".join(COLUNAS) + "\n" + LINHA_SAL + "\n", encoding="utf-8")
    (lan / "2026-04_nubank_extrato.csv").write_text(",".join(COLUNAS) + "\n", encoding="utf-8")
    monkeypatch.setattr(classificar, "CADASTROS", cad)
    monkeypatch.setattr(folha, "LANCAMENTOS", lan)

    assert folha.gerar() == 4  # só março: último salário importado é de março
    ls = ler_csv(lan / "2026-03_folha_ajuste.csv")
    assert sum(Decimal(l["valor"]) for l in ls) == 0
    assert len({l["id"] for l in ls}) == 4  # dois contratos iguais não viram um
    desp = next(l for l in ls if l["tipo"] == "despesa")
    assert (desp["subcategoria"], desp["parcela"], desp["data"]) == ("Consignado", "1/12", "2026-03-27")
