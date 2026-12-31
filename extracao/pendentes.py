"""O que falta classificar, junto por loja ou pessoa, do maior valor para o menor. Só lê: quem grava é confirmar.py.

    uv run python pendentes.py                   os grupos, em três blocos
    uv run python pendentes.py --codigo a3f9c1   cada lançamento do grupo
    uv run python pendentes.py --resumo          renda e despesa por mês, e quanto está em Outras despesas e Outras receitas

- UM POR UM: entrada, Pix, transferência ou boleto, o que se repete 3 vezes ou mais e a saída que pesa no total. Errar aqui muda o
  resultado do mês ou vira regra errada: cada grupo tem a sua pergunta.
- LOTES: compra comum em loja, 5 por pergunta.
- MIÚDOS: os menores, que juntos somam até 5% das saídas pendentes. A renda fica fora da conta: com ela, quase toda despesa seria miúda.

O código do grupo vai em confirmar.py --lote, com a quantidade e a soma que a pessoa viu: se não baterem, nada é gravado.

Este arquivo é o mesmo no app e no plugin: mudou num, copiar para o outro.
"""

from __future__ import annotations

import argparse
import hashlib
import re
import sys
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from decimal import Decimal

from normalizar import ARQ, LANCAMENTOS, ler_csv, sem_acentos

POR_LOTE = 5
REPETE = 3
PESA = Decimal("0.05")  # parte das saídas pendentes
MIUDOS = Decimal("0.05")
COM_NOME = {"pix", "transferencia", "ted", "boleto"}  # quem recebe pode ser pessoa: o nome não diz o que foi
_CONTA = re.compile(r"\s*-?\s*Ag[êe]ncia:.*$", re.I)
_BANCO = re.compile(r" - ([^-]+?) \(\d{3,4}\)\s*Ag[êe]ncia:", re.I)


@dataclass
class Grupo:
    chave: str
    entrada: bool
    linhas: list[dict[str, str]] = field(default_factory=list)
    motivos: list[str] = field(default_factory=list)

    @property
    def codigo(self) -> str:
        return hashlib.sha1(f"{'+' if self.entrada else '-'}{self.chave}".encode()).hexdigest()[:6]

    @property
    def soma(self) -> Decimal:
        return sum((Decimal(l["valor"]) for l in self.linhas), Decimal(0))


def todas() -> list[dict[str, str]]:
    return [l for p in sorted(LANCAMENTOS.glob("*.csv")) for l in ler_csv(p)]


def sem_conta(texto: str) -> str:
    """Tira agência e conta de quem pagou ou recebeu: não ajudam a classificar."""
    return _CONTA.sub("", texto)


def loja(descricao: str) -> str:
    """Nome para juntar: "Débito · CASA STARK 01" e "Casa Stark" são a mesma loja. Sem nome legível, o texto como veio."""
    nome = sem_conta(descricao).split(" · ", 1)[-1]
    letras = re.sub(r"[^a-z]", "", sem_acentos(nome).lower())
    return letras if len(letras) >= 3 else sem_acentos(descricao).lower().strip()


def agrupar(linhas: list[dict[str, str]]) -> list[Grupo]:
    por_chave: dict[tuple[bool, str], list[dict[str, str]]] = defaultdict(list)
    for l in linhas:
        por_chave[(Decimal(l["valor"]) > 0, loja(l["descricao"]))].append(l)
    grupos: list[Grupo] = []
    for (entrada, chave), ls in sorted(por_chave.items()):  # em ordem, o nome cortado pelo banco vem antes do inteiro
        g = next((g for g in grupos if g.entrada == entrada and len(g.chave) >= 10 and chave.startswith(g.chave)), None)
        if g is None:
            grupos.append(g := Grupo(chave, entrada))
        g.linhas += ls
    for g in grupos:
        g.linhas.sort(key=lambda l: l["data"])
    return sorted(grupos, key=lambda g: (-abs(g.soma), g.chave))


def pendentes(linhas: list[dict[str, str]]) -> list[Grupo]:
    return agrupar([l for l in linhas if l["status"] == "para_classificar"])


def separar(grupos: list[Grupo]) -> tuple[list[Grupo], list[Grupo], list[Grupo]]:
    """(um por um, lotes, miúdos)"""
    total = sum((abs(g.soma) for g in grupos if not g.entrada), Decimal(0))
    sozinhos, comuns = [], []
    for g in grupos:
        formas = {l["forma_pagamento"] for l in g.linhas}
        g.motivos = [m for m, vale in (
            ("entrada", g.entrada),
            ("pessoa ou empresa", not g.entrada and bool(formas & COM_NOME)),
            (f"repete {len(g.linhas)} vezes", len(g.linhas) >= REPETE),
            ("pesa no total", not g.entrada and abs(g.soma) >= total * PESA),
        ) if vale]
        (sozinhos if g.motivos else comuns).append(g)
    miudos: list[Grupo] = []
    resto = total * MIUDOS
    while comuns and abs(comuns[-1].soma) <= resto:
        resto -= abs(comuns[-1].soma)
        miudos.insert(0, comuns.pop())
    return sozinhos, comuns, miudos


