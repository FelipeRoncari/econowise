from datetime import date, timedelta
from pathlib import Path

import pytest

import mercado
from idioma import Arquivos
from normalizar import COLUNAS

ATIVOS = "id,nome,classe,tipo,ticker,instituicao,indexador,taxa_contrato,vencimento,finalidade,liquidez,data_inicio,ativo\n"
MOVS = ",".join(mercado.COLUNAS_MOV) + "\n"
DIAS = [date(2026, 3, 2) + timedelta(days=i) for i in range(30) if (date(2026, 3, 2) + timedelta(days=i)).weekday() < 5]


@pytest.fixture
def pastas(tmp_path: Path, monkeypatch):
    cad, lan, mer = tmp_path / "cadastros", tmp_path / "lancamentos", tmp_path / "mercado"
    for p in (cad, lan, mer):
        p.mkdir()
    monkeypatch.setattr(mercado, "CADASTROS", cad)
    monkeypatch.setattr(mercado, "LANCAMENTOS", lan)
    monkeypatch.setattr(mercado, "MERCADO", mer)
    mercado._gravar(mer / "cdi.csv", ["data", "valor"], [{"data": d.isoformat(), "valor": "0.05"} for d in DIAS])
    return cad, lan, mer


def _mov(i: int, d: date, op: str, valor: str, ativo: str = "a1") -> str:
    return f"m{i},{d.isoformat()},{ativo},{op},,,{valor},0,,\n"


def test_aporte_no_meio_nao_muda_a_rentabilidade(pastas):
    cad, _, _ = pastas
    (cad / "ativos.csv").write_text(ATIVOS + "a1,CDB,Renda Fixa,CDB pós-fixado,,X,CDI,100% CDI,,Reserva,Diária,,sim\n", encoding="utf-8")
    (cad / "movimentos_carteira.csv").write_text(
        MOVS + _mov(1, DIAS[0], "aplicacao", "1000") + _mov(2, DIAS[10], "aplicacao", "5000"), encoding="utf-8"
    )
    diaria, resumo = mercado.calcular()
    r = resumo[0]
    assert float(r["rentabilidade"]) == pytest.approx(1.0005 ** len(DIAS) - 1, abs=1e-6)
    assert float(r["pct_referencia"]) == pytest.approx(1.0, abs=1e-4)
    assert float(r["saldo"]) == pytest.approx(1000 * 1.0005 ** len(DIAS) + 5000 * 1.0005 ** (len(DIAS) - 10), abs=0.01)
    carteira = [l for l in diaria if l["ativo_id"] == "carteira"]
    assert carteira[-1]["saldo"] == r["saldo"]


def test_total_da_carteira_no_dia_que_so_um_ativo_tem(pastas):
    cad, _, _ = pastas
    ativo = ",CDB,Renda Fixa,CDB pós-fixado,,X,CDI,100% CDI,,Reserva,Diária,,sim\n"
    (cad / "ativos.csv").write_text(ATIVOS + "a1" + ativo + "a2" + ativo, encoding="utf-8")
    (cad / "movimentos_carteira.csv").write_text(
        MOVS + _mov(1, DIAS[0], "aplicacao", "1000") + _mov(2, date(2026, 3, 7), "aplicacao", "500", "a2"), encoding="utf-8"
    )
    diaria, _ = mercado.calcular()
    saldo = {(l["ativo_id"], l["data"]): float(l["saldo"]) for l in diaria}
    assert ("a1", "2026-03-07") not in saldo  # sábado: só o a2 tem linha
    assert saldo["carteira", "2026-03-07"] == pytest.approx(saldo["a1", "2026-03-06"] + 500, abs=0.01)
    assert saldo["carteira", "2026-03-09"] == pytest.approx(saldo["a1", "2026-03-09"] + saldo["a2", "2026-03-09"], abs=0.02)


def _contrato(indexador, taxa):
    return dict(id="a1", indexador=indexador, taxa_contrato=taxa)


