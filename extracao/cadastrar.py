"""Grava nos cadastros o que a pessoa pediu: conta, cartão, dívida, meta, investimento, orçamento e o que não está em nenhum extrato.

    uv run python cadastrar.py campos [<cadastro>]                     os campos de cada cadastro e como escrever cada um
    uv run python cadastrar.py <cadastro> "campo=valor" [...]          mostra como fica; com --aplicar no fim, grava
    uv run python cadastrar.py <cadastro> --lote <arquivo, ou -> [--aplicar]      um item por linha, com campo=valor | campo=valor
    uv run python cadastrar.py tirar <cadastro> "campo=valor" [...] [--aplicar]   tira a linha que tem esses valores
    uv run python cadastrar.py conferir                                confere tudo que já está nos cadastros; não grava

- Com o `id` ou o nome de um item que já existe em id=, muda só o que foi dito. Campo vazio ("aporte_mensal=") apaga o valor.
- Lote: se uma linha tiver erro, nada é gravado.
- Valor como a pessoa escreveu: 1234.56, 1234,56, 1.234,56 ou R$ 1.234,56. "1.234" tem duas leituras: o programa pede de outro jeito.
- Categoria, código e nome vão no idioma dos arquivos da pessoa, no da tela ou em português. O nome do campo, em português.
- Subcategoria, tipo de investimento e regra não são daqui: taxonomia.py e regra.py.

Este arquivo é o mesmo no app e no plugin: mudou num, copiar para o outro.
"""

from __future__ import annotations

import argparse
import re
import sys
import uuid
from calendar import monthrange
from collections import Counter
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from itertools import count
from pathlib import Path
from typing import Callable

import manuais
import mercado
from classificar import _ler
from mascara import mascarar
from normalizar import ARQ, CADASTROS, LANCAMENTOS, ler_csv, sem_acentos, slug
from taxonomia import COM_CATEGORIA, _igual

Linha = dict[str, str]
APORTES = "Futuro · Aportes"


# ---------- como a pessoa escreve cada coisa. Erro é ValueError, com o que está errado ----------


@dataclass(frozen=True)
class Campo:
    ler: Callable[[str], str]  # o que a pessoa escreveu -> o que vai para o arquivo
    como: str
    obrigatorio: bool = False
    padrao: str = ""
    extra: bool = False  # coluna que só entra no arquivo quando alguém usa
    numero: bool = False
    livre: bool = False  # texto da pessoa; o resto (código, data, id) tem uma escrita só


def decimal(texto: str, milhar: bool = True) -> Decimal:
    """Número escrito com ponto ou vírgula. Com `milhar`, "1.234" não tem uma leitura só e é recusado."""
    t = re.sub(rf"(?i)US\$|R\$|[€£$¥]|{ARQ.moeda}|[\s'’]", "", texto)
    m = re.fullmatch(r"([+-]?)(\d+)((?:[.,]\d+)*)", t)
    if not m:
        raise ValueError(f"não entendi o número {texto!r}")
    partes = re.findall(r"([.,])(\d+)", m[3])
    inteiro, fim = m[2], ""
    if partes:
        separador, resto = partes[-1]
        antes = partes[:-1]
        so_milhar = len(partes) > 1 and all(s == separador for s, _ in partes)
        grupos = partes if so_milhar else antes
        if any(len(g) != 3 for _, g in grupos) or len({s for s, _ in grupos}) > 1 or (grupos and len(inteiro) > 3):
            raise ValueError(f"não entendi o número {texto!r}")
        if milhar and len(partes) == 1 and len(resto) == 3 and len(inteiro) <= 3 and inteiro != "0":
            raise ValueError(f"{texto!r} pode ser {inteiro}{resto} ou {inteiro} e uma fração: escreva com os centavos, como {inteiro}{resto}.00")
        inteiro += "".join(g for _, g in grupos)
        fim = "" if so_milhar else resto
    return Decimal(f"{m[1]}{inteiro}.{fim or 0}")


def dinheiro(obrigatorio: bool = False, minimo: str = "0", padrao: str = "") -> Campo:
    def ler(v: str) -> str:
        d = decimal(v)
        if d < Decimal(minimo):
            raise ValueError(f"precisa ser {'maior que zero' if minimo == '0.01' else f'no mínimo {minimo}'}")
        if d != d.quantize(Decimal("0.01")):
            raise ValueError("use até 2 casas depois da vírgula")
        return f"{d:.2f}"

    return Campo(ler, "valor em dinheiro", obrigatorio, padrao, numero=True)


def porcentagem(maximo: int, como: str, extra: bool = False) -> Campo:
    def ler(v: str) -> str:
        d = decimal(v.replace("%", ""), milhar=False)
        if not 0 <= d <= maximo:
            raise ValueError(f"precisa estar entre 0 e {maximo}. Escreva 3 para 3%")
        return f"{d.normalize():f}"

    return Campo(ler, como, extra=extra, numero=True)


def quantidade() -> Campo:
    return Campo(lambda v: f"{decimal(v, milhar=False).normalize():f}", "número", numero=True)


def inteiro(minimo: int, maximo: int, como: str = "") -> Campo:
    def ler(v: str) -> str:
        if not re.fullmatch(r"\d+", v) or not minimo <= int(v) <= maximo:
            raise ValueError(f"precisa ser um número inteiro de {minimo} a {maximo}")
        return str(int(v))

    return Campo(ler, como or f"número de {minimo} a {maximo}", numero=True)


def texto(maximo: int = 80, obrigatorio: bool = False, extra: bool = False) -> Campo:
    def ler(v: str) -> str:
        v = " ".join(mascarar(v).split())
        if len(v) > maximo:
            raise ValueError(f"use até {maximo} letras")
        if v.startswith("="):
            raise ValueError('não pode começar com "="')
        if re.search(r"\d(?:[ -]?\d){12,}", v):
            raise ValueError("parece o número inteiro de um cartão ou de uma conta: use só os 4 últimos")
        return v

    return Campo(ler, f"texto, até {maximo} letras", obrigatorio, extra=extra, livre=True)


def _dia(v: str) -> str:
    if not re.fullmatch(r"\d{4}-\d\d-\d\d", v):
        raise ValueError("escreva AAAA-MM-DD")
    try:
        d = date.fromisoformat(v)
    except ValueError:
        raise ValueError(f"o dia {v} não existe") from None
    if not 1950 <= d.year <= 2100:
        raise ValueError(f"confira o ano de {v}")
    return v


