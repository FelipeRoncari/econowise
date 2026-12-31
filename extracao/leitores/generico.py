"""Leitor genérico: extrato ou fatura de qualquer banco em OFX, XML, CSV, TXT, XLSX, XLS ou PDF.

Princípio: na dúvida, parar com uma mensagem clara (FormatoDesconhecido). Nunca adivinhar data, valor ou sinal.
- OFX (SGML 1.x ou XML 2.x) e XML camt.053: formatos padronizados.
- CSV, TXT, XLSX, XLS: procura a linha de cabeçalho e reconhece as colunas pelo nome (COLUNAS_CONHECIDAS).
- PDF: experimental. Lê linhas "data descrição valor". PDF que é só imagem não é lido.

Moeda: a pessoa usa uma só, sem conversão. Se o arquivo disser que é outra (OutraMoeda), para. Se não disser, vale a configurada.
Ordem da data: em R$, dia antes do mês. Em outra moeda, vale o que o arquivo provar (um número maior que 12); sem prova, para
(OrdemDaData) até a pessoa dizer.

Sinal no layout único: entrada positiva, saída negativa. Em fatura, se a maioria dos valores é positiva, compra é
positiva no arquivo e o sinal inverte. Em extrato sem nenhum indicador de saída, o leitor para.

Parcela: fica no mês da fatura dela, mesmo no banco que repete o dia da compra em todas (datar_parcelas).
"""

from __future__ import annotations

import csv
import html
import io
import os
import re
import xml.etree.ElementTree as ET
from calendar import monthrange
from collections import Counter
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from pathlib import Path

from mascara import mascarar
from idioma import MOEDAS
from normalizar import ARQ, Lancamento, extrair_parcela, sem_acentos

FORMATOS = ["ofx", "xml", "csv", "xlsx", "xls", "txt", "pdf"]  # ordem de preferência quando há mais de um

COLUNAS_CONHECIDAS = {
    "data": ["data", "data lancamento", "data do lancamento", "data da compra", "data de compra", "data compra", "data mov", "data movimento",
             "data da transacao", "data transacao", "data e hora", "dt lancamento", "date"],
    "descricao": ["descricao", "historico", "lancamento", "lancamentos", "estabelecimento", "detalhes", "transacao",
                  "movimentacao", "titulo", "title", "description", "memo"],
    # com ou sem a moeda no nome: "valor (r$)", "valor em r$", "amount eur"
    "valor": ["valor", "amount", "quantia"],
    "credito": ["credito", "entrada", "entradas"],
    "debito": ["debito", "saida", "saidas"],
    "moeda": ["moeda", "currency"],
    "sinal": ["tipo", "d/c", "c/d", "natureza", "tipo lancamento", "credito/debito", "debito/credito"],
    "parcela": ["parcela", "parcelas"],
}
COM_MOEDA = ("valor", "credito", "debito")
# começo do nome do mês em português, inglês, espanhol e francês, sem acento. "jui" não basta em francês: juin ou juillet
MESES = {m: i for i, ms in enumerate(("jan ene", "fev feb", "mar", "abr apr avr", "mai may", "jun juin", "jul juil", "ago aug aou",
                                      "set sep", "out oct", "nov", "dez dec dic"), 1) for m in ms.split()}
_MES = "|".join(sorted(MESES, key=len, reverse=True))
DOLAR_OU_PESO = {"USD", "CAD", "AUD", "NZD", "SGD", "HKD", "MXN", "ARS", "CLP", "COP", "UYU"}
SIMBOLOS = {"R$": {"BRL"}, "US$": {"USD"}, "CA$": {"CAD"}, "A$": {"AUD"}, "€": {"EUR"}, "£": {"GBP"}, "¥": {"JPY", "CNY"}, "$": DOLAR_OU_PESO}
_SIMBOLO = r"(?:R\$|US\$|CA\$|A\$|€|£|¥|\$)"


class FormatoDesconhecido(ValueError):
    """O arquivo não pôde ser lido com segurança. A mensagem explica o motivo para a pessoa."""

    def __init__(self, motivo: str) -> None:
        super().__init__(mascarar(motivo))  # a mensagem pode citar uma linha do arquivo


