"""Cadastros iniciais de cada país, e os itens que a pessoa cria, muda ou tira depois.

    uv run python taxonomia.py pais                      itens próprios do país da pessoa, para conferir com ela o que falta e o que sobra
    uv run python taxonomia.py criar despesa --categoria "..." --nome "..." --segmento "..." --periodicidade "..." [--essencial] --descricao "..."
    uv run python taxonomia.py criar receita --categoria "..." --nome "..." --periodicidade "..." --tipo-renda "..." --descricao "..."
    uv run python taxonomia.py criar investimento --categoria "<classe>" --nome "..." --risco "..." [--reserva] --descricao "..."
                                                         [--liquidez "..."] [--tributacao "..."] [--garantia "..."]
    uv run python taxonomia.py mudar "<nome>" [--novo-nome "..."] [--segmento "..."] [--periodicidade "..."] [--essencial sim|nao] [--descricao "..."]
                                                         investimento: --novo-nome, --descricao, --tributacao "..." e --garantia "..."
    uv run python taxonomia.py mudar "<nome>" --juntar-em "<outra>"      o que era de uma passa para a outra, e a primeira sai
                                                         mostra o que muda; com --aplicar no fim, grava
    uv run python taxonomia.py tirar "<nome>"

- Categorias, classes e grupos são os mesmos em todo país: as contas dependem deles. O que muda são as subcategorias, os tipos de
  investimento, as descrições e as regras iniciais.
- modelos/cadastros/ é o Brasil. modelos/paises.json diz o que tirar, mudar e pôr: primeiro `neutro`, que vale fora do Brasil, e depois o
  país. País sem lista própria fica só com o `neutro`.
- Nomes e códigos vão escritos como estão nos arquivos da pessoa. Item em uso não sai: o lançamento ficaria sem categoria.
- Mudar um nome muda junto as regras, as confirmações, o orçamento, as dívidas e os lançamentos já importados. Item bloqueado, ou que as
  contas do programa procuram pelo nome (DO_PROGRAMA), não muda de nome nem sai.

Este arquivo é o mesmo no app e no plugin. O app não tem modelos/: lá só servem criar, mudar e tirar.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import Counter
from decimal import Decimal
from functools import lru_cache

from classificar import _ler
from mascara import mascarar
from normalizar import ARQ, CADASTROS, COLUNAS, LANCAMENTOS, RAIZ, ler_csv, sem_acentos

MODELOS = RAIZ / "modelos"
CHAVE = {"categorias": "categoria", "subcategorias": "subcategoria", "classes_investimento": "classe", "tipos_investimento": "tipo",
         "movimentacoes": "movimentacao"}
GRUPO = {"subcategorias": "categoria", "tipos_investimento": "classe", "movimentacoes": "grupo"}  # onde o item novo entra na lista
PERIODICIDADES = ("Fixa", "Variável", "Sazonal")
SEGMENTOS = ("Essenciais", "Necessários", "Supérfluos")
TIPOS_DE_RENDA = ("Ativa", "Passiva", "Benefício", "Extraordinária")
RISCOS = ("Baixo", "Baixo a médio", "Médio", "Médio a alto", "Alto", "Muito alto")
# as contas do Python ou do dashboard procuram estes itens pelo nome; test_taxonomia.py confere com o código
DO_PROGRAMA = {
    "Outras despesas", "Outras receitas",  # recebem o que não tem lugar
    "Salário", "Pró-labore", "Consignado", "Juros e rotativo do cartão", "Juros e multas por atraso", "Cheque especial", "Tarifas bancárias",
    "Delivery", "Restaurantes, bares e cafés", "Supermercado e Açougue", "Feira e Hortifruti", "Plano de saúde", "Seguro de vida e acidentes",
    # movimentações que não são bloqueadas
    "Pix de terceiros", "Transferência de terceiros", "Cashback sem compra",
    # investimentos: FGC, liquidez, risco e imposto
    "CDB pós-fixado", "CDB prefixado", "CDB IPCA+", "RDB", "LC", "LCI", "LCA", "LF", "LIG", "Poupança", "COE", "CRA", "CRI", "FIDC", "Debênture",
    "Debênture incentivada", "Empréstimo entre pessoas", "ETF de renda fixa", "FII de papel", "FII de tijolo", "Fundo de ações", "Imóvel para alugar", "Ouro",
}
COM_CATEGORIA = ("regras.csv", "confirmacoes.csv", "orcamento.csv", "dividas.csv", "lancamentos_manuais.csv")  # guardam categoria e subcategoria


# ---------- cadastros iniciais de um país ----------


@lru_cache
def paises() -> dict[str, dict]:
    return json.loads((MODELOS / "paises.json").read_text(encoding="utf-8"))


def tem_lista(pais: str) -> bool:
    return pais == "BR" or pais in paises().keys() - {"neutro"}


def camadas(pais: str) -> list[dict]:
    return [] if pais == "BR" else [paises()["neutro"], *([paises()[pais]] if tem_lista(pais) else [])]


def cadastros_de(pais: str) -> dict[str, tuple[list[str], list[dict[str, str]]]]:
    """{radical do arquivo: (colunas, linhas)} em português do Brasil. Nome errado em paises.json é erro, não silêncio."""
    out = {}
    for m in sorted((MODELOS / "cadastros").glob("*.csv")):
        with m.open(newline="", encoding="utf-8") as f:
            leitor = csv.DictReader(f)
            linhas = list(leitor)
        colunas = list(leitor.fieldnames or [])
        for c in camadas(pais):
            linhas = _aplicar(m.stem, linhas, c)
        if m.stem == "subcategorias" and pais != "BR":  # o tratamento é o do imposto de renda brasileiro
            linhas = [l | {"tratamento_ir": ""} for l in linhas]
        if m.stem == "regras" and pais != "BR":
            linhas = _regras(pais, {l["criada_em"] for l in linhas})
        out[m.stem] = (colunas, [{c: l.get(c, "") for c in colunas} for l in linhas])
    return out


def _aplicar(arquivo: str, linhas: list[dict[str, str]], camada: dict) -> list[dict[str, str]]:
    if arquivo not in CHAVE:
        return linhas
    chave = CHAVE[arquivo]
    nomes = {l[chave] for l in linhas}
    tirar = set(camada["tirar"].get(arquivo, []))
    mudar = {n: campos for ns, campos in camada["mudar"].get(arquivo, {}).items() for n in ns.split("|")}
    if faltam := (tirar | mudar.keys()) - nomes:
        raise ValueError(f"paises.json: {arquivo} não tem {sorted(faltam)}")
    grupos = camada["mudar"].get("grupos", {}) if arquivo == "movimentacoes" else {}
    out = [l | mudar.get(l[chave], {}) | grupos.get(l.get("grupo", ""), {}) for l in linhas if l[chave] not in tirar]
    for novo in camada["por"].get(arquivo, []):
        if novo[chave] in {l[chave] for l in out}:
            raise ValueError(f"paises.json: {novo[chave]} repetido")
        onde = _depois_do_grupo(out, novo, GRUPO[arquivo])
        base = {"bloqueada": "nao", "bloqueado": "nao"}
        if arquivo == "movimentacoes":
            base["descricao_grupo"] = out[onde - 1]["descricao_grupo"]
        out.insert(onde, base | novo)
    return out


def _depois_do_grupo(linhas: list[dict[str, str]], novo: dict[str, str], grupo: str) -> int:
    return max((i + 1 for i, l in enumerate(linhas) if l[grupo] == novo[grupo]), default=len(linhas))


def _regras(pais: str, datas: set[str]) -> list[dict[str, str]]:
    """As regras do Brasil têm lojas e textos de banco brasileiros; fora dele valem só as listadas para o país."""
    return [dict(contem=contem, valor="", tipo="movimentacao" if c == "Cartões" else "despesa", categoria=c, subcategoria=s,
                 prioridade=str(prioridade), criada_em=max(datas), observacao="Regra inicial")
            for camada in camadas(pais) for contem, c, s, prioridade in camada["por"].get("regras", [])]


def itens_do_pais(pais: str) -> dict[str, list[dict[str, str]]]:
    """O que o país tem e o Brasil não tem."""
    brasil, daqui = cadastros_de("BR"), cadastros_de(pais)
    return {a: [l for l in daqui[a][1] if l[CHAVE[a]] not in {b[CHAVE[a]] for b in brasil[a][1]}] for a in ("subcategorias", "tipos_investimento")}


# ---------- itens da pessoa ----------


def _arquivo(nome: str):
    return CADASTROS / ARQ.arquivo(nome)


def _gravar(nome: str, linhas: list[dict[str, str]]) -> None:
    """Com as colunas que o arquivo já tem."""
    ARQ.gravar(_arquivo(nome), list(_ler(nome)[0]), linhas)


def _codigo(valor: str, validos, o_que: str) -> str:
    """Aceita o código como está no arquivo da pessoa ou em português."""
    for v in (ARQ.dentro(valor), valor):
        if v in validos:
            return v
    raise SystemExit(f"{o_que}: {valor!r} não existe. Use um destes: {', '.join(ARQ.fora(v) for v in validos)}")


def _igual(texto: str) -> str:
    return " ".join(sem_acentos(texto).lower().split())


def nome_novo(nome: str, existentes: list[str]) -> str:
    """Nome como vai para dentro. Recusa repetido, inclusive com o nome que aparece na tela, e o que quebraria os outros arquivos."""
    nome = " ".join(mascarar(nome).split())
    if not 2 <= len(nome) <= 60 or any(c in nome for c in "/›=|"):
        raise SystemExit("O nome precisa ter de 2 a 60 letras, sem / › = |")
    for e in existentes:
        if _igual(nome) in {_igual(ARQ.fora(e)), _igual(ARQ.nome_na_tela(e))}:
            raise SystemExit(f"Já existe: {ARQ.fora(e)}")
    return ARQ.dentro(nome)


def criar(o_que: str, categoria: str, nome: str, descricao: str, segmento: str = "", periodicidade: str = "", essencial: bool = False,
          tipo_renda: str = "", risco: str = "", reserva: bool = False, liquidez: str = "", tributacao: str = "", garantia: str = "") -> dict[str, str]:
    descricao = mascarar(descricao.strip())
    if not descricao:
        raise SystemExit("Falta a descrição: o que entra neste item.")
    if o_que == "investimento":
        linhas = _ler("tipos_investimento.csv")
        classe = _codigo(categoria, [c["classe"] for c in _ler("classes_investimento.csv")], "classe")
        novo = dict(classe=classe, tipo=nome_novo(nome, [l["tipo"] for l in linhas]), indexador="", liquidez_tipica=liquidez,
                    risco=_codigo(risco, RISCOS, "risco"), pode_compor_reserva="Sim" if reserva else "Não", tributacao=tributacao, garantia=garantia,
                    bloqueado="nao", descricao=descricao)
        linhas.insert(_depois_do_grupo(linhas, novo, "classe"), novo)
        _gravar("tipos_investimento.csv", linhas)
        return novo
    linhas = _ler("subcategorias.csv")
    cat = _codigo(categoria, [c["categoria"] for c in _ler("categorias.csv") if c["tipo"] == o_que], f"categoria de {o_que}")
    movimentacoes = [m["movimentacao"] for m in _ler("movimentacoes.csv")]
    novo = dict(tipo=o_que, categoria=cat, subcategoria=nome_novo(nome, [l["subcategoria"] for l in linhas] + movimentacoes),
                periodicidade=_codigo(periodicidade, PERIODICIDADES, "periodicidade"), tratamento_ir="", bloqueada="nao", descricao=descricao)
    if o_que == "despesa":
        if cat == "Dívidas":  # o segmento Dívidas é só desta categoria, e parcela de dívida nunca é custo essencial
            novo |= dict(segmento="Dívidas", custo_essencial="nao")
        else:
            novo |= dict(segmento=_codigo(segmento, SEGMENTOS, "segmento"), custo_essencial="sim" if essencial else "nao")
    else:
        renda = _codigo(tipo_renda, TIPOS_DE_RENDA, "tipo de renda")
        novo |= dict(tipo_renda=renda, entra_receita_prevista=_prevista(renda, novo["periodicidade"]),
                     entra_regua_50_30_20="Não" if renda == "Extraordinária" else "Sim", renda_passiva="Sim" if renda == "Passiva" else "Não")
    linhas.insert(_depois_do_grupo(linhas, novo, "categoria"), novo)
    _gravar("subcategorias.csv", linhas)
    return novo


def _prevista(renda: str, periodicidade: str) -> str:
    """entra_receita_prevista de um item criado pela pessoa."""
    return "Não" if renda == "Extraordinária" else {"Fixa": "Sim", "Variável": "Se recorrente", "Sazonal": "Sim, à parte"}[periodicidade]


def achar(nome: str) -> tuple[str, dict[str, str]]:
    """(arquivo, linha) da subcategoria, movimentação ou tipo de investimento com esse nome."""
    for arquivo in ("subcategorias.csv", "movimentacoes.csv", "tipos_investimento.csv"):
        chave = CHAVE[arquivo.removesuffix(".csv")]
        for l in _ler(arquivo):
            if _igual(nome) in {_igual(ARQ.fora(l[chave])), _igual(l[chave]), _igual(ARQ.nome_na_tela(l[chave]))}:
                return arquivo, l
    raise SystemExit(f"Não existe subcategoria, movimentação nem tipo de investimento {nome!r}")


def _lugar(item: dict[str, str]) -> tuple[str, str]:
    """(categoria, subcategoria) como ficam nos lançamentos."""
    return (item["grupo"], item["movimentacao"]) if "movimentacao" in item else (item["categoria"], item["subcategoria"])


def _par(l: dict[str, str]) -> tuple[str, str]:
    return l.get("categoria") or "", l.get("subcategoria") or ""


def usos(item: dict[str, str], investimento: bool) -> Counter[str]:
    """Onde o item já aparece: {arquivo: quantidade}."""
    n: Counter[str] = Counter()
    if investimento:
        n[ARQ.arquivo("ativos.csv")] = sum(a["tipo"] == item["tipo"] for a in _ler("ativos.csv"))
        return +n
    par = _lugar(item)
    for nome in COM_CATEGORIA:
        n[ARQ.arquivo(nome)] = sum(_par(l) == par for l in _ler(nome))
    n[ARQ.pasta("lancamentos")] = sum(_par(l) == par for p in LANCAMENTOS.glob("*.csv") for l in ler_csv(p))
    return +n


def _livre(arquivo: str, item: dict[str, str]) -> None:
    """Para se o item não pode mudar de nome nem sair."""
    nome = item[CHAVE[arquivo.removesuffix(".csv")]]
    if (item.get("bloqueada") or item.get("bloqueado")) == "sim":
        raise SystemExit(f"{ARQ.fora(nome)} é fixo: não muda de nome nem sai.")
    if nome in DO_PROGRAMA:
        raise SystemExit(f"{ARQ.fora(nome)} é fixo: as contas do EconoWise procuram por esse nome. Dá para mudar o segmento, a periodicidade e a descrição.")


def tirar(nome: str) -> dict[str, str]:
    arquivo, item = achar(nome)
    if arquivo == "movimentacoes.csv":
        raise SystemExit(f"{nome} é uma movimentação: não sai.")
    _livre(arquivo, item)
    if onde := usos(item, arquivo == "tipos_investimento.csv"):
        raise SystemExit(f"{nome} está em uso ({', '.join(f'{a}: {q}' for a, q in onde.items())}). Junte com outra antes: mudar \"{nome}\" --juntar-em \"<outra>\".")
    _gravar(arquivo, [l for l in _ler(arquivo) if l != item])
    return item


def _somar_orcamento(linhas: list[dict[str, str]], de: tuple[str, str], para: tuple[str, str]) -> list[dict[str, str]]:
    """Os valores de `de` somam nos de `para`, mês a mês: cada linha vale do seu começo até a próxima da mesma subcategoria."""
    antigas, resto = [l for l in linhas if _par(l) in (de, para)], [l for l in linhas if _par(l) not in (de, para)]

    def vale(par: tuple[str, str], dia: str) -> Decimal:
        l = max((l for l in antigas if _par(l) == par and l["vigencia_inicio"] <= dia), key=lambda l: l["vigencia_inicio"], default=None)
        return Decimal(l["valor_mensal"] or 0) if l else Decimal(0)

    dias = sorted({l["vigencia_inicio"] for l in antigas})
    return resto + [antigas[0] | dict(categoria=para[0], subcategoria=para[1], valor_mensal=f"{vale(de, d) + vale(para, d):.2f}", vigencia_inicio=d) for d in dias]


def _passar(de: tuple[str, str], para: tuple[str, str], campos: dict[str, str]) -> None:
    """Troca `de` por `para` em tudo que já foi gravado. `campos`: segmento e periodicidade, copiados em cada lançamento."""
    if de != para:
        for nome in COM_CATEGORIA:
            linhas = _ler(nome)
            if not any(_par(l) == de for l in linhas):
                continue
            if nome == "orcamento.csv" and any(_par(l) == para for l in linhas):
                linhas = _somar_orcamento(linhas, de, para)
            ARQ.gravar(_arquivo(nome), list(linhas[0]), [l | dict(categoria=para[0], subcategoria=para[1]) if _par(l) == de else l for l in linhas])
    for p in sorted(LANCAMENTOS.glob("*.csv")):
        linhas = ler_csv(p)
        if any(_par(l) == de for l in linhas):
            ARQ.gravar(p, COLUNAS, [l | campos | dict(categoria=para[0], subcategoria=para[1]) if _par(l) == de else l for l in linhas])


def mudar(nome: str, novo_nome: str = "", segmento: str = "", periodicidade: str = "", essencial: str = "", descricao: str = "", juntar_em: str = "",
          tributacao: str = "", garantia: str = "", aplicar: bool = False) -> tuple[dict[str, str], dict[str, str], Counter[str]]:
    """(como era, como fica, onde aparece). Com `juntar_em`, "como fica" é a linha da outra subcategoria."""
    arquivo, item = achar(nome)
    investimento, movimentacao = arquivo == "tipos_investimento.csv", arquivo == "movimentacoes.csv"
    chave = CHAVE[arquivo.removesuffix(".csv")]
    if not any((novo_nome, segmento, periodicidade, essencial, descricao, juntar_em, tributacao, garantia)):
        raise SystemExit("Diga o que muda.")
    linhas, onde = _ler(arquivo), usos(item, investimento)
    if juntar_em:
        if novo_nome or segmento or periodicidade or essencial or descricao or tributacao or garantia:
            raise SystemExit("--juntar-em vai sozinho: a outra subcategoria fica como está.")
        _livre(arquivo, item)
        no_arquivo, outra = achar(juntar_em)
        if investimento or movimentacao or no_arquivo != arquivo or outra["tipo"] != item["tipo"] or outra == item:
            raise SystemExit("Só dá para juntar duas subcategorias diferentes do mesmo tipo: duas de despesa ou duas de receita.")
        if outra["categoria"] != "Dívidas" and any(_par(d) == _lugar(item) for d in _ler("dividas.csv")):
            raise SystemExit(f"{ARQ.fora(item[chave])} está em {ARQ.arquivo('dividas.csv')}: só junta com outra da categoria {ARQ.fora('Dívidas')}.")
        if aplicar:
            _passar(_lugar(item), _lugar(outra), {c: outra[c] for c in ("segmento", "periodicidade")})
            _gravar(arquivo, [l for l in linhas if l != item])
        return item, outra, onde
    novo = dict(item)
    if descricao:
        novo["descricao_grupo" if movimentacao else "descricao"] = mascarar(descricao.strip())
    if novo_nome:
        _livre(arquivo, item)
        existentes = [l[CHAVE[a]] for a in ("subcategorias", "movimentacoes", "tipos_investimento") for l in _ler(f"{a}.csv") if l != item]
        novo[chave] = nome_novo(novo_nome, existentes)
    if (segmento or periodicidade or essencial) and (investimento or movimentacao):
        raise SystemExit("Segmento, periodicidade e custo essencial são só das subcategorias.")
    if (tributacao or garantia) and not investimento:
        raise SystemExit("Tributação e garantia são só dos tipos de investimento.")
    novo |= {k: mascarar(v.strip()) for k, v in (("tributacao", tributacao), ("garantia", garantia)) if v}
    if segmento or essencial:
        if item["tipo"] != "despesa" or item["categoria"] == "Dívidas":
            raise SystemExit("Segmento e custo essencial são só das despesas, menos as dívidas: a parcela tem o segmento dela e nunca é custo essencial.")
        novo |= {"segmento": _codigo(segmento, SEGMENTOS, "segmento")} if segmento else {}
        novo |= {"custo_essencial": _codigo(essencial, ("sim", "nao"), "custo essencial")} if essencial else {}
    if periodicidade:
        novo["periodicidade"] = _codigo(periodicidade, PERIODICIDADES, "periodicidade")
        if item["tipo"] == "receita" and novo["periodicidade"] != item["periodicidade"]:
            novo["entra_receita_prevista"] = _prevista(item["tipo_renda"], novo["periodicidade"])
    if aplicar:
        _gravar(arquivo, [novo if l == item else l for l in linhas])
        if investimento:
            if novo["tipo"] != item["tipo"] and onde:
                ativos = _ler("ativos.csv")
                _gravar("ativos.csv", [a | {"tipo": novo["tipo"]} if a["tipo"] == item["tipo"] else a for a in ativos])
        else:
            _passar(_lugar(item), _lugar(novo), {} if movimentacao else {c: novo[c] for c in ("segmento", "periodicidade")})
    return item, novo, onde


# ---------- comandos ----------


def _mostrar_mudanca(antes: dict[str, str], depois: dict[str, str], onde: Counter[str], juntar: bool) -> None:
    fora = lambda c, v: (v if c in ("descricao", "descricao_grupo", "tributacao", "garantia") else ARQ.fora(v)) or "(vazio)"  # noqa: E731
    if juntar:
        print(f"{' › '.join(map(ARQ.fora, _lugar(antes)))} sai, e o que era dela vai para {' › '.join(map(ARQ.fora, _lugar(depois)))}")
    for c in [] if juntar else [c for c in antes if antes[c] != depois[c]]:
        print(f"{c}: {fora(c, antes[c])} → {fora(c, depois[c])}")
    print(f"Já aparece em: {', '.join(f'{a} ({q})' for a, q in onde.items()) or 'nenhum lugar'}")


def _mostrar_pais() -> None:
    if not MODELOS.is_dir():
        raise SystemExit("Só o plugin tem as listas de cada país.")
    if not ARQ.pais:
        print("PAÍS NÃO INFORMADO: pergunte e grave com idioma.py mudar --pais <código>.")
    elif not tem_lista(ARQ.pais):
        print(f"PAÍS SEM LISTA PRÓPRIA ({ARQ.pais}): a pessoa tem só os itens neutros. Pergunte por imposto, benefício, conta e investimento do país dela.")
    atuais = {ARQ.fora(l["subcategoria"]) for l in _ler("subcategorias.csv")} | {ARQ.fora(l["tipo"]) for l in _ler("tipos_investimento.csv")}
    itens = itens_do_pais(ARQ.pais or "neutro")
    for titulo, arquivo in (("Subcategorias", "subcategorias"), ("Tipos de investimento", "tipos_investimento")):
        print(f"{titulo} próprias do país:" if arquivo == "subcategorias" else f"{titulo} próprios do país:")
        for l in itens[arquivo]:
            nome = ARQ.fora(l[CHAVE[arquivo]])
            print(f"  {ARQ.fora(l[GRUPO[arquivo]])} › {nome}: {ARQ.texto_livre(l['descricao'])}{'' if nome in atuais else ' (a pessoa não tem)'}")


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("pais")
    c = sub.add_parser("criar")
    c.add_argument("o_que", choices=["despesa", "receita", "investimento"])
    c.add_argument("--categoria", required=True, help="categoria ou, em investimento, a classe")
    c.add_argument("--nome", required=True)
    c.add_argument("--descricao", required=True)
    for op in ("segmento", "periodicidade", "tipo-renda", "risco", "liquidez", "tributacao", "garantia"):
        c.add_argument(f"--{op}", default="")
    c.add_argument("--essencial", action="store_true", help="entra no Custo de Vida")
    c.add_argument("--reserva", action="store_true", help="serve para a reserva de emergência")
    m = sub.add_parser("mudar")
    m.add_argument("nome")
    for op in ("novo-nome", "segmento", "periodicidade", "descricao", "juntar-em", "tributacao", "garantia"):
        m.add_argument(f"--{op}", default="")
    m.add_argument("--essencial", default="", help="sim ou nao")
    m.add_argument("--aplicar", action="store_true")
    sub.add_parser("tirar").add_argument("nome")
    a = ap.parse_args(argv)
    if a.cmd == "pais":
        _mostrar_pais()
    elif a.cmd == "mudar":
        _mostrar_mudanca(*mudar(**{k: v for k, v in vars(a).items() if k != "cmd"}), bool(a.juntar_em))
        print("Gravado." if a.aplicar else "Simulação. Para gravar, repita com --aplicar.")
    elif a.cmd == "tirar":
        tirar(a.nome)
        print(f"Tirei: {a.nome}")
    else:
        n = criar(**{k: v for k, v in vars(a).items() if k != "cmd"})
        print(f"Criei: {ARQ.fora(n.get('classe') or n['categoria'])} › {ARQ.fora(n['tipo'] if a.o_que == 'investimento' else n['subcategoria'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
