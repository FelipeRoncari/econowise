"""Classificação por regras (dados/cadastros/regras.csv) e detecção de movimentações.

Regra (uma linha de regras.csv):
- `contem`: texto procurado na descrição original, sem diferenciar maiúsculas nem acentos. Vários textos separados
  por " + " precisam aparecer todos (ex.: "FULANO + BCO C6").
- `valor` (opcional): valor absoluto exato ("3026.00") ou faixa ("4000.00-8100.00"), para separar lançamentos do
  mesmo pagador. Valor fora da faixa fica em Para Classificar, para a pessoa confirmar.
- `tipo`: receita só pega entradas (valor > 0); despesa só pega saídas (valor < 0); movimentação e investimento, ambos.
- `prioridade`: maior primeiro (regra com valor deve ter prioridade maior que a genérica do mesmo pagador).
"""

from __future__ import annotations

from decimal import Decimal

from mascara import mascarar
from normalizar import ARQ, CADASTROS, Lancamento, sem_acentos


def _ler(nome: str) -> list[dict[str, str]]:
    """Cadastro pelo nome em português (regras.csv); o arquivo e as colunas podem estar em outro idioma."""
    return ARQ.ler(CADASTROS / ARQ.arquivo(nome))


def carregar_subcategorias() -> dict[tuple[str, str], dict[str, str]]:
    return {(s["categoria"], s["subcategoria"]): s for s in _ler("subcategorias.csv")}


def carregar_regras() -> list[dict[str, str]]:
    regras = _ler("regras.csv")
    return sorted(regras, key=lambda r: -int(r.get("prioridade") or 0))


def _normal(texto: str) -> str:
    return sem_acentos(texto).lower()


def valor_casa(filtro: str, valor: Decimal) -> bool:
    """"" = qualquer valor; "3026.00" = exato; "4000.00-8100.00" = faixa (inclusive)."""
    if not filtro:
        return True
    if "-" in filtro:
        minimo, maximo = (Decimal(x) for x in filtro.split("-"))
        return minimo <= valor <= maximo
    return valor == Decimal(filtro)


def casa(regra: dict[str, str], l: Lancamento) -> bool:
    alvo = _normal(mascarar(l.descricao_original))  # a regra é escrita com o texto que aparece na tela
    if not all(_normal(t.strip()) in alvo for t in regra["contem"].split(" + ")):
        return False
    if not valor_casa((regra.get("valor") or "").strip(), abs(l.valor)):
        return False
    if regra["tipo"] == "receita" and l.valor <= 0:
        return False
    if regra["tipo"] == "despesa" and l.valor >= 0:
        return False
    return True


def preencher(l: Lancamento, tipo: str, categoria: str, subcategoria: str, subs: dict) -> None:
    s = subs.get((categoria, subcategoria), {})
    l.tipo, l.categoria, l.subcategoria = tipo, categoria, subcategoria
    l.segmento, l.periodicidade = s.get("segmento", ""), s.get("periodicidade", "")
    l.status = "classificado"


def aplicar_confirmacoes(lancamentos: list[Lancamento]) -> int:
    """Classificação confirmada pela pessoa para um lançamento específico (confirmacoes.csv, por id). Vale antes das regras."""
    conf = {c["id"]: c for c in _ler("confirmacoes.csv")}
    subs = carregar_subcategorias()
    n = 0
    for l in lancamentos:
        if l.id in conf:
            c = conf[l.id]
            preencher(l, c["tipo"], c["categoria"], c["subcategoria"], subs)
            if c.get("nova_descricao"):  # nome trocado a pedido; o id já foi calculado com o texto do banco
                l.descricao = l.descricao_original = c["nova_descricao"]
            n += 1
    return n


def parear_pix_no_credito(lancamentos: list[Lancamento]) -> int:
    """Extrato Nubank: "Valor adicionado na conta por cartão de crédito" (+X) e o Pix enviado (−X) no mesmo dia são
    as duas pontas de um Pix no crédito. A despesa é a linha da fatura (com a tarifa), então o Pix enviado vira
    movimentação, não despesa. Roda antes das regras (senão a regra do destinatário classificaria o Pix)."""
    subs = carregar_subcategorias()
    creditos = [l for l in lancamentos if l.descricao_original.lower().startswith("valor adicionado na conta por cartão")]
    n = 0
    for c in creditos:
        par = next((l for l in lancamentos if l.status == "para_classificar" and l.data == c.data
                    and l.valor == -c.valor and l.descricao_original.lower().startswith("transferência enviada")), None)
        if par:
            preencher(par, "movimentacao", "Transferências", "Entre contas próprias", subs)
            n += 1
    return n


def aplicar_regras(lancamentos: list[Lancamento], regras: list[dict[str, str]] | None = None) -> int:
    """Preenche tipo/categoria/subcategoria/segmento/periodicidade dos lançamentos que casam com uma regra."""
    regras = carregar_regras() if regras is None else regras
    subs = carregar_subcategorias()
    n = 0
    for l in lancamentos:
        if l.status == "classificado":
            continue
        for r in regras:
            if casa(r, l):
                preencher(l, r["tipo"], r["categoria"], r["subcategoria"], subs)
                n += 1
                break
    return n
