"""Importa dados/brutos/Faturas/ para dados/lancamentos/ (layout único) e mostra os totais por arquivo.

Uso:
    uv run python importar.py [--de AAAA-MM] [--ate AAAA-MM]

- Bancos sem leitor próprio usam leitores/generico.py.
- Um CSV de saída por documento: AAAA-MM_<instituicao>_<extrato|fatura>.csv.
- Reimportar um mês regrava o CSV dele. Ordem: 1) confirmações da pessoa (cadastros/confirmacoes.csv, por id);
  2) pareamento do Pix no crédito (extrato); 3) regras de regras.csv; 4) o resto fica para classificar.
- Depois gera os lançamentos que não vêm de extrato: ajuste de folha (folha.py), juros de parcelamento da fatura
  (juros_cartao.py) e o que a pessoa cadastrou à mão (manuais.py).
- Lançamento cujo id já está em OUTRO CSV de dados/lancamentos/ é duplicado e fica de fora.
- Extrato: confere a sequência de saldos com o saldo final do OFX do mesmo mês e, do primeiro mês, calcula o saldo inicial da conta
  (contas.csv). Só preenche o que está vazio ou o que ele mesmo calculou.
"""

from __future__ import annotations

import argparse
import sys
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from pathlib import Path

from classificar import _ler, aplicar_confirmacoes, aplicar_regras, parear_pix_no_credito
from dedupe import ids_existentes, sem_duplicados
from inventario import DESTINO, identificar_organizado
import folha
import juros_cartao
import manuais
from leitores import generico, nubank_extrato, nubank_fatura
from normalizar import ARQ, BRUTOS, CADASTROS, LANCAMENTOS, Lancamento, gravar_csv, ler_csv, nome_arquivo, slug, valor_br

LEITORES = {("Nubank", "extrato"): nubank_extrato.ler, ("Nubank", "fatura"): nubank_fatura.ler}


@dataclass
class Totais:
    arquivo: str
    instituicao: str
    tipo: str
    mes: str
    n: int
    entradas: Decimal
    saidas: Decimal
    para_classificar: int
    duplicados: int
    pagamentos: Decimal = Decimal(0)  # fatura: "Pagamento recebido" (fora do total de compras)
    saldo_ofx: Decimal | None = None
    saldo_confere: bool | None = None
    conta: str = ""
    abertura: tuple[date, Decimal] | None = None  # extrato: dia anterior ao primeiro lançamento e o saldo nesse dia

    @property
    def liquido(self) -> Decimal:
        return self.entradas + self.saidas


def documentos(de: str | None, ate: str | None) -> list[tuple[Path, str, str, str]]:
    """(caminho, instituição, tipo, mês), um arquivo por documento. Com leitor próprio do banco, usa o CSV dele;
    sem, o melhor formato disponível, na ordem de generico.FORMATOS."""
    melhores: dict[tuple[str, str, str], tuple[int, Path]] = {}
    for p in sorted(DESTINO.rglob("*")):
        d = identificar_organizado(p) if p.is_file() else None
        if not d or d.formato not in generico.FORMATOS or (de and d.mes < de) or (ate and d.mes > ate):
            continue
        ordem = generico.FORMATOS.index(d.formato)
        if (d.instituicao, d.tipo) in LEITORES and d.formato == "csv":
            ordem = -1
        chave = (d.instituicao, d.tipo, d.mes)
        if chave not in melhores or ordem < melhores[chave][0]:
            melhores[chave] = (ordem, p)
    return [(p, *chave) for chave, (_, p) in sorted(melhores.items())]


def conta_de(inst: str, tipo: str) -> str:
    """id em contas.csv ou cartoes.csv; sem cadastro, um id provisório pelo nome da instituição."""
    ids = [c["id"] for c in _ler("cartoes.csv" if tipo == "fatura" else "contas.csv") if c["instituicao"] == inst]
    if len(ids) > 1:
        raise SystemExit(f"{inst} tem mais de um cadastro de {'cartão' if tipo == 'fatura' else 'conta'}: ainda não suportado.")
    return ids[0] if ids else f"{slug(inst)}-{'cartao' if tipo == 'fatura' else 'conta'}"