def antes(g: Grupo, linhas: list[dict[str, str]]) -> str:
    """Como a mesma loja já foi classificada."""
    c = Counter((l["categoria"], l["subcategoria"]) for l in linhas
                if l["status"] == "classificado" and (Decimal(l["valor"]) > 0) == g.entrada and loja(l["descricao"]).startswith(g.chave))
    return "; ".join(f"{ARQ.fora(a)} › {ARQ.fora(b)} ({n}x)" for (a, b), n in c.most_common(2))


def _mostrar(g: Grupo, linhas: list[dict[str, str]]) -> str:
    datas = [l["data"] for l in g.linhas]
    nomes = list(dict.fromkeys(sem_conta(l["descricao"])[:60] for l in g.linhas))
    out = f"{g.codigo} | {len(g.linhas)} | {g.soma:.2f} | {'; '.join(nomes[:4])}{' ...' if len(nomes) > 4 else ''} | {datas[0]}"
    out += f" a {datas[-1]}" if datas[0] != datas[-1] else ""
    parcelas = [l["parcela"] for l in g.linhas if l["parcela"]]
    out += f" | parcela {parcelas[-1]}" if parcelas else ""
    out += f" | {', '.join(g.motivos)}" if g.motivos else ""
    if g.entrada and (bancos := {m[1].strip() for l in g.linhas if (m := _BANCO.search(l["descricao_original"]))}):
        out += f" | de: {', '.join(sorted(bancos))}"
    if a := antes(g, linhas):
        out += f" | antes: {a}"
    return out


def listar(linhas: list[dict[str, str]]) -> str:
    grupos = pendentes(linhas)
    if not grupos:
        return "Nada para classificar."
    sozinhos, comuns, miudos = separar(grupos)
    out = [f"{sum(len(g.linhas) for g in grupos)} lançamentos em {len(grupos)} grupos",
           "código | quantidade | soma | descrições | datas | por que perguntar sozinho"]
    if sozinhos:
        out += [f"\nUM POR UM ({len(sozinhos)} grupos): uma pergunta para cada", *(_mostrar(g, linhas) for g in sozinhos)]
    for i in range(0, len(comuns), POR_LOTE):
        out += [f"\nLOTE {i // POR_LOTE + 1}: uma pergunta", *(_mostrar(g, linhas) for g in comuns[i:i + POR_LOTE])]
    if miudos:
        out += [f"\nMIÚDOS ({len(miudos)} grupos, soma {sum((g.soma for g in miudos), Decimal(0)):.2f}): mostrar a lista e fazer uma pergunta",
                *(_mostrar(g, linhas) for g in miudos)]
    return "\n".join(out)


def do_codigo(codigo: str, linhas: list[dict[str, str]]) -> Grupo:
    achados = [g for g in pendentes(linhas) if g.codigo == codigo.strip().lower()]
    if len(achados) != 1:
        raise SystemExit(f"Não há um grupo pendente com o código {codigo}. Rode pendentes.py de novo.")
    return achados[0]


def resumo(linhas: list[dict[str, str]]) -> str:
    mes: dict[str, dict[str, Decimal]] = defaultdict(lambda: defaultdict(Decimal))
    for l in linhas:
        mes[l["data"][:7]][l["tipo"] if l["status"] == "classificado" else "pendente"] += Decimal(l["valor"])
    out = ["mês | renda | despesa | sem classificar"]
    out += [f"{m} | {v['receita']:.2f} | {v['despesa']:.2f} | {v['pendente']:.2f}" for m, v in sorted(mes.items())]
    outras = [l for l in linhas if l["subcategoria"] in {"Outras despesas", "Outras receitas"}]
    total = sum((abs(Decimal(l["valor"])) for l in outras), Decimal(0))
    out.append(f"Em Outras despesas e Outras receitas: {len(outras)} lançamentos, {total:.2f}")
    return "\n".join(out)


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--codigo", help="detalha um grupo")
    ap.add_argument("--resumo", action="store_true", help="renda e despesa por mês")
    a = ap.parse_args(argv)
    linhas = todas()
    if a.codigo:
        for l in do_codigo(a.codigo, linhas).linhas:
            print(f"{l['id']} | {l['data']} | {l['valor']} | {sem_conta(l['descricao_original'])[:110]}{' | ' + l['parcela'] if l['parcela'] else ''}")
    else:
        print(resumo(linhas) if a.resumo else listar(linhas))
    return 0


if __name__ == "__main__":
    sys.exit(main())