class OutraMoeda(FormatoDesconhecido):
    def __init__(self, do_arquivo: str, configurada: str) -> None:
        self.do_arquivo = do_arquivo
        super().__init__(f"O arquivo está em {do_arquivo}, e a moeda configurada é {configurada}. Nenhum valor é convertido.")


class OrdemDaData(FormatoDesconhecido):
    def __init__(self, exemplo: str) -> None:
        self.exemplo = exemplo
        super().__init__(f"Não dá para saber se o dia vem antes do mês. Exemplo do arquivo: {exemplo}. "
                         "Depois da resposta da pessoa: --ordem-data dia_mes ou mes_dia.")


@dataclass
class Linha:
    data: date
    descricao: str
    valor: Decimal
    parcela: str = ""
    com_sinal: bool = False  # o arquivo diz explicitamente se é entrada ou saída


# ---------- datas e valores ----------

def ler_data(v: object, mes_ref: str = "", ordem: str = "dia_mes") -> date | None:
    """Data com barras (na `ordem` dita), com o nome do mês ou ISO. "05/11" e "05 NOV" usam o ano de `mes_ref` (AAAA-MM)."""
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, date):
        return v
    t = sem_acentos(str(v or "")).strip().lower()
    try:
        if m := re.match(r"(\d{4})-(\d{2})-(\d{2})", t):
            return date(*map(int, m.groups()))
        if m := re.match(r"(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)", t):
            d, mes, ano = map(int, m.groups())
            d, mes = (mes, d) if ordem == "mes_dia" else (d, mes)
            return date(ano + 2000 if ano < 100 else ano, mes, d)
        m = re.match(r"(\d{1,2})/(\d{1,2})(?![\d/])", t)
        dia_mes = ((int(m[2]), int(m[1])) if ordem == "mes_dia" else (int(m[1]), int(m[2]))) if m else None
        if m := re.match(rf"({_MES})[a-z]*\.? (\d{{1,2}}),? (\d{{4}})", t):  # Jan 5, 2026
            return date(int(m[3]), MESES[m[1]], int(m[2]))
        if m := re.match(rf"(\d{{1,2}})[ /-]*(?:de )?({_MES})[a-z]*\.?(?:[ /-]*(?:de )?(\d{{4}}))?", t):
            if m[3]:
                return date(int(m[3]), MESES[m[2]], int(m[1]))
            dia_mes = (int(m[1]), MESES[m[2]])
        if dia_mes and mes_ref:
            ano, mes_doc = int(mes_ref[:4]), int(mes_ref[5:7])
            return date(ano - 1 if dia_mes[1] > mes_doc else ano, dia_mes[1], dia_mes[0])
    except ValueError:
        return None
    return None


def ordem_das_datas(celulas: list[object], ordem: str, moeda: str) -> str:
    """dia_mes ou mes_dia. A resposta da pessoa vale primeiro; depois, o que as próprias datas provam."""
    if ordem:
        return ordem
    achados = [m for c in celulas if isinstance(c, str) and (m := re.match(r"\s*(\d{1,2})[/.-](\d{1,2})(?!\d)", c))]
    dia, mes = any(int(m[1]) > 12 for m in achados), any(int(m[2]) > 12 for m in achados)
    if dia and mes and moeda != "BRL":
        raise FormatoDesconhecido("Há datas com o dia antes do mês e outras com o mês antes do dia.")
    if mes and not dia:
        if moeda == "BRL":
            raise FormatoDesconhecido("As datas parecem vir com o mês antes do dia. Se for isso mesmo, use --ordem-data mes_dia.")
        return "mes_dia"
    duvida = next((m for m in achados if int(m[1]) != int(m[2])), None)
    if duvida and not dia and moeda != "BRL":
        raise OrdemDaData(duvida.string.strip())
    return "dia_mes"


