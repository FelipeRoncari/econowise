"""Entrada de documentos: varre uma pasta (ex.: Downloads), identifica extratos e faturas, organiza em
dados/brutos/Faturas/AAAA/<Instituição>/<Cartão de Crédito|Extrato Bancário>/ e mostra o que falta e o que é duplicado.

Uso (roda em modo simulação; --aplicar copia de verdade; a origem nunca é alterada):
    uv run python inventario.py <origem> --de 2024-12 --ate 2026-11 [--aplicar]

Regras:
- Lê arquivos soltos e o conteúdo de .zip (sem extrair para disco).
- Duplicado = mesmo mês, instituição, tipo e formato com o mesmo conteúdo. O conteúdo ignora carimbos de geração
  (DTSERVER no OFX, "Extrato gerado dia ..." no PDF), porque o banco gera um arquivo novo a cada exportação.
- Mesmo mês com conteúdo diferente = conflito: não sobrescreve, só avisa.
- Arquivo em moeda diferente da configurada não é copiado: vai para "outra moeda", e a pessoa decide.
- Arquivo que não reconhece vai para "desconhecidos": pedir exemplo à pessoa, não adivinhar.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import re
import sys
import zipfile
from dataclasses import dataclass, field
from pathlib import Path

from leitores import generico
from normalizar import ARQ, BRUTOS, slug

DESTINO = BRUTOS / ARQ.pasta("Faturas")
PASTA_TIPO = {"extrato": ARQ.pasta("Extrato Bancário"), "fatura": ARQ.pasta("Cartão de Crédito")}
TIPO_NO_NOME = "|".join(ARQ.sufixo(t) for t in PASTA_TIPO)
MESES = {m: i for i, m in enumerate("JAN FEV MAR ABR MAI JUN JUL AGO SET OUT NOV DEZ".split(), start=1)}
EXTENSOES = {".ofx", ".pdf", ".csv", ".xml", ".xlsx", ".xls", ".txt"}


@dataclass(frozen=True)
class Documento:
    instituicao: str  # nome de exibição, ex.: "Nubank"
    tipo: str  # extrato | fatura
    mes: str  # AAAA-MM (mês do extrato ou da fatura)
    formato: str  # ofx | pdf | csv ...

    def pasta(self, destino: Path) -> Path:
        return destino / self.mes[:4] / self.instituicao / PASTA_TIPO[self.tipo]

    @property
    def nome(self) -> str:
        return f"{self.mes}_{slug(self.instituicao)}_{ARQ.sufixo(self.tipo)}.{self.formato}"


@dataclass
class Arquivo:
    origem: str  # caminho legível (zip::membro quando vem de zip)
    dados: bytes
    doc: Documento | None = None


# ---------- identificação (um padrão por banco/formato conhecido) ----------

def identificar(nome: str, dados: bytes) -> Documento | None:
    base = Path(nome).name
    ext = Path(base).suffix.lower().lstrip(".")
    # Nubank conta: NU_<conta>_01DEZ2024_31DEZ2024.ofx|pdf|csv
    m = re.match(r"NU_\d+_\d{2}([A-Z]{3})(\d{4})_\d{2}[A-Z]{3}\d{4}\.(ofx|pdf|csv)$", base, re.I)
    if m and m.group(1).upper() in MESES:
        return Documento("Nubank", "extrato", f"{m.group(2)}-{MESES[m.group(1).upper()]:02d}", ext)
    # Nubank conta já renomeado: 202412_extrato-conta(_v2).ext
    m = re.match(r"(\d{4})(\d{2})_extrato-conta(?:_v\d+)?\.(ofx|pdf|csv)$", base, re.I)
    if m:
        return Documento("Nubank", "extrato", f"{m.group(1)}-{m.group(2)}", ext)
    # Nubank cartão CSV (cabeçalho date,title,amount): Nubank_AAAA-MM-DD.csv ou AAAAMM_fatura-cartao.csv
    if ext == "csv" and dados.lstrip(b"\xef\xbb\xbf").startswith(b"date,title,amount"):
        m = re.match(r"Nubank_(\d{4})-(\d{2})-\d{2}\.csv$", base, re.I) or re.match(
            r"(\d{4})(\d{2})_fatura-cartao(?:_v\d+)?\.csv$", base, re.I
        )
        if m:
            return Documento("Nubank", "fatura", f"{m.group(1)}-{m.group(2)}", ext)
    # Já organizado pelo próprio inventário: AAAA-MM_<inst>_<tipo>.ext
    m = re.match(rf"(\d{{4}}-\d{{2}})_nubank_({TIPO_NO_NOME})\.(\w+)$", base, re.I)
    if m:
        return Documento("Nubank", ARQ.origem(m.group(2).lower()), m.group(1), m.group(3).lower())
    return _identificar_ofx(dados) if ext in {"ofx", "xml"} else None


# código do banco (COMPE), como vem em <BANKID> ou <FID> do OFX
BANCOS = {1: "Banco do Brasil", 33: "Santander", 77: "Inter", 104: "Caixa", 208: "BTG Pactual", 212: "Banco Original",
          237: "Bradesco", 260: "Nubank", 290: "PagBank", 323: "Mercado Pago", 336: "C6 Bank", 341: "Itaú", 380: "PicPay",
          422: "Safra", 748: "Sicredi", 756: "Sicoob"}


def _identificar_ofx(dados: bytes) -> Documento | None:
    """Extrato OFX de um mês só, com código de banco conhecido. O resto entra por adicionar.py, com a pessoa informando."""
    texto = generico._texto(dados)
    if "<OFX>" not in texto.upper() or "<CREDITCARDMSGSRSV1>" in texto.upper():
        return None
    codigos = [int(c) for c in (generico._tag(texto, "BANKID"), generico._tag(texto, "FID")) if c.isdigit()]
    banco = next((BANCOS[c] for c in codigos if c in BANCOS), None)
    try:
        linhas = generico.extrair(dados, "ofx", "extrato", moeda="")
    except generico.FormatoDesconhecido:
        return None
    ms = {l.data.strftime("%Y-%m") for l in linhas}
    return Documento(banco, "extrato", ms.pop(), "ofx") if banco and len(ms) == 1 else None


def identificar_organizado(p: Path) -> Documento | None:
    """Arquivo já em dados/brutos/Faturas/AAAA/<Instituição>/<tipo>/AAAA-MM_<inst>_<tipo>.ext: a pasta diz a instituição."""
    m = re.match(rf"(\d{{4}}-\d{{2}})_[a-z0-9]+_({TIPO_NO_NOME})\.(\w+)$", p.name, re.I)
    return Documento(p.parts[-3], ARQ.origem(m.group(2).lower()), m.group(1), m.group(3).lower()) if m and len(p.parts) >= 3 else None


def moeda_do(a: Arquivo) -> str:
    """OFX diz a moeda. Os CSVs e PDFs reconhecidos aqui são do Nubank do Brasil, em real."""
    return (generico.moeda_declarada(a.dados) if a.doc.formato in {"ofx", "xml"} else "BRL") or ARQ.moeda


# ---------- conteúdo sem carimbos de geração ----------

def assinatura(formato: str, dados: bytes) -> str:
    if formato == "ofx":
        dados = re.sub(rb"<DTSERVER>[^<\r\n]*(</DTSERVER>)?", b"", dados)
    elif formato == "pdf":
        try:
            import pdfplumber

            with pdfplumber.open(io.BytesIO(dados)) as pdf:
                texto = "\n".join(p.extract_text() or "" for p in pdf.pages)
            # carimbo "Extrato gerado dia ..." (em negrito o pdfplumber duplica letras: "ggeerraaddoo")
            texto = re.sub(r"[^\n]*(?:gerado dia|ggeerraaddoo)[^\n]*", "", texto)
            dados = texto.encode("utf-8")
        except Exception:  # PDF com senha ou ilegível: compara os bytes
            pass
    elif formato == "csv":
        dados = dados.lstrip(b"\xef\xbb\xbf").replace(b"\r\n", b"\n").strip()
    return hashlib.sha1(dados).hexdigest()


# ---------- varredura ----------

def varrer(origem: Path) -> list[Arquivo]:
    arquivos: list[Arquivo] = []
    caminhos = [origem] if origem.is_file() else sorted(p for p in origem.rglob("*") if p.is_file())
    for p in caminhos:
        if p.suffix.lower() == ".zip":
            try:
                with zipfile.ZipFile(p) as z:
                    for i in z.infolist():
                        if not i.is_dir() and Path(i.filename).suffix.lower() in EXTENSOES:
                            arquivos.append(Arquivo(f"{p.name}::{i.filename}", z.read(i)))
            except zipfile.BadZipFile:
                arquivos.append(Arquivo(str(p), b""))
        elif p.suffix.lower() in EXTENSOES:
            arquivos.append(Arquivo(str(p.relative_to(origem) if origem.is_dir() else p.name), p.read_bytes()))
    for a in arquivos:
        a.doc = identificar(a.origem.split("::")[-1], a.dados)
    return arquivos


def meses(de: str, ate: str) -> list[str]:
    a, m = map(int, de.split("-"))
    fim = tuple(map(int, ate.split("-")))
    out = []
    while (a, m) <= fim:
        out.append(f"{a}-{m:02d}")
        a, m = (a + 1, 1) if m == 12 else (a, m + 1)
    return out


@dataclass
class Relatorio:
    novos: dict[Documento, Arquivo] = field(default_factory=dict)
    ja_existentes: list[Arquivo] = field(default_factory=list)
    duplicados: list[Arquivo] = field(default_factory=list)
    conflitos: list[tuple[Arquivo, str]] = field(default_factory=list)
    desconhecidos: list[Arquivo] = field(default_factory=list)
    fora_do_periodo: list[Arquivo] = field(default_factory=list)
    outra_moeda: list[tuple[Arquivo, str]] = field(default_factory=list)
    destino: Path = DESTINO
    faltando: dict[tuple[str, str], list[str]] = field(default_factory=dict)
    presentes: dict[tuple[str, str], list[str]] = field(default_factory=dict)


def inventariar(origem: Path, de: str, ate: str, destino: Path = DESTINO) -> Relatorio:
    r = Relatorio(destino=destino)
    periodo = set(meses(de, ate))
    escolhidos: dict[Documento, tuple[Arquivo, str]] = {}
    for a in varrer(origem):
        if a.doc is None:
            r.desconhecidos.append(a)
            continue
        if a.doc.mes not in periodo:
            r.fora_do_periodo.append(a)
            continue
        if (moeda := moeda_do(a)) != ARQ.moeda:
            r.outra_moeda.append((a, moeda))
            continue
        sig = assinatura(a.doc.formato, a.dados)
        alvo = a.doc.pasta(destino) / a.doc.nome
        if alvo.exists():
            if assinatura(a.doc.formato, alvo.read_bytes()) == sig:
                r.ja_existentes.append(a)
            else:
                r.conflitos.append((a, f"difere de {alvo.relative_to(destino.parent)}"))
            continue
        if a.doc in escolhidos:
            if escolhidos[a.doc][1] == sig:
                r.duplicados.append(a)
            else:
                r.conflitos.append((a, f"difere de {escolhidos[a.doc][0].origem}"))
            continue
        escolhidos[a.doc] = (a, sig)
    r.novos = {d: a for d, (a, _) in escolhidos.items()}

    # cobertura: o que já está no destino + o que vai entrar
    cobertura: dict[tuple[str, str], set[str]] = {}
    for p in destino.rglob("*") if destino.exists() else []:
        d = identificar_organizado(p) if p.is_file() else None
        if d:
            cobertura.setdefault((d.instituicao, d.tipo), set()).add(d.mes)
    for d in r.novos:
        cobertura.setdefault((d.instituicao, d.tipo), set()).add(d.mes)
    for chave, ms in sorted(cobertura.items()):
        r.presentes[chave] = sorted(ms & periodo)
        r.faltando[chave] = sorted(periodo - ms)
    return r


def aplicar(r: Relatorio) -> int:
    for d, a in r.novos.items():
        pasta = d.pasta(r.destino)
        pasta.mkdir(parents=True, exist_ok=True)
        (pasta / d.nome).write_bytes(a.dados)
    return len(r.novos)


def imprimir(r: Relatorio, de: str, ate: str, aplicado: bool) -> None:
    print(f"Período: {de} até {ate}")
    print(f"Novos: {len(r.novos)} {'(copiados)' if aplicado else '(simulação; use --aplicar)'}")
    for d in sorted(r.novos, key=lambda d: (d.instituicao, d.tipo, d.mes, d.formato)):
        print(f"  + {d.pasta(r.destino).relative_to(r.destino.parent)}/{d.nome}  <- {r.novos[d].origem}")
    print(f"Já estavam em dados/brutos (iguais): {len(r.ja_existentes)}")
    print(f"Duplicados na origem (ignorados): {len(r.duplicados)}")
    print(f"Conflitos (mesmo mês, conteúdo diferente; não copiados): {len(r.conflitos)}")
    for a, motivo in r.conflitos:
        print(f"  ! {a.origem}: {motivo}")
    print(f"Fora do período: {len(r.fora_do_periodo)}")
    if r.outra_moeda:
        print(f"Em outra moeda (a configurada é {ARQ.moeda}; não copiados): {len(r.outra_moeda)}")
        for a, moeda in r.outra_moeda:
            print(f"  $ {a.origem}: {moeda}")
    print(f"Desconhecidos (pedir exemplo): {len(r.desconhecidos)}")
    for a in r.desconhecidos:
        print(f"  ? {a.origem}")
    print("Cobertura por instituição e tipo:")
    for (inst, tipo), presentes in r.presentes.items():
        falta = r.faltando[(inst, tipo)]
        print(f"  {inst} · {PASTA_TIPO[tipo]}: {len(presentes)} meses; faltam: {', '.join(falta) or 'nenhum'}")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("origem", type=Path)
    ap.add_argument("--de", required=True, help="AAAA-MM")
    ap.add_argument("--ate", required=True, help="AAAA-MM")
    ap.add_argument("--aplicar", action="store_true")
    a = ap.parse_args(argv)
    sys.stdout.reconfigure(encoding="utf-8")
    r = inventariar(a.origem, a.de, a.ate)
    if a.aplicar:
        aplicar(r)
    imprimir(r, a.de, a.ate, a.aplicar)
    return 0


if __name__ == "__main__":
    sys.exit(main())