def data(obrigatorio: bool = False, extra: bool = False) -> Campo:
    return Campo(_dia, "AAAA-MM-DD", obrigatorio, extra=extra)


def _mes(v: str) -> str:
    if not re.fullmatch(r"\d{4}-\d\d(-\d\d)?", v):
        raise ValueError("escreva AAAA-MM")
    return _dia(v if len(v) == 10 else f"{v}-01")[:7]


def nomes_de(v: str) -> set[str]:
    """O nome como está no arquivo, como aparece na tela e em português."""
    return {_igual(v.removeprefix("=")), _igual(ARQ.fora(v)), _igual(ARQ.nome_na_tela(v))}


def um_de(validos: Callable[[], list[str]], obrigatorio: bool = False, padrao: str = "") -> Campo:
    def ler(v: str) -> str:
        lista = validos()
        if v in lista:  # nas linhas já gravadas
            return v
        if achou := next((x for x in lista if _igual(v) in nomes_de(x)), None):
            return achou
        raise ValueError(f"não existe {v!r}. Use um destes: {', '.join(ARQ.fora(x) for x in lista)}")

    return Campo(ler, "um da lista", obrigatorio, padrao)


def codigo(*validos: str, obrigatorio: bool = False, padrao: str = "") -> Campo:
    c = um_de(lambda: list(validos), obrigatorio, padrao)
    return Campo(c.ler, " | ".join(validos), obrigatorio, padrao)


def de_um_cadastro(nome: str, obrigatorio: bool = False) -> Campo:
    """`id` de uma linha de outro cadastro. Aceita também o nome dela."""
    return Campo(lambda v: _achar(_ler(nome), v)["id"], f"id ou nome em {nome}", obrigatorio)


def _nome(l: Linha) -> str:
    return l.get("nome") or l.get("apelido") or l.get("instituicao") or l.get("descricao") or l["id"]


def _achar(linhas: list[Linha], v: str) -> Linha:
    achadas = [l for l in linhas if l["id"] == v] or [l for l in linhas if _igual(_nome(l)) == _igual(v)]
    if len(achadas) != 1:
        existem = ", ".join(f"{l['id']} ({_nome(l)})" for l in (achadas or linhas)[:20]) or "nenhum"
        raise ValueError(f"{'mais de um item com o nome' if achadas else 'não existe'} {v!r}. Existem: {existem}")
    return achadas[0]


def _instituicao(v: str) -> str:
    """Escrita igual à que já existe: é por ela que a importação liga o arquivo à conta."""
    v = texto(40).ler(v)
    conhecidas = {c["instituicao"] for nome in ("contas.csv", "cartoes.csv") for c in _ler(nome)} | {"Nubank"}
    return next((c for c in sorted(conhecidas) if _igual(c) == _igual(v)), v)


def _final(v: str) -> str:
    if not re.fullmatch(r"\d{4}", v):
        raise ValueError("só os 4 últimos números do cartão")
    return v


def _conta_mascarada(v: str) -> str:
    n = re.sub(r"\D", "", v)
    return f"•••{n[-4:]}" if len(n) > 4 else texto(20).ler(v)


def _liquidez(v: str) -> str:
    """D+n, ou só no vencimento. Mesma leitura de prazoDe() em dashboard/src/calc/posicoes.ts."""
    if re.search(r"(?i)D\s*\+\s*\d+", v):
        return texto(40).ler(v)
    if re.search(r"(?i)venc|matur|éch[ée]an|di[áa]ri|imediat|daily|immediat|instant|quotidien|inmediat", v):
        return texto(40).ler(v)
    raise ValueError('escreva "D+0" (no mesmo dia), "D+1" (no dia útil seguinte), "D+30"... ou "No vencimento"')


# ---------- contas de cada cadastro. `l` é a linha que vai ser gravada; `antes`, a que existia ----------


def _hoje() -> date:
    return date.today()


def _somar_meses(mes: str, n: int) -> str:
    ano, m = divmod(int(mes[:4]) * 12 + int(mes[5:7]) - 1 + n, 12)
    return f"{ano:04d}-{m + 1:02d}"


def _divida(l: Linha, ajuda: Linha, antes: Linha | None) -> None:
    if resta := ajuda.get("parcelas_restantes"):
        if not l["parcelas_total"]:
            raise ValueError("parcelas_restantes só serve com parcelas_total")
        l["parcelas_pagas"] = str(int(l["parcelas_total"]) - int(resta))
    if proximo := ajuda.get("proximo_vencimento"):
        l["dia_vencimento"] = str(int(proximo[8:]))
        if l["parcelas_total"] and l["parcelas_pagas"]:
            l["fim"] = _somar_meses(proximo[:7], int(l["parcelas_total"]) - int(l["parcelas_pagas"]) - 1)
            l["inicio"] = _somar_meses(l["fim"], 1 - int(l["parcelas_total"]))
    if l["parcelas_total"]:
        if l["inicio"] and not l["fim"]:
            l["fim"] = _somar_meses(l["inicio"], int(l["parcelas_total"]) - 1)
        elif l["fim"] and not l["inicio"]:
            l["inicio"] = _somar_meses(l["fim"], 1 - int(l["parcelas_total"]))
    if l["status"] == "quitado":
        l["saldo_devedor"] = "0.00"
    novo_saldo = not antes or l["saldo_devedor"] != antes["saldo_devedor"]
    if l["saldo_devedor"] and novo_saldo and (not l["data_saldo"] or (antes and l["data_saldo"] == antes["data_saldo"])):
        l["data_saldo"] = _hoje().isoformat()


def taxa_embutida(saldo: float, parcela: float, n: int, ate: float = 1) -> float:
    """Taxa por mês, em %, que faz `n` parcelas valerem `saldo` hoje; a primeira vence daqui a `ate` meses."""
    vale = lambda i: (parcela * n if abs(i) < 1e-9 else parcela * (1 - (1 + i) ** -n) / i) * (1 + i) ** (1 - ate)  # noqa: E731
    menor, maior = -0.5, 5.0
    for _ in range(80):
        meio = (menor + maior) / 2
        menor, maior = (meio, maior) if vale(meio) > saldo else (menor, meio)
    return (menor + maior) / 2 * 100


