"""Dados de mercado com cache em CSV (pasta mercado) e rentabilidade da carteira.

    uv run python -m mercado atualizar      # baixa só o que falta e recalcula a carteira
    uv run python -m mercado taxa --nome "TIIE" --anual 7.25 --desde 2026-01-01      # moeda sem fonte: taxa informada pela pessoa
    uv run python -m mercado taxa --pular                                            # moeda sem fonte: ficar sem comparação

Em real, cache de cada série do SGS/BCB (cada dado é baixado uma vez só):
- cdi.csv, selic.csv: séries 12 e 11, taxa diária em % (só dias úteis).
- ipca.csv: série 433, variação mensal em % (data = 1º dia do mês).

Em outra moeda:
- estr.csv, sofr.csv ou sonia.csv: a taxa oficial da moeda, em % ao ano, como publicada (REFERENCIAS).
- referencia.csv: essa taxa em % ao dia, um valor por dia corrido até hoje, com o nome dela. É o que o dashboard compara com a carteira.
  Fim de semana, feriado e os dias ainda não publicados repetem a última taxa. Refeito a cada atualização.
- inflacao.csv: número-índice de preços do país, não a variação (data = 1º dia do mês).

Carteira: ativos.csv + movimentos_carteira.csv. Aplicações e resgates de RDB do extrato Nubank viram movimentos sozinhos
(sincronizar_movimentos).

Rentabilidade nominal: o retorno de cada dia é calculado sobre o saldo já com o aporte ou o resgate do dia; a acumulada é o produto dos
retornos diários, comparada à taxa de referência dos mesmos dias.
- Ativo aberto: saldo pelo contrato (ex.: 100% do CDI, 3% ao ano), bruto de imposto.
- Ativo encerrado (ativo = nao): o percentual do contrato é ajustado para que o saldo termine em zero com os resgates reais, que já vêm
  líquidos de imposto. A diferença para o bruto é o imposto estimado.
Saídas em mercado: rentabilidade_diaria.csv (por ativo e "carteira") e rentabilidade_resumo.csv.
"""

from __future__ import annotations

import argparse
import csv
import io
import re
import sys
import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal
from math import prod
from pathlib import Path
from typing import Callable

import requests

from normalizar import ARQ, CADASTROS, LANCAMENTOS, MERCADO, ler_csv, sem_acentos

SGS = {"cdi": 12, "selic": 11, "ipca": 433}
SGS_URL = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.{codigo}/dados"
INICIO_PADRAO = date(2024, 1, 1)
CABECALHO = {"User-Agent": "Mozilla/5.0 (compatible)"}  # o Banco da Inglaterra recusa o identificador padrão do Python
JANELA = timedelta(days=365 * 9)  # o SGS limita a consulta de série diária a 10 anos

NAMESPACE_MOV = uuid.uuid5(uuid.NAMESPACE_URL, "https://econowise.local/movimentos_carteira")
COLUNAS_MOV = ["id", "data", "ativo_id", "operacao", "quantidade", "preco_unitario", "valor", "taxas", "lancamento_id", "observacao"]
COLUNAS_DIARIA = ["data", "ativo_id", "aporte", "resgate", "saldo", "rendimento", "retorno_dia", "referencia_dia"]
COLUNAS_RESUMO = [
    "ativo_id", "nome", "inicio", "fim", "aberto", "aplicado", "resgatado", "saldo", "rendimento",
    "rentabilidade", "referencia_mesmos_dias", "pct_referencia", "rendimento_bruto", "rentabilidade_bruta", "imposto_estimado", "base",
]  # fmt: skip

ENTRADAS = {"aplicacao", "aporte", "compra"}
SAIDAS = {"resgate", "venda"}
OPERACOES_RDB = {"aplicacao rdb": "aplicacao", "resgate rdb": "resgate"}  # descrição do extrato Nubank


# ---------- CSV ----------


def _ler(caminho: Path) -> list[dict[str, str]]:
    """`caminho` com o nome em português; o arquivo pode estar em outro idioma."""
    return ARQ.ler(caminho.with_name(ARQ.arquivo(caminho.name)))


def _gravar(caminho: Path, colunas: list[str], linhas: list[dict]) -> None:
    ARQ.gravar(caminho.with_name(ARQ.arquivo(caminho.name)), colunas, linhas)


def _sim(texto: str) -> bool:
    return sem_acentos(texto).strip().lower() in {"sim", "s", "true", "1"}


# ---------- SGS (CDI, Selic, IPCA) ----------


def ler_serie(nome: str) -> dict[date, str]:
    return {date.fromisoformat(l["data"]): l["valor"] for l in _ler(MERCADO / f"{nome}.csv")}


def serie_float(nome: str) -> dict[date, float]:
    return {d: float(v) for d, v in ler_serie(nome).items()}


