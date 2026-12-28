"""Adiciona um arquivo que o inventário não reconhece sozinho: mostra uma prévia e, com --aplicar, copia para dados/brutos.

    uv run python adicionar.py <arquivo> --instituicao "Itaú" --tipo extrato|fatura [--mes AAAA-MM] [--ordem-data dia_mes|mes_dia] [--aplicar]

Em fatura, --mes (mês do vencimento) é obrigatório. A origem nunca é alterada. Mês que já existe não é sobrescrito.
--ordem-data só com a resposta da pessoa; com --aplicar, ela fica gravada em cadastros/leitura_arquivos.csv, para este arquivo.
"""

from __future__ import annotations

import argparse
import re
import sys
from datetime import date
from decimal import Decimal
from pathlib import Path

from classificar import _ler
from inventario import DESTINO, Documento
from leitores import generico
from mascara import mascarar
from normalizar import ARQ, CADASTROS


def gravar_ordem(nome: str, ordem: str) -> None:
    linhas = [l for l in _ler("leitura_arquivos.csv") if l["arquivo"] != nome]
    linhas.append(dict(arquivo=nome, ordem_data=ordem, confirmado_em=date.today().isoformat()))
    ARQ.gravar(CADASTROS / ARQ.arquivo("leitura_arquivos.csv"), ["arquivo", "ordem_data", "confirmado_em"], linhas)


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("arquivo", type=Path)
    ap.add_argument("--instituicao", required=True)
    ap.add_argument("--tipo", required=True, choices=["extrato", "fatura"])
    ap.add_argument("--mes")
    ap.add_argument("--ordem-data", default="", choices=["", "dia_mes", "mes_dia"])
    ap.add_argument("--aplicar", action="store_true")
    a = ap.parse_args(argv)
    if a.tipo == "fatura" and not a.mes:
        ap.error("em fatura, informe --mes (mês do vencimento)")
    if a.mes and not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", a.mes):
        ap.error("--mes deve ser AAAA-MM")
    if not re.fullmatch(r"[\w .&-]+", a.instituicao) or not a.instituicao.strip(" ."):
        ap.error("instituição só pode ter letras, números, espaço, ponto, & e hífen")
    formato, dados = a.arquivo.suffix.lower().lstrip("."), a.arquivo.read_bytes()
    try:
        linhas = generico.extrair(dados, formato, a.tipo, a.mes or "", a.ordem_data)
    except generico.OutraMoeda as e:
        print(f"OUTRA MOEDA: {e}", file=sys.stderr)
        return 1
    except generico.OrdemDaData as e:
        print(f"ORDEM DA DATA: {e}", file=sys.stderr)
        return 1
    except generico.FormatoDesconhecido as e:
        print(f"NÃO IMPORTADO: {e}", file=sys.stderr)
        return 1
    mes = a.mes or generico.mes_do_arquivo(linhas)
    entradas = sum((l.valor for l in linhas if l.valor > 0), Decimal(0))
    saidas = sum((l.valor for l in linhas if l.valor < 0), Decimal(0))
    print(f"{a.instituicao} · {a.tipo} · {mes} · {formato.upper()}{' (PDF: leitura experimental, conferir tudo)' if formato == 'pdf' else ''}")
    print(f"{len(linhas)} lançamentos de {min(l.data for l in linhas)} a {max(l.data for l in linhas)} · valores em {ARQ.moeda} · "
          f"entradas {entradas:.2f} · saídas {saidas:.2f} · líquido {entradas + saidas:.2f}")
    for l in linhas[:8]:
        print(f"  {l.data}  {l.valor:>12.2f}  {mascarar(l.descricao)[:70]} {l.parcela}")
    doc = Documento(a.instituicao.strip(), a.tipo, mes, formato)
    alvo = doc.pasta(DESTINO) / doc.nome
    if alvo.exists():
        igual = alvo.read_bytes() == dados
        print("Já estava em dados/brutos." if igual else f"CONFLITO: já existe {alvo.name} com outro conteúdo. Nada foi copiado.")
        return 0 if igual else 1
    if a.aplicar:
        alvo.parent.mkdir(parents=True, exist_ok=True)
        alvo.write_bytes(dados)
        if a.ordem_data:
            gravar_ordem(alvo.name, a.ordem_data)
        print(f"Copiado para {alvo}")
    else:
        print("Simulação: nada foi copiado. Confira e rode de novo com --aplicar.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