def _taxa_do_saldo(l: Linha, saldo: float, parcela: float, resta: int) -> float:
    """O banco informa o saldo de depois da última parcela, ou o do dia, com os juros até ele. Vale a leitura que combina com os juros informados.
    Mesma escolha de calcularDivida() em dashboard/src/calc/dividas.ts."""
    contas = [taxa_embutida(saldo, parcela, resta)]
    if l["fim"] and l["data_saldo"]:
        ano, mes = map(int, _somar_meses(l["fim"][:7], 1 - resta).split("-"))
        proxima = date(ano, mes, min(int(l["dia_vencimento"] or 28), monthrange(ano, mes)[1]))
        if (dias := (proxima - date.fromisoformat(l["data_saldo"])).days) >= 0:  # antes disso, o banco conta menos parcelas pagas que os meses
            contas.append(taxa_embutida(saldo, parcela, resta, dias / (365 / 12)))
    return min(contas, key=lambda c: abs(c - float(l["taxa_mensal"])))


def _conferir_divida(l: Linha) -> tuple[list[str], list[str]]:
    erros, avisos = [], []
    total, pagas = l["parcelas_total"], l["parcelas_pagas"]
    if total and pagas and int(pagas) > int(total):
        erros.append(f"{pagas} parcelas pagas de {total}")
    if l["inicio"] and l["fim"] and l["inicio"] > l["fim"]:
        erros.append(f"começa em {l['inicio']} e termina em {l['fim']}")
    if l["status"] == "ativo" and l["subcategoria"] == "Consignado":
        if faltam := [c for c in ("parcela_valor", "parcelas_total", "dia_vencimento", "inicio", "fim") if not l[c]]:
            erros.append(f"o desconto em folha é calculado com estes campos: faltam {', '.join(faltam)}")
    if l["status"] == "ativo" and l["saldo_devedor"] and l["parcela_valor"] and total and pagas and int(total) > int(pagas):
        saldo, parcela, resta = float(l["saldo_devedor"]), float(l["parcela_valor"]), int(total) - int(pagas)
        if saldo > parcela * resta * 1.01:
            avisos.append(f"o saldo ({saldo:.2f}) é maior que as {resta} parcelas que faltam somadas ({parcela * resta:.2f}): confira os números com a pessoa")
        elif saldo and l["taxa_mensal"] and abs((conta := _taxa_do_saldo(l, saldo, parcela, resta)) - float(l["taxa_mensal"])) > 0.5:
            avisos.append(f"pelos números, os juros são {conta:.2f}% ao mês, e o informado é {l['taxa_mensal']}%: confira com a pessoa")
    if l["valor_contratado"] and l["parcela_valor"] and total and l["taxa_mensal"]:
        # acima da taxa é comum (tarifa e seguro entram na parcela); abaixo, algum dos números está errado
        if (conta := taxa_embutida(float(l["valor_contratado"]), float(l["parcela_valor"]), int(total))) < float(l["taxa_mensal"]) - 0.5:
            avisos.append(f"pelo valor contratado e pelas parcelas, os juros seriam {conta:.2f}% ao mês, menos que os {l['taxa_mensal']}% informados: confira com a pessoa (parcela que diminui com o tempo dá essa diferença)")
    if l.get("cet_anual") and l["taxa_mensal"] and float(l["cet_anual"]) + 0.5 < ((1 + float(l["taxa_mensal"]) / 100) ** 12 - 1) * 100:
        avisos.append("o CET por ano é menor que os juros por ano, e ele inclui os juros: confira com a pessoa")
    return erros, avisos


def _conferir_conta(l: Linha) -> tuple[list[str], list[str]]:
    return (["saldo_inicial e data_saldo_inicial vão juntos"] if bool(l["saldo_inicial"]) != bool(l["data_saldo_inicial"]) else []), []


def _conferir_cartao(l: Linha) -> tuple[list[str], list[str]]:
    faltam = [c for c in ("dia_fechamento", "dia_vencimento", "limite") if not l[c]] if l["ativo"] == "sim" else []
    return [], [f"sem {', '.join(faltam)}: o dashboard estima as datas e não mostra o uso do limite"] if faltam else []


def _conferir_meta(l: Linha) -> tuple[list[str], list[str]]:
    erros, avisos = [], []
    feita = bool(l.get("realizada_em"))
    if (l["status"] == "concluida") != feita:
        erros.append("falta realizada_em, o dia em que a meta foi realizada" if not feita else "realizada_em só serve com status=concluida")
    if l["status"] == "ativo" and l["data_alvo"] and l["data_alvo"] < _hoje().isoformat()[:len(l["data_alvo"])]:
        avisos.append(f"o prazo {l['data_alvo']} já passou")
    if l["status"] == "ativo" and l["ativo_vinculado"] and l["valor_atual"]:
        avisos.append("com ativo_vinculado, o valor guardado é o saldo do investimento: valor_atual só vale enquanto ele não tiver movimento")
    return erros, avisos


def _ativo(l: Linha, ajuda: Linha, antes: Linha | None) -> None:
    if l["tipo"]:
        l["classe"] = next(t["classe"] for t in _ler("tipos_investimento.csv") if t["tipo"] == l["tipo"])
    if ajuda.get("valor_aplicado") and not l["data_inicio"]:
        raise ValueError("valor_aplicado pede data_inicio, o dia da aplicação")


def _conferir_ativo(l: Linha) -> tuple[list[str], list[str]]:
    erros, avisos = [], []
    if (classe := next((t["classe"] for t in _ler("tipos_investimento.csv") if t["tipo"] == l["tipo"]), "")) != l["classe"]:
        erros.append(f"{ARQ.fora(l['tipo'])} é da classe {ARQ.fora(classe)}, e não {ARQ.fora(l['classe']) or '(vazio)'}")
    if l["vencimento"] and l["data_inicio"] and l["vencimento"] <= l["data_inicio"]:
        erros.append(f"vence em {l['vencimento']}, antes de começar")
    dia = date(2026, 1, 2)
    try:
        if ARQ.moeda == "BRL":
            mercado.taxa_diaria(l, {"cdi": {dia: 0.05}, "selic": {dia: 0.05}, "ipca": {dia.replace(day=1): 0.4}})(dia)
        else:
            mercado.taxa_diaria_fora(l, {dia: 0.01})(dia)
    except ValueError as e:
        erros.append(str(e).removeprefix(f"{l['id']}: "))
    if l["ativo"] == "sim" and not l["liquidez"] and not l["vencimento"]:
        avisos.append("sem liquidez: diga em quanto tempo o dinheiro volta para a conta (D+0, D+1...)")
    if l["finalidade"] == "Reserva" and l["vencimento"] and not l["liquidez"]:
        avisos.append("é da reserva de emergência e só devolve o dinheiro no vencimento")
    return erros, avisos


