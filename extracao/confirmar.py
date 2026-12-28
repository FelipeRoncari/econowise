"""Grava a classificação confirmada pela pessoa em lançamentos específicos (fluxo "Itens para Confirmar").

Uso:
    uv run python confirmar.py --tipo receita --categoria "Salário e Trabalho" --subcategoria "13º salário" --id <uuid> [--id <uuid> ...]

- Só aceita categoria · subcategoria que existam em subcategorias.csv (receita/despesa) ou movimentacoes.csv, escritas como
  estão nesses arquivos (no idioma deles). --tipo é sempre em português.
- Registra em dados/cadastros/confirmacoes.csv (id → classificação). O importador aplica as confirmações antes das
  regras, então a decisão da pessoa sobre um lançamento vale mais que uma regra geral e sobrevive à reimportação.
- --descricao troca o nome do lançamento (descricao e descricao_original) em dados/lancamentos/; o arquivo do banco em
  dados/brutos/ não muda e o id continua o mesmo.
- Também atualiza na hora os CSVs de dados/lancamentos/ (segmento e periodicidade pela taxonomia).
"""

from __future__ import annotations

import argparse
import sys
from datetime import date

from classificar import _ler, carregar_subcategorias
from normalizar import ARQ, CADASTROS, COLUNAS, LANCAMENTOS, ler_csv

CAMPOS_CONF = ["id", "tipo", "categoria", "subcategoria", "confirmado_em", "observacao", "nova_descricao"]


def validar_destino(tipo: str, categoria: str, subcategoria: str) -> dict[str, str]:
    if tipo in ("receita", "despesa"):
        s = carregar_subcategorias().get((categoria, subcategoria))
        if not s or s["tipo"] != tipo:
            raise SystemExit(f"Não existe {tipo} {ARQ.fora(categoria)} › {ARQ.fora(subcategoria)} em {ARQ.arquivo('subcategorias.csv')}")
        return s
    if tipo == "movimentacao":
        if not any(m["grupo"] == categoria and m["movimentacao"] == subcategoria for m in _ler("movimentacoes.csv")):
            raise SystemExit(f"Não existe movimentação {ARQ.fora(categoria)} › {ARQ.fora(subcategoria)} em {ARQ.arquivo('movimentacoes.csv')}")
        return {}
    raise SystemExit(f"tipo inválido: {tipo}")


def registrar(ids: set[str], tipo: str, categoria: str, subcategoria: str, observacao: str = "",
              nova_descricao: str = "") -> None:
    anteriores = _ler("confirmacoes.csv")
    nomes = {c["id"]: c.get("nova_descricao") or "" for c in anteriores}  # confirmar de novo não perde o nome trocado
    linhas = [c for c in anteriores if c["id"] not in ids]
    hoje = date.today().isoformat()
    linhas += [dict(id=i, tipo=tipo, categoria=categoria, subcategoria=subcategoria, confirmado_em=hoje,
                    observacao=observacao, nova_descricao=nova_descricao or nomes.get(i, "")) for i in sorted(ids)]
    ARQ.gravar(CADASTROS / ARQ.arquivo("confirmacoes.csv"), CAMPOS_CONF, linhas)


def confirmar(ids: set[str], tipo: str, categoria: str, subcategoria: str, observacao: str = "",
              nova_descricao: str = "") -> int:
    s = validar_destino(tipo, categoria, subcategoria)
    alterados = 0
    for p in sorted(LANCAMENTOS.glob("*.csv")):
        linhas = ler_csv(p)
        mudou = False
        for l in linhas:
            if l["id"] in ids:
                l.update(tipo=tipo, categoria=categoria, subcategoria=subcategoria, segmento=s.get("segmento", ""),
                         periodicidade=s.get("periodicidade", ""), status="classificado")
                if nova_descricao:
                    l.update(descricao=nova_descricao, descricao_original=nova_descricao)
                mudou = True
                alterados += 1
        if mudou:
            ARQ.gravar(p, COLUNAS, linhas)
    if alterados:
        registrar(ids, tipo, categoria, subcategoria, observacao, nova_descricao)
    return alterados


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--tipo", required=True, choices=["receita", "despesa", "movimentacao", "investimento"])
    ap.add_argument("--categoria", required=True)
    ap.add_argument("--subcategoria", required=True)
    ap.add_argument("--id", action="append", required=True, dest="ids")
    ap.add_argument("--obs", default="", help="motivo, em poucas palavras (ex.: 1ª parcela do 13º)")
    ap.add_argument("--descricao", default="", help="novo nome do lançamento, no lugar do texto do banco")
    a = ap.parse_args(argv)
    n = confirmar(set(a.ids), a.tipo, ARQ.dentro(a.categoria), ARQ.dentro(a.subcategoria), a.obs, a.descricao)
    print(f"{n} de {len(set(a.ids))} lançamentos confirmados como {a.categoria} › {a.subcategoria}")
    return 0 if n == len(set(a.ids)) else 1


if __name__ == "__main__":
    sys.exit(main())