def test_ipca_mais_taxa_rende_a_inflacao_do_mes_e_a_parte_fixa():
    uteis = [date(2026, 1, 1) + timedelta(days=i) for i in range(120) if (date(2026, 1, 1) + timedelta(days=i)).weekday() < 5]
    series = {"cdi": {d: 0.05 for d in uteis}, "selic": {}, "ipca": {date(2026, 1, 1): 0.40, date(2026, 2, 1): 0.60}}
    so_inflacao = mercado.taxa_diaria(_contrato("IPCA", "IPCA + 0%"), series)
    fevereiro = [d for d in uteis if d.month == 2]
    assert mercado._acumulada([so_inflacao(d) for d in fevereiro]) == pytest.approx(0.006)
    assert mercado._acumulada([so_inflacao(d) for d in uteis if d.month == 3]) == pytest.approx(0.006)  # março não saiu: repete fevereiro
    com_taxa = mercado.taxa_diaria(_contrato("IPCA", "IPCA + 6,5%"), series)
    esperado = 1.006 * 1.065 ** (len(fevereiro) / 252) - 1
    assert mercado._acumulada([com_taxa(d) for d in fevereiro]) == pytest.approx(esperado)
    assert com_taxa(date(2026, 2, 7)) == 0  # sábado


@pytest.mark.parametrize("indexador, taxa, esperado", [
    ("CDI", "110% do CDI", 0.00055), ("CDI", "", 0.0005), ("Selic", "100% Selic", 0.0004), ("CDI", "CDI + 2%", 1.0005 * 1.02 ** (1 / 252) - 1),
    ("CDI", "100% CDI + 2%", 1.0005 * 1.02 ** (1 / 252) - 1), ("Prefixado", "12,5% a.a.", 1.125 ** (1 / 252) - 1)])
def test_taxa_do_contrato_em_real(indexador, taxa, esperado):
    dia = date(2026, 3, 2)
    series = {"cdi": {dia: 0.05}, "selic": {dia: 0.04}, "ipca": {}}
    assert mercado.taxa_diaria(_contrato(indexador, taxa), series)(dia) == pytest.approx(esperado)


@pytest.mark.parametrize("indexador, taxa, erro", [("IPCA", "IPCA + 6%", "ainda não foi baixado"), ("IPCA", "", "não sei calcular"), ("Prefixado", "", "não sei calcular"),
                                                   ("Ações", "100%", "não sei calcular"), ("CDI", "o que o banco pagar", "não sei calcular"), ("CDI", "110", "não sei calcular"),
                                                   ("CDI", "IPCA + 6%", "não sei calcular"), ("Prefixado", "1% a.m.", "não sei calcular"),
                                                   ("CDI", "100% CDI por 90 dias, depois 110%", "não sei calcular"), ("CDI", "100% 110%", "não sei calcular")])
def test_taxa_em_real_que_nao_da_para_calcular_para(indexador, taxa, erro):
    with pytest.raises(ValueError, match=erro):
        mercado.taxa_diaria(_contrato(indexador, taxa), {"cdi": {}, "selic": {}, "ipca": {}})


def test_encerrado_calibra_pelo_resgate_real(pastas):
    cad, _, _ = pastas
    n = 9  # rende do dia 0 ao 8; o resgate do dia 9 leva tudo
    resgate = 1000 * (1 + 0.8 * 0.0005) ** n  # resgate real (líquido) = 80% do CDI
    (cad / "ativos.csv").write_text(ATIVOS + "a1,Caixinha,Renda Fixa,RDB,,Nubank,CDI,100% CDI,,Reserva,Diária,,nao\n", encoding="utf-8")
    (cad / "movimentos_carteira.csv").write_text(
        MOVS + _mov(1, DIAS[0], "aplicacao", "1000") + _mov(2, DIAS[n], "resgate", f"{resgate:.6f}"), encoding="utf-8"
    )
    _, resumo = mercado.calcular()
    r = resumo[0]
    assert r["saldo"] == "0.00"
    assert float(r["pct_referencia"]) == pytest.approx(0.8, abs=1e-3)  # razão das acumuladas, não das taxas
    assert float(r["rendimento"]) == pytest.approx(resgate - 1000, abs=0.01)
    assert float(r["imposto_estimado"]) > 0  # bruto (100% do CDI) > líquido


def _lanc(id_: str, d: str, desc: str, valor: str) -> str:
    return f"{id_},{d},{desc},{desc},{valor},movimentacao,x,x,,,Nubank,nubank-conta,transferencia,,x,classificado\n"