def ordem_confirmada(nome: str) -> str:
    """dia_mes ou mes_dia, se a pessoa já respondeu em que ordem estão as datas deste arquivo (adicionar.py --ordem-data)."""
    return next((l["ordem_data"] for l in _ler("leitura_arquivos.csv") if l["arquivo"] == nome), "")


def importar(de: str | None = None, ate: str | None = None) -> list[Totais]:
    totais: list[Totais] = []
    saldo_anterior: dict[str, Decimal] = {}
    for caminho, inst, tipo, mes in documentos(de, ate):
        origem = caminho.relative_to(BRUTOS).as_posix()
        saida = LANCAMENTOS / nome_arquivo(mes, inst, tipo)
        proprio = (inst, tipo) in LEITORES and caminho.suffix.lower() == ".csv"
        try:
            lidos = (LEITORES[(inst, tipo)](caminho, origem) if proprio
                     else generico.ler(caminho, origem, inst, conta_de(inst, tipo), tipo, mes, ordem_confirmada(caminho.name)))
        except generico.FormatoDesconhecido as e:
            print(f"NÃO IMPORTADO {origem}: {e}")
            continue
        novos, dups = sem_duplicados(lidos, ids_existentes(ignorar=saida.name))
        aplicar_confirmacoes(novos)  # decisão da pessoa sobre um lançamento vale mais que regra
        if tipo == "extrato":
            parear_pix_no_credito(novos)  # Pix no crédito: a despesa é a linha da fatura
        aplicar_regras(novos)
        gravar_csv(saida, novos)

        t = Totais(
            arquivo=saida.name, instituicao=inst, tipo=tipo, mes=mes, n=len(novos),
            entradas=sum((l.valor for l in novos if l.valor > 0), Decimal(0)),
            saidas=sum((l.valor for l in novos if l.valor < 0), Decimal(0)),
            para_classificar=sum(l.status == "para_classificar" for l in novos), duplicados=len(dups),
        )
        if tipo == "fatura":
            pagos = [l for l in novos if (nubank_fatura if proprio else generico).eh_pagamento(l)]
            t.pagamentos = sum((l.valor for l in pagos), Decimal(0))
            t.entradas -= t.pagamentos
        else:
            ofx = caminho.with_suffix(".ofx")
            t.saldo_ofx, t.conta = generico.saldo_ofx(ofx), conta_de(inst, tipo)
            t.abertura = abertura(lidos, mes, t.saldo_ofx, generico.data_saldo_ofx(ofx))
            conta = f"{inst}-{tipo}"
            if t.saldo_ofx is not None:
                if conta in saldo_anterior:
                    t.saldo_confere = saldo_anterior[conta] + t.liquido == t.saldo_ofx
                saldo_anterior[conta] = t.saldo_ofx
        totais.append(t)
    return totais


def abertura(lidos: list[Lancamento], mes: str, saldo: Decimal | None, dia: date | None) -> tuple[date, Decimal] | None:
    """Saldo no dia anterior ao primeiro lançamento = saldo final − soma do extrato. Só se o saldo final for o do fim do extrato."""
    if saldo is None or dia is None or not lidos or dia < max(l.data for l in lidos) or f"{dia:%Y-%m}" != mes:
        return None
    return min(l.data for l in lidos) - timedelta(days=1), saldo - sum((l.valor for l in lidos), Decimal(0))