def _consultar(sessao, codigo: int, de: date, ate: date) -> dict[date, str]:
    resp = sessao.get(
        SGS_URL.format(codigo=codigo),
        params={"formato": "json", "dataInicial": de.strftime("%d/%m/%Y"), "dataFinal": ate.strftime("%d/%m/%Y")},
        timeout=60,
    )
    if resp.status_code == 404:  # "Value(s) not found": nada publicado no intervalo
        return {}
    resp.raise_for_status()
    return {datetime.strptime(p["data"], "%d/%m/%Y").date(): p["valor"] for p in resp.json()}


def baixar_sgs(nome: str, inicio: date, hoje: date, sessao=None) -> int:
    sessao = sessao or requests.Session()
    return completar(nome, inicio, hoje, lambda de, ate: _consultar(sessao, SGS[nome], de, ate))


def completar(nome: str, inicio: date, hoje: date, consultar: Callable[[date, date], dict[date, str]]) -> int:
    """Completa o cache da série: antes do 1º dia guardado (se o início pedido for anterior) e depois do último."""
    serie = ler_serie(nome)
    if not serie:
        faixas = [(inicio, hoje)]
    else:
        faixas = []
        if inicio < min(serie) - timedelta(days=7):  # folga: o início pode cair em feriado ou fim de semana
            faixas.append((inicio, min(serie) - timedelta(days=1)))
        if max(serie) < hoje:
            faixas.append((max(serie) + timedelta(days=1), hoje))
    novos: dict[date, str] = {}
    for de, ate in faixas:
        while de <= ate:
            fim = min(ate, de + JANELA)
            novos.update({d: v for d, v in consultar(de, fim).items() if d not in serie})
            de = fim + timedelta(days=1)
    if novos:
        serie.update(novos)
        _gravar(MERCADO / f"{nome}.csv", ["data", "valor"], [{"data": d.isoformat(), "valor": serie[d]} for d in sorted(serie)])
    return len(novos)


# ---------- taxa de referência fora do real ----------


def _pedir(sessao, url: str, **params: str):
    resp = sessao.get(url, params=params, timeout=60, headers=CABECALHO)
    resp.raise_for_status()
    return resp


def _estr(sessao, de: date, ate: date) -> dict[date, str]:
    """Banco Central Europeu. Sem dado no intervalo, a resposta vem vazia."""
    texto = _pedir(sessao, "https://data-api.ecb.europa.eu/service/data/EST/B.EU000A2X2A25.WT", startPeriod=de.isoformat(),
                   endPeriod=ate.isoformat(), format="csvdata", detail="dataonly").text
    return {date.fromisoformat(l["TIME_PERIOD"]): l["OBS_VALUE"] for l in csv.DictReader(io.StringIO(texto))}


def _sofr(sessao, de: date, ate: date) -> dict[date, str]:
    """Federal Reserve de Nova York."""
    dados = _pedir(sessao, "https://markets.newyorkfed.org/api/rates/secured/sofr/search.json", startDate=de.isoformat(), endDate=ate.isoformat(), type="rate").json()
    return {date.fromisoformat(l["effectiveDate"]): str(l["percentRate"]) for l in dados["refRates"]}


def _sonia(sessao, de: date, ate: date) -> dict[date, str]:
    """Banco da Inglaterra. O mês vem em inglês ("24 Dec 2026"); strptime dependeria do idioma do computador."""
    dia = lambda d: f"{d.day:02d}/{MESES[d.month - 1]}/{d.year}"  # noqa: E731
    texto = _pedir(sessao, "https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp", **{
        "csv.x": "yes", "Datefrom": dia(de), "Dateto": dia(ate), "SeriesCodes": "IUDSOIA", "CSVF": "TN", "UsingCodes": "Y", "VPD": "Y", "VFD": "N"}).text
    if not texto.startswith("DATE,"):
        raise ValueError("resposta fora do formato")
    out = {}
    for l in csv.DictReader(io.StringIO(texto)):
        d, m, a = l["DATE"].split()
        out[date(int(a), MESES.index(m) + 1, int(d))] = l["IUDSOIA"]
    return out


MESES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


@dataclass(frozen=True)
class Taxa:
    nome: str  # como aparece na tela
    arquivo: str
    dias_no_ano: int  # convenção da própria taxa
    consultar: Callable[..., dict[date, str]]


REFERENCIAS = {"EUR": Taxa("€STR", "estr", 360, _estr), "USD": Taxa("SOFR", "sofr", 360, _sofr), "GBP": Taxa("SONIA", "sonia", 365, _sonia)}
COLUNAS_TAXA = ["moeda", "nome", "taxa_anual", "desde"]


def _taxas(da_moeda: bool) -> list[dict[str, str]]:
    """Linhas de taxa_referencia.csv da moeda atual, ou só as das outras (a pessoa pode ter trocado de moeda)."""
    if not (CADASTROS / ARQ.arquivo("taxa_referencia.csv")).exists():
        return []
    return [l for l in _ler(CADASTROS / "taxa_referencia.csv") if (l["moeda"] == ARQ.moeda) == da_moeda]