def test_sincroniza_rdb_do_extrato(pastas):
    cad, lan, _ = pastas
    (cad / "ativos.csv").write_text(ATIVOS + "cx,Caixinhas,Renda Fixa,RDB,,Nubank,CDI,100% CDI,,Reserva,Diária,,nao\n", encoding="utf-8")
    (cad / "movimentos_carteira.csv").write_text(MOVS, encoding="utf-8")
    cab = ",".join(COLUNAS) + "\n"
    (lan / "2026-03_nubank_extrato.csv").write_text(
        cab + _lanc("l1", "2026-03-02", "Aplicação RDB", "-100.00") + _lanc("l2", "2026-03-20", "Resgate RDB", "101.00"),
        encoding="utf-8",
    )
    assert mercado.sincronizar_movimentos() == (2, [])
    assert mercado.sincronizar_movimentos() == (0, [])  # reimportar não duplica

    # aplicação depois do encerramento: não adivinha a caixinha, pergunta
    (lan / "2026-04_nubank_extrato.csv").write_text(cab + _lanc("l3", "2026-04-01", "Aplicação RDB", "-50.00"), encoding="utf-8")
    novos, avisos = mercado.sincronizar_movimentos()
    assert novos == 0 and len(avisos) == 1 and "qual caixinha" in avisos[0]


def test_aplicacao_cadastrada_antes_do_extrato_nao_conta_duas_vezes(pastas):
    cad, lan, _ = pastas
    (cad / "ativos.csv").write_text(ATIVOS + "cx,Caixinhas,Renda Fixa,RDB,,Nubank,CDI,100% CDI,,Reserva,Diária,,sim\n", encoding="utf-8")
    (cad / "movimentos_carteira.csv").write_text(MOVS + _mov(1, date(2026, 3, 3), "aplicacao", "100.00", "cx"), encoding="utf-8")
    (lan / "2026-03_nubank_extrato.csv").write_text(
        ",".join(COLUNAS) + "\n" + _lanc("l1", "2026-03-02", "Aplicação RDB", "-100.00") + _lanc("l2", "2026-03-04", "Aplicação RDB", "-100.00"), encoding="utf-8"
    )
    assert mercado.sincronizar_movimentos() == (1, [])  # a primeira é a que a pessoa cadastrou; a segunda é nova
    movs = mercado._ler(cad / "movimentos_carteira.csv")
    assert [(m["id"] == "m1", m["data"], m["lancamento_id"]) for m in movs] == [(True, "2026-03-02", "l1"), (False, "2026-03-04", "l2")]
    assert mercado.sincronizar_movimentos() == (0, [])


class _Resp:
    def __init__(self, dados, status=200):
        self.dados, self.status_code = dados, status

    def json(self):
        return self.dados

    def raise_for_status(self):
        pass


class _Sessao:
    def __init__(self):
        self.chamadas = []

    def get(self, url, params, timeout):
        self.chamadas.append((params["dataInicial"], params["dataFinal"]))
        if params["dataInicial"] == "01/03/2026":
            return _Resp([{"data": "02/03/2026", "valor": "0.05"}, {"data": "03/03/2026", "valor": "0.05"}])
        return _Resp({"erro": "Value(s) not found"}, 404)


def test_cache_sgs_baixa_so_o_que_falta(pastas):
    _, _, mer = pastas
    (mer / "cdi.csv").unlink()
    sessao = _Sessao()
    assert mercado.baixar_sgs("cdi", date(2026, 3, 1), date(2026, 3, 3), sessao) == 2
    assert mercado.baixar_sgs("cdi", date(2026, 3, 1), date(2026, 3, 3), sessao) == 0  # já está no cache
    assert mercado.baixar_sgs("cdi", date(2026, 3, 1), date(2026, 3, 5), sessao) == 0  # 04 e 05 ainda não publicados
    assert sessao.chamadas == [("01/03/2026", "03/03/2026"), ("04/03/2026", "05/03/2026")]
    assert mercado.ler_serie("cdi") == {date(2026, 3, 2): "0.05", date(2026, 3, 3): "0.05"}


# --- fora do real ------------------------------------------------------------------------------------------------------


