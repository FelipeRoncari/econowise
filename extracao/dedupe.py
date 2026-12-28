"""Ignora lançamentos cujo id já existe em qualquer CSV de dados/lancamentos/."""

from __future__ import annotations

from pathlib import Path

from normalizar import LANCAMENTOS, Lancamento, ler_csv, numerar_ocorrencias


def ids_existentes(pasta: Path = LANCAMENTOS, ignorar: str | None = None) -> set[str]:
    ids: set[str] = set()
    if not pasta.exists():
        return ids
    for arq in sorted(pasta.glob("*.csv")):
        if ignorar and arq.name == ignorar:
            continue
        ids.update(l["id"] for l in ler_csv(arq))
    return ids


def sem_duplicados(lancamentos: list[Lancamento], existentes: set[str]) -> tuple[list[Lancamento], list[Lancamento]]:
    """Recebe os lançamentos de UM arquivo e devolve (novos, duplicados).

    Antes de comparar, numera as compras idênticas do arquivo (1ª, 2ª...), para que compras repetidas legítimas
    no mesmo dia não virem duplicadas. Reimportar o mesmo arquivo, ou um extrato que cobre os mesmos dias,
    gera os mesmos ids e cai em duplicados.
    """
    numerar_ocorrencias(lancamentos)
    vistos = set(existentes)
    novos: list[Lancamento] = []
    dups: list[Lancamento] = []
    for l in lancamentos:
        (dups if l.id in vistos else novos).append(l)
        vistos.add(l.id)
    return novos, dups