def taxa_informada() -> list[dict[str, str]] | None:
    """Taxas ditas pela pessoa, da mais antiga à mais nova. None: ainda não foi perguntado; lista vazia: preferiu ficar sem."""
    linhas = _taxas(True)
    return sorted((l for l in linhas if l["nome"]), key=lambda l: l["desde"]) if linhas else None


def _gravar_taxas(linhas: list[dict]) -> None:
    _gravar(CADASTROS / "taxa_referencia.csv", COLUNAS_TAXA, _taxas(False) + [{"moeda": ARQ.moeda, **l} for l in linhas])


def informar_taxa(nome: str, anual: float, desde: date) -> None:
    """Uma linha por mudança de taxa. A mesma data de novo corrige; nome novo troca a taxa inteira."""
    oficiais = {"BRL": "CDI"} | {moeda: t.nome for moeda, t in REFERENCIAS.items()}
    if ARQ.moeda in oficiais:
        raise SystemExit(f"{ARQ.moeda} já tem fonte oficial: {oficiais[ARQ.moeda]}. Rode `atualizar`.")
    if not nome.strip() or not -5 <= anual <= 200:
        raise SystemExit("Preciso do nome da taxa e do valor em % ao ano, entre -5 e 200.")
    antes = [l for l in taxa_informada() or [] if l["nome"] == nome.strip() and l["desde"] != desde.isoformat()]
    linhas = [*antes, dict(nome=nome.strip(), taxa_anual=f"{anual:g}", desde=desde.isoformat())]
    _gravar_taxas(sorted(linhas, key=lambda l: l["desde"]))


def pular_taxa() -> None:
    """Uma linha sem nome: guarda que a pergunta já foi feita."""
    _gravar_taxas([dict(nome="", taxa_anual="", desde="")])


def montar_referencia(inicio: date, hoje: date) -> str:
    """Grava referencia.csv e devolve o nome da taxa; "" se a moeda não tem fonte e a pessoa não informou nenhuma."""
    if t := REFERENCIAS.get(ARQ.moeda):
        nome, por_dia = t.nome, {d: v / t.dias_no_ano for d, v in serie_float(t.arquivo).items()}
    else:  # a pessoa informa a taxa efetiva do ano
        ls = taxa_informada() or []
        nome, por_dia = ls[-1]["nome"] if ls else "", {date.fromisoformat(l["desde"]): ((1 + float(l["taxa_anual"]) / 100) ** (1 / 365) - 1) * 100 for l in ls}
    linhas, atual = [], None
    datas = sorted(por_dia)
    if datas:
        atual = next((por_dia[d] for d in reversed(datas) if d <= inicio), None)
        dia = inicio
        while dia <= hoje:
            atual = por_dia.get(dia, atual)
            if atual is not None:
                linhas.append({"data": dia.isoformat(), "valor": f"{atual:.10f}", "nome": nome})
            dia += timedelta(days=1)
    _gravar(MERCADO / "referencia.csv", ["data", "valor", "nome"], linhas)  # sem taxa: vazio, para não sobrar a de outra moeda
    return nome if linhas else ""


# ---------- inflação fora do Brasil (número-índice) ----------


UNIAO_EUROPEIA = set("AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK".split())


def _ihpc(sessao, pais: str, desde: date) -> dict[date, str]:
    """Eurostat, índice harmonizado (2015 = 100), igual em todos os países da União Europeia."""
    d = _pedir(sessao, "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hicp_minr", format="JSON", unit="I15",
               coicop18="TOTAL", geo={"GR": "EL"}.get(pais, pais), sinceTimePeriod=f"{desde:%Y-%m}").json()
    if any(n != 1 for n in d["size"][:-1]) or d["id"][-1] != "time":
        raise ValueError("resposta fora do formato")
    return {date.fromisoformat(f"{mes}-01"): str(d["value"][str(i)]) for mes, i in d["dimension"]["time"]["category"]["index"].items() if str(i) in d["value"]}


def _cpi_eua(sessao, pais: str, desde: date) -> dict[date, str]:
    """Bureau of Labor Statistics, CPI-U. Mês não publicado vem com "-"."""
    d = _pedir(sessao, "https://api.bls.gov/publicAPI/v1/timeseries/data/CUUR0000SA0", startyear=str(desde.year), endyear=str(date.today().year)).json()
    if d["status"] != "REQUEST_SUCCEEDED":
        raise ValueError("; ".join(d["message"]))
    return {date(int(l["year"]), int(l["period"][1:]), 1): l["value"] for l in d["Results"]["series"][0]["data"]
            if l["value"] != "-" and l["period"] != "M13"}


