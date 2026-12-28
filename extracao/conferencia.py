"""O que dá para conferir no texto de uma sugestão, no idioma e na moeda da pessoa.

O programa só barra o que sabe ler. Por isso procura o valor com o símbolo antes ou depois, com o código da moeda ou por extenso:
"R$ 1.234,56", "$1,234.56", "1 234,56 €", "12 mil €", "500 reais". Valor em moeda que não é a da pessoa também é encontrado.

Este arquivo é o mesmo no app e no plugin.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from functools import lru_cache

from idioma import MOEDAS
from normalizar import sem_acentos

# --- valores -------------------------------------------------------------------------------------------------------

DOLAR = set("USD CAD AUD NZD MXN ARS CLP COP UYU SGD HKD DOP TWD CUP NAD FJD JMD TTD BSD BBD BZD BMD BND GYD KYD LRD SBD SRD XCD".split())
# símbolo -> moedas que o usam. Moeda que não está aqui se escreve com o código de 3 letras
SIMBOLOS = {
    "R$": {"BRL"}, "€": {"EUR"}, "£": {"GBP", "FKP", "GIP", "SHP", "SSP"}, "$": DOLAR,
    **{s: {m} for m, formas in {"USD": "US$ $US", "CAD": "CA$ $CA", "AUD": "AU$ A$ $AU", "NZD": "NZ$ $NZ", "MXN": "MX$ $MX", "HKD": "HK$",
                                "DOP": "RD$", "ARS": "$AR", "CLP": "$CL", "COP": "$CO", "UYU": "$U $UY", "TWD": "NT$", "XCD": "EC$",
                                "NIO": "C$", "SGD": "S$ $SG", "KES": "Ksh", "MYR": "RM", "IDR": "Rp", "TND": "DT", "MAD": "DH"}.items() for s in formas.split()},
    "¥": {"JPY", "CNY"}, "JP¥": {"JPY"}, "CN¥": {"CNY"}, "₹": {"INR"}, "Rs": {"INR", "PKR", "MUR"}, "₩": {"KRW"}, "₪": {"ILS"}, "₱": {"PHP"},
    "₦": {"NGN"}, "₫": {"VND"}, "₡": {"CRC"}, "₺": {"TRY"}, "฿": {"THB"}, "₾": {"GEL"}, "GH₵": {"GHS"}, "FCFA": {"XAF", "XOF"}, "Gs.": {"PYG"},
    "Fr.": {"CHF"}, "S/": {"PEN"}, "Bs": {"BOB", "VES", "VED"}, "zł": {"PLN"}, "Kč": {"CZK"}, "kr": {"SEK", "NOK", "DKK", "ISK"}, "R": {"ZAR"},
}
_NO_EXEMPLO = {"BRL": "R$", "EUR": "€", "GBP": "£", "USD": "US$", "CAD": "CA$", "AUD": "AU$", "NZD": "NZ$", "MXN": "MX$", "INR": "₹"}
PALAVRAS = {
    r"reais": {"BRL"}, r"euros?": {"EUR"}, r"libras?|pounds?|livres sterling": {"GBP"}, r"d[oó]lar(?:es)?|dollars?": DOLAR,
    r"pesos?": {"MXN", "ARS", "CLP", "COP", "UYU", "DOP", "CUP", "PHP"}, r"francos?|francs?": {"CHF", "XAF", "XOF", "XPF"}, r"soles": {"PEN"},
}
# separador decimal e lugar do símbolo como o Intl do dashboard escreve (idioma + país da moeda)
_ESPANHOL_COM_PONTO = {"BRL", "BZD", "CUP", "DOP", "GTQ", "HNL", "MXN", "NIO", "PAB", "PEN", "SVC", "USD"}
_ESPANHOL_SIMBOLO_ANTES = _ESPANHOL_COM_PONTO | {"ARS", "BOB", "CLP", "COP", "CRC", "PYG", "UYU", "VED", "VES"}
_INGLES_SIMBOLO_DEPOIS = {"CZK", "DKK", "GEL", "HUF", "NOK", "PLN", "RON", "SEK", "UAH"}
_INGLES_COM_VIRGULA = _INGLES_SIMBOLO_DEPOIS | {"IDR", "ZAR"}

_ESPACO = "[ \u00a0\u202f'’]"
_NUMERO = rf"(?<![\d.,])\d{{1,3}}(?:{_ESPACO}\d{{3}})+(?:[.,]\d+)?|\d[\d.,]*\d|\d"
_ESCALA = r"\s*(?:(?i:mil|mille|thousand|k|milh[ãa]o|milh[õo]es|mill[óo]n|millones|millions?)|M)\b"
_SIMBOLO = "|".join(map(re.escape, sorted(SIMBOLOS, key=len, reverse=True))) + "|" + "|".join(sorted(MOEDAS))
_PALAVRA = "(?i:" + "|".join(PALAVRAS) + ")"


@lru_cache
def _dinheiro(antes: bool) -> re.Pattern:
    """antes: o símbolo vem antes do número. Aí "em 2026 R$ 500" não é "2026 R$"."""
    fim = r"(?![A-Za-z$]|\s*\d)" if antes else r"(?![A-Za-z$])"
    return re.compile(rf"(?<![A-Za-z$])(?P<antes>{_SIMBOLO})\s*(?P<n1>{_NUMERO})(?P<e1>{_ESCALA})?"
                      rf"|(?P<n2>{_NUMERO})(?P<e2>{_ESCALA})?\s*(?:(?:de|of)\s+|d['’])?(?P<depois>(?:{_SIMBOLO}){fim}|{_PALAVRA}\b)")


PORCENTAGEM = re.compile(rf"(?P<n>{_NUMERO})\s*(?:%|(?:por cento|por ciento|per ?cent|pour ?cent)\b)", re.I)


def simbolo_antes(idioma: str, moeda: str) -> bool:
    return (idioma == "pt-BR" or (idioma == "en" and moeda not in _INGLES_SIMBOLO_DEPOIS)
            or (idioma == "es" and moeda in _ESPANHOL_SIMBOLO_ANTES))


def decimal(idioma: str, moeda: str, dinheiro: bool = True) -> str:
    if idioma == "fr" and moeda == "CHF":
        return "." if dinheiro else ","
    ponto = moeda not in _INGLES_COM_VIRGULA if idioma == "en" else idioma == "es" and moeda in _ESPANHOL_COM_PONTO
    return "." if ponto else ","


def ler_numero(t: str, dec: str) -> tuple[float, int]:
    """(valor, casas decimais escritas)"""
    t = re.sub(_ESPACO, "", t).replace("." if dec == "," else ",", "").replace(dec, ".")
    try:
        return float(t), len(t.partition(".")[2])
    except ValueError:  # "1,2,3"
        return float("nan"), 0


@dataclass
class Valor:
    texto: str
    valor: float
    casas: int
    escala: int = 1  # 1000 em "12 mil"
    moedas: frozenset[str] = frozenset()

    def bate(self, base: list[float]) -> bool:
        """Aceita o número arredondado para as casas escritas: 1.234,56 vira "1.235" ou "1,2 mil"."""
        return any(abs(abs(b) / self.escala - self.valor) <= 0.5 * 10**-self.casas + 1e-6 for b in base)


def _moedas(simbolo: str) -> set[str]:
    if simbolo in SIMBOLOS:
        return SIMBOLOS[simbolo]
    return {simbolo} if simbolo in MOEDAS else next(m for p, m in PALAVRAS.items() if re.fullmatch(p, simbolo, re.I))


def _escala(t: str | None) -> int:
    t = (t or "").strip()
    return 1 if not t else 10**6 if t == "M" or re.match(r"mil(h|l[ioó])", t, re.I) else 1000


def valores(texto: str, idioma: str, moeda: str) -> list[Valor]:
    return [Valor(m[0].strip(), *ler_numero(m["n1"] or m["n2"], decimal(idioma, moeda)), _escala(m["e1"] or m["e2"]),
                  frozenset(_moedas(m["antes"] or m["depois"]))) for m in _dinheiro(simbolo_antes(idioma, moeda)).finditer(texto)]


def porcentagens(texto: str, idioma: str, moeda: str) -> list[Valor]:
    return [Valor(m[0].strip(), *ler_numero(m["n"], decimal(idioma, moeda, dinheiro=False))) for m in PORCENTAGEM.finditer(texto)]


def exemplo(idioma: str, moeda: str) -> str:
    """Como escrever um valor no texto, do jeito que o dashboard mostra."""
    s, dec = _NO_EXEMPLO.get(moeda, moeda), decimal(idioma, moeda)
    # no país da moeda, o dólar e o peso são só "$"
    if moeda in {"en": {"USD", "CAD", "AUD", "NZD", "SGD"}, "es": {"USD", "MXN", "ARS", "CLP", "COP", "UYU"}, "fr": {"CAD"}}.get(idioma, ()):
        s = "$"
    elif s.endswith("$") and moeda != "BRL" and idioma in ("es", "fr"):
        s = moeda if idioma == "es" else f"${moeda[:2]}"
    milhar = " " if idioma in ("fr", "pt-PT") else "," if dec == "." else "."
    n = f"1{milhar}234{dec}56"
    if not simbolo_antes(idioma, moeda):
        return f"{n} {s}"
    return f"{s} {n}" if s.isalpha() or idioma == "pt-BR" else s + n


# --- frases que não dizem nada, promessas e indicação de investimento ------------------------------------------------
# conferidas no texto sem acento, menos `contagem`

@dataclass
class Regras:
    contagem: re.Pattern
    cliches: list[str]
    reserva: str  # só é clichê se não vier um valor depois
    promessas: list[str]
    investimentos: list[str]  # só no campo `fazer`


# entre o número e a palavra pode vir adjetivo ("12 small purchases"), mas não outra unidade ("3 months of purchases")
def _contagem(palavras: str, unidades: str = "") -> re.Pattern:
    meio = rf"(?:(?!(?:{unidades})\b)[^\W\d]+ ){{0,2}}" if unidades else ""
    return re.compile(rf"\b(\d+) {meio}({palavras})\b", re.I)


# produtos de investimento têm o mesmo nome em qualquer idioma. Sigla que também é palavra ou nome de gente só vale em maiúsculas
_COMUNS = [r"\b(cdbs?|lcis?|lcas?|bitcoin|cripto\w*|crypto\w*|fiis?|etfs?|tesouro (selic|direto|ipca|prefixado))\b",
           r"\b(certificados de aforro|letras del tesoro|livret a|assurance[- ]vie|premium bonds?|gilts?|treasury (bills?|notes?|bonds?)|i bonds?|roth)\b",
           r"\b401\(k\)|(?-i:\b(PPR|PIAS|LDDS|LEP|PEL|PEA|PER|SCPI|ISAs?|SIPPs?|IRAs?|HSAs?|TIPS)\b)"]
_PT = Regras(
    _contagem("compras?|cobranças?|pedidos?|parcelas?|prestaç(?:ão|ões)|assinaturas?|subscriç(?:ão|ões)|dívidas?|contratos?|lançamentos?|corridas?|saídas?"),
    [r"acompanh\w+ (de perto )?(os |seus )+gastos", r"mante\w+ o foco", r"considere (gastar|economizar|poupar|reduzir|cortar)",
     r"(economiz|gast|poup)\w+ (mais|menos)( em| com|\.|$)", r"(gastos|compras) desnecessari", r"control\w+ (melhor )?(os |seus )+gastos",
     r"repens\w+ (os |seus )+(gastos|habitos)", r"educacao financeira", r"pequenas mudancas", r"fique (de olho|atent)"],
    r"(crie|criar|monte|montar|comece|comecar) uma reserva",
    [r"vai (economizar|poupar|sobrar)", r"(economia|poupanca) garantida", r"garant\w+ (uma )?(economia|poupanca)"],
    [*_COMUNS, r"\b(fundos? imobiliarios?|certificados? de aforro|depositos? a prazo|ppr)\b", r"\binvist\w* em\b"])
REGRAS = {
    "pt-BR": _PT, "pt-PT": _PT,
    "en": Regras(
        _contagem("purchases?|charges?|orders?|installments?|instalments?|subscriptions?|debts?|loans?|transactions?|rides?|trips?|outings?|visits?",
                  "months?|weeks?|days?|years?|of|in|and|to|largest|biggest|highest|main|last|next"),
        [r"(track|monitor|watch|keep an eye on) (closely )?(your |all )*(spending|expenses)", r"stay (focused|on track)", r"consider (spending|saving|reducing|cutting)",
         r"\b(spend|save) (more|less)( on| with|\.|$)", r"unnecessary (spending|expenses|purchases)", r"control (your )?(spending|expenses)",
         r"rethink (your )?(spending|expenses|habits)", r"financial education", r"small changes", r"\bbe mindful\b|keep an eye out"],
        r"(build|start|create|set up) (an?|your) (emergency fund|reserve|rainy day fund)",
        [r"('ll|’ll|\bwill|\bgoing to) save\b", r"guaranteed savings?", r"guarante\w+ (you )?(a )?savings?"],
        [*_COMUNS, r"\b(treasury (bonds?|bills?)|index funds?|stocks|shares|mutual funds?|reits?|certificates? of deposit)\b", r"\binvest\w* in\b"]),
    "es": Regras(
        _contagem("compras?|cobros?|cargos?|pedidos?|cuotas?|plazos?|suscripci(?:ón|ones)|deudas?|contratos?|préstamos?|movimientos?|viajes?|carreras?|salidas?",
                  "mes|meses|semanas?|días?|años?|de|en|y|a|mayores|principales|últim[oa]s|próxim[oa]s"),
        [r"(sigue|seguir|vigila|vigilar|controla|controlar) (de cerca |mejor )?(tus |los )+gastos", r"mant\w+ el (enfoque|foco)", r"considera (gastar|ahorrar|reducir|recortar)",
         r"\b(ahorr|gast)\w+ (mas|menos)( en| con|\.|$)", r"(gastos|compras) innecesari", r"replante\w+ (tus |los )+(gastos|habitos)", r"educacion financiera",
         r"pequenos cambios", r"(estate|mantente) (atent|al tanto)"],
        r"(crea|crear|arma|armar|empieza|empezar) (una reserva|un fondo de emergencia)",
        [r"\b(vas?|van) a ahorrar|\bahorrara[sn]?\b", r"ahorro garantizado", r"garantiz\w+ (un )?ahorro"],
        [*_COMUNS, r"\b(letras del tesoro|cetes|fondos? (indexados?|de inversion)|(comprar?|en) acciones|depositos? a plazo|plazos? fijos?)\b", r"\b(invert|inviert|invirt)\w* en\b"]),
    "fr": Regras(
        _contagem("achats?|prélèvements?|débits?|paiements?|commandes?|échéances?|mensualités?|abonnements?|dettes?|contrats?|crédits?|opérations?|courses?|trajets?|sorties?",
                  "mois|semaines?|jours?|ans?|années?|de|en|et|à|plus|principa(?:ux|les)|derni[eè]re?s|prochaine?s"),
        [r"(suiv|surveill|control|maitris)\w+ (de pres )?(vos |tes |les )+depenses", r"rest\w+ (concentre|attenti|vigilant)", r"envisagez de (depenser|economiser|reduire|couper)",
         r"\b(depens|economis)\w+ (plus|moins)( en| sur| pour|\.|$)", r"(depenses|achats) inutiles", r"repens\w+ (vos |tes |les )+(depenses|habitudes)", r"education financiere",
         r"petits changements"],
        r"(cree|constitu|commence|demarre)\w* (une reserve|une epargne de precaution|un fonds d.urgence)",
        [r"(allez|vas|va) economiser|economiser(ez|as?)\b|permettra d.economiser", r"economies? garanties?", r"garanti\w* (une |des )?economies?"],
        [*_COMUNS, r"\b(livret a|assurance[- ]vie|obligations|scpi|fonds indiciels?|actions (en bourse|cotees)|plan d.epargne en actions)\b", r"\binvesti\w* (dans|en)\b"]),
}


def frases_ruins(titulo: str, aconteceu: str, fazer: str, idioma: str, moeda: str) -> list[str]:
    r = REGRAS[idioma]
    tudo, acao = sem_acentos(f"{titulo}. {aconteceu} {fazer}"), sem_acentos(fazer)

    def achar(o_que: str, padroes: list[str], texto: str) -> list[str]:
        return [f"{o_que}: '{m[0].strip()}'" for p in padroes if (m := re.search(p, texto, re.I))]

    m = re.search(r.reserva, tudo, re.I)
    reserva = [f"frase genérica: '{m[0].strip()}'"] if m and not valores(tudo[m.end():], idioma, moeda) else []
    return [*achar("frase genérica", r.cliches, tudo), *reserva, *achar("promessa", r.promessas, tudo),
            *achar("indicação de investimento", r.investimentos, acao)]


def frases(texto: str) -> int:
    return len(re.split(r"(?<=[.!?])\s+(?=[¿¡«\"“]?\s?[A-ZÀ-ÖØ-Þ])", texto.strip()))
