"""Grava a classificação confirmada pela pessoa em lançamentos específicos (fluxo "Itens para Confirmar").

Uso:
    uv run python confirmar.py --tipo receita --categoria "Salário e Trabalho" --subcategoria "13º salário" --id <uuid> [--id <uuid> ...]
    uv run python confirmar.py --tipo ... --categoria ... --subcategoria ... --codigo <código do grupo, de pendentes.py>
    uv run python confirmar.py --lote <arquivo ou - para ler da entrada>

Lote: uma linha por grupo, com o que a pessoa viu na pergunta. Confere tudo antes; se uma linha não bater, nada é gravado.
    código | quantidade | soma | tipo | categoria | subcategoria | motivo

- Só aceita categoria · subcategoria que existam em subcategorias.csv (receita/despesa) ou movimentacoes.csv, escritas como
  estão nesses arquivos (no idioma deles). --tipo é sempre em português.
- Registra em dados/cadastros/confirmacoes.csv (id → classificação). O importador aplica as confirmações antes das
  regras, então a decisão da pessoa sobre um lançamento vale mais que uma regra geral e sobrevive à reimportação.
- --descricao troca o nome do lançamento (descricao e descricao_original) em dados/lancamentos/; o arquivo do banco em
  dados/brutos/ não muda e o id continua o mesmo.
- Entrada só vira "Entre contas próprias" se a saída aparecer em outra conta importada. Sem ela, o dinheiro sumiria da renda sem
  ninguém ver: ou é renda, ou espera o extrato da outra conta, ou a pessoa diz que já era dela (--ja-era-meu).
- Também atualiza na hora os CSVs de dados/lancamentos/ (segmento e periodicidade pela taxonomia).

Este arquivo é o mesmo no app e no plugin: mudou num, copiar para o outro.
"""

from __future__ import annotations

import argparse
import sys
from datetime import date
from decimal import Decimal, InvalidOperation
from pathlib import Path

from classificar import _ler, carregar_subcategorias
from normalizar import ARQ, CADASTROS, COLUNAS, LANCAMENTOS, ler_csv, valor_br
from pendentes import do_codigo, todas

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


ENTRE_CONTAS = ("Transferências", "Entre contas próprias")
DIAS = 3  # a saída e a entrada podem cair em dias diferentes


def sem_outra_ponta(ids: set[str], categoria: str, subcategoria: str, linhas: list[dict[str, str]]) -> list[dict[str, str]]:
    """Entradas que virariam transferência entre contas próprias sem a saída correspondente em outra conta importada."""
    if (categoria, subcategoria) != ENTRE_CONTAS:
        return []
    livres = [l for l in linhas if Decimal(l["valor"]) < 0]
    faltam = []
    for l in (l for l in linhas if l["id"] in ids and Decimal(l["valor"]) > 0):
        dia = date.fromisoformat(l["data"])
        par = next((s for s in livres if s["conta_ou_cartao"] != l["conta_ou_cartao"] and Decimal(s["valor"]) == -Decimal(l["valor"])
                    and abs((date.fromisoformat(s["data"]) - dia).days) <= DIAS), None)
        if par:
            livres.remove(par)  # uma saída não explica duas entradas
        else:
            faltam.append(l)
    return faltam


def _aviso(faltam: list[dict[str, str]]) -> str:
    total = sum((Decimal(l["valor"]) for l in faltam), Decimal(0))
    return (f"{len(faltam)} entrada(s), {total:.2f} no total, sem a saída em outra conta importada: como transferência, esse dinheiro some da renda. "
            "Faça a pergunta dinheiro_de_conta_sua. Se já era da pessoa, grave este grupo sozinho com --codigo e --ja-era-meu")