def _cpi_reino_unido(sessao, pais: str, desde: date) -> dict[date, str]:
    """Office for National Statistics, CPI (2015 = 100)."""
    d = _pedir(sessao, "https://www.ons.gov.uk/economy/inflationandpriceindices/timeseries/d7bt/mm23/data").json()
    return {date(int(l["year"]), MESES.index(l["month"][:3]) + 1, 1): l["value"] for l in d["months"]}


def fonte_da_inflacao(pais: str) -> tuple[str, Callable] | None:
    return {"US": ("CPI", _cpi_eua), "GB": ("CPI", _cpi_reino_unido)}.get(pais) or (("IHPC", _ihpc) if pais in UNIAO_EUROPEIA else None)


def baixar_inflacao(inicio: date, hoje: date, sessao) -> str:
    """Grava inflacao.csv e devolve o nome do índice; "" se o país não tem fonte. Só baixa se falta o mês passado ou o começo."""
    fonte = fonte_da_inflacao(ARQ.pais)
    if not fonte:
        return ""
    nome, consultar = fonte
    serie = ler_serie("inflacao")
    passado = (hoje.replace(day=1) - timedelta(days=1)).replace(day=1)
    if not serie or max(serie) < passado or min(serie) > inicio.replace(day=1):
        serie |= {d: v for d, v in consultar(sessao, ARQ.pais, inicio).items() if d >= inicio.replace(day=1)}  # valor revisto entra no lugar do antigo
        _gravar(MERCADO / "inflacao.csv", ["data", "valor", "nome"], [{"data": d.isoformat(), "valor": serie[d], "nome": nome} for d in sorted(serie)])
    return nome


# ---------- movimentos da carteira ----------


def sincronizar_movimentos() -> tuple[int, list[str]]:
    """Aplicação/Resgate RDB do extrato Nubank -> movimentos_carteira.csv. Devolve (novos, avisos)."""
    ativos = _ler(CADASTROS / "ativos.csv")
    movs = _ler(CADASTROS / "movimentos_carteira.csv")
    vistos = {m["lancamento_id"] for m in movs if m["lancamento_id"]}
    rdb = [a for a in ativos if a["tipo"] == "RDB" and a["instituicao"] == "Nubank"]
    novos: list[dict[str, str]] = []
    avisos: list[str] = []
    ligados = 0
    for caminho in sorted(LANCAMENTOS.glob("*.csv")):
        if ARQ.origem(caminho.stem.rsplit("_", 1)[-1]) == "ajuste":
            continue
        for l in ler_csv(caminho):
            op = OPERACOES_RDB.get(sem_acentos(l["descricao_original"]).strip().lower())
            if not op or l["id"] in vistos:
                continue
            alvo = _caixinha(rdb, movs, l["data"])  # histórico anterior à sincronização
            if alvo is None:
                avisos.append(
                    f"{l['data']} {l['descricao_original']} R$ {abs(Decimal(l['valor'])):.2f}: qual caixinha? "
                    "(nenhuma aberta ou mais de uma em ativos.csv)"
                )
                continue
            if manual := _cadastrado_antes(movs, alvo, op, l):
                manual |= {"data": l["data"], "lancamento_id": l["id"]}
                ligados += 1
                continue
            novos.append(
                {
                    "id": str(uuid.uuid5(NAMESPACE_MOV, l["id"])),
                    "data": l["data"],
                    "ativo_id": alvo,
                    "operacao": op,
                    "quantidade": "",
                    "preco_unitario": "",
                    "valor": f"{abs(Decimal(l['valor'])):.2f}",
                    "taxas": "0.00",
                    "lancamento_id": l["id"],
                    "observacao": ARQ.texto("extrato Nubank"),
                }
            )
    if novos or ligados:
        todos = sorted(movs + novos, key=lambda m: (m["data"], m["ativo_id"], m["id"]))
        _gravar(CADASTROS / "movimentos_carteira.csv", COLUNAS_MOV, todos)
    return len(novos), avisos


def _cadastrado_antes(movs: list[dict[str, str]], ativo_id: str, operacao: str, l: dict[str, str]) -> dict[str, str] | None:
    """Movimento que a pessoa cadastrou à mão antes de o extrato chegar, com o mesmo valor e até 3 dias de diferença: é o mesmo dinheiro."""
    return next((m for m in movs if not m["lancamento_id"] and (m["ativo_id"], m["operacao"]) == (ativo_id, operacao) and Decimal(m["valor"]) == abs(Decimal(l["valor"]))
                 and abs(date.fromisoformat(m["data"]) - date.fromisoformat(l["data"])) <= timedelta(days=3)), None)


def _caixinha(rdb: list[dict[str, str]], movs: list[dict[str, str]], data: str) -> str | None:
    abertas = [a["id"] for a in rdb if _sim(a["ativo"])]
    if len(abertas) == 1:
        return abertas[0]
    if abertas:
        return None
    # só encerradas: aceita o lançamento se ele cai dentro do histórico já gravado dela (ou se ela ainda não tem
    # movimentos: carga inicial). Aplicação depois do encerramento = perguntar (reabrir ou caixinha nova).
    candidatas = []
    for a in rdb:
        datas = [m["data"] for m in movs if m["ativo_id"] == a["id"]]
        if not datas or data <= max(datas):
            candidatas.append(a["id"])
    return candidatas[0] if len(candidatas) == 1 else None