def _simbolo(t: str) -> tuple[str, set[str]] | None:
    """Símbolo ou código de moeda no começo ou no fim do texto, e as moedas que ele pode ser."""
    if m := re.search(rf"^\W*({_SIMBOLO})|({_SIMBOLO})\W*$", t, re.I):
        s = (m[1] or m[2]).upper()
        return s, SIMBOLOS[s]
    m = re.search(r"^\W*([A-Za-z]{3})(?=[\s\d-])|(?<=[\s\d])([A-Za-z]{3})\W*$", t)
    codigo = (m[1] or m[2]).upper() if m else ""
    return (codigo, {codigo}) if codigo in MOEDAS else None


def _conferir_moeda(marcas: list[tuple[str, set[str]] | None], moeda: str) -> None:
    outras = sorted({s for m in marcas if m for s in [m[0]] if moeda not in m[1]})
    if moeda and outras:
        raise OutraMoeda(", ".join(outras), moeda)


def ler_valor(v: object) -> tuple[Decimal, bool] | None:
    """(valor, tem sinal explícito). Aceita 1.234,56 · 1,234.56 · 1 234,56 · 1234.56 · -10 · 10,00- · (10,00) · "10,00 D", com ou sem moeda."""
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, (int, float, Decimal)):
        d = Decimal(str(v)).quantize(Decimal("0.01"))
        return d, d < 0
    t = re.sub(r"[\xa0\u202f\u2009]", " ", str(v).replace("\u2212", "-")).strip()
    if s := _simbolo(t):
        t = re.sub(re.escape(s[0]), "", t, count=1, flags=re.I).strip()
    t = re.sub(r"(?<=\d)[ '’](?=\d{3}(?!\d))", "", t)  # 1 234,56 e 1'234.56
    m = re.fullmatch(r"([-+(]?)\s*([-+]?)\s*(\d[\d.,]*)\s*([-+)]?)\s*([DC]?)", t, re.I)
    if not m:
        return None
    num = m[3]
    if "," in num and "." in num:
        dec = max(num.rfind(","), num.rfind("."))
        num = re.sub(r"[.,]", "", num[:dec]) + "." + num[dec + 1:]
    elif "," in num:
        milhar = num.count(",") > 1 or re.fullmatch(r"[1-9]\d{0,2},\d{3}", num)  # 1,234 = mil duzentos e trinta e quatro
        num = num.replace(",", "") if milhar else num.replace(",", ".")
    elif re.fullmatch(r"\d{1,3}(\.\d{3})+", num):  # 1.234 = mil duzentos e trinta e quatro
        num = num.replace(".", "")
    try:
        d = Decimal(num)
    except InvalidOperation:
        return None
    marca = m[1] + m[2] + m[4] + m[5].upper()
    negativo = any(c in marca for c in "-(D")
    return (-d if negativo else d), bool(marca)


# ---------- OFX e XML ----------

def _texto(dados: bytes) -> str:
    for enc in ("utf-8-sig", "cp1252"):
        try:
            return dados.decode(enc)
        except UnicodeDecodeError:
            continue
    return dados.decode("latin-1")


def _tag(bloco: str, nome: str) -> str:
    m = re.search(rf"<{nome}>\s*([^<\r\n]*)", bloco, re.I)
    return html.unescape(m[1]).strip() if m else ""


def _ofx(texto: str) -> list[Linha]:
    out = []
    # SGML permite não fechar STMTTRN: cada bloco vai até o próximo, ou até o fim da lista
    for bloco in re.split(r"<STMTTRN>", texto, flags=re.I)[1:]:
        bloco = re.split(r"</STMTTRN>|</BANKTRANLIST>|<LEDGERBAL>", bloco, flags=re.I)[0]
        dt, valor = _tag(bloco, "DTPOSTED"), ler_valor(_tag(bloco, "TRNAMT"))
        nome, memo = _tag(bloco, "NAME"), _tag(bloco, "MEMO")
        if not re.match(r"\d{8}", dt) or valor is None:
            raise FormatoDesconhecido("OFX com lançamento sem data ou sem valor.")
        descr = memo if not nome or nome in memo else f"{nome} {memo}".strip()
        out.append(Linha(datetime.strptime(dt[:8], "%Y%m%d").date(), descr or _tag(bloco, "TRNTYPE"), valor[0], com_sinal=True))
    return out


