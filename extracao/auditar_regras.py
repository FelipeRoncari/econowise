"""Mostra, para cada regra, quantos lançamentos ela classificou e quais descrições diferentes pegou.

Uso: uv run python auditar_regras.py [--desde AAAA-MM-DD] [--contem TEXTO]

Rodar depois de criar regras: termo genérico pega coisa errada (ex.: "Mercado" pega Pix para qualquer pessoa com
conta no Mercado Pago, porque o extrato traz o banco de quem recebe; "Natura" pega "Assinatura").
"""

from __future__ import annotations

import argparse
import re
import sys
from collections import Counter

from classificar import _normal, carregar_regras
from normalizar import ARQ, LANCAMENTOS, lancamentos_de, ler_csv


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--desde", default="", help="só regras criadas a partir desta data")
    ap.add_argument("--contem", default="", help="só regras cujo texto contém isto")
    a = ap.parse_args(argv)
    linhas = [l for p in lancamentos_de(LANCAMENTOS, "extrato") + lancamentos_de(LANCAMENTOS, "fatura")
              for l in ler_csv(p)]
    for r in carregar_regras():
        if r.get("criada_em", "") < a.desde or _normal(a.contem) not in _normal(r["contem"]):
            continue
        termos = [_normal(t.strip()) for t in r["contem"].split(" + ")]
        pegos = [l for l in linhas if l["categoria"] == r["categoria"] and l["subcategoria"] == r["subcategoria"]
                 and all(t in _normal(l["descricao_original"]) for t in termos)]
        descr = Counter(re.sub(r"\d", "#", l["descricao"])[:40] for l in pegos)
        print(f"{r['contem']!r} → {ARQ.fora(r['categoria'])} › {ARQ.fora(r['subcategoria'])}: {len(pegos)} lanç., {len(descr)} descrições")
        for d, n in descr.most_common(8):
            print(f"    {n:4d}  {d}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