def _vem_do_extrato(ativo: Linha) -> list[str]:
    """RDB do Nubank: mercado.sincronizar_movimentos já tira do extrato cada aplicação e resgate."""
    if (ativo["tipo"], ativo["instituicao"]) != ("RDB", "Nubank"):
        return []
    return ["no RDB do Nubank, cada aplicação e resgate já vem do extrato: cadastre só o que é de antes do primeiro extrato importado"]


def _movimento(l: Linha, ajuda: Linha, antes: Linha | None) -> None:
    if l["quantidade"] and l["preco_unitario"] and not l["valor"]:
        l["valor"] = f"{Decimal(l['quantidade']) * Decimal(l['preco_unitario']):.2f}"


def _conferir_movimento(l: Linha) -> tuple[list[str], list[str]]:
    ativo = next((a for a in _ler("ativos.csv") if a["id"] == l["ativo_id"]), None)
    erros = [f"{l['data']} ainda não chegou"] if l["data"] > _hoje().isoformat() else []
    if ativo and ativo["vencimento"] and l["data"] > ativo["vencimento"] and l["operacao"] in mercado.ENTRADAS:
        erros.append(f"{ativo['nome']} venceu em {ativo['vencimento']}")
    return erros, _vem_do_extrato(ativo) if ativo and not l["lancamento_id"] else []


def _destino(l: Linha, ajuda: Linha, antes: Linha | None) -> None:
    """Acha tipo, categoria e subcategoria pelo que a pessoa escreveu, juntas ("Alimentação · Padaria") ou separadas."""
    pares = [(s["tipo"], s["categoria"], s["subcategoria"]) for s in _ler("subcategorias.csv")]
    pares += [("movimentacao", m["grupo"], m["movimentacao"]) for m in _ler("movimentacoes.csv")]
    pares = [p for p in pares if l["tipo"] in ("", p[0])]
    cat, sub = _igual(l["categoria"]), _igual(l["subcategoria"])
    if sub:
        achados = [p for p in pares if cat in nomes_de(p[1]) and sub in nomes_de(p[2])]
    else:
        juntas = lambda p: {f"{a} {meio} {b}" for a in nomes_de(p[1]) for b in nomes_de(p[2]) for meio in "·›/"}  # noqa: E731
        achados = ([p for p in pares if cat in juntas(p)] or list(dict.fromkeys((p[0], p[1], "") for p in pares if cat in nomes_de(p[1])))
                   or [p for p in pares if cat in nomes_de(p[2])])
    if len(achados) != 1:
        onde = " › ".join(filter(None, (l["categoria"], l["subcategoria"])))
        raise ValueError(f"{'mais de um lugar com o nome' if achados else 'não existe'} {onde!r}{': diga o tipo' if achados else ''}")
    l["tipo"], l["categoria"], l["subcategoria"] = achados[0]


def _conferir_orcamento(l: Linha) -> tuple[list[str], list[str]]:
    if l["tipo"] == "movimentacao" and (l["categoria"] != APORTES or not l["subcategoria"]):
        return [f"das movimentações, só as de {ARQ.fora(APORTES)} entram no orçamento, uma por linha"], []
    return [], []


def _manual(l: Linha, ajuda: Linha, antes: Linha | None) -> None:
    _destino(l, ajuda, antes)
    if l["tipo"] == "movimentacao":
        raise ValueError("só receita e despesa entram aqui: movimentação vem do extrato")
    if not l["subcategoria"]:
        raise ValueError(f"falta a subcategoria de {ARQ.fora(l['categoria'])}")


def _conferir_manual(l: Linha) -> tuple[list[str], list[str]]:
    return [f"{l['data']} ainda não chegou"] if l["data"] > _hoje().isoformat() else [], []


# --- a tabela inteira, depois da mudança


def _uma_por_instituicao(linhas: list[Linha]) -> tuple[list[str], list[str]]:
    n = Counter(l["instituicao"] for l in linhas)
    return [f"{i} tem {q} cadastros: por enquanto é um por instituição, porque a importação não saberia de qual é cada arquivo" for i, q in n.items() if q > 1], []


def _nomes_diferentes(linhas: list[Linha]) -> tuple[list[str], list[str]]:
    n = Counter(_igual(l["nome"]) for l in linhas)
    return [f"dois itens com o nome {l['nome']!r}: para mudar o que já existe, diga id=; para ter dois, use nomes diferentes"
            for l in linhas if n.pop(_igual(l["nome"]), 0) > 1], []


def _ja_no_banco(linhas: list[Linha]) -> tuple[list[str], list[str]]:
    banco = manuais.do_banco()
    return [], [f"{_rotulo('lancamentos_manuais', l)}: já existe no extrato ou na fatura {x['data']} {x['valor']} {mascarar(x['descricao'])[:50]}. Se for a mesma coisa, não cadastre"
                for l in linhas for x in manuais.parecidos(l, banco)[:3]]


def _alvo_fecha(linhas: list[Linha]) -> tuple[list[str], list[str]]:
    soma = sum(Decimal(l.get("alocacao_alvo") or 0) for l in linhas)
    return ([f"os alvos somam {soma.normalize():f}%"] if soma > 100 else []), ([f"os alvos somam {soma.normalize():f}%, e não 100%"] if 0 < soma < 100 else [])