def moeda_declarada(dados: bytes) -> str:
    """Código da moeda que o OFX ou o camt.053 traz em campo próprio; vazio se não disser."""
    texto = _texto(dados)
    achadas = {m.upper() for m in re.findall(r"<CURDEF>\s*([A-Za-z]{3})\b", texto) + re.findall(r"<(?:\w+:)?Ntry>\s*(?:<(?!(?:\w+:)?Amt)[^>]*>[^<]*)*<(?:\w+:)?Amt Ccy=\"([A-Za-z]{3})\"", texto)}
    return ", ".join(sorted(achadas))


def _camt(texto: str) -> list[Linha]:
    if "<!DOCTYPE" in texto.upper() or "<!ENTITY" in texto.upper():
        raise FormatoDesconhecido("XML com DOCTYPE não é aceito, por segurança.")
    raiz = ET.fromstring(texto.encode("utf-8") if "encoding" not in texto[:100] else re.sub(r"<\?xml.*?\?>", "", texto, count=1))
    for e in raiz.iter():
        e.tag = e.tag.split("}")[-1]
    out = []
    for n in raiz.iter("Ntry"):
        valor, sinal = Decimal(n.findtext("Amt") or "0"), n.findtext("CdtDbtInd")
        d = ler_data(n.findtext("BookgDt/Dt") or n.findtext("BookgDt/DtTm") or n.findtext("ValDt/Dt"))
        if d is None or sinal not in {"CRDT", "DBIT"}:
            raise FormatoDesconhecido("XML camt.053 com lançamento sem data ou sem sinal.")
        descr = next((t.strip() for t in (n.findtext(".//Ustrd"), n.findtext(".//AddtlTxInf"), n.findtext("AddtlNtryInf")) if t and t.strip()), ARQ.texto("Sem descrição"))
        out.append(Linha(d, descr, valor if sinal == "CRDT" else -valor, com_sinal=True))
    return out


# ---------- tabelas ----------

def _nome_coluna(c: object) -> str:
    return re.sub(r"\s+", " ", sem_acentos(str(c or "")).lower()).strip(" :*")


def _separar_moeda(nome: str) -> tuple[str, tuple[str, set[str]] | None]:
    """"valor (em r$)" -> ("valor", ("R$", {"BRL"}))"""
    m = re.fullmatch(rf"(.+?)\s*\(?(?:\bem |\bin )?({_SIMBOLO}|\b[a-z]{{3}}\b)\)?", nome, re.I)
    marca = _simbolo(m[2]) or ((m[2].upper(), {m[2].upper()}) if m[2].upper() in MOEDAS else None) if m else None
    return (m[1].strip(), marca) if marca else (nome, None)


def _cabecalho(linhas: list[list[object]], moeda: str) -> tuple[int, dict[str, int]] | None:
    """Coluna de valor na moeda configurada vem antes da sem moeda, e esta antes da de outra moeda (fatura com R$ e US$)."""
    for i, l in enumerate(linhas[:60]):
        nomes = [_nome_coluna(c) for c in l]
        cols: dict[str, int] = {}
        for campo, opcoes in COLUNAS_CONHECIDAS.items():
            achados = [(0, o, nomes.index(n)) for o, n in enumerate(opcoes) if n in nomes]
            if campo in COM_MOEDA:
                com = [(j, *_separar_moeda(n)) for j, n in enumerate(nomes)]
                achados = [(1 if not m else 0 if moeda in m[1] else 2, opcoes.index(b), j) for j, b, m in com if b in opcoes]
            if achados:
                cols[campo] = min(achados)[2]
        if "data" in cols and "descricao" in cols and ("valor" in cols or {"credito", "debito"} & cols.keys()):
            return i, cols
    return None