def gravar_saldo_inicial(totais: list[Totais]) -> list[str]:
    """Preenche saldo_inicial em contas.csv e devolve o que dizer à pessoa. Nunca troca um valor informado por ela."""
    contas, avisos, mudou = _ler("contas.csv"), [], False
    lidos_agora = {(t.instituicao, t.mes) for t in totais if t.tipo == "extrato"}
    # com --de, os meses antigos da pasta não foram lidos: a abertura sairia do mês errado
    parcial = {inst for _, inst, tipo, mes in documentos(None, None) if tipo == "extrato" and (inst, mes) not in lidos_agora
               and mes < min((m for i, m in lidos_agora if i == inst), default="")}
    for c in contas:
        extratos = [t for t in totais if t.conta == c["id"]]
        if c["instituicao"] in parcial:
            continue
        calculadas = sorted(t.abertura for t in extratos if t.abertura)
        nome, valor, dia = c.get("apelido") or c["instituicao"], (c["saldo_inicial"] or "").strip(), (c["data_saldo_inicial"] or "").strip()
        if not extratos:
            continue
        # o primeiro mês da pasta pode não ter OFX: a abertura do segundo deixaria o primeiro fora da conta
        if not calculadas or calculadas[0] != min(extratos, key=lambda t: t.mes).abertura:
            if not valor:
                avisos.append(f"SEM SALDO INICIAL · {nome}: não dá para calcular sem o OFX do primeiro mês")
            continue
        novo_dia, novo = calculadas[0]
        try:
            atual = valor_br(valor)
        except InvalidOperation:
            avisos.append(f"SALDO INICIAL ILEGÍVEL · {nome}: {valor!r} em contas.csv; pelo OFX, {brl(novo)} em {novo_dia.isoformat()}")
            continue
        do_programa = bool(valor) and any((d.isoformat(), v) == (dia, atual) for d, v in calculadas)
        if not valor or (do_programa and novo_dia.isoformat() < dia):  # entrou um mês mais antigo: a abertura anda para trás
            c.update(saldo_inicial=f"{novo:.2f}", data_saldo_inicial=novo_dia.isoformat())
            mudou = True
            avisos.append(f"Saldo inicial · {nome}: {brl(novo)} em {novo_dia.isoformat()}, calculado pelo OFX")
        elif atual != novo and (not dia or dia >= novo_dia.isoformat()):
            avisos.append(f"SALDO INICIAL DIFERENTE · {nome}: cadastrado {brl(atual)}{f' em {dia}' if dia else ''}; pelo OFX, {brl(novo)} em {novo_dia.isoformat()}")
    if mudou:
        ARQ.gravar(CADASTROS / ARQ.arquivo("contas.csv"), list(contas[0]), contas)
    return avisos


def brl(v: Decimal | None) -> str:
    if v is None:
        return "-"
    s = f"{abs(v):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"-{s}" if v < 0 else s


def imprimir(totais: list[Totais]) -> None:
    for tipo in ("extrato", "fatura"):
        linhas = [t for t in totais if t.tipo == tipo]
        if not linhas:
            continue
        if tipo == "extrato":
            print("\nEXTRATO (conta)  mês      lanç  entradas     saídas       líquido      saldo OFX    saldo confere  p/classif  dup")
            for t in linhas:
                ok = {True: "sim", False: "NÃO", None: "(1º mês)"}[t.saldo_confere]
                print(f"  {t.instituicao:<14} {t.mes}  {t.n:4d}  {brl(t.entradas):>11}  {brl(t.saidas):>11}  {brl(t.liquido):>11}  "
                      f"{brl(t.saldo_ofx):>11}  {ok:>13}  {t.para_classificar:9d}  {t.duplicados:3d}")
        else:
            print("\nFATURA (cartão)  mês      lanç  compras      estornos/créd  total (compras−créd)  pagamento recebido  p/classif  dup")
            for t in linhas:
                print(f"  {t.instituicao:<14} {t.mes}  {t.n:4d}  {brl(-t.saidas):>11}  {brl(t.entradas):>13}  "
                      f"{brl(-t.saidas - t.entradas):>20}  {brl(t.pagamentos):>18}  {t.para_classificar:9d}  {t.duplicados:3d}")
    n = sum(t.n for t in totais)
    print(f"\n{len(totais)} arquivos · {n} lançamentos · {sum(t.para_classificar for t in totais)} para classificar · "
          f"{sum(t.duplicados for t in totais)} duplicados ignorados")