def _orcamento_fecha(linhas: list[Linha]) -> tuple[list[str], list[str]]:
    """Categoria com valor para ela inteira e também para as subcategorias: vale o maior dos dois, e a pessoa precisa saber."""
    avisos = []
    vigentes: dict[tuple[str, str, str], Linha] = {}
    for l in sorted(linhas, key=lambda l: l["vigencia_inicio"]):
        vigentes[l["tipo"], l["categoria"], l["subcategoria"]] = l
    for (tipo, cat, sub), l in vigentes.items():
        subs = sum((Decimal(x["valor_mensal"] or 0) for (t, c, s), x in vigentes.items() if (t, c) == (tipo, cat) and s), Decimal(0))
        if not sub and subs > Decimal(l["valor_mensal"] or 0) > 0:
            avisos.append(f"{ARQ.fora(cat)}: a categoria inteira tem {l['valor_mensal']}, e as subcategorias somam {subs}. Vale a soma")
    return [], avisos


# --- quem usa a linha, antes de tirar


def _com_lancamentos(l: Linha) -> str:
    n = sum(x["conta_ou_cartao"] == l["id"] for p in LANCAMENTOS.glob("*.csv") for x in ler_csv(p))
    return f"tem {n} lançamentos. Para deixar de usar, marque como inativo" if n else ""


def _com_movimentos(l: Linha) -> str:
    n = sum(m["ativo_id"] == l["id"] for m in _ler("movimentos_carteira.csv"))
    metas = [m["nome"] for m in _ler("metas.csv") if m["ativo_vinculado"] == l["id"]]
    return f"tem {n} movimentos na carteira. Investimento encerrado: ativo=nao" if n else f"guarda o dinheiro da meta {metas[0]}" if metas else ""


# ---------- cadastros ----------


@dataclass(frozen=True)
class Cadastro:
    campos: dict[str, Campo]  # na ordem das colunas
    ajuda: dict[str, Campo] = field(default_factory=dict)  # a pessoa informa, mas não é coluna: outros campos saem dela
    chave: tuple[str, ...] = ("id",)
    novo_id: Callable[[Linha, int], str] = lambda l, n: _numerado(_em_id(l["nome"]), n)  # n: 2 quando o 1º já existe
    completar: Callable[[Linha, Linha, Linha | None], None] = lambda l, ajuda, antes: None
    conferir: Callable[[Linha], tuple[list[str], list[str]]] = lambda l: ([], [])
    tabela: Callable[[list[Linha]], tuple[list[str], list[str]]] = lambda ls: ([], [])
    preso: Callable[[Linha], str] = lambda l: ""
    depois: str = ""


def _numerado(base: str, n: int) -> str:
    return base if n == 1 else f"{base}-{n}"


