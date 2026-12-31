"""Cria ou tira uma regra de regras.csv, depois de mostrar o que ela pega. Só vale para o que a pessoa já confirmou.

    uv run python regra.py --contem "TEXTO" --tipo despesa --categoria "<c>" --subcategoria "<s>" [--valor 10.00] [--obs "..."] [--pedido]
    uv run python regra.py --tirar --contem "TEXTO" [--valor 10.00] [--tipo despesa] [--soltar]
    (os dois só mostram; com --aplicar no fim, gravam)

- --contem: texto da descrição original; vários com " + ". --valor: exato ("3026.00") ou faixa ("4000.00-8100.00").
- Recusa a regra sem nenhum lançamento confirmado igual, e a que pega um lançamento confirmado de outro jeito.
- A prioridade sai sozinha: fica acima das regras que hoje classificam esses lançamentos de outro jeito.
- --pedido: a própria pessoa escreveu a regra (formulário Nova Regra do dashboard). Aí não precisa de um lançamento já confirmado.
- Depois de gravar, rode importar.py: é ele que aplica a regra.
- Tirar: o que a regra já classificou continua como está, porque vira confirmação da pessoa. Com --soltar, não: volta para as outras regras
  ou para "Para Classificar" na próxima importação.

Este arquivo é o mesmo no app e no plugin: mudou num, copiar para o outro.
"""

from __future__ import annotations

import argparse
import sys
from collections import Counter
from datetime import date
from decimal import Decimal
from types import SimpleNamespace

from classificar import _ler, _normal, carregar_regras, casa
from confirmar import registrar, validar_destino
from manuais import do_banco
from normalizar import ARQ, CADASTROS
from pendentes import sem_conta, todas

CAMPOS = ["contem", "valor", "tipo", "categoria", "subcategoria", "prioridade", "criada_em", "observacao"]
PADRAO = 5


def _pega(regra: dict[str, str], l: dict[str, str]) -> bool:
    return casa(regra, SimpleNamespace(descricao_original=l["descricao_original"], valor=Decimal(l["valor"])))


def _destino(x: dict[str, str]) -> tuple[str, str, str]:
    return x["tipo"], x["categoria"], x["subcategoria"]


def _gravar(regras: list[dict[str, str]]) -> None:
    ARQ.gravar(CADASTROS / ARQ.arquivo("regras.csv"), CAMPOS, [{k: r.get(k) or "" for k in CAMPOS} for r in regras])


def avaliar(nova: dict[str, str], linhas: list[dict[str, str]], pedido: bool = False) -> tuple[list[dict[str, str]], str, int]:
    """(lançamentos que a regra pega, motivo da recusa ou "", prioridade)"""
    conf = {c["id"]: c for c in _ler("confirmacoes.csv")}
    pegos = [l for l in linhas if _pega(nova, l)]
    regras = carregar_regras()
    if any(_normal(r["contem"]) == _normal(nova["contem"]) and (r.get("valor") or "") == nova["valor"] and r["tipo"] == nova["tipo"]
           for r in regras):
        return pegos, "Já existe uma regra com esse texto.", PADRAO
    outros = [l for l in pegos if l["id"] in conf and _destino(conf[l["id"]]) != _destino(nova)]
    if outros:
        ex = "; ".join(f"{l['data']} {sem_conta(l['descricao'])[:40]} = {ARQ.fora(conf[l['id']]['subcategoria'])}" for l in outros[:3])
        return pegos, f"Pega {len(outros)} lançamento(s) que a pessoa confirmou de outro jeito: {ex}. Use um texto mais específico ou --valor.", PADRAO
    if not pedido and not any(l["id"] in conf for l in pegos):
        return pegos, "Nenhum lançamento confirmado assim. Confirme um com a pessoa antes de criar a regra.", PADRAO
    rivais = [int(r.get("prioridade") or 0) for r in regras if _destino(r) != _destino(nova) and any(_pega(r, l) for l in pegos)]
    return pegos, "", max([PADRAO, *(p + 1 for p in rivais)])