class _Falsa:
    """Devolve uma resposta por trecho do endereço e guarda o que foi pedido."""

    def __init__(self, **respostas):
        self.respostas, self.pedidos = respostas, []

    def get(self, url, params=None, timeout=0, headers=None):
        self.pedidos.append((url, params, headers))
        r = next(v for k, v in self.respostas.items() if k in url)
        resp = _Resp(r)
        resp.text = r if isinstance(r, str) else ""
        return resp


@pytest.fixture
def fora(pastas, monkeypatch):
    """Muda a moeda e o país da pessoa."""
    def mudar(moeda: str, pais: str, idioma: str = "pt-BR"):
        monkeypatch.setattr(mercado, "ARQ", Arquivos(idioma, idioma, moeda, pais=pais))
        return pastas
    return mudar


def _gravar_ativo(cad, indexador, taxa, *movs, ativo="sim"):
    (cad / "ativos.csv").write_text(ATIVOS + f"a1,Conta,Renda Fixa,Conta de poupança,,X,{indexador},{taxa},,,Diária,,{ativo}\n", encoding="utf-8")
    (cad / "movimentos_carteira.csv").write_text(MOVS + "".join(movs), encoding="utf-8")


def test_le_cada_fonte_de_taxa():
    de, ate = date(2026, 12, 23), date(2026, 12, 24)
    s = _Falsa(ecb="KEY,FREQ,TIME_PERIOD,OBS_VALUE\r\nEST.B.X,B,2026-12-23,1.93\r\nEST.B.X,B,2026-12-24,1.94\r\n",
               newyorkfed={"refRates": [{"effectiveDate": "2026-12-23", "type": "SOFR", "percentRate": 3.61}]},
               bankofengland="DATE,IUDSOIA\r\n23 Dec 2026,3.7241\r\n")
    assert mercado._estr(s, de, ate) == {date(2026, 12, 23): "1.93", date(2026, 12, 24): "1.94"}
    assert mercado._sofr(s, de, ate) == {date(2026, 12, 23): "3.61"}
    assert mercado._sonia(s, de, ate) == {date(2026, 12, 23): "3.7241"}
    assert s.pedidos[2][1]["Datefrom"] == "23/Dec/2026"  # mês em inglês, seja qual for o idioma do computador
    assert all(h == mercado.CABECALHO for _, _, h in s.pedidos)
    assert mercado._estr(_Falsa(ecb=""), de, ate) == {}  # nada publicado no intervalo
    with pytest.raises(ValueError):
        mercado._sonia(_Falsa(bankofengland="<html>erro</html>"), de, ate)


def test_le_cada_fonte_de_inflacao():
    ihpc = {"id": ["freq", "unit", "coicop18", "geo", "time"], "size": [1, 1, 1, 1, 3], "value": {"0": 120.1, "2": 121.0},
            "dimension": {"time": {"category": {"index": {"2026-09": 0, "2026-10": 1, "2026-11": 2}}}}}
    s = _Falsa(eurostat=ihpc, bls={"status": "REQUEST_SUCCEEDED", "message": [], "Results": {"series": [{"data": [
        {"year": "2026", "period": "M11", "value": "330.1"}, {"year": "2026", "period": "M10", "value": "-"}, {"year": "2025", "period": "M13", "value": "320"}]}]}},
        ons={"months": [{"year": "2026", "month": "November", "value": "140.2"}]})
    assert mercado._ihpc(s, "GR", date(2026, 9, 1)) == {date(2026, 9, 1): "120.1", date(2026, 11, 1): "121.0"}
    assert s.pedidos[0][1]["geo"] == "EL"  # o código da Grécia no Eurostat
    assert mercado._cpi_eua(s, "US", date(2026, 1, 1)) == {date(2026, 11, 1): "330.1"}
    assert mercado._cpi_reino_unido(s, "GB", date(2026, 1, 1)) == {date(2026, 11, 1): "140.2"}
    with pytest.raises(ValueError):
        mercado._ihpc(_Falsa(eurostat=ihpc | {"size": [1, 2, 1, 1, 3]}), "PT", date(2026, 9, 1))
    with pytest.raises(ValueError, match="limite"):
        mercado._cpi_eua(_Falsa(bls={"status": "REQUEST_NOT_PROCESSED", "message": ["limite do dia"]}), "US", date(2026, 1, 1))
    assert mercado.fonte_da_inflacao("PT")[0] == "IHPC" and mercado.fonte_da_inflacao("US")[0] == "CPI" and mercado.fonte_da_inflacao("MX") is None