RECORRENTES = {"Salário", "Pró-labore"}  # receitas que devem vir 1 vez por mês, com valor parecido


def fora_do_padrao(desvio: Decimal = Decimal("0.25")) -> list[str]:
    """Avisos para a pessoa confirmar (os já respondidos ficam em cadastros/avisos_confirmados.csv e não voltam): recorrentes repetidas no mês ou com valor longe da mediana das 3 anteriores,
    e lançamentos cujo texto casa com uma regra que tem `valor`, mas o valor ficou fora (ex.: Itaú fora da faixa)."""
    from statistics import median

    from classificar import _ler, _normal, carregar_regras, valor_casa

    linhas = [l for p in sorted(LANCAMENTOS.glob("*.csv")) for l in ler_csv(p)]
    avisos: list[str] = []
    for sub in sorted(RECORRENTES):
        recs = sorted((l for l in linhas if l["subcategoria"] == sub and l["forma_pagamento"] != folha.FORMA),
                      key=lambda l: l["data"])
        por_mes: dict[str, list[dict[str, str]]] = {}
        for l in recs:
            por_mes.setdefault(l["data"][:7], []).append(l)
        for mes, ls in por_mes.items():
            if len(ls) > 1:
                itens = ", ".join(f"{l['data']} {brl(Decimal(l['valor']))}" for l in ls)
                avisos.append(ARQ.texto("{sub}: {n} no mês {mes} ({itens})", sub=ARQ.fora(sub), n=len(ls), mes=mes, itens=itens))
        for i, l in enumerate(recs[3:], start=3):
            ref = Decimal(str(median(Decimal(x["valor"]) for x in recs[i - 3 : i])))
            if ref and abs(Decimal(l["valor"]) - ref) / ref > desvio:
                avisos.append(ARQ.texto("{sub}: {data} {valor} longe da mediana anterior {ref}", sub=ARQ.fora(sub), data=l["data"],
                                        valor=brl(Decimal(l["valor"])), ref=brl(ref)))
    for r in carregar_regras():
        if not (r.get("valor") or "").strip():
            continue
        termos = [_normal(t.strip()) for t in r["contem"].split(" + ")]
        for l in linhas:
            v = Decimal(l["valor"])
            if (l["status"] == "para_classificar" and all(t in _normal(l["descricao_original"]) for t in termos)
                    and not valor_casa(r["valor"], abs(v)) and (r["tipo"] != "receita" or v > 0)):
                avisos.append(ARQ.texto("Fora da faixa de '{sub}' ({faixa}): {data} {valor} · {descricao}", sub=ARQ.fora(r["subcategoria"]),
                                        faixa=r["valor"], data=l["data"], valor=brl(v), descricao=l["descricao"]))
    confirmados = {a["aviso"] for a in _ler("avisos_confirmados.csv")}
    return [a for a in dict.fromkeys(avisos) if a not in confirmados]


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--de")
    ap.add_argument("--ate")
    a = ap.parse_args(argv)
    sys.stdout.reconfigure(encoding="utf-8")
    totais = importar(a.de, a.ate)
    imprimir(totais)
    print(*gravar_saldo_inicial(totais), sep="\n")
    n = folha.gerar()
    print(f"Ajuste de folha (consignado descontado do salário, gerado de dividas.csv): {n} lançamentos")
    n, juros = juros_cartao.gerar()
    print(f"Juros de parcelamento/renegociação da fatura (derivados): {n} lançamentos, juros {brl(juros)}")
    if n := manuais.gerar():
        print(f"Fora do extrato, cadastrados à mão (lancamentos_manuais.csv): {n} lançamentos")
    avisos = fora_do_padrao()
    if avisos:
        print(f"\nCONFIRMAR COM VOCÊ ({len(avisos)}): receitas fora do padrão")
        for x in avisos:
            print(f"  ! {x}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