def achar(contem: str, valor: str = "", tipo: str = "") -> dict[str, str]:
    regras = [r for r in _ler("regras.csv") if _normal(r["contem"]) == _normal(contem.strip())]
    achadas = [r for r in regras if (not valor or (r.get("valor") or "") == valor) and (not tipo or r["tipo"] == tipo)]
    if len(achadas) != 1:
        quais = "; ".join(f"{r['contem']} {r.get('valor') or '(qualquer valor)'} {r['tipo']}" for r in achadas or regras)
        raise SystemExit(f"Mais de uma regra com esse texto. Diga --valor ou --tipo: {quais}" if achadas else f"Não há regra com {contem!r}{f'. Com esse texto: {quais}' if quais else ''}")
    return achadas[0]


def dela(regra: dict[str, str]) -> list[dict[str, str]]:
    """O que está classificado hoje por causa desta regra: ela é a primeira que pega, e a pessoa não confirmou à parte."""
    conf, regras = {c["id"] for c in _ler("confirmacoes.csv")}, carregar_regras()
    return [l for l in do_banco() if l["id"] not in conf and l["status"] == "classificado" and _destino(l) == _destino(regra)
            and next((r for r in regras if _pega(r, l)), None) == regra]


def tirar(regra: dict[str, str], soltar: bool, aplicar: bool) -> int:
    ls = dela(regra)
    valor = f" com valor {regra['valor']}" if regra.get("valor") else ""
    print(f"Sai a regra {regra['contem']!r}{valor} → {ARQ.fora(regra['categoria'])} › {ARQ.fora(regra['subcategoria'])}. Ela classificou {len(ls)} lançamento(s), que "
          + ("voltam para as outras regras ou para Para Classificar na próxima importação" if soltar else "continuam como estão"))
    if not aplicar:
        print("Simulação. Para gravar, repita com --aplicar.")
        return 0
    if ls and not soltar:
        registrar({l["id"] for l in ls}, *_destino(regra), ARQ.texto("Regra retirada: {contem}", contem=regra["contem"]))
    regras = _ler("regras.csv")
    regras.remove(regra)
    _gravar(regras)
    print("Regra tirada." + (" Rode importar.py para reclassificar." if soltar else ""))
    return 0


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--contem", required=True)
    ap.add_argument("--valor", default="")
    ap.add_argument("--tipo", choices=["receita", "despesa", "movimentacao"])
    ap.add_argument("--categoria")
    ap.add_argument("--subcategoria")
    ap.add_argument("--obs", default="")
    ap.add_argument("--pedido", action="store_true", help="a pessoa pediu esta regra, com este texto e este destino")
    ap.add_argument("--tirar", action="store_true")
    ap.add_argument("--soltar", action="store_true", help="com --tirar: o que ela classificou volta a ser classificado do zero")
    ap.add_argument("--aplicar", action="store_true")
    a = ap.parse_args(argv)
    if a.tirar:
        return tirar(achar(a.contem, a.valor.strip(), a.tipo or ""), a.soltar, a.aplicar)
    if not (a.tipo and a.categoria and a.subcategoria):
        ap.error("faltou --tipo, --categoria ou --subcategoria")
    nova = dict(contem=a.contem.strip(), valor=a.valor.strip(), tipo=a.tipo, categoria=ARQ.dentro(a.categoria),
                subcategoria=ARQ.dentro(a.subcategoria), criada_em=date.today().isoformat(), observacao=a.obs)
    if not nova["contem"]:
        raise SystemExit("--contem está vazio: a regra pegaria tudo.")
    validar_destino(a.tipo, nova["categoria"], nova["subcategoria"])
    pegos, recusa, prioridade = avaliar(nova, todas(), a.pedido)
    print(f"{a.contem!r} → {a.categoria} › {a.subcategoria}: pega {len(pegos)} lançamento(s)")
    hoje = Counter((sem_conta(l["descricao"])[:50], ARQ.fora(l["subcategoria"]) or "sem classificar") for l in pegos)
    for (d, s), n in hoje.most_common(12):
        print(f"  {n}x {d} | hoje: {s}")
    if recusa:
        print(f"NÃO CRIADA: {recusa}")
        return 1
    if not a.aplicar:
        print("Simulação. Para gravar, repita com --aplicar.")
        return 0
    _gravar([*_ler("regras.csv"), {**nova, "prioridade": str(prioridade)}])
    print(f"Regra criada, prioridade {prioridade}. Rode importar.py para aplicar.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