# ---------- rentabilidade ----------


def _numero(texto: str) -> float:
    return float(texto.replace(",", "."))


def _uteis_do_mes(mes: date, uteis: set[date]) -> int:
    """Dias úteis do mês pela série do CDI; no mês que ela não cobre inteiro, de segunda a sexta."""
    seguinte = (mes + timedelta(days=32)).replace(day=1)
    dias = [mes + timedelta(days=i) for i in range((seguinte - mes).days)]
    inteiro = bool(uteis) and min(uteis) <= mes and max(uteis) >= seguinte
    return sum(d in uteis if inteiro else d.weekday() < 5 for d in dias)


def _ipca_por_dia(ipca: dict[date, float], uteis: set[date]) -> Callable[[date], float]:
    """Parte do IPCA que cai em cada dia útil. Mês ainda sem IPCA publicado usa o do último que saiu."""
    guardados: dict[date, float] = {}

    def do_dia(d: date) -> float:
        mes = d.replace(day=1)
        if mes not in guardados:
            publicado = max((m for m in ipca if m <= mes), default=min(ipca))
            guardados[mes] = (1 + ipca[publicado] / 100) ** (1 / _uteis_do_mes(mes, uteis)) - 1
        return guardados[mes]

    return do_dia


# o que pode vir junto da porcentagem na taxa do contrato. Outra palavra, ou número sem %, muda a conta: melhor parar do que chutar 100% do CDI
_NA_TAXA = set("cdi di selic ipca tesouro taxa pre prefixado prefixada fixa mais do da de ao ano a aa of per year plus del al du par an".split())


def taxa_diaria(ativo: dict[str, str], series: dict[str, dict[date, float]]) -> Callable[[date], float]:
    """Taxa do dia útil (fração) pelo contrato, em real.
    - indexador CDI ou Selic: "100% CDI", "110%" ou, com uma parte fixa ao ano, "CDI + 1,5%".
    - indexador Prefixado: "12% a.a.".
    - indexador IPCA: "IPCA + 6%". É o rendimento do contrato, não o preço de venda antes do vencimento."""
    indexador = sem_acentos(ativo["indexador"]).strip().lower()
    partes = re.findall(r"(\+?)\s*(\d+(?:[.,]\d+)?)\s*%", ativo["taxa_contrato"])
    fixa = next((_numero(v) / 100 for mais, v in partes if mais), 0.0)
    pct = next((_numero(v) / 100 for mais, v in partes if not mais), None)
    resto = set(re.findall(r"\w+", sem_acentos(re.sub(r"\+?\s*\d+(?:[.,]\d+)?\s*%", " ", ativo["taxa_contrato"])).lower()))
    if resto - _NA_TAXA or resto & {"cdi", "selic", "ipca"} - {indexador} or len({mais for mais, _ in partes}) < len(partes):
        raise ValueError(f"{ativo['id']}: não sei calcular {ativo['taxa_contrato']!r} com indexador {ativo['indexador']!r}. Escreva \"110% CDI\", \"CDI + 1,5%\", \"IPCA + 6%\" ou \"12% a.a.\"")
    por_dia = lambda anual: (1 + anual) ** (1 / 252) - 1  # noqa: E731
    if indexador in {"cdi", "selic"}:
        base, mult, extra = series[indexador], pct if pct is not None else 1.0, por_dia(fixa)
        return lambda d: (1 + mult * base[d] / 100) * (1 + extra) - 1 if d in base else 0.0
    if indexador in {"pre", "prefixado"} and pct is not None:
        diaria, uteis = por_dia(pct), series["cdi"]
        return lambda d: diaria if d in uteis else 0.0
    if indexador == "ipca" and partes:
        if not series.get("ipca"):
            raise ValueError(f"{ativo['id']}: rende pelo IPCA, e ele ainda não foi baixado. Rode `mercado atualizar` com internet")
        inflacao, extra, uteis = _ipca_por_dia(series["ipca"], set(series["cdi"])), por_dia(fixa or pct or 0.0), series["cdi"]
        return lambda d: (1 + inflacao(d)) * (1 + extra) - 1 if d in uteis else 0.0
    raise ValueError(f"{ativo['id']}: não sei calcular indexador {ativo['indexador']!r} com taxa {ativo['taxa_contrato']!r}: perguntar como valorizar")


_PARTE = re.compile(r"([+-]?)\s*(\d+(?:[.,]\d+)?)\s*%(?:\s+(\d{4}-\d{2}-\d{2}))?")


