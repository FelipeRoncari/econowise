"""Nome que uma conta procura não pode ser trocado nem apagado pela pessoa: ou é bloqueado no cadastro, ou está em taxonomia.DO_PROGRAMA.

Só no plugin: o app não tem modelos/.
"""

import ast
import re
from pathlib import Path

import taxonomia

RAIZ = Path(__file__).resolve().parent.parent.parent
# não fazem conta: o gerador de exemplo, a lista em si e o leitor que escolhe o destino de um pareamento
FORA = {"taxonomia.py", "demonstracao.py"}


def _nomes_livres() -> set[str]:
    """Subcategoria, movimentação e tipo de investimento que a pessoa poderia mudar, em qualquer país."""
    out = set()
    for pais in ("BR", *taxonomia.paises()):
        for arquivo, coluna, trava in (("subcategorias", "subcategoria", "bloqueada"), ("movimentacoes", "movimentacao", "bloqueada"), ("tipos_investimento", "tipo", "bloqueado")):
            out |= {l[coluna] for l in taxonomia.cadastros_de(pais)[arquivo][1] if l[trava] != "sim"}
    return out


def _no_python() -> dict[str, str]:
    usados = {}
    for p in [*(RAIZ / "extracao").glob("*.py"), *(RAIZ / "extracao" / "leitores").glob("*.py")]:
        if p.name in FORA:
            continue
        arvore = ast.parse(p.read_text(encoding="utf-8"))
        usados |= {n.value: p.name for n in ast.walk(arvore) if isinstance(n, ast.Constant) and isinstance(n.value, str)}
    return usados


def _no_dashboard() -> dict[str, str]:
    usados = {}
    for p in (RAIZ / "dashboard" / "src").rglob("*.ts*"):
        if "test" in p.name:
            continue
        texto = re.sub(r"//[^\n]*|/\*.*?\*/", "", p.read_text(encoding="utf-8"), flags=re.S)
        usados |= {a or b: p.name for a, b in re.findall(r"nome\('([^']+)'\)|'([^'\n]+)'", texto)}
    return usados


def test_nome_que_uma_conta_procura_e_fixo():
    livres = _nomes_livres() - taxonomia.DO_PROGRAMA
    achados = {n: onde for n, onde in (_no_dashboard() | _no_python()).items() if n in livres}
    assert not achados, f"o programa procura por estes nomes: ponha em taxonomia.DO_PROGRAMA {achados}"


def test_lista_sem_nome_que_nao_existe():
    todos = {l[c] for pais in ("BR", *taxonomia.paises()) for a, c in (("subcategorias", "subcategoria"), ("movimentacoes", "movimentacao"), ("tipos_investimento", "tipo"))
             for l in taxonomia.cadastros_de(pais)[a][1]}
    assert taxonomia.DO_PROGRAMA <= todos, taxonomia.DO_PROGRAMA - todos
