"""Cria uma regra em regras.csv, depois de mostrar o que ela pega. Só vale para o que a pessoa já confirmou.

    uv run python regra.py --contem "TEXTO" --tipo despesa --categoria "<c>" --subcategoria "<s>" [--valor 10.00] [--obs "..."]
    (o mesmo, com --aplicar no fim, grava)

- --contem: texto da descrição original; vários com " + ". --valor: exato ("3026.00") ou faixa ("4000.00-8100.00").
- Recusa a regra sem nenhum lançamento confirmado igual, e a que pega um lançamento confirmado de outro jeito.
- A prioridade sai sozinha: fica acima das regras que hoje classificam esses lançamentos de outro jeito.
- Depois de gravar, rode importar.py: é ele que aplica a regra.
"""

from __future__ import annotations

import argparse
import sys
from collections import Counter
from datetime import date
from decimal import Decimal
from types import SimpleNamespace

from classificar import _ler, _normal, carregar_regras, casa
from confirmar import validar_destino
from normalizar import ARQ, CADASTROS
from pendentes import sem_conta, todas

CAMPOS = ["contem", "valor", "tipo", "categoria", "subcategoria", "prioridade", "criada_em", "observacao"]
PADRAO = 5


def _pega(regra: dict[str, str], l: dict[str, str]) -> bool:
    return casa(regra, SimpleNamespace(descricao_original=l["descricao_original"], valor=Decimal(l["valor"])))


def _destino(x: dict[str, str]) -> tuple[str, str, str]:
    return x["tipo"], x["categoria"], x["subcategoria"]


def avaliar(nova: dict[str, str], linhas: list[dict[str, str]]) -> tuple[list[dict[str, str]], str, int]:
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
    if not any(l["id"] in conf for l in pegos):
        return pegos, "Nenhum lançamento confirmado assim. Confirme um com a pessoa antes de criar a regra.", PADRAO
    rivais = [int(r.get("prioridade") or 0) for r in regras if _destino(r) != _destino(nova) and any(_pega(r, l) for l in pegos)]
    return pegos, "", max([PADRAO, *(p + 1 for p in rivais)])


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--contem", required=True)
    ap.add_argument("--valor", default="")
    ap.add_argument("--tipo", required=True, choices=["receita", "despesa", "movimentacao"])
    ap.add_argument("--categoria", required=True)
    ap.add_argument("--subcategoria", required=True)
    ap.add_argument("--obs", default="")
    ap.add_argument("--aplicar", action="store_true")
    a = ap.parse_args(argv)
    nova = dict(contem=a.contem.strip(), valor=a.valor.strip(), tipo=a.tipo, categoria=ARQ.dentro(a.categoria),
                subcategoria=ARQ.dentro(a.subcategoria), criada_em=date.today().isoformat(), observacao=a.obs)
    if not nova["contem"]:
        raise SystemExit("--contem está vazio: a regra pegaria tudo.")
    validar_destino(a.tipo, nova["categoria"], nova["subcategoria"])
    pegos, recusa, prioridade = avaliar(nova, todas())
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
    ARQ.gravar(CADASTROS / ARQ.arquivo("regras.csv"), CAMPOS, [*_ler("regras.csv"), {**nova, "prioridade": str(prioridade)}])
    print(f"Regra criada, prioridade {prioridade}. Rode importar.py para aplicar.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