def test_inflacao_guarda_o_indice_e_nao_baixa_de_novo(fora, monkeypatch):
    fora("GBP", "GB")
    chamadas = []
    monkeypatch.setattr(mercado, "_cpi_reino_unido", lambda *a: chamadas.append(1) or {date(2025, 12, 1): "139", date(2026, 1, 1): "140", date(2026, 2, 1): "141"})
    assert mercado.baixar_inflacao(date(2026, 1, 1), date(2026, 3, 10), None) == "CPI"
    assert mercado.ler_serie("inflacao") == {date(2026, 1, 1): "140", date(2026, 2, 1): "141"}
    mercado.baixar_inflacao(date(2026, 1, 1), date(2026, 3, 20), None)
    assert len(chamadas) == 1


def test_referencia_cobre_todo_dia_e_repete_a_ultima(fora):
    _, _, mer = fora("EUR", "PT")
    mercado._gravar(mer / "estr.csv", ["data", "valor"], [{"data": "2026-01-02", "valor": "1.80"}, {"data": "2026-01-05", "valor": "3.60"}])
    assert mercado.montar_referencia(date(2026, 1, 1), date(2026, 1, 7)) == "€STR"
    s = mercado.serie_float("referencia")
    assert min(s) == date(2026, 1, 2) and max(s) == date(2026, 1, 7) and len(s) == 6
    assert s[date(2026, 1, 4)] == pytest.approx(0.005) and s[date(2026, 1, 7)] == pytest.approx(0.01)  # 1,80 e 3,60 / 360


def test_taxa_informada_pela_pessoa(fora):
    fora("MXN", "MX")
    assert mercado.taxa_informada() is None and mercado.montar_referencia(date(2026, 1, 1), date(2026, 1, 3)) == ""
    mercado.informar_taxa("TIIE", 8, date(2026, 1, 1))
    mercado.informar_taxa("TIIE", 7, date(2026, 7, 1))
    mercado.informar_taxa("TIIE", 7.25, date(2026, 7, 1))  # a mesma data corrige
    assert [(l["taxa_anual"], l["desde"]) for l in mercado.taxa_informada()] == [("8", "2026-01-01"), ("7.25", "2026-07-01")]
    assert mercado.montar_referencia(date(2026, 1, 1), date(2026, 12, 31)) == "TIIE"
    s = mercado.serie_float("referencia")
    ano = 1.0
    for v in s.values():
        ano *= 1 + v / 100
    assert len(s) == 365 and ano - 1 == pytest.approx(1.08 ** (181 / 365) * 1.0725 ** (184 / 365) - 1, abs=1e-6)


def test_taxa_de_uma_moeda_nao_vale_para_outra(fora):
    fora("MXN", "MX")
    mercado.informar_taxa("TIIE", 8, date(2026, 1, 1))
    fora("CAD", "MX")
    assert mercado.taxa_informada() is None
    mercado.pular_taxa()
    assert mercado.taxa_informada() == [] and mercado.montar_referencia(date(2026, 1, 1), date(2026, 1, 3)) == ""
    fora("MXN", "MX")
    assert [l["nome"] for l in mercado.taxa_informada()] == ["TIIE"]


@pytest.mark.parametrize("moeda, nome, anual, erro", [("BRL", "X", 5, "CDI"), ("EUR", "X", 5, "€STR"), ("MXN", " ", 5, "nome"), ("MXN", "X", 900, "entre")])
def test_taxa_informada_recusa(fora, moeda, nome, anual, erro):
    fora(moeda, "BR")
    with pytest.raises(SystemExit, match=erro):
        mercado.informar_taxa(nome, anual, date(2026, 1, 1))