def _em_id(nome: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", sem_acentos(nome).lower()).strip("-")[:40].strip("-") or "item"


def _tipos() -> list[str]:
    return [t["tipo"] for t in _ler("tipos_investimento.csv")]


SIM_NAO = codigo("sim", "nao", padrao="sim")
INDEXADORES = um_de(lambda: ["CDI", "Selic", "IPCA", "Prefixado"] if ARQ.moeda == "BRL" else ["Taxa variável", "Prefixado", "Taxa de referência"], True)
ID = Campo(lambda v: v, "sai do nome; para mudar um item, o id ou o nome dele")
MERCADO = "Rode `python -m mercado atualizar` para calcular o saldo."

TABELAS: dict[str, Cadastro] = {
    "contas": Cadastro(
        dict(id=ID, instituicao=Campo(_instituicao, "nome do banco", True), apelido=texto(40), tipo=codigo("corrente", "poupanca", padrao="corrente"), agencia=texto(10),
             conta_mascarada=Campo(_conta_mascarada, "só os últimos números", livre=True), saldo_inicial=dinheiro(minimo="-9999999999"), data_saldo_inicial=data(), ativa=SIM_NAO),
        novo_id=lambda l, n: _numerado(f"{slug(l['instituicao'])}-conta", n), conferir=_conferir_conta, tabela=_uma_por_instituicao, preso=_com_lancamentos),
    "cartoes": Cadastro(
        dict(id=ID, instituicao=Campo(_instituicao, "nome do banco", True), apelido=texto(40), bandeira=texto(20), final=Campo(_final, "4 últimos números"),
             dia_fechamento=inteiro(1, 31), dia_vencimento=inteiro(1, 31), limite=dinheiro(minimo="0.01"), conta_pagamento=de_um_cadastro("contas.csv"), ativo=SIM_NAO),
        novo_id=lambda l, n: _numerado(f"{slug(l['instituicao'])}-cartao", n), conferir=_conferir_cartao, tabela=_uma_por_instituicao, preso=_com_lancamentos),
    "dividas": Cadastro(
        dict(id=ID, nome=texto(60, True), credor=texto(40, True), categoria=codigo("Dívidas", padrao="Dívidas"),
             subcategoria=um_de(lambda: [s["subcategoria"] for s in _ler("subcategorias.csv") if s["categoria"] == "Dívidas" and s["tipo"] == "despesa"], True),
             valor_contratado=dinheiro(), saldo_devedor=dinheiro(True), data_saldo=data(), taxa_mensal=porcentagem(100, "juros por mês em %: 3 ou 1.35"), parcela_valor=dinheiro(),
             parcelas_total=inteiro(1, 600), parcelas_pagas=inteiro(0, 600), dia_vencimento=inteiro(1, 31), inicio=Campo(_mes, "AAAA-MM da 1ª parcela"),
             fim=Campo(_mes, "AAAA-MM da última parcela"), status=codigo("ativo", "quitado", padrao="ativo"),
             cet_anual=porcentagem(2000, "CET por ano em %, se o contrato disser", extra=True)),
        ajuda=dict(parcelas_restantes=inteiro(0, 600, "quantas faltam, no lugar de parcelas_pagas"),
                   proximo_vencimento=Campo(_dia, "AAAA-MM-DD: dele saem dia_vencimento, inicio e fim")),
        completar=_divida, conferir=_conferir_divida, tabela=_nomes_diferentes, depois="Consignado: rode importar.py, que refaz o desconto em folha."),
    "metas": Cadastro(
        dict(id=ID, nome=texto(60, True), tipo=texto(40), valor_alvo=dinheiro(True, "0.01"), valor_atual=dinheiro(),
             data_alvo=Campo(lambda v: _mes(v) if len(v) == 7 else _dia(v), "AAAA-MM ou AAAA-MM-DD"), aporte_mensal=dinheiro(), ativo_vinculado=de_um_cadastro("ativos.csv"),
             prioridade=inteiro(1, 99), status=codigo("ativo", "pausada", "concluida", "cancelada", padrao="ativo"), observacao=texto(200, extra=True), realizada_em=data(extra=True)),
        conferir=_conferir_meta, tabela=_nomes_diferentes),
    "ativos": Cadastro(
        dict(id=ID, nome=texto(60, True), classe=Campo(lambda v: v, "sai do tipo"), tipo=um_de(_tipos, True), ticker=texto(20), instituicao=texto(40, True), indexador=INDEXADORES,
             taxa_contrato=texto(60, True), vencimento=data(), finalidade=codigo("Reserva", "Meta", "Longo prazo", "Aposentadoria", padrao="Longo prazo"),
             liquidez=Campo(_liquidez, "D+0, D+1, D+30 ou No vencimento", livre=True), data_inicio=data(), ativo=SIM_NAO),
        ajuda=dict(valor_aplicado=dinheiro(minimo="0.01")), completar=_ativo, conferir=_conferir_ativo, tabela=_nomes_diferentes, preso=_com_movimentos, depois=MERCADO),
    "movimentos_carteira": Cadastro(
        dict(id=ID, data=data(True), ativo_id=de_um_cadastro("ativos.csv", True), operacao=codigo("aplicacao", "resgate", "compra", "venda", "aporte", obrigatorio=True),
             quantidade=quantidade(), preco_unitario=quantidade(), valor=dinheiro(True, "0.01"), taxas=dinheiro(padrao="0.00"),
             lancamento_id=Campo(lambda v: v, "o programa preenche, quando o movimento vem do extrato"), observacao=texto(200)),
        novo_id=lambda l, n: str(uuid.uuid5(mercado.NAMESPACE_MOV, "|".join([l["data"], l["ativo_id"], l["operacao"], l["valor"], str(n)]))),
        completar=_movimento, conferir=_conferir_movimento, depois=MERCADO),
    "orcamento": Cadastro(
        dict(tipo=codigo("receita", "despesa", "movimentacao"), categoria=texto(80, True), subcategoria=texto(80), valor_mensal=dinheiro(True),
             vigencia_inicio=Campo(lambda v: f"{_mes(v)}-01", "AAAA-MM: vale daí em diante", True), observacao=texto(200)),
        chave=("tipo", "categoria", "subcategoria", "vigencia_inicio"), completar=_destino, conferir=_conferir_orcamento, tabela=_orcamento_fecha),
    "lancamentos_manuais": Cadastro(
        dict(id=ID, data=data(True), descricao=texto(80, True), valor=dinheiro(True, "0.01"), tipo=codigo("receita", "despesa"), categoria=texto(80, True), subcategoria=texto(80),
             forma_pagamento=codigo("dinheiro", "outra", padrao="dinheiro"), observacao=texto(200)),
        novo_id=lambda l, n: _numerado(f"{l['data']}-{_em_id(l['descricao'])[:20]}", n), completar=_manual, conferir=_conferir_manual, tabela=_ja_no_banco),
    "classes_investimento": Cadastro(
        dict(classe=um_de(lambda: [c["classe"] for c in _ler("classes_investimento.csv")], True), alocacao_alvo=porcentagem(100, "parte da carteira, em %", extra=True)),
        chave=("classe",), tabela=_alvo_fecha),
}
# duas linhas com estes campos iguais podem ser duas de verdade: a pessoa confirma com --igual
IGUAIS = {"movimentos_carteira": ("data", "ativo_id", "operacao", "valor"), "lancamentos_manuais": ("data", "valor", "tipo", "descricao")}


# ---------- gravar ----------


@dataclass
class Resultado:
    nome: str
    linhas: list[Linha]
    mudancas: list[tuple[Linha | None, Linha]] = field(default_factory=list)  # (como era, como fica)
    movimentos: list[Linha] = field(default_factory=list)  # aplicação inicial de um investimento novo
    erros: list[str] = field(default_factory=list)
    avisos: list[str] = field(default_factory=list)


def ler_campos(nome: str, pedido: Linha) -> Linha:
    """{campo em português: valor pronto}. Junta todos os erros numa mensagem só."""
    c, pronto, erros = TABELAS[nome], {}, []
    for escrito, v in pedido.items():
        campo = ARQ._colunas_dentro.get(escrito, escrito) if escrito not in {*c.campos, *c.ajuda} else escrito
        regra = c.campos.get(campo) or c.ajuda.get(campo)
        if not regra:
            erros.append(f"não há o campo {escrito!r}. Há: {', '.join([*c.campos, *c.ajuda])}")
            continue
        try:
            pronto[campo] = regra.ler(v.strip()) if v.strip() else ""
        except ValueError as e:
            erros.append(f"{campo}: {e}")
    if erros:
        raise ValueError("; ".join(erros))
    return pronto


def _um(r: Resultado, pedido: Linha, igual: bool) -> None:
    c = TABELAS[r.nome]
    dito = ler_campos(r.nome, pedido)
    ajuda = {k: dito.pop(k) for k in list(dito) if k in c.ajuda}
    antes = _achar(r.linhas, dito.pop("id")) if dito.get("id") else None
    dito.pop("id", None)
    if antes:
        l = {k: antes.get(k) or "" for k in {**antes, **c.campos}} | dito
    else:
        l = {k: campo.padrao for k, campo in c.campos.items()} | dito
    c.completar(l, ajuda, antes)
    if antes is None and "id" not in c.chave:
        antes = next((x for x in r.linhas if all(x[k] == l[k] for k in c.chave) or _por_preencher(r.nome, x, l)), None)
        l = {k: antes.get(k) or "" for k in {**antes, **c.campos}} | {k: l[k] for k in {*dito, *c.chave}} if antes else l
    if faltam := [k for k, campo in c.campos.items() if campo.obrigatorio and not l[k]]:
        raise ValueError(f"falta {', '.join(faltam)}")
    if antes is None and "id" in c.chave:
        usados = {x["id"]: x for x in r.linhas}
        if r.nome in IGUAIS and not igual and any(all(x[k] == l[k] for k in IGUAIS[r.nome]) for x in r.linhas):
            raise ValueError("já existe um igual. Se são dois de verdade, repita com --igual")
        l["id"] = next(i for n in count(1) if (i := c.novo_id(l, n)) not in usados)
    erros, avisos = c.conferir(l)
    if erros:
        raise ValueError("; ".join(erros))
    r.avisos += [f"{_rotulo(r.nome, l)}: {a}" for a in avisos]
    if v := ajuda.get("valor_aplicado"):
        if antes:
            raise ValueError("valor_aplicado é só para investimento novo. Neste, cadastre em movimentos_carteira")
        m = {k: "" for k in TABELAS["movimentos_carteira"].campos} | dict(data=l["data_inicio"], ativo_id=l["id"], operacao="aplicacao", valor=v, taxas="0.00")
        r.movimentos.append(m | {"id": TABELAS["movimentos_carteira"].novo_id(m, 1)})
        r.avisos += [f"{_rotulo(r.nome, l)}: {a}" for a in _vem_do_extrato(l)]
    elif r.nome == "ativos" and not antes and not _vem_do_extrato(l):
        r.avisos.append(f"{_rotulo(r.nome, l)}: ainda sem dinheiro aplicado. Diga valor_aplicado, ou cadastre cada aplicação em movimentos_carteira")
    if antes:
        r.linhas[r.linhas.index(antes)] = l
    else:
        r.linhas.append(l)
    r.mudancas.append((antes, l))


def _por_preencher(nome: str, x: Linha, l: Linha | None = None) -> bool:
    """Linha do orçamento que ainda não tem valor; com `l`, do mesmo lugar que ela."""
    return nome == "orcamento" and not x["valor_mensal"] and (l is None or all(x[k] == l[k] for k in ("tipo", "categoria", "subcategoria")))


def preparar(nome: str, pedidos: list[Linha], igual: bool = False) -> Resultado:
    r = Resultado(nome, _ler(f"{nome}.csv"))
    for i, p in enumerate(pedidos, 1):
        try:
            _um(r, p, igual)
        except ValueError as e:
            r.erros.append(f"{f'linha {i}: ' if len(pedidos) > 1 else ''}{e}")
    antes, depois = TABELAS[nome].tabela(_ler(f"{nome}.csv")), TABELAS[nome].tabela(r.linhas)
    r.erros += [e for e in depois[0] if e not in antes[0]]  # problema que já existia não impede a mudança: quem mostra é `conferir`
    r.avisos += [a for a in depois[1] if a not in antes[1]]
    if not pedidos:
        r.erros.append("diga o que cadastrar: campo=valor")
    return r


def _colunas(nome: str, linhas: list[Linha]) -> list[str]:
    """As que o arquivo já tem, na ordem dele, e as que faltam. Coluna extra só entra quando alguém usa."""
    atuais = list(next(iter(_ler(f"{nome}.csv")), {}))
    return atuais + [k for k, c in TABELAS[nome].campos.items() if k not in atuais and (not c.extra or any(l.get(k) for l in linhas))]


def _gravar(nome: str, linhas: list[Linha]) -> None:
    colunas = _colunas(nome, linhas)
    ARQ.gravar(CADASTROS / ARQ.arquivo(f"{nome}.csv"), colunas, [{k: l.get(k) or "" for k in colunas} for l in linhas])
    if nome == "lancamentos_manuais":
        manuais.gerar()


def gravar(r: Resultado) -> None:
    _gravar(r.nome, r.linhas)
    if r.movimentos:
        _gravar("movimentos_carteira", [*_ler("movimentos_carteira.csv"), *r.movimentos])


def tirar(nome: str, pedido: Linha) -> Resultado:
    c, r = TABELAS[nome], Resultado(nome, _ler(f"{nome}.csv"))
    try:
        if nome == "classes_investimento":
            raise ValueError("classe não sai. Para tirar o alvo: classes_investimento classe=... alocacao_alvo=")
        dito = ler_campos(nome, pedido)
        if dito.get("id"):
            dito["id"] = _achar(r.linhas, dito["id"])["id"]
        if dito.get("categoria"):
            _destino(alvo := {"tipo": "", "subcategoria": ""} | dito, {}, None)
            dito |= {k: alvo[k] for k in ("tipo", "categoria", "subcategoria")}
        achadas = [l for l in r.linhas if dito and all((l.get(k) or "") == v for k, v in dito.items())]
        if len(achadas) != 1:
            raise ValueError(f"{len(achadas)} linhas com esses valores: diga os campos que apontam para uma só" + "".join(f"\n  {_rotulo(nome, l)}" for l in achadas[:10]))
        if preso := c.preso(achadas[0]):
            raise ValueError(f"{_rotulo(nome, achadas[0])}: {preso}")
        r.linhas.remove(achadas[0])
        r.mudancas.append((achadas[0], {}))
    except ValueError as e:
        r.erros.append(str(e))
    return r


# ---------- conferir o que já existe ----------


def conferir() -> tuple[list[str], list[str], int]:
    """(erros, avisos, linhas lidas) de todos os cadastros deste arquivo, e das categorias citadas em todos."""
    erros, avisos, n = [], [], 0
    lugares = {(s["categoria"], s["subcategoria"]) for s in _ler("subcategorias.csv")} | {(m["grupo"], m["movimentacao"]) for m in _ler("movimentacoes.csv")}
    lugares |= {(cat, "") for cat, _ in lugares}
    for nome in COM_CATEGORIA:
        for l in _ler(nome):
            if ((l.get("categoria") or "", l.get("subcategoria") or "")) not in lugares:
                erros.append(f"{nome}: {l.get('contem') or l.get('nome') or l.get('descricao') or l.get('id') or ''}: não existe {ARQ.fora(l['categoria'])} › {ARQ.fora(l['subcategoria'])}")
    for nome, c in TABELAS.items():
        linhas = _ler(f"{nome}.csv")
        n += len(linhas)
        if vazias := [l for l in linhas if _por_preencher(nome, l)]:
            avisos.append(f"{nome}: {len(vazias)} linhas sem valor, que ainda não contam: {', '.join(ARQ.fora(l['subcategoria'] or l['categoria']) for l in vazias)}")
            linhas = [l for l in linhas if l not in vazias]
        vistos: Counter[tuple[str, ...]] = Counter(tuple(l.get(k) or "" for k in c.chave) for l in linhas)
        erros += [f"{nome}: linha repetida: {' › '.join(filter(None, k))}" for k, q in vistos.items() if q > 1]
        for l in linhas:
            onde, ruins = f"{nome}: {_rotulo(nome, l)}", []
            for k, campo in c.campos.items():
                if e := _valor_gravado(campo, l.get(k) or ""):
                    ruins.append(f"{k}: {e}")
            if not ruins:
                completa = {k: l.get(k) or "" for k in c.campos}
                e, a = c.conferir(completa)
                ruins += e
                avisos += [f"{onde}: {x}" for x in a]
            erros += [f"{onde}: {x}" for x in ruins]
        if linhas and not any(e.startswith(f"{nome}: ") for e in erros):
            e, a = c.tabela(linhas)
            erros += [f"{nome}: {x}" for x in e]
            avisos += [f"{nome}: {x}" for x in a]
    return erros, avisos, n


def _valor_gravado(campo: Campo, v: str) -> str:
    """O que há de errado com um valor que já está no arquivo, ou ""."""
    if not v:
        return "está vazio" if campo.obrigatorio else ""
    if campo.numero and not re.fullmatch(r"-?\d+(\.\d+)?", v):
        return f"{v!r} não é um número que o programa lê: escreva como 1234.56"
    try:
        lido = campo.ler(v)
    except ValueError as e:
        return str(e)
    return "" if campo.numero or campo.livre or lido == v else f"{v!r} deveria ser {lido}"


# ---------- comandos ----------


def _rotulo(nome: str, l: Linha) -> str:
    if nome == "orcamento":
        return " › ".join(ARQ.fora(l[k]) for k in ("categoria", "subcategoria") if l[k]) + f" desde {l['vigencia_inicio'][:7]}"
    if nome == "classes_investimento":
        return ARQ.fora(l["classe"])
    if nome == "movimentos_carteira":
        return f"{l['data']} {ARQ.fora(l['operacao'])} {l['valor']} em {l['ativo_id']}"
    return f"{_nome(l)} ({l['id']})"


def _separar(partes: list[str]) -> Linha:
    out: Linha = {}
    for p in partes:
        campo, igual, valor = p.partition("=")
        if not igual or not campo.strip():
            raise ValueError(f"{p!r}: escreva campo=valor")
        if campo.strip() in out:
            raise ValueError(f"{campo.strip()} aparece duas vezes")
        out[campo.strip()] = valor.strip()
    return out


def _mostrar(r: Resultado) -> None:
    for antes, l in r.mudancas:
        if not l:
            print(f"- sai: {_rotulo(r.nome, antes)}")
            print("".join(f"    {k}: {v}\n" for k, v in antes.items() if v and k != "id"), end="")  # para cadastrar de novo, se a pessoa se arrepender
        elif antes is None:
            print(f"+ novo: {_rotulo(r.nome, l)}")
            print("".join(f"    {k}: {l[k]}\n" for k in TABELAS[r.nome].campos if l.get(k) and k != "id"), end="")
        else:
            print(f"~ {_rotulo(r.nome, l)}")
            mudou = [k for k in l if (antes.get(k) or "") != l[k]]
            print("".join(f"    {k}: {antes.get(k) or '(vazio)'} → {l[k] or '(vazio)'}\n" for k in mudou) or "    nada muda\n", end="")
    for m in r.movimentos:
        print(f"+ na carteira: {_rotulo('movimentos_carteira', m)}")
    for a in r.avisos:
        print(f"! {a}")


def _mostrar_campos(nomes: list[str]) -> None:
    for nome in nomes:
        c = TABELAS[nome]
        print(f"{nome} ({ARQ.arquivo(nome + '.csv')})")
        for k, campo in c.campos.items():
            print(f"  {k}{'*' if campo.obrigatorio else ''}: {campo.como}{f'. Sem dizer, {campo.padrao}' if campo.padrao else ''}")
        for k, campo in c.ajuda.items():
            print(f"  {k} (ajuda, não é coluna): {campo.como}")
    print("* obrigatório num item novo")


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("o_que", choices=["campos", "conferir", "tirar", *TABELAS], metavar="campos | conferir | tirar | <cadastro>")
    ap.add_argument("resto", nargs="*", help="campo=valor")
    ap.add_argument("--lote", help="arquivo com um item por linha, ou - para ler da entrada")
    ap.add_argument("--igual", action="store_true", help="são dois iguais de verdade, no mesmo dia e valor")
    ap.add_argument("--aplicar", action="store_true")
    a = ap.parse_args(argv)
    if a.o_que == "campos":
        if ruins := set(a.resto) - TABELAS.keys():
            ap.error(f"não há o cadastro {', '.join(ruins)}. Há: {', '.join(TABELAS)}")
        _mostrar_campos(a.resto or list(TABELAS))
        return 0
    if a.o_que == "conferir":
        erros, avisos, n = conferir()
        print("\n".join([*(f"ERRO {e}" for e in erros), *(f"! {x}" for x in avisos), f"{n} linhas conferidas: {len(erros)} erros e {len(avisos)} avisos"]))
        return 1 if erros else 0
    try:
        if a.o_que == "tirar":
            nome, *partes = a.resto or [""]
            if nome not in TABELAS:
                ap.error(f"tirar de qual cadastro? Há: {', '.join(TABELAS)}")
            r = tirar(nome, _separar(partes))
        else:
            if a.lote and a.resto:
                ap.error("com --lote, os campos vão em cada linha")
            if a.lote:
                conteudo = sys.stdin.buffer.read().decode("utf-8-sig") if a.lote == "-" else Path(a.lote).read_text(encoding="utf-8-sig")
                pedidos = [_separar([p for p in linha.split("|") if p.strip()]) for linha in conteudo.splitlines() if linha.strip() and not linha.startswith("#")]
            else:
                pedidos = [_separar(a.resto)] if a.resto else []
            r = preparar(a.o_que, pedidos, a.igual)
    except ValueError as e:
        print(f"NADA GRAVADO\n- {e}")
        return 1
    if r.erros:
        print("NADA GRAVADO\n" + "\n".join(f"- {e}" for e in r.erros))
        return 1
    _mostrar(r)
    if not a.aplicar:
        print("Simulação. Para gravar, repita com --aplicar.")
        return 0
    gravar(r)
    print(f"Gravado. {TABELAS[r.nome].depois}".strip())
    return 0


if __name__ == "__main__":
    sys.exit(main())
