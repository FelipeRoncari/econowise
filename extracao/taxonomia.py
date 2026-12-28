"""Cadastros iniciais de cada país, e os itens que a pessoa cria ou tira depois.

    uv run python taxonomia.py pais                      itens próprios do país da pessoa, para conferir com ela o que falta e o que sobra
    uv run python taxonomia.py criar despesa --categoria "..." --nome "..." --segmento "..." --periodicidade "..." [--essencial] --descricao "..."
    uv run python taxonomia.py criar receita --categoria "..." --nome "..." --periodicidade "..." --tipo-renda "..." --descricao "..."
    uv run python taxonomia.py criar investimento --categoria "<classe>" --nome "..." --risco "..." [--reserva] --descricao "..."
                                                         [--liquidez "..."] [--tributacao "..."] [--garantia "..."]
    uv run python taxonomia.py tirar "<nome>"

- Categorias, classes e grupos são os mesmos em todo país: as contas dependem deles. O que muda são as subcategorias, os tipos de
  investimento, as descrições e as regras iniciais.
- modelos/cadastros/ é o Brasil. modelos/paises.json diz o que tirar, mudar e pôr: primeiro `neutro`, que vale fora do Brasil, e depois o
  país. País sem lista própria fica só com o `neutro`.
- Nomes e códigos vão escritos como estão nos arquivos da pessoa. Item em uso não sai: o lançamento ficaria sem categoria.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import Counter
from functools import lru_cache

from classificar import _ler
from mascara import mascarar
from normalizar import ARQ, CADASTROS, LANCAMENTOS, RAIZ, ler_csv, sem_acentos

MODELOS = RAIZ / "modelos"
CHAVE = {"categorias": "categoria", "subcategorias": "subcategoria", "classes_investimento": "classe", "tipos_investimento": "tipo",
         "movimentacoes": "movimentacao"}
GRUPO = {"subcategorias": "categoria", "tipos_investimento": "classe", "movimentacoes": "grupo"}  # onde o item novo entra na lista
PERIODICIDADES = ("Fixa", "Variável", "Sazonal")
SEGMENTOS = ("Essenciais", "Necessários", "Supérfluos")
TIPOS_DE_RENDA = ("Ativa", "Passiva", "Benefício", "Extraordinária")
RISCOS = ("Baixo", "Baixo a médio", "Médio", "Médio a alto", "Alto", "Muito alto")
DESTINO_PADRAO = {"Outras despesas", "Outras receitas"}  # recebem o que não tem lugar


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
    colunas = cadastros_de("BR")[nome.removesuffix(".csv")][0]
    ARQ.gravar(_arquivo(nome), colunas, linhas)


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
        extra = renda == "Extraordinária"
        prevista = "Não" if extra else {"Fixa": "Sim", "Variável": "Se recorrente", "Sazonal": "Sim, à parte"}[novo["periodicidade"]]
        novo |= dict(tipo_renda=renda, entra_receita_prevista=prevista, entra_regua_50_30_20="Não" if extra else "Sim",
                     renda_passiva="Sim" if renda == "Passiva" else "Não")
    linhas.insert(_depois_do_grupo(linhas, novo, "categoria"), novo)
    _gravar("subcategorias.csv", linhas)
    return novo


def usos(item: dict[str, str], investimento: bool) -> Counter[str]:
    """Onde o item já aparece: {arquivo: quantidade}."""
    n: Counter[str] = Counter()
    if investimento:
        n[ARQ.arquivo("ativos.csv")] = sum(a["tipo"] == item["tipo"] for a in _ler("ativos.csv"))
        return +n
    par = (item["categoria"], item["subcategoria"])
    for nome in ("regras.csv", "confirmacoes.csv", "orcamento.csv", "dividas.csv"):
        n[ARQ.arquivo(nome)] = sum((l.get("categoria"), l.get("subcategoria")) == par for l in _ler(nome))
    n[ARQ.pasta("lancamentos")] = sum((l["categoria"], l["subcategoria"]) == par for p in LANCAMENTOS.glob("*.csv") for l in ler_csv(p))
    return +n


def tirar(nome: str) -> dict[str, str]:
    for arquivo, chave, trava in (("subcategorias.csv", "subcategoria", "bloqueada"), ("tipos_investimento.csv", "tipo", "bloqueado")):
        linhas = _ler(arquivo)
        item = next((l for l in linhas if _igual(ARQ.fora(l[chave])) == _igual(nome)), None)
        if item is None:
            continue
        if item[trava] == "sim" or item[chave] in DESTINO_PADRAO:
            raise SystemExit(f"{nome} é fixo: não sai.")
        if onde := usos(item, chave == "tipo"):
            raise SystemExit(f"{nome} está em uso ({', '.join(f'{a}: {q}' for a, q in onde.items())}). Troque a categoria desses antes.")
        _gravar(arquivo, [l for l in linhas if l is not item])
        return item
    raise SystemExit(f"Não existe subcategoria nem tipo de investimento {nome!r}")


# ---------- comandos ----------


def _mostrar_pais() -> None:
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
    sub.add_parser("tirar").add_argument("nome")
    a = ap.parse_args(argv)
    if a.cmd == "pais":
        _mostrar_pais()
    elif a.cmd == "tirar":
        tirar(a.nome)
        print(f"Tirei: {a.nome}")
    else:
        n = criar(**{k: v for k, v in vars(a).items() if k != "cmd"})
        print(f"Criei: {ARQ.fora(n.get('classe') or n['categoria'])} › {ARQ.fora(n['tipo'] if a.o_que == 'investimento' else n['subcategoria'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
