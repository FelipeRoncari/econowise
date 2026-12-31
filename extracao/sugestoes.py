"""Sugestões da IA: o Python calcula os fatos, o Claude escolhe e explica, a pessoa responde.

    uv run python sugestoes.py fatos [--mes AAAA-MM]
    uv run python sugestoes.py gravar <arquivo.json> [--mes AAAA-MM]
    uv run python sugestoes.py responder --chave <chave> --resposta util|ja_fiz|nao_serve|reabrir
                                         [--motivo obvio|irrelevante|nao_da|numero_errado] [--obs "..."]

- `fatos` analisa o último mês completo e grava dados/sugestoes/AAAA-MM_fatos.json, do mais para o menos importante:
  impacto em R$ por mês x peso das respostas anteriores (e metade, se for repetido sem novidade).
- `gravar` recebe [{chave, titulo, aconteceu, fazer}] e exige 10 por mês, contando as já respondidas (menos só se não houver
  fatos). Valor e lançamentos vêm do fato, nunca do texto; dinheiro, % e quantidade citados precisam existir no fato, e texto
  longo, clichê ou indicação de investimento é recusado (conferencia.py, no idioma e na moeda da pessoa). Com um erro, nada é gravado.
- Sugestão respondida com nao_serve não volta: `gravar` recusa a mesma chave. Com motivo numero_errado, volta depois de
  corrigir o cálculo e usar `--resposta reabrir`.
- O dashboard lê dados/sugestoes/sugestoes.csv.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

import conferencia
from idioma import COM_CATEGORIA, IDIOMAS, Arquivos
from normalizar import ARQ, CADASTROS, LANCAMENTOS, MERCADO as PASTA_MERCADO, SUGESTOES as PASTA, ler_csv, sem_acentos

CAMPOS = ["mes", "chave", "titulo", "aconteceu", "fazer", "valor", "valor_rotulo", "lancamentos", "criada_em",
          "resposta", "respondida_em", "observacao"]
RESPOSTAS = {"util", "ja_fiz", "nao_serve"}
MOTIVOS = {"obvio", "irrelevante", "nao_da", "numero_errado"}  # vão no começo da observação: "[obvio] texto"
QUANTIDADE = 10
TITULO_MAXIMO = 60
FRASES_MAXIMAS = 2

# Limites em R$, para quem gasta GASTO_DE_REFERENCIA por mês. Em outra moeda são multiplicados por `fator_da_moeda`
GASTO_DE_REFERENCIA = 5000.0
DIFERENCA_MINIMA = 100.0  # acima da média para virar fato
ALTA_MINIMA = 0.20
COMPRAS_MINIMAS = 3  # com 1 ou 2 lançamentos é conta que caiu em outro mês, não mudança de hábito
PEQUENA = 40.0
PEQUENAS_MINIMAS = 10
REPETIDA_MINIMA = 30.0  # abaixo disso, compras iguais no mesmo dia são comuns (apps, café)
SUBS_JUROS = {"Juros e rotativo do cartão", "Juros e multas por atraso", "Cheque especial", "Tarifas bancárias"}
COMER_FORA = {"Delivery", "Restaurantes, bares e cafés"}
MERCADO = {"Supermercado e Açougue", "Feira e Hortifruti"}
# gastos que se repetem com o mesmo valor sem serem assinatura (corrida, corte de cabelo, café)
SEM_ASSINATURA = {"Dívidas", "Moradia", "Impostos e Taxas", "Transporte", "Alimentação", "Higiene e Limpeza",
                  "Beleza e Cuidados", "Vestuário"}
DEVOLUCOES = {"Estorno de despesa", "Reembolso de despesa", "Estorno no cartão", "Pix de terceiros", "Transferência de terceiros"}
# começo da chave -> tipo; serve para variar as 10
TIPO_DO_FATO = {
    "acima_da_media": "anomalia", "cobranca_repetida": "anomalia", "nao_identificadas": "anomalia", "receita_caiu": "anomalia",
    "sobe_ha_meses": "tendencia", "mais_que_a_renda": "tendencia", "projecao_do_mes": "tendencia",
    "gastou_mais_que_ganhou": "risco", "divida_mais_cara": "risco", "renda_comprometida": "risco", "juros_e_tarifas": "risco",
    "reserva": "risco", "orcamento": "risco", "meta": "risco", "parcelas_do_cartao": "risco", "gastos_fixos": "risco",
    "assinaturas": "oportunidade", "reajuste": "oportunidade", "compras_pequenas": "oportunidade", "comer_fora": "oportunidade",
    "superfluos": "oportunidade", "receita_extra": "oportunidade", "caiu": "conquista",
}

Linha = dict[str, str]


# --- datas ---------------------------------------------------------------------------------------------------------

def somar_meses(mes: str, n: int) -> str:
    t = int(mes[:4]) * 12 + int(mes[5:7]) - 1 + n
    return f"{t // 12}-{t % 12 + 1:02d}"


def _mes_barra(mes: str) -> str:
    return f"{mes[5:]}/{mes[:4]}"


def fim_do_mes(mes: str) -> str:
    prox = somar_meses(mes, 1)
    return (date(int(prox[:4]), int(prox[5:7]), 1) - timedelta(days=1)).isoformat()


def cobertura(linhas: list[Linha]) -> str:
    """Último dia coberto por extrato e fatura ao mesmo tempo (o menor dos dois)."""
    ultimos = [max(ds) for t in ("extrato", "fatura") if (ds := [l["data"] for l in linhas if l["origem"] == t])]
    if not ultimos:
        raise SystemExit("Nenhum extrato ou fatura importado.")
    return min(ultimos)


def mes_completo(linhas: list[Linha]) -> str:
    ate = cobertura(linhas)
    return ate[:7] if ate == fim_do_mes(ate[:7]) else somar_meses(ate[:7], -1)


# --- fatos ---------------------------------------------------------------------------------------------------------

def fator_da_moeda(linhas: list[Linha], mes: str, moeda: str) -> float:
    """100 é pouco em pesos e muito em euros. Sem converter moeda, a régua é o gasto da própria pessoa: 1, 2 ou 5 x potência de 10.
    No mínimo 0,1: com pouco extrato importado, o gasto parece menor do que é."""
    gasto = _media([l for l in linhas if l["tipo"] == "despesa"], _ultimos(mes))
    if moeda == "BRL" or gasto <= 0:
        return 1.0
    alvo = math.log10(gasto / GASTO_DE_REFERENCIA)
    e = math.floor(alvo)
    return max(0.1, min((n * 10.0**x for x in (e, e + 1) for n in (1, 2, 5)), key=lambda f: abs(math.log10(f) - alvo)))


def _gasto(ls: list[Linha]) -> float:
    return round(-sum(float(l["valor"]) for l in ls), 2)


def _ids(ls: list[Linha], n: int = 8) -> list[str]:
    return [l["id"] for l in sorted(ls, key=lambda l: float(l["valor"]))[:n]]


def _loja(l: Linha) -> str:
    return re.sub(r"\s+", " ", re.sub(r"\d+", "", sem_acentos(l["descricao"]).lower())).strip(" -*·")


def familia(chave: str) -> str:
    return chave.partition(":")[0]


def assunto(chave: str) -> str:
    """Fatos sobre a mesma subcategoria são o mesmo assunto; os outros, cada chave é um."""
    alvo = chave.partition(":")[2]
    return alvo if "/" in alvo and familia(chave) != "reajuste" else chave


def _fato(chave: str, valor: float, rotulo: str, numeros: dict, lancamentos: list[str], nota: str = "",
          impacto: float | None = None) -> dict:
    """impacto: R$ por mês em jogo, só para ordenar. Sem ele, vale o próprio valor."""
    return dict(chave=chave, tipo=TIPO_DO_FATO[familia(chave)], valor=round(valor, 2), valor_rotulo=rotulo,
                impacto=round(valor if impacto is None else impacto, 2), numeros=numeros, lancamentos=lancamentos, nota=nota)


def _pct(parte: float, todo: float) -> float:
    return round(parte / todo * 100, 1) if todo else 0.0


def _media(ls: list[Linha], meses: list[str]) -> float:
    return _gasto([l for l in ls if l["data"][:7] in meses]) / len(meses)


def _ultimos(mes: str, n: int = 3) -> list[str]:
    return [somar_meses(mes, -i) for i in range(n - 1, -1, -1)]


def _por_sub(ls: list[Linha]) -> dict[tuple[str, str], list[Linha]]:
    g: dict[tuple[str, str], list[Linha]] = defaultdict(list)
    for l in ls:
        g[(l["categoria"], l["subcategoria"])].append(l)
    return g


def _por_mes(ls: list[Linha]) -> dict[str, list[Linha]]:
    m: dict[str, list[Linha]] = defaultdict(list)
    for l in ls:
        m[l["data"][:7]].append(l)
    return m


def acima_da_media(desp: list[Linha], mes: str, k: float = 1.0) -> list[dict]:
    grupos: dict[tuple[str, str], list[Linha]] = defaultdict(list)
    for l in desp:
        if l["categoria"] != "Dívidas" and l["subcategoria"] != "Outras despesas":
            grupos[(l["categoria"], l["subcategoria"])].append(l)
    out = []
    for (cat, sub), ls in grupos.items():
        pm = _por_mes(ls)
        antes = [_gasto(pm[somar_meses(mes, -i)]) for i in (3, 2, 1)]
        agora, media = _gasto(pm[mes]), sum(antes) / 3
        if sum(a > 0 for a in antes) < 2 or len(pm[mes]) < COMPRAS_MINIMAS:
            continue
        dif = agora - media
        if dif < DIFERENCA_MINIMA * k or dif < media * ALTA_MINIMA:
            continue
        maior = min(pm[mes], key=lambda l: float(l["valor"]))
        out.append(_fato(f"acima_da_media:{cat}/{sub}", dif, "acima da média de 3 meses", dict(
            gasto_no_mes=agora, media_3_meses=round(media, 2), diferenca=round(dif, 2), alta_pct=round(dif / media * 100, 1),
            compras_no_mes=len(pm[mes]), compras_media=round(sum(len(pm[somar_meses(mes, -i)]) for i in (1, 2, 3)) / 3, 1),
            maior_compra=-float(maior["valor"]), maior_compra_nome=maior["descricao"], gasto_meses_anteriores=antes,
            limite_por_semana=round(media * 12 / 52, 2),
        ), _ids(pm[mes]), "limite_por_semana = média de 3 meses dividida por semana."))
    return out


def tendencias(desp: list[Linha], mes: str, k: float = 1.0) -> list[dict]:
    """O que sobe três meses seguidos e o que caiu bem abaixo da média."""
    janela = _ultimos(mes, 4)
    sobe, caiu = [], []
    for (cat, sub), ls in _por_sub(desp).items():
        if cat == "Dívidas" or sub == "Outras despesas":
            continue
        pm = _por_mes(ls)
        v = [_gasto(pm[m]) for m in janela]
        compras = [len(pm[m]) for m in janela]
        media, dif = sum(v[:3]) / 3, v[3] - v[0]
        if 0 < v[0] < v[1] < v[2] < v[3] and min(compras[2:]) >= COMPRAS_MINIMAS and dif >= max(DIFERENCA_MINIMA * k, v[0] * ALTA_MINIMA):
            sobe.append(_fato(f"sobe_ha_meses:{cat}/{sub}", dif, "a mais por mês que há 3 meses", dict(
                gasto_por_mes=[dict(mes=m, valor=x) for m, x in zip(janela, v)], aumento=round(dif, 2),
                aumento_pct=_pct(dif, v[0]), compras_no_mes=compras[3], compras_antes=compras[0]), _ids(pm[mes])))
        queda = media - v[3]
        if min(v) > 0 and sum(compras[:3]) / 3 >= COMPRAS_MINIMAS and queda >= max(DIFERENCA_MINIMA * k, media * ALTA_MINIMA):
            caiu.append(_fato(f"caiu:{cat}/{sub}", queda, "abaixo da média de 3 meses", dict(
                gasto_no_mes=v[3], media_3_meses=round(media, 2), queda=round(queda, 2), queda_pct=_pct(queda, media),
                compras_no_mes=compras[3], compras_media=round(sum(compras[:3]) / 3, 1)), _ids(pm[mes]),
                "Conferir se não é só uma compra que ficou para o mês seguinte.", impacto=queda / 2))
    return sobe + sorted(caiu, key=lambda f: -f["valor"])[:2]


def mais_que_a_renda(desp: list[Linha], rec: list[Linha], mes: str, k: float = 1.0) -> list[dict]:
    """Categorias que, em um ano, cresceram mais que a receita (3 meses contra os mesmos 3 do ano anterior)."""
    agora, antes = _ultimos(mes), _ultimos(somar_meses(mes, -12))
    rd, rr = _por_mes(desp), _por_mes(rec)
    if any(not rd.get(m) or not rr.get(m) for m in antes):
        return []
    alta_renda = _pct(-_media(rec, agora) + _media(rec, antes), -_media(rec, antes))
    grupos: dict[str, list[Linha]] = defaultdict(list)
    for l in desp:
        if l["categoria"] not in ("Dívidas", "Outros"):
            grupos[l["categoria"]].append(l)
    out = []
    for cat, ls in grupos.items():
        a, b = _media(ls, antes), _media(ls, agora)
        if a < 50 * k or b - a < DIFERENCA_MINIMA * 2 * k or _pct(b - a, a) <= max(alta_renda, ALTA_MINIMA * 100):
            continue
        out.append(_fato(f"mais_que_a_renda:{cat}", b - a, "a mais por mês que há um ano", dict(
            media_agora=round(b, 2), media_ha_um_ano=round(a, 2), aumento=round(b - a, 2), aumento_pct=_pct(b - a, a),
            aumento_da_receita_pct=alta_renda, parte_da_receita_pct=_pct(b, -_media(rec, agora))),
            _ids([l for l in ls if l["data"][:7] == mes]), "Média de 3 meses contra os mesmos 3 meses do ano anterior."))
    return sorted(out, key=lambda f: -f["valor"])[:2]


def cobrancas_repetidas(desp: list[Linha], mes: str, k: float = 1.0) -> list[dict]:
    """Mesmo valor, mesmo nome, até 3 dias de distância: pode ter sido pago duas vezes."""
    grupos: dict[tuple[str, str], list[Linha]] = defaultdict(list)
    mes_anterior = set()
    for l in desp:
        nome = _loja({**l, "descricao": l["descricao"].rsplit(" · ", 1)[-1]}).split(" ")[0]
        if l["data"][:7] == somar_meses(mes, -1):
            mes_anterior.add(nome)
        cara = -float(l["valor"]) >= REPETIDA_MINIMA * k
        if l["data"][:7] == mes and cara and not l["parcela"] and l["categoria"] != "Dívidas" and len(nome) >= 3:
            grupos[(nome, l["valor"])].append(l)
    out: dict[str, dict] = {}
    for (nome, valor), ls in grupos.items():
        ls.sort(key=lambda l: l["data"])
        perto = [(a, b) for a, b in zip(ls, ls[1:]) if (date.fromisoformat(b["data"]) - date.fromisoformat(a["data"])).days <= 3]
        if perto:
            v, pagou_antes = -float(valor), nome in mes_anterior
            nota = "Pode ser legítima (duas linhas, duas pessoas): pedir para conferir, sem afirmar erro."
            if not pagou_antes:
                nota = "Nada pago a esse nome no mês anterior: pode ser a conta atrasada. " + nota
            f = _fato(f"cobranca_repetida:{nome}", v * len(perto), "em cobrança que pode ser repetida", dict(
                nome=perto[0][0]["descricao"], valor_de_cada=v, vezes=len(perto) + 1, datas=[l["data"] for l in ls], pagou_no_mes_anterior=pagou_antes),
                [l["id"] for l in ls], nota, impacto=v * len(perto) * (1 if pagou_antes else 0.3))
            if nome not in out or f["valor"] > out[nome]["valor"]:
                out[nome] = f
    return list(out.values())


def parcelas_do_cartao(desp: list[Linha], mes: str, k: float = 1.0) -> list[dict]:
    itens, ids = [], []
    for l in desp:
        if l["data"][:7] == mes and l["parcela"] and l["categoria"] != "Dívidas":
            n, total = map(int, l["parcela"].split("/"))
            if total > n:
                itens.append(dict(nome=l["descricao"], parcela=-float(l["valor"]), faltam=total - n, restante=round(-float(l["valor"]) * (total - n), 2),
                                  termina_em=somar_meses(mes, total - n)))
                ids.append(l["id"])
    por_mes = sum(i["parcela"] for i in itens)
    if por_mes < DIFERENCA_MINIMA * k:
        return []
    return [_fato("parcelas_do_cartao", por_mes, "por mês já comprometidos no cartão", dict(
        por_mes=round(por_mes, 2), restante_total=round(sum(i["restante"] for i in itens), 2), quantidade=len(itens),
        itens=sorted(itens, key=lambda i: -i["restante"])[:10]), ids[:8], "Parcelas de compras que ainda vão cair nas próximas faturas.")]


def comer_fora(desp: list[Linha], rec: list[Linha], mes: str, k: float = 1.0) -> list[dict]:
    meses = _ultimos(mes)
    fora = [l for l in desp if l["categoria"] == "Alimentação" and l["subcategoria"] in COMER_FORA]
    casa = [l for l in desp if l["categoria"] == "Alimentação" and l["subcategoria"] in MERCADO]
    f, c = _media(fora, meses), _media(casa, meses)
    if f < DIFERENCA_MINIMA * 3 * k or f <= c:
        return []
    compras = [l for l in fora if l["data"][:7] in meses]
    media_compra = _gasto(compras) / len(compras)
    return [_fato("comer_fora", f, "por mês em delivery e restaurantes", dict(
        media_fora=round(f, 2), media_mercado_e_feira=round(c, 2), fora_para_cada_real_de_mercado=round(f / c, 2) if c else None,
        parte_da_receita_pct=_pct(f, -_media(rec, meses)), compras_por_mes=round(len(compras) / 3, 1),
        media_por_compra=round(media_compra, 2), quatro_compras=round(media_compra * 4, 2)), _ids([l for l in fora if l["data"][:7] == mes]),
        "Médias de 3 meses. quatro_compras = quanto pesam 4 pedidos ou saídas por mês.", impacto=media_compra * 4)]


def superfluos(desp: list[Linha], rec: list[Linha], falta_mensal: float, mes: str, k: float = 1.0) -> list[dict]:
    """Quanto dos supérfluos explicaria o que falta no mês."""
    meses = _ultimos(mes)
    ls = [l for l in desp if l["segmento"] == "Supérfluos"]
    media, renda = _media(ls, meses), -_media(rec, meses)
    if media < DIFERENCA_MINIMA * 3 * k or renda <= 0 or media / renda < 0.15:
        return []
    subs = sorted(((s, _media(x, meses)) for (_, s), x in _por_sub(ls).items()), key=lambda x: -x[1])[:3]
    n = dict(media_mensal=round(media, 2), parte_da_receita_pct=_pct(media, renda), maiores=[dict(nome=s, media=round(v, 2)) for s, v in subs])
    if 0 < falta_mensal <= media:
        n |= dict(falta_media_mensal=round(falta_mensal, 2), corte_para_zerar_pct=_pct(falta_mensal, media))
    return [_fato("superfluos", media, "por mês em supérfluos", n, _ids([l for l in ls if l["data"][:7] == mes]),
                  "Médias de 3 meses, pelo segmento da taxonomia.", impacto=n.get("falta_media_mensal", media * 0.1))]


def gastos_fixos(desp: list[Linha], rec: list[Linha], mes: str) -> list[dict]:
    meses = _ultimos(mes)
    ls = [l for l in desp if l["periodicidade"] == "Fixa"]
    media, renda = _media(ls, meses), -_media(rec, meses)
    if renda <= 0 or media / renda < 0.5:
        return []
    subs = sorted(((s, _media(x, meses)) for (_, s), x in _por_sub(ls).items()), key=lambda x: -x[1])[:3]
    return [_fato("gastos_fixos", media, "por mês em gastos fixos", dict(
        media_mensal=round(media, 2), parte_da_receita_pct=_pct(media, renda), maiores=[dict(nome=s, media=round(v, 2)) for s, v in subs]),
        _ids([l for l in ls if l["data"][:7] == mes]), "Médias de 3 meses.", impacto=media * 0.1)]


def receita_do_mes(desp: list[Linha], rec: list[Linha], mes: str, k: float = 1.0) -> list[dict]:
    """Receita fora do normal: para onde foi o extra, ou se o gasto acompanhou a queda."""
    antes = _ultimos(somar_meses(mes, -1))
    r, rm = -_media(rec, [mes]), -_media(rec, antes)
    d, dm = _media(desp, [mes]), _media(desp, antes)
    if rm <= 0 or abs(r - rm) < DIFERENCA_MINIMA * 3 * k or abs(r - rm) < rm * 0.15:
        return []
    n = dict(receita=round(r, 2), receita_media_3_meses=round(rm, 2), receita_diferenca=round(abs(r - rm), 2),
             gasto=round(d, 2), gasto_media_3_meses=round(dm, 2), gasto_diferenca=round(abs(d - dm), 2), gasto_subiu=d > dm)
    ids = [l["id"] for l in sorted((l for l in rec if l["data"][:7] == mes), key=lambda l: -float(l["valor"]))[:5]]
    if r > rm:
        n["parte_do_extra_gasta_pct"] = min(_pct(max(d - dm, 0), r - rm), 100.0)
        return [_fato("receita_extra", r - rm, "de receita acima da média", n, ids,
                      "Média dos 3 meses anteriores.", impacto=max(d - dm, (r - rm) * 0.25))]
    return [_fato("receita_caiu", rm - r, "de receita abaixo da média", n, ids, "Média dos 3 meses anteriores.")]


def vigentes(cadastro: list[Linha], mes: str) -> dict[tuple[str, str], float]:
    """Orçamento de despesa que vale no mês: de cada item, a linha mais recente que já começou."""
    out: dict[tuple[str, str], float] = {}
    for o in sorted(cadastro, key=lambda o: o["vigencia_inicio"]):
        if o["tipo"] == "despesa" and o["valor_mensal"] and o["vigencia_inicio"][:7] <= mes:
            out[(o["categoria"], o["subcategoria"])] = float(o["valor_mensal"])
    return out


def essencial_orcado(cadastro: list[Linha], desp: list[Linha], subs: list[Linha], mes: str) -> float:
    """Custo essencial do mês no orçamento; 0 sem orçamento. Mesma regra de custoEssencial() em dashboard/src/calc/metas.ts: o orçado para a
    categoria inteira se divide como o gasto dos últimos 12 meses e, sem gasto, pelo número de subcategorias."""
    orcadas, ano, total = vigentes(cadastro, mes), set(_ultimos(mes, 12)), 0.0
    da_categoria: dict[str, dict[str, bool]] = defaultdict(dict)
    for x in subs:
        if x["tipo"] == "despesa":
            da_categoria[x["categoria"]][x["subcategoria"]] = x["custo_essencial"] == "sim"
    for cat in {c for c, _ in orcadas}:
        itens, essencial = {s: v for (c, s), v in orcadas.items() if c == cat and s}, da_categoria[cat]
        total += sum(v for s, v in itens.items() if essencial.get(s))
        resto = orcadas.get((cat, ""), 0.0) - sum(itens.values())
        if resto <= 0:
            continue
        ls = [l for l in desp if l["categoria"] == cat and l["subcategoria"] not in itens and l["data"][:7] in ano]
        livres = [e for s, e in essencial.items() if s not in itens]
        if gasto := _gasto(ls):
            total += resto * _gasto([l for l in ls if essencial.get(l["subcategoria"])]) / gasto
        elif livres:
            total += resto * sum(livres) / len(livres)
    return total


def reserva(desp: list[Linha], essenciais: set[tuple[str, str]], saldo: float, mes: str, orcado: float = 0) -> list[dict]:
    """Custo essencial: o do orçamento; sem ele, a média dos 3 últimos meses."""
    custo = orcado or _media([l for l in desp if (l["categoria"], l["subcategoria"]) in essenciais], _ultimos(mes))
    if custo <= 0 or saldo >= custo * 6:
        return []
    return [_fato("reserva", custo, "de custo essencial por mês", dict(
        custo_essencial_mensal=round(custo, 2), custo_vem_do_orcamento=bool(orcado), saldo_da_reserva=round(saldo, 2), meses_cobertos=round(saldo / custo, 1),
        falta_para_1_mes=round(max(custo - saldo, 0), 2), falta_para_6_meses=round(custo * 6 - saldo, 2),
        por_mes_para_ter_1_mes_em_1_ano=round(max(custo - saldo, 0) / 12, 2)), [],
        "Reserva = ativos com finalidade Reserva no cadastro; dinheiro em outro lugar não aparece. Com dívida cara, quitar vem antes.",
        impacto=max(custo - saldo, custo * 6 - saldo if saldo >= custo else 0) / 12)]


def orcamento(cadastro: list[Linha], desp: list[Linha], mes: str, k: float = 1.0) -> list[dict]:
    out = []
    for (cat, sub), teto in vigentes(cadastro, mes).items():
        ls = [l for l in desp if l["data"][:7] == mes and l["categoria"] == cat and sub in ("", l["subcategoria"])]
        gasto = _gasto(ls)
        if gasto - teto >= max(50 * k, teto * 0.1):
            out.append(_fato(f"orcamento:{cat}/{sub}" if sub else f"orcamento:{cat}", gasto - teto, "acima do orçamento", dict(
                orcamento=teto, gasto_no_mes=gasto, estouro=round(gasto - teto, 2), estouro_pct=_pct(gasto - teto, teto)), _ids(ls)))
    return out


META_FECHADA = {"concluida", "concluída", "cancelada"}


def metas_de_verdade(cadastro: list[Linha], diaria: list[Linha], mes: str) -> list[Linha]:
    """Meta com um investimento só dela: o guardado é o saldo dele no fim do mês, e o aporte, a média do que entrou nos 3 últimos meses. O valor do
    cadastro para no dia em que foi informado. Mesma regra de metas() em dashboard/src/calc/metas.ts."""
    donas: dict[str, int] = defaultdict(int)
    for m in cadastro:
        if m["status"].lower() not in META_FECHADA:
            donas[m["ativo_vinculado"]] += 1
    out = []
    for m in cadastro:
        ls = [l for l in diaria if l["ativo_id"] == m["ativo_vinculado"] and l["data"] <= fim_do_mes(mes)] if m["ativo_vinculado"] else []
        if ls and donas[m["ativo_vinculado"]] == 1 and m["status"].lower() not in META_FECHADA:
            comeco = min(l["data"] for l in ls)[:7]
            meses = [x for x in _ultimos(mes) if x >= comeco]
            entrou = sum(float(l["aporte"]) - float(l["resgate"]) for l in ls if l["data"][:7] in meses)
            m = {**m, "valor_atual": max(ls, key=lambda l: l["data"])["saldo"], "aporte_mensal": f"{max(0.0, entrou / len(meses)):.2f}"}
        out.append(m)
    return out


def metas(cadastro: list[Linha], mes: str, k: float = 1.0) -> list[dict]:
    """Metas em que o aporte não chega ao valor até a data."""
    out = []
    for m in cadastro:
        if m["status"].lower() in META_FECHADA | {"pausada"} or not (m["valor_alvo"] and m["data_alvo"]):
            continue
        falta = float(m["valor_alvo"]) - float(m["valor_atual"] or 0)
        meses = (int(m["data_alvo"][:4]) - int(mes[:4])) * 12 + int(m["data_alvo"][5:7]) - int(mes[5:7])
        aporte = float(m["aporte_mensal"] or 0)
        if falta <= 0 or meses <= 0 or falta / meses - aporte < 10 * k:
            continue
        out.append(_fato(f"meta:{m['id']}", falta / meses, "por mês para chegar na data", dict(
            nome=m["nome"], falta=round(falta, 2), meses_ate_a_data=meses, necessario_por_mes=round(falta / meses, 2),
            aporte_atual=aporte, diferenca_por_mes=round(falta / meses - aporte, 2)), [], impacto=falta / meses - aporte))
    return out


def assinaturas(desp: list[Linha], mes: str, k: float = 1.0) -> list[dict]:
    """Mesma cobrança no cartão, com o mesmo valor, no mês e em pelo menos 2 dos 3 anteriores; e as que subiram de preço."""
    janela = [somar_meses(mes, -i) for i in (3, 2, 1, 0)]
    ls = [l for l in desp if l["data"][:7] in janela and l["forma_pagamento"] == "credito" and not l["parcela"]
          and l["categoria"] not in SEM_ASSINATURA and not l["descricao"].startswith("IOF")]
    iguais: dict[tuple[str, str], list[Linha]] = defaultdict(list)
    lojas: dict[str, list[Linha]] = defaultdict(list)
    for l in ls:
        iguais[(_loja(l), l["valor"])].append(l)
        lojas[_loja(l)].append(l)
    achadas = []
    for g in iguais.values():
        pm = _por_mes(g)
        # até 2 por mês: três cafés iguais na mesma padaria não são assinatura
        if pm.get(mes) and len(pm) >= 3 and max(map(len, pm.values())) <= 2:
            achadas.append(pm[mes])
    out = []
    if achadas:
        todas = [l for g in achadas for l in g]
        itens = sorted(((g[0]["descricao"], _gasto(g)) for g in achadas), key=lambda x: -x[1])
        out.append(_fato("assinaturas", _gasto(todas), "por mês", dict(
            total_mensal=_gasto(todas), total_anual=round(_gasto(todas) * 12, 2), quantidade=len(achadas),
            itens=[dict(nome=n, valor=v) for n, v in itens]), _ids(todas, 20),
            "Detectadas pela repetição do valor: conferir se cada uma é assinatura mesmo."))
    for loja, g in lojas.items():
        pm = _por_mes(g)
        if len(pm) < 4 or any(len(x) != 1 for x in pm.values()):
            continue
        v = [-float(pm[m][0]["valor"]) for m in janela]
        if v[0] == v[1] and v[3] > v[1] and v[2] in (v[1], v[3]) and v[3] - v[1] >= max(k, v[1] * 0.03):
            out.append(_fato(f"reajuste:{loja}", v[3] - v[1], "a mais por mês", dict(
                nome=pm[mes][0]["descricao"], valor_antes=v[1], valor_agora=v[3], aumento=round(v[3] - v[1], 2),
                aumento_pct=round((v[3] / v[1] - 1) * 100, 1)), [pm[m][0]["id"] for m in janela]))
    return out


def juros_e_tarifas(desp: list[Linha], mes: str, k: float = 1.0) -> list[dict]:
    ls = [l for l in desp if l["subcategoria"] in SUBS_JUROS and somar_meses(mes, -2) <= l["data"][:7] <= mes]
    total = _gasto(ls)
    if total < 10 * k:
        return []
    return [_fato("juros_e_tarifas", total / 3, "por mês, em média", dict(
        total_3_meses=total, media_mensal=round(total / 3, 2)), _ids(ls))]


def dividas(cadastro: list[Linha], rec: list[Linha], mes: str) -> list[dict]:
    ativas = [dict(nome=d["nome"], id=d["id"], saldo=float(d["saldo_devedor"]), taxa=float(d["taxa_mensal"]),
                   parcela=float(d["parcela_valor"] or 0), data_saldo=d["data_saldo"])
              for d in cadastro if d["status"] == "ativo" and d["saldo_devedor"] and d["taxa_mensal"]]
    out = []
    if ativas:
        c = max(ativas, key=lambda d: (d["taxa"], d["saldo"]))
        out.append(_fato(f"divida_mais_cara:{c['id']}", c["saldo"] * c["taxa"] / 100, "de juros por mês (estimativa)", dict(
            nome=c["nome"], saldo=c["saldo"], data_saldo=c["data_saldo"], taxa_mensal_pct=c["taxa"], parcela=c["parcela"],
            juros_mes=round(c["saldo"] * c["taxa"] / 100, 2), saldo_total_dividas=round(sum(d["saldo"] for d in ativas), 2),
            juros_mes_todas=round(sum(d["saldo"] * d["taxa"] / 100 for d in ativas), 2),
            quantidade=len(ativas)), [], "Juros = saldo x taxa do cadastro. Confirmar no app o valor para quitar hoje."))
        parcelas = sum(d["parcela"] for d in ativas)
        renda = sum(float(l["valor"]) for l in rec if somar_meses(mes, -2) <= l["data"][:7] <= mes) / 3
        if renda > 0 and parcelas / renda >= 0.05:
            out.append(_fato("renda_comprometida", parcelas, "em parcelas por mês", dict(
                parcelas_mes=round(parcelas, 2), renda_media_3_meses=round(renda, 2),
                comprometida_pct=round(parcelas / renda * 100, 1), quantidade=len(ativas)), [],
                "Só as dívidas cadastradas; não inclui parcelas de compras no cartão."))
    return out


def balanco(desp: list[Linha], rec: list[Linha], mov: list[Linha], mes: str) -> list[dict]:
    """Despesa além da receita em 3 meses, já descontado o que voltou (estorno, reembolso, Pix recebido)."""
    if not any(_ultimos(mes)[0] <= l["data"][:7] <= mes for l in rec):
        return []  # sem receita importada, a conta não quer dizer nada
    meses = [somar_meses(mes, -i) for i in (2, 1, 0)]
    d, r = _por_mes(desp), _por_mes(rec)
    por = [dict(mes=m, receita=round(-_gasto(r[m]), 2), despesa=_gasto(d[m])) for m in meses]
    janela = [l for l in mov if meses[0] <= l["data"][:7] <= mes]
    voltou = sum(float(l["valor"]) for l in janela if l["subcategoria"] in DEVOLUCOES)
    emprestimos = sum(float(l["valor"]) for l in janela if l["subcategoria"] == "Empréstimo recebido")
    falta = sum(x["despesa"] - x["receita"] for x in por) - voltou
    if falta <= 0:
        return []
    return [_fato("gastou_mais_que_ganhou", falta / 3, "por mês além da receita", dict(
        falta_3_meses=round(falta, 2), falta_media_mensal=round(falta / 3, 2), meses=por,
        receita_media_mensal=round(sum(x["receita"] for x in por) / 3, 2),
        devolvido_3_meses=round(voltou, 2), emprestimos_recebidos_3_meses=round(emprestimos, 2)), _ids(d[mes]),
        "Transferência entre contas próprias e da família não conta como receita.")]


def compras_pequenas(desp: list[Linha], essenciais: set[tuple[str, str]], mes: str, k: float = 1.0) -> list[dict]:
    """Fora os essenciais: 17 idas à feira não são problema."""
    grupos: dict[tuple[str, str], list[Linha]] = defaultdict(list)
    for l in desp:
        if (l["categoria"], l["subcategoria"]) in essenciais:
            continue
        if l["data"][:7] == mes and 0 < -float(l["valor"]) <= PEQUENA * k and not l["parcela"] and l["categoria"] != "Dívidas":
            grupos[(l["categoria"], l["subcategoria"])].append(l)
    return [_fato(f"compras_pequenas:{c}/{s}", _gasto(ls), "no mês, em compras pequenas", dict(
        compras=len(ls), total=_gasto(ls), media_por_compra=round(_gasto(ls) / len(ls), 2), limite_por_compra=PEQUENA * k),
        _ids(ls)) for (c, s), ls in grupos.items() if len(ls) >= PEQUENAS_MINIMAS and _gasto(ls) >= 50 * k]


def nao_identificadas(desp: list[Linha], mes: str, k: float = 1.0) -> list[dict]:
    ls = [l for l in desp if l["data"][:7] == mes and l["subcategoria"] in ("Outras despesas", "")]
    total, todas = _gasto(ls), _gasto([l for l in desp if l["data"][:7] == mes])
    if total < DIFERENCA_MINIMA * k or total < todas * 0.05:
        return []
    return [_fato("nao_identificadas", total, "no mês, sem categoria clara", dict(
        total=total, compras=len(ls), parte_do_gasto_pct=round(total / todas * 100, 1)), _ids(ls))]


def projecao(desp: list[Linha], mes: str, ate: str) -> list[dict]:
    """Mês em andamento: gasto até o dia coberto + o que os 3 meses anteriores gastaram depois desse dia."""
    atual = somar_meses(mes, 1)
    if ate[:7] != atual or int(ate[8:]) < 10:
        return []
    dia = ate[8:]
    agora = [l for l in desp if l["data"][:7] == atual and l["data"] <= ate]
    antes = [l for l in desp if somar_meses(mes, -2) <= l["data"][:7] <= mes]
    resto = _gasto([l for l in antes if l["data"][8:] > dia]) / 3
    media = _gasto(antes) / 3
    proj = _gasto(agora) + resto
    return [_fato("projecao_do_mes", proj, "de gasto projetado para {mes}".format(mes=_mes_barra(atual)), dict(
        mes=atual, ate_o_dia=int(dia), gasto_ate_agora=_gasto(agora), projecao=round(proj, 2), media_3_meses=round(media, 2),
        diferenca=round(abs(proj - media), 2), sentido="acima" if proj > media else "abaixo"), _ids(agora),
        "Supõe que o fim do mês repita a média dos 3 anteriores.", impacto=abs(proj - media))]


def calcular(linhas: list[Linha], cad: dict, mes: str, k: float = 1.0) -> list[dict]:
    """cad: dividas, orcamento, metas e subcategorias (linhas dos CSVs) e saldo_reserva. k: `fator_da_moeda`."""
    essenciais = {(s["categoria"], s["subcategoria"]) for s in cad["subcategorias"] if s["tipo"] == "despesa" and s["custo_essencial"] == "sim"}
    desp = [l for l in linhas if l["tipo"] == "despesa"]
    rec = [l for l in linhas if l["tipo"] == "receita"]
    mov = [l for l in linhas if l["tipo"] == "movimentacao"]
    bal = balanco(desp, rec, mov, mes)
    fatos = [*bal, *acima_da_media(desp, mes, k), *tendencias(desp, mes, k), *mais_que_a_renda(desp, rec, mes, k),
             *cobrancas_repetidas(desp, mes, k), *assinaturas(desp, mes, k), *parcelas_do_cartao(desp, mes, k), *juros_e_tarifas(desp, mes, k),
             *dividas(cad["dividas"], rec, mes), *reserva(desp, essenciais, cad["saldo_reserva"], mes, essencial_orcado(cad["orcamento"], desp, cad["subcategorias"], mes)),
             *comer_fora(desp, rec, mes, k), *superfluos(desp, rec, bal[0]["valor"] if bal else 0, mes, k), *gastos_fixos(desp, rec, mes),
             *receita_do_mes(desp, rec, mes, k), *compras_pequenas(desp, essenciais, mes, k), *nao_identificadas(desp, mes, k),
             *orcamento(cad["orcamento"], desp, mes, k), *metas(cad["metas"], mes, k), *projecao(desp, mes, cobertura(linhas))]
    return sorted(fatos, key=lambda f: -f["impacto"])


# --- melhoria contínua ---------------------------------------------------------------------------------------------

def motivo(h: Linha) -> str:
    m = re.match(r"\[(\w+)\]", h["observacao"])
    return m.group(1) if m else ""


def calibragem(historico: list[Linha]) -> dict[str, dict]:
    """Peso de cada família pelas respostas: (aceitas + 2) / (respostas + 2). Começa em 1 e só cai quando há recusa."""
    out: dict[str, dict] = {}
    for h in historico:
        # erro de cálculo não diz se o assunto interessa
        if h["resposta"] not in RESPOSTAS or motivo(h) == "numero_errado":
            continue
        c = out.setdefault(familia(h["chave"]), dict(util=0, ja_fiz=0, nao_serve=0, motivos=[]))
        c[h["resposta"]] += 1
        if h["resposta"] == "nao_serve" and motivo(h):
            c["motivos"].append(motivo(h))
    for c in out.values():
        aceitas = c["util"] + c["ja_fiz"]
        c["peso"] = round((aceitas + 2) / (aceitas + c["nao_serve"] + 2), 2)
    return out


def ordenar(fatos: list[dict], historico: list[Linha], mes: str) -> list[dict]:
    """Impacto x peso das respostas; pela metade se já apareceu em outro mês e mudou menos de 10%."""
    pesos = calibragem(historico)
    out = []
    for f in fatos:
        antes = [h for h in historico if h["chave"] == f["chave"] and h["mes"] < mes]
        pontos = f["impacto"] * pesos.get(familia(f["chave"]), {}).get("peso", 1)
        extra = {}
        if antes:
            u = max(antes, key=lambda h: h["mes"])
            v = float(u["valor"])
            extra["ja_mostrada"] = dict(mes=u["mes"], valor=v, mudou_pct=_pct(f["valor"] - v, v), resposta=u["resposta"])
            if abs(f["valor"] - v) < v * 0.1:
                pontos /= 2
        out.append({**f, **extra, "pontos": round(pontos, 1)})
    return sorted(out, key=lambda f: -f["pontos"])


def acompanhar(linhas: list[Linha], historico: list[Linha], mes: str) -> list[dict]:
    """O gasto caiu depois da sugestão? Só para as que falam de uma subcategoria e são de meses anteriores."""
    out = []
    for h in historico:
        tipo, _, alvo = h["chave"].partition(":")
        if tipo not in ("acima_da_media", "compras_pequenas", "sobe_ha_meses") or h["mes"] >= mes or h["resposta"] == "nao_serve":
            continue
        cat, sub = alvo.split("/", 1)
        ls = [l for l in linhas if l["tipo"] == "despesa" and (l["categoria"], l["subcategoria"]) == (cat, sub)]
        pm = _por_mes(ls)
        antes, agora = _gasto(pm[h["mes"]]), _gasto(pm[mes])
        out.append(dict(chave=h["chave"], mes_da_sugestao=h["mes"], resposta=h["resposta"] or "sem resposta",
                        gasto_antes=antes, gasto_agora=agora, mudou=round(agora - antes, 2)))
    return out


# --- arquivos ------------------------------------------------------------------------------------------------------

def ler_lancamentos() -> list[Linha]:
    out = []
    for p in sorted(LANCAMENTOS.glob("*.csv")):
        origem = ARQ.origem(p.stem.rsplit("_", 1)[-1])
        out += [{**l, "origem": origem} for l in ler_csv(p)]
    return out


def _csv(p: Path) -> list[Linha]:
    """`p` com o nome em português; o arquivo pode estar em outro idioma."""
    return ARQ.ler(p.with_name(ARQ.arquivo(p.name)))


def ler_cadastros(mes: str) -> dict:
    """Reserva: saldo, no fim do mês analisado, dos ativos com finalidade Reserva."""
    diaria = _csv(PASTA_MERCADO / "rentabilidade_diaria.csv")
    da_reserva = {a["id"] for a in _csv(CADASTROS / "ativos.csv") if a["finalidade"].lower().startswith("reserva")}
    saldos = {l["ativo_id"]: float(l["saldo"]) for l in diaria if l["ativo_id"] in da_reserva and l["data"] <= fim_do_mes(mes)}
    return dict(dividas=_csv(CADASTROS / "dividas.csv"), orcamento=_csv(CADASTROS / "orcamento.csv"), metas=metas_de_verdade(_csv(CADASTROS / "metas.csv"), diaria, mes),
                subcategorias=_csv(CADASTROS / "subcategorias.csv"), saldo_reserva=sum(saldos.values()))


def _gravar_historico(linhas: list[Linha]) -> None:
    ARQ.gravar(PASTA / ARQ.arquivo("sugestoes.csv"), CAMPOS, linhas)


# --- conferência do texto ------------------------------------------------------------------------------------------

def _numeros(x: object, arq: Arquivos) -> list[float]:
    if isinstance(x, bool):
        return []
    if isinstance(x, (int, float)):
        return [float(x)]
    if isinstance(x, str):  # "Empréstimo de R$ 2.000": valor que faz parte do nome cadastrado, escrito em qualquer idioma
        return [v.valor for i in ("en", "pt-BR") for v in conferencia.valores(x, i, arq.moeda) if not math.isnan(v.valor)]
    if isinstance(x, dict):
        return [n for v in x.values() for n in _numeros(v, arq)]
    if isinstance(x, list):
        return [n for v in x for n in _numeros(v, arq)]
    return []


def numeros_sem_fonte(texto: str, fato: dict, arq: Arquivos = ARQ) -> list[str]:
    """Dinheiro e % citados no texto que não estão no fato."""
    base = [*_numeros(fato["numeros"], arq), fato["valor"]]
    nomes = json.dumps(fato["numeros"], ensure_ascii=False)
    fora = [v.texto for v in conferencia.valores(texto, arq.tela, arq.moeda)
            if not (arq.moeda in v.moedas and v.bate(base)) and v.texto not in nomes]
    return fora + [v.texto for v in conferencia.porcentagens(texto, arq.tela, arq.moeda) if not v.bate(base)]


def problemas_do_texto(s: dict, fato: dict, arq: Arquivos = ARQ) -> list[str]:
    """O que dá para conferir sem opinião. Tom e utilidade ficam com o Claude."""
    out = []
    titulo, aconteceu, fazer = (str(s.get(c, "")).strip() for c in ("titulo", "aconteceu", "fazer"))
    if len(titulo) > TITULO_MAXIMO:
        out.append(f"título com {len(titulo)} letras (máximo {TITULO_MAXIMO})")
    for campo, t in (("aconteceu", aconteceu), ("fazer", fazer)):
        if conferencia.frases(t) > FRASES_MAXIMAS:
            out.append(f"'{campo}' com mais de {FRASES_MAXIMAS} frases")
    lidos = [*conferencia.valores(aconteceu, arq.tela, arq.moeda), *conferencia.porcentagens(aconteceu, arq.tela, arq.moeda)]
    if aconteceu and not lidos:
        out.append(f"'aconteceu' sem nenhum valor do fato (escrever como {conferencia.exemplo(arq.tela, arq.moeda)})")
    base = _numeros(fato["numeros"], arq)
    for m in conferencia.REGRAS[arq.tela].contagem.finditer(f"{titulo}. {aconteceu}"):
        if not any(abs(b - int(m[1])) <= 0.5 for b in base):
            out.append(f"'{m[0]}' não está nos fatos")
    return out + conferencia.frases_ruins(titulo, aconteceu, fazer, arq.tela, arq.moeda)


def faltam(fatos: list[dict], historico: list[Linha], mes: str) -> int:
    """Quantas sugestões novas gravar: completa 10 com as já aceitas no mês, um assunto por sugestão."""
    mantidas = {h["chave"] for h in historico if h["mes"] == mes and h["resposta"] in ("util", "ja_fiz")}
    recusadas = {h["chave"] for h in historico if h["resposta"] == "nao_serve"}
    livres = {assunto(f["chave"]) for f in fatos if f["chave"] not in recusadas} - {assunto(c) for c in mantidas}
    return max(0, min(QUANTIDADE - len(mantidas), len(livres)))


def validar(sugestoes: list[dict], fatos: list[dict], historico: list[Linha], mes: str, arq: Arquivos = ARQ) -> list[str]:
    erros = []
    por_chave = {f["chave"]: f for f in fatos}
    recusadas = {h["chave"] for h in historico if h["resposta"] == "nao_serve"}
    chaves = [s.get("chave", "") for s in sugestoes]
    mantidas = {h["chave"] for h in historico if h["mes"] == mes and h["resposta"] in ("util", "ja_fiz")}
    precisa = faltam(fatos, historico, mes)
    if len(chaves) != precisa:
        erros.append(f"são {precisa} sugestões novas para fechar o mês ({len(mantidas)} já aceitas); vieram {len(chaves)}")
    assuntos = [assunto(c) for c in [*mantidas, *chaves]]
    for a in sorted({a for a in assuntos if assuntos.count(a) > 1}):
        erros.append(f"{a}: assunto repetido, escolher um só")
    for s in sugestoes:
        c = s.get("chave", "")
        if c not in por_chave:
            erros.append(f"{c or '(sem chave)'}: não existe nos fatos do mês")
            continue
        if c in recusadas:
            erros.append(f"{c}: a pessoa já respondeu que não serve")
        if c in mantidas:
            erros.append(f"{c}: já respondida neste mês")
        for campo in ("titulo", "aconteceu", "fazer"):
            if not str(s.get(campo, "")).strip():
                erros.append(f"{c}: falta '{campo}'")
            for n in numeros_sem_fonte(str(s.get(campo, "")), por_chave[c], arq):
                erros.append(f"{c}: '{n}' em '{campo}' não está nos fatos")
        erros += [f"{c}: {p}" for p in problemas_do_texto(s, por_chave[c], arq)]
    return erros


def rotulo(fato: dict, arq: Arquivos) -> str:
    """O que o valor quer dizer, no idioma da tela. Fica gravado: trocar o idioma depois não muda sugestão antiga."""
    if familia(fato["chave"]) == "projecao_do_mes":
        return arq.na_tela("de gasto projetado para {mes}", mes=_mes_barra(fato["numeros"]["mes"]))
    return arq.na_tela(fato["valor_rotulo"])


def como_escrever(fatos: list[dict], arq: Arquivos) -> dict:
    """Idioma, formato e nomes que o texto das sugestões usa. Os fatos vêm com os nomes de dentro, em português do Brasil."""
    nomes = {p for f in fatos if familia(f["chave"]) in COM_CATEGORIA for p in f["chave"].partition(":")[2].split("/")}
    nomes |= {i["nome"] for f in fatos if familia(f["chave"]) in ("superfluos", "gastos_fixos") for i in f["numeros"]["maiores"]}
    fora = {n: arq.nome_na_tela(n) for n in sorted(nomes)}
    return dict(idioma=IDIOMAS[arq.tela], moeda=arq.moeda, valor=conferencia.exemplo(arq.tela, arq.moeda),
                nomes={n: t for n, t in fora.items() if t != n})


def gravar(sugestoes: list[dict], fatos: list[dict], historico: list[Linha], mes: str, hoje: str, arq: Arquivos = ARQ) -> list[Linha]:
    """Troca as sugestões do mês que ainda não têm resposta; as respondidas ficam."""
    erros = validar(sugestoes, fatos, historico, mes, arq)
    if erros:
        raise SystemExit("Nada foi gravado:\n- " + "\n- ".join(erros))
    por_chave = {f["chave"]: f for f in fatos}
    novas = []
    for s in sugestoes:
        f = por_chave[s["chave"]]
        novas.append({**{c: "" for c in CAMPOS}, "mes": mes, "chave": s["chave"], "titulo": s["titulo"].strip(),
                      "aconteceu": s["aconteceu"].strip(), "fazer": s["fazer"].strip(), "valor": f"{f['valor']:.2f}",
                      "valor_rotulo": rotulo(f, arq), "lancamentos": " ".join(f["lancamentos"]), "criada_em": hoje})
    return [h for h in historico if h["mes"] != mes or h["resposta"]] + novas


def responder(historico: list[Linha], chave: str, resposta: str, obs: str, hoje: str, porque: str = "") -> list[Linha]:
    """porque: um dos MOTIVOS, só para nao_serve. reabrir apaga a resposta (número corrigido ou pessoa mudou de ideia)."""
    if resposta not in RESPOSTAS | {"reabrir"}:
        raise SystemExit(f"resposta inválida: {resposta}")
    if porque and (porque not in MOTIVOS or resposta != "nao_serve"):
        raise SystemExit("motivo só vale com nao_serve: " + ", ".join(sorted(MOTIVOS)))
    do_item = [h for h in historico if h["chave"] == chave]
    if not do_item:
        raise SystemExit(f"Não existe sugestão com a chave {chave}")
    ultima = max(do_item, key=lambda h: h["mes"])
    if resposta == "reabrir":
        resposta, obs = "", f"reaberta em {hoje}. {obs}".strip()
    elif porque:
        obs = f"[{porque}] {obs}".strip()
    return [{**h, "resposta": resposta, "respondida_em": hoje, "observacao": obs} if h is ultima else h for h in historico]


# --- comandos ------------------------------------------------------------------------------------------------------

def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest="cmd", required=True)
    f = sp.add_parser("fatos")
    f.add_argument("--mes")
    g = sp.add_parser("gravar")
    g.add_argument("arquivo", type=Path)
    g.add_argument("--mes")
    r = sp.add_parser("responder")
    r.add_argument("--chave", required=True)
    r.add_argument("--resposta", required=True, choices=sorted(RESPOSTAS | {"reabrir"}))
    r.add_argument("--motivo", default="", choices=["", *sorted(MOTIVOS)])
    r.add_argument("--obs", default="")
    a = ap.parse_args(argv)

    historico = _csv(PASTA / "sugestoes.csv")
    hoje = date.today().isoformat()
    if a.cmd == "responder":
        _gravar_historico(responder(historico, a.chave, a.resposta, a.obs, hoje, a.motivo))
        print(f"Resposta gravada: {a.chave} = {a.resposta}")
        return 0

    linhas = ler_lancamentos()
    mes = a.mes or mes_completo(linhas)
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", mes):
        raise SystemExit(f"mês inválido: {mes}")
    # recalculado também no gravar: o texto é conferido com os dados de agora
    fatos = ordenar(calcular(linhas, ler_cadastros(mes), mes, fator_da_moeda(linhas, mes, ARQ.moeda)), historico, mes)
    if a.cmd == "fatos":
        recusadas = {h["chave"] for h in historico if h["resposta"] == "nao_serve"}
        nomes = {l["id"]: f"{l['data']} · {l['descricao']} · {l['valor']}" for l in linhas}
        saida = dict(
            mes=mes, coberto_ate=cobertura(linhas), escrever=como_escrever(fatos, ARQ), sugestoes_a_escrever=faltam(fatos, historico, mes),
            para_classificar=sum(l["status"] == "para_classificar" and l["data"][:7] <= mes for l in linhas),
            fatos=[{**x, "exemplos": [nomes[i] for i in x["lancamentos"]]} for x in fatos if x["chave"] not in recusadas],
            recusadas=[dict(chave=h["chave"], motivo=h["observacao"]) for h in historico if h["resposta"] == "nao_serve"],
            numeros_a_corrigir=[h["chave"] for h in historico if h["resposta"] == "nao_serve" and motivo(h) == "numero_errado"],
            calibragem=calibragem(historico),
            respostas=[dict(mes=h["mes"], chave=h["chave"], resposta=h["resposta"], obs=h["observacao"])
                       for h in historico if h["resposta"] in ("util", "ja_fiz")],
            acompanhamento=acompanhar(linhas, historico, mes))
        PASTA.mkdir(parents=True, exist_ok=True)
        texto = json.dumps(saida, ensure_ascii=False, indent=1)
        (PASTA / f"{mes}_{ARQ.sufixo('fatos')}.json").write_text(texto, encoding="utf-8")
        print(texto)
        return 0
    novas = json.loads(a.arquivo.read_text(encoding="utf-8-sig"))
    tudo = gravar(novas, fatos, historico, mes, hoje)
    _gravar_historico(tudo)
    no_painel = sum(h["mes"] == mes and h["resposta"] != "nao_serve" for h in tudo)
    print(f"{len(novas)} sugestões gravadas; {no_painel} no dashboard para {mes}")
    if no_painel < QUANTIDADE:
        print(f"Abaixo de {QUANTIDADE}: não há mais fatos neste mês. Não completar com texto sem fato.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
