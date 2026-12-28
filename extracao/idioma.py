"""Idioma e moeda da pessoa, e a tradução dos arquivos dela na leitura e na gravação.

    uv run python idioma.py                                  mostra a configuração e o nome real de cada pasta e arquivo
    uv run python idioma.py regras.csv contas.csv            nome real, caminho e colunas de cada arquivo citado
    uv run python idioma.py mudar [--tela <idioma>] [--moeda <código>] [--nome "..."] [--pais <código>]

O programa pensa sempre em português do Brasil: nome de coluna, categoria e código. Se a pessoa escolheu outro idioma para os
arquivos, `ler` traduz para dentro e `gravar` traduz para fora. As contas são as mesmas em qualquer idioma.

- `perfil.csv`, na raiz da pasta de dados, tem nome e colunas fixos: é nele que se descobre o idioma.
- O idioma dos arquivos e o país são escolhidos uma vez, em iniciar.py: dos dois saem os cadastros. O idioma da tela muda quando a pessoa
  quiser.
- Os dicionários ficam em idiomas/<idioma>.json. Dentro de `pastas`, `arquivos`, `colunas` e `nomes`, duas palavras nunca têm a
  mesma tradução: é isso que permite voltar para o português.
- Nome criado pela pessoa não é traduzido. Se ele for igual a uma palavra que o programa usa em português, ganha um "=" por
  dentro ("=Delivery") e volta ao normal ao gravar.

Este arquivo e a pasta idiomas/ são os mesmos no app e no plugin. No app não há perfil.csv: tudo fica em português do Brasil, em R$ e
com os cadastros do Brasil.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from functools import lru_cache
from pathlib import Path
from typing import Callable, Iterable

PADRAO = "pt-BR"
IDIOMAS = {"pt-BR": "Português (Brasil)", "pt-PT": "Português (Portugal)", "en": "English", "es": "Español", "fr": "Français"}
PASTA = Path(__file__).resolve().parent.parent / "idiomas"
PERFIL = "perfil.csv"
COLUNAS_PERFIL = ["nome", "idioma", "idioma_arquivos", "moeda", "pais"]

# colunas cujo valor é do programa (código ou nome do cadastro); as outras têm texto do banco ou da pessoa e não são traduzidas
TRADUZIDAS = {
    "tipo", "categoria", "subcategoria", "segmento", "periodicidade", "status", "forma_pagamento", "bloqueada", "bloqueado",
    "custo_essencial", "tipo_renda", "entra_receita_prevista", "entra_regua_50_30_20", "renda_passiva", "grupo", "movimentacao",
    "tratamento", "risco", "pode_compor_reserva", "classe", "indexador", "finalidade", "ativa", "ativo", "aberto", "base", "operacao",
    "ativo_id", "resposta", "ordem_data",
}
# começo da chave de uma sugestão que é seguido de categoria ou categoria/subcategoria
COM_CATEGORIA = {"acima_da_media", "sobe_ha_meses", "caiu", "mais_que_a_renda", "compras_pequenas", "orcamento"}

# ISO 4217, moedas em circulação
MOEDAS = set("""AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC
CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES
KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR
PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD
TZS UAH UGX USD UYU UZS VED VES VND VUV WST XAF XCD XOF XPF YER ZAR ZMW ZWG""".split())

# ISO 3166-1
PAISES = set("""AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI
CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW
GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG
MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU
RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI
VN VU WF WS YE YT ZA ZM ZW""".split())


@lru_cache
def dicionario(idioma: str) -> dict[str, dict[str, str]]:
    """Português do Brasil não tem dicionário: é a língua de dentro."""
    return {} if idioma == PADRAO else json.loads((PASTA / f"{idioma}.json").read_text(encoding="utf-8"))


@lru_cache
def variantes(pasta: str) -> frozenset[str]:
    """Nomes de uma pasta em todos os idiomas, em minúsculas. A trava usa todos: não depende de o perfil.csv estar certo."""
    nomes = {pasta.lower()}
    for i in IDIOMAS:
        try:
            nomes.add(dicionario(i)["pastas"][pasta].lower())
        except (KeyError, OSError, ValueError):
            continue  # português do Brasil, ou dicionário ausente: a trava continua com os outros
    return frozenset(nomes)


def pasta_padrao() -> Path:
    """~/EconoWise/dados, ou o nome equivalente no idioma da pessoa, se ela já foi criada."""
    casa = Path.home() / "EconoWise"
    return next((casa / n for n in sorted(variantes("dados")) if (casa / n / PERFIL).exists()), casa / "dados")


class Arquivos:
    """Tradução entre o português de dentro e o idioma dos arquivos da pessoa."""

    def __init__(self, idioma_arquivos: str = PADRAO, tela: str = PADRAO, moeda: str = "BRL", nome: str = "", erro: str = "",
                 pais: str = "BR") -> None:
        self.idioma, self.tela, self.moeda, self.pessoa, self.erro, self.pais = idioma_arquivos, tela, moeda, nome, erro, pais
        d = dicionario(idioma_arquivos)
        self._pastas, self._arquivos = d.get("pastas", {}), d.get("arquivos", {})
        self._colunas, self._nomes, self._textos = d.get("colunas", {}), d.get("nomes", {}), d.get("textos", {})
        self._cadastros = d.get("cadastros", {})
        self._colunas_dentro = {v: k for k, v in self._colunas.items()}
        self._nomes_dentro = {v: k for k, v in self._nomes.items()}
        self._arquivos_dentro = {v: k for k, v in self._arquivos.items()}

    @classmethod
    def da_pasta(cls, dados: Path) -> Arquivos:
        """Lê perfil.csv. Perfil errado não vira português calado: fica em `erro`, e ler ou gravar para com a explicação."""
        p = dados / PERFIL
        if not p.exists():
            outra = next((i for i in IDIOMAS if i != PADRAO and (n := _pasta_em(i, "cadastros")) != "cadastros"
                          and (dados / n).is_dir() and not (dados / "cadastros").exists()), None)
            return cls(erro=f"Falta {p}, que diz o idioma dos arquivos. Crie de novo com iniciar.py --arquivos {outra}." if outra else "")
        with p.open(newline="", encoding="utf-8-sig") as f:
            l = next(csv.DictReader(f), {})
        tela, arquivos, moeda = l.get("idioma") or PADRAO, l.get("idioma_arquivos") or PADRAO, (l.get("moeda") or "BRL").upper()
        pais = (l.get("pais") or ("BR" if moeda == "BRL" else "")).upper()  # vazio: não informado
        for valor, validos, o_que in ((tela, IDIOMAS, "idioma"), (arquivos, IDIOMAS, "idioma_arquivos"), (moeda, MOEDAS, "moeda"),
                                      (pais, PAISES | {""}, "pais")):
            if valor not in validos:
                return cls(erro=f"{p}: {o_que} desconhecido: {valor!r}")
        return cls(arquivos, tela, moeda, l.get("nome") or "", pais=pais)

    # --- nomes ---

    def pasta(self, nome: str) -> str:
        return self._pastas.get(nome, nome)

    def sufixo(self, origem: str) -> str:
        """extrato, fatura, ajuste ou fatos, como aparecem no fim do nome do arquivo."""
        return self._arquivos.get(origem, origem)

    def origem(self, sufixo: str) -> str:
        return self._arquivos_dentro.get(sufixo, sufixo)

    def arquivo(self, nome: str) -> str:
        """regras.csv -> rules.csv"""
        radical, ponto, ext = nome.partition(".")
        return self._arquivos.get(radical, radical) + ponto + ext

    def texto(self, modelo: str, **campos: object) -> str:
        """Texto escrito pelo programa nos arquivos. Sem tradução, fica em português."""
        return self._textos.get(modelo, modelo).format(**campos)

    def texto_livre(self, frase: str) -> str:
        """Descrição de um cadastro inicial (seção `cadastros`). Sem `format`: a frase pode ter chaves."""
        return self._cadastros.get(frase) or self._textos.get(frase, frase)

    def fora(self, nome: str) -> str:
        """Categoria ou código, do português de dentro para o idioma dos arquivos."""
        if not self._nomes:
            return nome
        return nome[1:] if nome.startswith("=") else self._nomes.get(nome, nome)

    def dentro(self, nome: str) -> str:
        if not self._nomes:
            return nome
        if nome in self._nomes_dentro:
            return self._nomes_dentro[nome]
        return f"={nome}" if nome in self._nomes or nome.startswith("=") else nome

    # --- tela ---

    def na_tela(self, frase: str, **campos: object) -> str:
        """Frase do programa gravada para a tela (seção `sugestoes`)."""
        return dicionario(self.tela).get("sugestoes", {}).get(frase, frase).format(**campos)

    def nome_na_tela(self, nome: str) -> str:
        """Categoria ou subcategoria como o dashboard mostra. Mesma regra de `nome()` em dashboard/src/lib/idioma.ts."""
        nomes = dicionario(self.tela).get("nomes", {})
        if nome in nomes:
            return nomes[nome]
        meu = nome[1:] if self.idioma != PADRAO and nome.startswith("=") else nome
        return f"{meu} (2)" if meu in nomes.values() or (self.tela == PADRAO and meu != nome) else meu

    def _valor(self, coluna: str, v: str, trocar: Callable[[str], str]) -> str:
        if not v:
            return v
        if coluna in TRADUZIDAS:
            return trocar(v)
        if coluna == "chave":  # acima_da_media:Alimentação/Delivery
            tipo, dois_pontos, alvo = v.partition(":")
            de_dentro = tipo if trocar == self.fora else trocar(tipo)
            partes = alvo.split("/", 1) if de_dentro in COM_CATEGORIA else [alvo]
            return trocar(tipo) + dois_pontos + ("/".join(map(trocar, partes)) if de_dentro in COM_CATEGORIA and alvo else alvo)
        if coluna == "observacao" and (m := re.match(r"\[(\w+)\]", v)):  # motivo da recusa: "[obvio] texto"
            return f"[{trocar(m[1])}]{v[m.end():]}"
        return v

    # --- tabelas ---

    def ler(self, caminho: Path) -> list[dict[str, str]]:
        """Linhas do CSV em português do Brasil, seja qual for o idioma do arquivo. Arquivo que não existe: lista vazia."""
        self._conferir()
        if not caminho.exists():
            return []
        with caminho.open(newline="", encoding="utf-8-sig") as f:
            leitor = csv.DictReader(f)
            linhas = list(leitor)
        if not self._colunas:
            return linhas
        dentro = {}
        for c in leitor.fieldnames or []:
            if c not in self._colunas_dentro and c in self._colunas:
                raise SystemExit(f"{caminho}: a coluna '{c}' está em português, e os arquivos desta pasta são em {IDIOMAS[self.idioma]} "
                                 f"('{self._colunas[c]}'). Corrija o cabeçalho.")
            dentro[c] = self._colunas_dentro.get(c, c)
        return [{dentro.get(c, c): self._valor(dentro[c], v, self.dentro) if c in dentro and v else v for c, v in l.items()} for l in linhas]

    def gravar(self, caminho: Path, colunas: list[str], linhas: Iterable[dict]) -> None:
        self._conferir()
        caminho.parent.mkdir(parents=True, exist_ok=True)
        with caminho.open("w", newline="", encoding="utf-8") as f:
            if not self._colunas:
                w = csv.DictWriter(f, fieldnames=colunas, lineterminator="\n")
                w.writeheader()
                w.writerows(linhas)
                return
            w = csv.writer(f, lineterminator="\n")
            w.writerow([self._colunas.get(c, c) for c in colunas])
            for l in linhas:
                if sobra := l.keys() - set(colunas):
                    raise ValueError(f"{caminho.name}: colunas a mais: {sorted(sobra)}")
                w.writerow([self._valor(c, str(v), self.fora) if (v := l.get(c)) is not None else "" for c in colunas])

    def _conferir(self) -> None:
        if self.erro:
            raise SystemExit(self.erro)


def _pasta_em(idioma: str, nome: str) -> str:
    return dicionario(idioma).get("pastas", {}).get(nome, nome)


def gravar_perfil(dados: Path, a: Arquivos) -> None:
    dados.mkdir(parents=True, exist_ok=True)
    with (dados / PERFIL).open("w", newline="", encoding="utf-8") as f:
        csv.writer(f, lineterminator="\n").writerows([COLUNAS_PERFIL, [a.pessoa, a.tela, a.idioma, a.moeda, a.pais]])


def codigo_da_moeda(texto: str) -> str:
    m = texto.strip().upper()
    if m not in MOEDAS:
        raise argparse.ArgumentTypeError(f"{texto!r} não é um código de moeda. Use o código de 3 letras: BRL, EUR, USD, GBP...")
    return m


def codigo_do_pais(texto: str) -> str:
    p = {"UK": "GB"}.get(texto.strip().upper(), texto.strip().upper())
    if p not in PAISES:
        raise argparse.ArgumentTypeError(f"{texto!r} não é um código de país. Use o código de 2 letras: BR, PT, ES, FR, GB, US...")
    return p


# --- comandos ------------------------------------------------------------------------------------------------------

def _descrever(dados: Path, a: Arquivos, pedidos: list[str]) -> str:
    modelos = PASTA.parent / "modelos" / "cadastros"
    if not pedidos:
        pastas = "\n".join(f"  {n}: {dados / a.pasta(n)}" for n in ("brutos", "lancamentos", "cadastros", "mercado", "sugestoes"))
        nomes = "\n".join(f"  {m.name}: {a.arquivo(m.name)}" for m in sorted(modelos.glob("*.csv")))
        return (f"Tela: {IDIOMAS[a.tela]} · Arquivos: {IDIOMAS[a.idioma]} · Moeda: {a.moeda} · País: {a.pais or 'não informado'}\n"
                f"Pasta de dados: {dados}\n{pastas}\nCadastros:\n{nomes}")
    out = []
    for n in pedidos:
        n = n if n.endswith(".csv") else f"{n}.csv"
        p = dados / a.pasta("cadastros") / a.arquivo(n)
        fonte = p if p.exists() else modelos / n
        if not fonte.exists():
            out.append(f"{n}: não existe")
            continue
        with fonte.open(newline="", encoding="utf-8-sig") as f:
            colunas = next(csv.reader(f), [])
        out.append(f"{n}: {p}\n  colunas: " + ", ".join(a._colunas.get(c, c) if fonte != p else c for c in colunas))
    return "\n".join(out)


def main(argv: list[str] | None = None) -> int:
    from normalizar import DADOS  # aqui, e não no topo: normalizar importa este módulo

    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    argv = sys.argv[1:] if argv is None else argv
    a = Arquivos.da_pasta(DADOS)
    a._conferir()
    if argv[:1] != ["mudar"]:
        print(_descrever(DADOS, a, argv))
        return 0
    ap = argparse.ArgumentParser(prog="idioma.py mudar")
    ap.add_argument("--tela", choices=list(IDIOMAS))
    ap.add_argument("--moeda", type=codigo_da_moeda)
    ap.add_argument("--nome")
    ap.add_argument("--pais", type=codigo_do_pais, help="só se ainda não foi informado")
    n = ap.parse_args(argv[1:])
    if not (DADOS / PERFIL).exists():
        raise SystemExit("Ainda não há pasta de dados. Comece por iniciar.py.")
    if n.pais and a.pais and n.pais != a.pais:
        raise SystemExit(f"O país desta pasta é {a.pais}, e isso não muda: os cadastros saíram dele. Para incluir ou tirar um item: taxonomia.py.")
    novo = Arquivos(a.idioma, n.tela or a.tela, n.moeda or a.moeda, a.pessoa if n.nome is None else n.nome, pais=n.pais or a.pais)
    gravar_perfil(DADOS, novo)
    print(f"Tela: {IDIOMAS[novo.tela]} · Arquivos: {IDIOMAS[novo.idioma]} (não mudam) · Moeda: {novo.moeda} · País: {novo.pais or 'não informado'}")
    if novo.moeda != a.moeda:
        print(f"Os valores já importados não foram convertidos: o que era {a.moeda} agora aparece como {novo.moeda}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