def ler_lote(texto: str, linhas: list[dict[str, str]]) -> tuple[list[tuple[set[str], str, str, str, str]], list[str]]:
    """([(ids, tipo, categoria, subcategoria, motivo)], erros). Categoria e subcategoria já em português de dentro."""
    prontos: list[tuple[set[str], str, str, str, str]] = []
    erros: list[str] = []
    vistos: set[str] = set()
    for linha in (x.strip() for x in texto.splitlines()):
        if not linha or linha.startswith("#"):
            continue
        campos = [c.strip() for c in linha.split("|")]
        if len(campos) not in (6, 7):
            erros.append(f"{linha}: são 6 ou 7 campos separados por |")
            continue
        codigo, n, soma, tipo, cat, sub = campos[:6]
        cat, sub = ARQ.dentro(cat), ARQ.dentro(sub)
        try:
            g = do_codigo(codigo, linhas)
            validar_destino(tipo, cat, sub)
            if g.codigo in vistos:
                raise SystemExit("código repetido no lote")
            if not n.isdigit() or int(n) != len(g.linhas) or abs(valor_br(soma)) != abs(g.soma):
                raise SystemExit(f"não bate: a pessoa viu {n} e {soma}; o grupo tem {len(g.linhas)} e {g.soma:.2f}")
            ids = {l["id"] for l in g.linhas}
            if faltam := sem_outra_ponta(ids, cat, sub, linhas):
                raise SystemExit(_aviso(faltam))
        except (SystemExit, InvalidOperation) as e:
            erros.append(f"{codigo}: {e if isinstance(e, SystemExit) else f'soma ilegível: {soma}'}")
            continue
        vistos.add(g.codigo)
        prontos.append((ids, tipo, cat, sub, campos[6] if len(campos) == 7 else ""))
    if not prontos and not erros:
        erros.append("lote vazio")
    return prontos, erros


def gravar_lote(texto: str) -> int:
    prontos, erros = ler_lote(texto, todas())
    if erros:
        print("NADA GRAVADO\n" + "\n".join(f"- {e}" for e in erros))
        return 1
    for ids, tipo, cat, sub, motivo in prontos:
        print(f"{confirmar(ids, tipo, cat, sub, motivo)} lançamentos: {ARQ.fora(cat)} › {ARQ.fora(sub)}")
    return 0


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--lote", help="arquivo com o lote, ou - para ler da entrada")
    ap.add_argument("--tipo", choices=["receita", "despesa", "movimentacao", "investimento"])
    ap.add_argument("--categoria")
    ap.add_argument("--subcategoria")
    ap.add_argument("--id", action="append", default=[], dest="ids")
    ap.add_argument("--codigo", action="append", default=[], dest="codigos", help="grupo de pendentes.py")
    ap.add_argument("--ja-era-meu", action="store_true", help="a pessoa disse que a entrada é dinheiro que ela já tinha, não renda")
    ap.add_argument("--obs", default="", help="motivo, em poucas palavras (ex.: 1ª parcela do 13º)")
    ap.add_argument("--descricao", default="", help="novo nome do lançamento, no lugar do texto do banco")
    a = ap.parse_args(argv)
    if a.lote:
        if a.tipo or a.categoria or a.subcategoria or a.ids or a.codigos or a.obs or a.descricao or a.ja_era_meu:
            ap.error("--lote vai sozinho: o resto está em cada linha")
        return gravar_lote(sys.stdin.buffer.read().decode("utf-8-sig") if a.lote == "-" else Path(a.lote).read_text(encoding="utf-8-sig"))
    if not (a.tipo and a.categoria and a.subcategoria and (a.ids or a.codigos)):
        ap.error("faltou --tipo, --categoria, --subcategoria e --id ou --codigo (ou use --lote)")
    linhas, cat, sub = todas(), ARQ.dentro(a.categoria), ARQ.dentro(a.subcategoria)
    ids = set(a.ids) | {l["id"] for c in a.codigos for l in do_codigo(c, linhas).linhas}
    if not a.ja_era_meu and (faltam := sem_outra_ponta(ids, cat, sub, linhas)):
        print(f"NADA GRAVADO\n- {_aviso(faltam)}")
        return 1
    n = confirmar(ids, a.tipo, cat, sub, a.obs, a.descricao)
    print(f"{n} de {len(ids)} lançamentos confirmados como {a.categoria} › {a.subcategoria}")
    return 0 if n == len(ids) else 1


if __name__ == "__main__":
    sys.exit(main())