def _tabela(linhas: list[list[object]], mes_ref: str, ordem: str = "", moeda: str = "BRL") -> list[Linha]:
    achado = _cabecalho(linhas, moeda)
    if not achado:
        amostra = next((" | ".join(str(c) for c in l if c not in (None, "")) for l in linhas if sum(c not in (None, "") for c in l) >= 3), "")
        raise FormatoDesconhecido(f"Não reconheci as colunas de data, descrição e valor. Primeira linha com colunas: {amostra[:200]!r}")
    i, cols = achado
    coluna = lambda campo: [l[cols[campo]] for l in linhas[i + 1:] if campo in cols and cols[campo] < len(l)]  # noqa: E731
    codigos = [(c, {c}) for v in coluna("moeda") if (c := str(v or "").strip().upper()) in MOEDAS]
    _conferir_moeda([_separar_moeda(_nome_coluna(linhas[i][cols[c]]))[1] for c in COM_MOEDA if c in cols] + codigos
                    + [_simbolo(v.strip()) for c in COM_MOEDA for v in coluna(c) if isinstance(v, str) and re.search(r"\d", v)], moeda)
    ordem = ordem_das_datas(coluna("data"), ordem, moeda)
    out = []
    for l in linhas[i + 1:]:
        cel = lambda campo: l[cols[campo]] if campo in cols and cols[campo] < len(l) else None  # noqa: E731
        d, descr = ler_data(cel("data"), mes_ref, ordem), re.sub(r"\s+", " ", str(cel("descricao") or "")).strip()
        if d is None and descr and re.match(r"\s*\d{1,4}[/. -]", str(cel("data") or "")) and any(ler_valor(cel(c)) for c in COM_MOEDA):
            raise FormatoDesconhecido(f"Data não reconhecida: {cel('data')!r}")  # pular a linha perderia um lançamento
        if d is None or re.match(r"saldo\b", sem_acentos(descr).lower()):
            continue  # rodapé, total ou linha de saldo
        if "valor" in cols:
            v = ler_valor(cel("valor"))
            if v is None:
                raise FormatoDesconhecido(f"Valor não reconhecido na linha de {d:%d/%m/%Y}: {cel('valor')!r}")
            valor, sinal = v
            tipo = _nome_coluna(cel("sinal"))
            if not sinal and tipo:
                if tipo in {"d", "debito", "saida", "db"}:
                    valor, sinal = -valor, True
                elif tipo in {"c", "credito", "entrada", "cr"}:
                    sinal = True
        else:
            c, deb = ler_valor(cel("credito")), ler_valor(cel("debito"))
            valor = (abs(c[0]) if c else Decimal(0)) - (abs(deb[0]) if deb else Decimal(0))
            sinal = True
        if valor != 0:
            parcela = re.search(r"(\d{1,2})\s*(?:/|de)\s*(\d{1,2})", str(cel("parcela") or ""))
            out.append(Linha(d, descr or ARQ.texto("Sem descrição"), valor, f"{int(parcela[1])}/{int(parcela[2])}" if parcela else "", sinal))
    return out


def _linhas_csv(texto: str) -> list[list[object]]:
    linhas = texto.splitlines()
    # separador = o que divide mais linhas em 3 colunas ou mais
    sep = max(";\t,|", key=lambda s: sum(len(r) >= 3 for r in csv.reader(linhas, delimiter=s)))
    return [list(r) for r in csv.reader(io.StringIO(texto), delimiter=sep)]