def taxa_diaria_fora(ativo: dict[str, str], referencia: dict[date, float]) -> Callable[[date], float]:
    """Taxa do dia corrido (fração), fora do real.
    - indexador "Taxa variável" ou "Prefixado": taxa efetiva do ano, como o banco anuncia. "3%", ou "3% 2026-02-01; 2.4% 2026-08-01" quando
      ela mudou: cada uma vale a partir da sua data.
    - indexador "Taxa de referência": "100%" da taxa, ou a diferença ao ano com sinal, "+0.5%"."""
    partes = [_PARTE.fullmatch(p.strip()) for p in ativo["taxa_contrato"].split(";")]
    if not all(partes):
        raise ValueError(f"{ativo['id']}: não entendi a taxa {ativo['taxa_contrato']!r}. Escreva \"3%\" ou \"3% 2026-02-01; 2.4% 2026-08-01\"")
    numero = lambda m: float(m[1] + m[2].replace(",", ".")) / 100  # noqa: E731
    indexador = sem_acentos(ativo["indexador"]).strip().lower()
    if indexador == "taxa de referencia":
        if not referencia:
            raise ValueError(f"{ativo['id']}: o rendimento segue a taxa de referência, e a moeda está sem ela. Informe com `mercado taxa`")
        if len(partes) > 1 or partes[0][3]:
            raise ValueError(f"{ativo['id']}: com taxa de referência, use uma só: \"100%\" ou \"+0.5%\"")
        valor, soma = numero(partes[0]), bool(partes[0][1])
        return lambda d: referencia.get(d, 0.0) / 100 + valor / 365 if soma else valor * referencia.get(d, 0.0) / 100
    if indexador in {"prefixado", "taxa variavel"}:
        if any(not p[3] for p in partes[1:]):
            raise ValueError(f"{ativo['id']}: diga desde quando vale cada taxa: \"3% 2026-02-01; 2.4% 2026-08-01\"")
        faixas = sorted((date.fromisoformat(p[3]) if p[3] else date.min, (1 + numero(p)) ** (1 / 365) - 1) for p in partes)
        return lambda d: next((t for desde, t in reversed(faixas) if desde <= d), faixas[0][1])
    raise ValueError(f"{ativo['id']}: indexador {ativo['indexador']!r} ainda não suportado: perguntar como valorizar")


def simular(fluxos: dict[date, tuple[float, float]], dias: list[date], taxa: Callable[[date], float], mult: float = 1.0) -> list[dict]:
    """Saldo dia a dia. fluxos[d] = (aporte, resgate). O dia rende sobre o saldo já com o aporte/resgate do dia."""
    saldo, linhas = 0.0, []
    for d in dias:
        aporte, resgate = fluxos.get(d, (0.0, 0.0))
        base = saldo + aporte - resgate
        r = mult * taxa(d) if base > 0 else 0.0
        saldo = base * (1 + r)
        linhas.append({"data": d, "aporte": aporte, "resgate": resgate, "base": base, "saldo": saldo, "rendimento": base * r, "retorno": r})
    return linhas


def calibrar(fluxos: dict[date, tuple[float, float]], dias: list[date], taxa: Callable[[date], float]) -> float:
    """Multiplicador da taxa do contrato que zera o saldo no último dia (ativo encerrado)."""

    def final(m: float) -> float:
        return simular(fluxos, dias, taxa, m)[-1]["saldo"]

    lo, hi = -1.0, 3.0
    if final(lo) * final(hi) > 0:
        raise ValueError("o saldo não fecha em zero: falta aplicação ou resgate em movimentos_carteira.csv?")
    for _ in range(80):
        meio = (lo + hi) / 2
        lo, hi = (meio, hi) if final(meio) < 0 else (lo, meio)
    return (lo + hi) / 2


def _fluxos(movs: list[dict[str, str]]) -> dict[date, tuple[float, float]]:
    soma: dict[date, list[float]] = defaultdict(lambda: [0.0, 0.0])
    for m in movs:
        op, v = m["operacao"].strip().lower(), float(m["valor"]) + 0.0
        if op in ENTRADAS:
            soma[date.fromisoformat(m["data"])][0] += v + float(m["taxas"] or 0)
        elif op in SAIDAS:
            soma[date.fromisoformat(m["data"])][1] += v - float(m["taxas"] or 0)
        else:
            raise ValueError(f"movimento {m['id']}: operação {m['operacao']!r} desconhecida")
    return {d: (a, r) for d, (a, r) in soma.items()}


def _acumulada(retornos: list[float]) -> float:
    return prod(1 + r for r in retornos) - 1