def test_poupanca_que_muda_de_taxa_rende_todo_dia(fora):
    cad, _, _ = fora("EUR", "FR")
    _gravar_ativo(cad, "Taxa variável", "3% 2025-01-01; 2.4% 2026-01-01", _mov(1, date(2025, 1, 1), "aplicacao", "1000"))
    _, resumo = mercado.calcular(date(2026, 12, 31))
    r = resumo[0]
    assert float(r["saldo"]) == pytest.approx(1000 * 1.03 * 1.024, abs=0.01)
    assert r["referencia_mesmos_dias"] == r["pct_referencia"] == ""  # sem taxa de referência, sem comparação


@pytest.mark.parametrize("contrato, esperado", [("100%", 0.0005), ("50%", 0.00025), ("+0.73%", 0.00052), ("-0.73%", 0.00048)])
def test_rende_pela_taxa_de_referencia(contrato, esperado):
    taxa = mercado.taxa_diaria_fora(dict(id="a", indexador="Taxa de referência", taxa_contrato=contrato), {date(2026, 1, 1): 0.05})
    assert taxa(date(2026, 1, 1)) == pytest.approx(esperado)


@pytest.mark.parametrize("indexador, contrato, referencia, erro", [
    ("Prefixado", "três por cento", {}, "não entendi"), ("Prefixado", "", {}, "não entendi"), ("Taxa variável", "3%; 2%", {}, "desde quando"),
    ("Taxa de referência", "100%", {}, "está sem ela"), ("Ações", "3%", {}, "não suportado"), ("CDI", "100%", {}, "não suportado")])
def test_taxa_que_nao_da_para_calcular_para(indexador, contrato, referencia, erro):
    with pytest.raises(ValueError, match=erro):
        mercado.taxa_diaria_fora(dict(id="a", indexador=indexador, taxa_contrato=contrato), referencia)


def test_encerrado_fora_do_real_fala_em_impostos(fora):
    cad, _, _ = fora("EUR", "PT", "fr")
    a = mercado.ARQ
    a.gravar(cad / a.arquivo("ativos.csv"), ATIVOS.strip().split(","), [dict(id="a1", nome="Dépôt", tipo="Depósito a prazo", indexador="Prefixado", taxa_contrato="3%", ativo="nao")])
    movs = [dict(id="1", data="2026-01-01", ativo_id="a1", operacao="aplicacao", valor="1000", taxas="0"),
            dict(id="2", data="2026-07-01", ativo_id="a1", operacao="resgate", valor="1010", taxas="0")]
    a.gravar(cad / a.arquivo("movimentos_carteira.csv"), mercado.COLUNAS_MOV, movs)
    _, resumo = mercado.calcular(date(2026, 12, 31))
    assert resumo[0]["base"] == "resgates reais (líquido de impostos)" and float(resumo[0]["imposto_estimado"]) == pytest.approx(4.7, abs=0.2)
    assert resumo[0]["saldo"] == "0.00" and resumo[0]["fim"] == "2026-07-01"


def test_fonte_fora_do_ar_nao_para_o_resto(fora, monkeypatch, capsys):
    cad, _, mer = fora("EUR", "PT")
    _gravar_ativo(cad, "Prefixado", "3%", _mov(1, date(2026, 1, 1), "aplicacao", "1000"))

    def cair(*a, **k):
        raise mercado.requests.ConnectionError("fora do ar")

    monkeypatch.setattr(mercado.requests.Session, "get", cair)
    assert mercado.atualizar(date(2026, 1, 31)) == 0
    saida = capsys.readouterr().out
    assert "NÃO BAIXOU €STR" in saida and "NÃO BAIXOU inflação" in saida and "aplicado 1,000.00 EUR" in saida
    assert (mer / "rentabilidade_diaria.csv").exists()


def test_moeda_sem_fonte_pede_a_taxa(fora, monkeypatch, capsys):
    cad, _, _ = fora("MXN", "MX")
    _gravar_ativo(cad, "Prefixado", "3%", _mov(1, date(2026, 1, 1), "aplicacao", "1000"))
    assert mercado.atualizar(date(2026, 1, 31)) == 0  # nenhuma fonte: nem usa a internet
    assert "SEM TAXA DE REFERÊNCIA para MXN" in capsys.readouterr().out
    assert mercado.main(["taxa", "--pular"]) == 0
    mercado.atualizar(date(2026, 1, 31))
    assert "SEM TAXA" not in capsys.readouterr().out