def _linhas_planilha(dados: bytes) -> list[list[list[object]]]:
    if dados[:2] == b"PK":
        import openpyxl

        wb = openpyxl.load_workbook(io.BytesIO(dados), data_only=True)
        return [[list(r) for r in ws.iter_rows(values_only=True)] for ws in wb.worksheets]
    if dados[:4] == b"\xd0\xcf\x11\xe0":
        import xlrd

        wb = xlrd.open_workbook(file_contents=dados)
        conv = lambda c: xlrd.xldate_as_datetime(c.value, wb.datemode) if c.ctype == xlrd.XL_CELL_DATE else c.value  # noqa: E731
        return [[[conv(c) for c in s.row(i)] for i in range(s.nrows)] for s in wb.sheets()]
    texto = _texto(dados)
    if re.search(r"<table", texto, re.I):  # alguns bancos exportam HTML com nome .xls
        return [[[html.unescape(re.sub(r"<[^>]+>", " ", c)).strip() for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, re.I | re.S)]
                 for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", texto, re.I | re.S)]]
    return [_linhas_csv(texto)]


# ---------- PDF ----------

_VALOR = r"[-+(]?\s?(?:R\$\s?)?[-+]?\d{1,3}(?:\.?\d{3})*,\d{2}\s?(?:[-+)]|[DC]\b)?"
_LINHA_PDF = re.compile(
    rf"^\s*(\d{{1,2}}/\d{{1,2}}(?:/\d{{2,4}})?|\d{{1,2}} (?:de )?(?:JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)[A-Z]*\.?(?: (?:de )?\d{{4}})?)"
    rf"\s+(.+?)\s+({_VALOR})(?:\s+{_VALOR})?\s*$", re.I)


_SECAO = re.compile(r"^(?:(\d{2} [A-Z]{3} \d{4}) )?Total de (entradas|saídas) [-+] ?([\d.]+,\d{2})$")
_SO_DATA = re.compile(r"^\d{2} [A-Z]{3} \d{4}$")
_ITEM = re.compile(r"^(.+?) (\d{1,3}(?:\.\d{3})*,\d{2})$")


def _por_secao(texto: str) -> list[Linha]:
    """PDF agrupado por dia ("05 NOV 2026 Total de saídas - 80,00" e os itens embaixo), como o do Nubank.
    A soma de cada grupo tem que bater com o total impresso; se não bater, para."""
    out: list[Linha] = []
    d: date | None = None
    solta: date | None = None  # data sozinha na linha: a quebra de página separou o dia do total
    vistos: set[tuple[date, str]] = set()
    sinal, total, soma, aberta = 1, Decimal(0), Decimal(0), False

    def fechar() -> None:
        if aberta and soma != total:
            raise FormatoDesconhecido(f"PDF: os lançamentos de {d:%d/%m/%Y} somam {soma}, mas o total impresso é {total}.")

    for l in map(str.strip, texto.splitlines()):
        if _SO_DATA.match(l):
            solta = ler_data(l)
        elif m := _SECAO.match(l):
            nova = ler_data(m[1]) if m[1] else solta or d
            if nova is None:
                continue  # resumo do período, antes do primeiro dia
            fechar()
            if (nova, m[2]) in vistos:
                raise FormatoDesconhecido(f"PDF: dois totais de {m[2]} em {nova:%d/%m/%Y}; não dá para saber o dia certo.")
            vistos.add((nova, m[2]))
            solta = None
            d, sinal, total, soma, aberta = nova, 1 if m[2] == "entradas" else -1, ler_valor(m[3])[0], Decimal(0), True
        elif aberta and (m := _ITEM.match(l)) and soma < total:
            v = ler_valor(m[2])[0]
            soma += v
            out.append(Linha(d, m[1], sinal * v, com_sinal=True))
    fechar()
    return out


# fora do real: valor com vírgula ou ponto nos centavos, com o símbolo antes ou depois
_VALOR_OUTRA = rf"[-+(]?\s?(?:{_SIMBOLO}\s?)?[-+]?\d{{1,3}}(?:[., ]?\d{{3}})*[.,]\d{{2}}(?:\s?{_SIMBOLO})?\s?(?:[-+)]|[DC]\b)?"
_LINHA_PDF_OUTRA = re.compile(rf"^\s*(\d{{1,2}}[/.]\d{{1,2}}(?:[/.]\d{{2,4}})?|\d{{1,2}} (?:{_MES})[a-zéû]*\.?(?: \d{{4}})?)\s+(.+?)\s+({_VALOR_OUTRA})(?:\s+{_VALOR_OUTRA})?\s*$", re.I)


def linhas_de_texto(texto: str, mes_ref: str, ordem: str = "", moeda: str = "BRL") -> list[Linha]:
    simbolos = [(s.upper(), SIMBOLOS[s.upper()]) for a, b in re.findall(rf"({_SIMBOLO})\s?[-+]?\d|\d\s?({_SIMBOLO})", texto, re.I) for s in (a or b,)]
    if simbolos and not any(moeda in ms for _, ms in simbolos) and len(simbolos) >= 2:  # um só pode ser compra no exterior
        _conferir_moeda(simbolos, moeda)
    if any(_SECAO.match(l.strip()) for l in texto.splitlines()):
        return _por_secao(texto)
    achadas = [m for l in texto.splitlines() if (m := (_LINHA_PDF if moeda == "BRL" else _LINHA_PDF_OUTRA).match(l))]
    ordem = ordem_das_datas([m[1] for m in achadas], ordem, moeda)
    out = []
    for m in achadas:
        d, v = ler_data(m[1], mes_ref, ordem), ler_valor(m[3])
        if d and v and not re.match(r"(saldo|total)\b", sem_acentos(m[2]).lower()):
            out.append(Linha(d, re.sub(r"\s+", " ", m[2]).strip(), v[0], com_sinal=v[1]))
    return out


def _pdf(dados: bytes, mes_ref: str, ordem: str, moeda: str) -> list[Linha]:
    import pdfplumber

    try:
        with pdfplumber.open(io.BytesIO(dados), password=os.environ.get("ECONOWISE_PDF_SENHA") or "") as pdf:
            texto = "\n".join(p.extract_text() or "" for p in pdf.pages)
    except Exception as e:
        raise FormatoDesconhecido("Não consegui abrir o PDF. Se tiver senha, defina ECONOWISE_PDF_SENHA no ambiente.") from e
    if len(texto.strip()) < 50:
        raise FormatoDesconhecido("O PDF parece ser só imagem (digitalizado). Baixe outro formato no banco.")
    return linhas_de_texto(texto, mes_ref, ordem, moeda)


# ---------- entrada ----------

def extrair(dados: bytes, formato: str, tipo: str, mes_ref: str = "", ordem: str = "", moeda: str | None = None) -> list[Linha]:
    """Lê os bytes do arquivo e devolve as linhas já com o sinal do layout único. moeda: a configurada; "" não confere."""
    moeda = ARQ.moeda if moeda is None else moeda
    cabeca = dados[:4000].upper()
    ofx, camt = b"<OFX>" in cabeca, b"CAMT.053" in cabeca or (formato == "xml" and b"<NTRY>" in dados.upper())
    if (ofx or camt) and moeda and (declarada := moeda_declarada(dados)) not in ("", moeda):
        raise OutraMoeda(declarada, moeda)
    if ofx:
        linhas = _ofx(_texto(dados))
    elif camt:
        linhas = _camt(_texto(dados))
    elif formato == "pdf":
        linhas = _pdf(dados, mes_ref, ordem, moeda)
    elif formato in {"xlsx", "xls"}:
        erro: FormatoDesconhecido | None = None
        linhas = []
        for aba in _linhas_planilha(dados):
            try:
                linhas += _tabela(aba, mes_ref, ordem, moeda)
            except (OutraMoeda, OrdemDaData):
                raise
            except FormatoDesconhecido as e:
                erro = erro or e
        if not linhas and erro:
            raise erro
    elif formato in {"csv", "txt"}:
        linhas = _tabela(_linhas_csv(_texto(dados)), mes_ref, ordem, moeda)
    else:
        raise FormatoDesconhecido(f"Formato .{formato} não reconhecido.")
    if not linhas:
        raise FormatoDesconhecido("Nenhum lançamento encontrado no arquivo.")
    if tipo == "fatura":
        if sum(l.valor > 0 for l in linhas) * 2 > len(linhas):
            for l in linhas:
                l.valor = -l.valor
    elif not any(l.com_sinal for l in linhas):
        raise FormatoDesconhecido("O extrato não diz o que é entrada e o que é saída. Baixe em OFX ou mostre um exemplo.")
    return linhas


def mes_do_arquivo(linhas: list[Linha]) -> str:
    """Mês com mais lançamentos (serve para extrato; em fatura, informe o mês do vencimento)."""
    return Counter(l.data.strftime("%Y-%m") for l in linhas).most_common(1)[0][0]


def saldo_ofx(caminho: Path) -> Decimal | None:
    if not caminho.exists():
        return None
    m = re.search(r"<LEDGERBAL>\s*<BALAMT>\s*([-+\d.,]+)", _texto(caminho.read_bytes()), re.I)
    v = ler_valor(m[1]) if m else None
    return v[0] if v else None


def data_saldo_ofx(caminho: Path) -> date | None:
    """Dia do saldo final do OFX. Alguns bancos põem o saldo de hoje, e não o do fim do extrato."""
    if not caminho.exists():
        return None
    m = re.search(r"<LEDGERBAL>.*?<DTASOF>\s*(\d{4})(\d\d)(\d\d)", _texto(caminho.read_bytes()), re.I | re.S)
    try:
        return date(*map(int, m.groups())) if m else None
    except ValueError:
        return None


def datar_parcelas(linhas: list[Linha], mes: str) -> None:
    """Muitos bancos repetem em toda fatura o dia da compra. A parcela 5/10 iria para o mês da compra, e não para o dela; e, com o mesmo texto e a
    mesma data, da segunda em diante pareceriam duplicadas. O arquivo diz qual é o caso: a distância da data até a fatura (que vence em `mes`)
    acompanha o número da parcela, ou é zero. No primeiro, a data anda para o mês da parcela."""
    ano, m = map(int, mes.split("-"))
    fim = date(ano, m, monthrange(ano, m)[1])
    numero = lambda l: tuple(map(int, l.parcela.split("/"))) if l.parcela else (1, 1)  # noqa: E731
    seguintes = [(l, n) for l in linhas for n, total in [numero(l)] if 1 < n <= total]
    compras = sorted(l.data for l in linhas if numero(l)[0] == 1 and l.data <= fim) or [fim.replace(day=1) - timedelta(days=11)]
    atraso = lambda l: (compras[len(compras) // 2] - l.data).days / 30.44  # em meses, até o meio da fatura  # noqa: E731
    volta = lambda x: min(x % 12, -x % 12)  # data sem ano: a distância só se sabe a menos de anos inteiros  # noqa: E731
    if sum(volta(atraso(l) - (n - 1)) for l, n in seguintes) >= sum(abs(atraso(l)) for l, _ in seguintes):
        return
    for l, n in seguintes:
        a, m0 = divmod(l.data.year * 12 + l.data.month - 1 + n - 1, 12)
        nova = date(a, m0 + 1, min(l.data.day, monthrange(a, m0 + 1)[1]))
        l.data = nova if nova <= fim else compras[-1]  # parcela antecipada, ou compra de anos atrás com a data sem o ano


def ler(caminho: Path, arquivo_origem: str, instituicao: str, conta: str, tipo: str, mes: str, ordem: str = "") -> list[Lancamento]:
    out = []
    linhas = extrair(caminho.read_bytes(), caminho.suffix.lower().lstrip("."), tipo, mes, ordem)
    if tipo == "fatura":
        for l in linhas:
            l.parcela = l.parcela or extrair_parcela(l.descricao)
        datar_parcelas(linhas, mes)
    for l in linhas:
        x = Lancamento(data=l.data, descricao_original=l.descricao, valor=l.valor, instituicao=instituicao,
                       conta_ou_cartao=conta, forma_pagamento="credito" if tipo == "fatura" else _forma(l.descricao),
                       arquivo_origem=arquivo_origem)
        x.parcela = l.parcela
        if tipo != "fatura":
            x.descricao = l.descricao
        out.append(x)
    return out


def _forma(descricao: str) -> str:
    d = sem_acentos(descricao).lower()
    for termo, forma in (("pix", "pix"), ("boleto", "boleto"), ("ted", "ted"), ("deb aut", "debito_automatico"),
                         ("debito automatico", "debito_automatico"), ("debito", "debito"), ("transf", "transferencia")):
        if re.search(rf"\b{termo}", d):
            return forma
    return ""


def eh_pagamento(l: Lancamento) -> bool:
    return l.valor > 0 and bool(re.search(r"\b(pagamento|pagto|pgto)\b", sem_acentos(l.descricao_original).lower()))