def calcular(hoje: date | None = None) -> tuple[list[dict[str, str]], list[dict[str, str]]]:
    ativos = _ler(CADASTROS / "ativos.csv")
    movs = _ler(CADASTROS / "movimentos_carteira.csv")
    em_real = ARQ.moeda == "BRL"
    series = {"cdi": serie_float("cdi"), "selic": serie_float("selic"), "ipca": serie_float("ipca")} if em_real else {}
    referencia = series["cdi"] if em_real else serie_float("referencia")
    if em_real and not referencia:
        raise SystemExit("mercado: cache do CDI vazio (rodar `atualizar` com internet)")
    diaria: list[dict[str, str]] = []
    resumo: list[dict[str, str]] = []
    carteira: dict[date, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    por_ativo: list[list[dict]] = []

    for a in ativos:
        ms = [m for m in movs if m["ativo_id"] == a["id"]]
        if not ms:
            continue
        aberto = _sim(a["ativo"])
        fluxos = _fluxos(ms)
        ultimo = max(referencia) if em_real else hoje or date.today()
        ini, fim = min(fluxos), max(fluxos) if not aberto else max(max(fluxos), ultimo)
        if em_real:  # rende em dia útil
            dias = sorted({d for d in referencia if ini <= d <= fim} | set(fluxos))
            taxa = taxa_diaria(a, series)
        else:  # rende em dia corrido
            dias = [ini + timedelta(days=i) for i in range((fim - ini).days + 1)]
            taxa = taxa_diaria_fora(a, referencia)
        bruto = simular(fluxos, dias, taxa)
        linhas = simular(fluxos, dias, taxa, calibrar(fluxos, dias, taxa)) if not aberto else bruto

        aplicado = sum(l["aporte"] for l in linhas)
        resgatado = sum(l["resgate"] for l in linhas)
        saldo = 0.0 if not aberto else linhas[-1]["saldo"]
        rendimento = saldo + resgatado - aplicado
        rend_bruto = bruto[-1]["saldo"] + resgatado - aplicado
        rent = _acumulada([l["retorno"] for l in linhas])
        rent_ref = _acumulada([referencia.get(l["data"], 0.0) / 100 for l in linhas if l["base"] > 0])
        resumo.append(
            {
                "ativo_id": a["id"],
                "nome": a["nome"],
                "inicio": ini.isoformat(),
                "fim": fim.isoformat(),
                "aberto": "sim" if aberto else "nao",
                "aplicado": _r2(aplicado),
                "resgatado": _r2(resgatado),
                "saldo": _r2(saldo),
                "rendimento": _r2(rendimento),
                "rentabilidade": f"{rent:.6f}",
                "referencia_mesmos_dias": f"{rent_ref:.6f}" if referencia else "",
                "pct_referencia": f"{rent / rent_ref:.4f}" if rent_ref else "",
                "rendimento_bruto": _r2(rend_bruto),
                "rentabilidade_bruta": f"{_acumulada([l['retorno'] for l in bruto]):.6f}",
                "imposto_estimado": "" if aberto else _r2(rend_bruto - rendimento),
                "base": "contrato (bruto)" if aberto else f"resgates reais (líquido de {'IR e IOF' if em_real else 'impostos'})",
            }
        )
        for l in linhas:
            if not aberto:  # encerrado: o ajuste líquido pode deixar resíduo negativo entre resgates; saldo real >= 0
                l["saldo"] = 0.0 if l is linhas[-1] else max(0.0, l["saldo"])
            diaria.append(_linha_diaria(l["data"], a["id"], l, l["retorno"], referencia))
            c = carteira[l["data"]]
            for k in ("aporte", "resgate", "base", "saldo", "rendimento"):
                c[k] += l[k]
        por_ativo.append(linhas)

    for linhas in por_ativo:  # dia que só outro ativo tem (depósito num feriado): este continua com o último saldo
        dele, saldo = {l["data"]: l["saldo"] for l in linhas}, 0.0
        for d in sorted(carteira):
            if d in dele:
                saldo = dele[d]
            else:
                carteira[d]["base"] += saldo
                carteira[d]["saldo"] += saldo

    for d in sorted(carteira):
        c = carteira[d]
        diaria.append(_linha_diaria(d, "carteira", c, c["rendimento"] / c["base"] if c["base"] > 0 else 0.0, referencia))
    diaria.sort(key=lambda l: (l["data"], l["ativo_id"] == "carteira", l["ativo_id"]))
    return diaria, resumo


def _r2(v: float) -> str:
    return f"{round(v, 2) + 0.0:.2f}"


def _linha_diaria(d: date, ativo_id: str, l, retorno: float, referencia: dict[date, float]) -> dict[str, str]:
    return {
        "data": d.isoformat(),
        "ativo_id": ativo_id,
        "aporte": _r2(l["aporte"]),
        "resgate": _r2(l["resgate"]),
        "saldo": _r2(l["saldo"]),
        "rendimento": f"{l['rendimento']:.4f}",
        "retorno_dia": f"{retorno:.10f}",
        "referencia_dia": f"{referencia.get(d, 0.0) / 100:.10f}",
    }


# ---------- CLI ----------


def _dinheiro(v: str | float) -> str:
    s = f"{float(v):,.2f}"
    return "R$ " + s.replace(",", "_").replace(".", ",").replace("_", ".") if ARQ.moeda == "BRL" else f"{s} {ARQ.moeda}"


def _pct(v: str) -> str:
    return f"{float(v) * 100:.2f}%".replace(".", ",") if v else "-"


def _contar(nome: str, novos: int) -> None:
    serie = ler_serie(nome)
    print(f"{nome}: +{novos} (cache {min(serie)} a {max(serie)})" if serie else f"{nome}: vazio")


def _tentar(o_que: str, baixar: Callable[[], object]) -> None:
    """Fonte fora do ar não para o resto: segue com o que já está guardado, e avisa."""
    try:
        baixar()
    except (requests.RequestException, ValueError, KeyError) as e:
        print(f"NÃO BAIXOU {o_que}: {type(e).__name__}. Segue com o que já estava guardado; tente de novo mais tarde.")


def _atualizar_fora(inicio: date, hoje: date, sessao) -> str:
    if t := REFERENCIAS.get(ARQ.moeda):
        _tentar(t.nome, lambda: _contar(t.arquivo, completar(t.arquivo, inicio, hoje, lambda de, ate: t.consultar(sessao, de, ate))))
    elif taxa_informada() is None:
        print(f"SEM TAXA DE REFERÊNCIA para {ARQ.moeda}: pergunte à pessoa e grave com `mercado taxa`.")
    return montar_referencia(inicio, hoje)


def atualizar(hoje: date) -> int:
    novos, avisos = sincronizar_movimentos()
    print(f"Movimentos novos na carteira: {novos}")
    movs = _ler(CADASTROS / "movimentos_carteira.csv")
    inicio = min([INICIO_PADRAO] + [date.fromisoformat(m["data"]) for m in movs])
    sessao = requests.Session()
    referencia = "CDI"
    if ARQ.moeda == "BRL":
        for nome in SGS:
            if nome != "ipca" or ARQ.pais == "BR":
                _tentar(nome, lambda: _contar(nome, baixar_sgs(nome, inicio, hoje, sessao)))
    else:
        referencia = _atualizar_fora(inicio, hoje, sessao)
    if ARQ.pais != "BR":
        _tentar("inflação", lambda: baixar_inflacao(inicio, hoje, sessao))

    try:
        diaria, resumo = calcular(hoje)
    except ValueError as e:  # contrato que o programa não sabe ler
        raise SystemExit(f"mercado: rentabilidade não recalculada. {e}") from None
    _gravar(MERCADO / "rentabilidade_diaria.csv", COLUNAS_DIARIA, diaria)
    _gravar(MERCADO / "rentabilidade_resumo.csv", COLUNAS_RESUMO, resumo)
    print()
    for r in resumo:
        print(
            f"{r['nome']} ({r['inicio']} a {r['fim']}, {'aberto' if r['aberto'] == 'sim' else 'encerrado'}): "
            f"aplicado {_dinheiro(r['aplicado'])}, resgatado {_dinheiro(r['resgatado'])}, saldo {_dinheiro(r['saldo'])}, "
            f"rendimento {_dinheiro(r['rendimento'])}; rentabilidade {_pct(r['rentabilidade'])}"
            + (f" × {referencia} {_pct(r['referencia_mesmos_dias'])} ({_pct(r['pct_referencia'])} do {referencia})" if referencia else "")
            + (f"; bruto {_dinheiro(r['rendimento_bruto'])}, imposto ≈ {_dinheiro(r['imposto_estimado'])}" if r["imposto_estimado"] else "")
        )
    if avisos:
        print("\nCONFIRMAR COM VOCÊ:")
        for a in avisos:
            print(f"  - {a}")
    return 0


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="mercado", description=__doc__.splitlines()[0])
    sub = p.add_subparsers(dest="cmd", required=True)
    at = sub.add_parser("atualizar", help="baixa o que falta no cache e recalcula a rentabilidade")
    at.add_argument("--hoje", type=date.fromisoformat, default=date.today())
    tx = sub.add_parser("taxa", help="taxa de referência de uma moeda sem fonte oficial")
    tx.add_argument("--nome", default="")
    tx.add_argument("--anual", type=float, help="%% ao ano, com ponto: 7.25")
    tx.add_argument("--desde", type=date.fromisoformat)
    tx.add_argument("--pular", action="store_true")
    args = p.parse_args(argv)
    if args.cmd == "atualizar":
        return atualizar(args.hoje)
    if args.pular:
        pular_taxa()
        print("Sem taxa de referência: o dashboard mostra só a carteira.")
        return 0
    if args.anual is None or args.desde is None:
        raise SystemExit("Faltou --anual ou --desde.")
    informar_taxa(args.nome, args.anual, args.desde)
    print(f"Gravei: {args.nome}, {args.anual:g}% ao ano desde {args.desde}. Rode `atualizar`.")
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    raise SystemExit(main())
