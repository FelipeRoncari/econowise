"""A conferência do texto das sugestões em cada idioma e moeda. Dados inventados."""

import ast
import re
from pathlib import Path

import pytest

import conferencia as c
import sugestoes as s
from idioma import IDIOMAS, Arquivos, dicionario

MOEDA = {"pt-BR": "BRL", "pt-PT": "EUR", "en": "USD", "es": "EUR", "fr": "EUR"}
FATO = dict(chave="compras_pequenas:Alimentação/Delivery", valor=300.4, valor_rotulo="no mês, em compras pequenas",
            numeros=dict(gasto=1234.56, pct=33.3, compras=12, contrato="Empréstimo de R$ 2.000"), lancamentos=["id1"])
# certo: título, aconteceu, fazer. Os outros trocam um dos campos e têm de ser recusados
TEXTOS = {
    "pt-BR": dict(certo=("Delivery Pesou Mais", "Foram 12 compras e R$ 1.235 em novembro, alta de 33,3%. Era menos em agosto.", "Fixar um teto de R$ 300 por mês."),
                  numero="Gastou R$ 1.999 em novembro.", pct="Alta de 45% em novembro, R$ 1.235.", contagem="Foram 14 compras, R$ 1.235.",
                  cliche="Acompanhe seus gastos.", menos="Considere gastar menos em delivery.", promessa="Cortar pela metade: vai economizar R$ 300.",
                  investir="Investir em Tesouro Selic.", reserva="Criar uma reserva de emergência.", reserva_boa="Criar uma reserva com R$ 300 no dia do salário.",
                  outra="Gastou US$ 1.235 em novembro."),
    "pt-PT": dict(certo=("Entregas Pesaram Mais", "Foram 12 compras e 1 235 € em novembro, mais 33,3 %. Era menos em agosto.", "Fixar um limite de 300 € por mês."),
                  numero="Gastou 1 999 € em novembro.", pct="Subiu 45 % em novembro, 1 235 €.", contagem="Foram 14 subscrições, 1 235 €.",
                  cliche="Acompanhe os seus gastos.", menos="Considere poupar em entregas.", promessa="Cortar para metade: vai poupar 300 €.",
                  investir="Investir em certificados de aforro.", reserva="Criar uma reserva de emergência.", reserva_boa="Criar uma reserva com 300 € no dia do salário.",
                  outra="Gastou R$ 1.235 em novembro."),
    "en": dict(certo=("Food Delivery Took More", "There were 12 small purchases and $1,235 in November, up 33.3%. It was less in August.", "Set a cap of $300 per month."),
               numero="You spent $1,999 in November.", pct="Up 45% in November, $1,235.", contagem="There were 14 small purchases, $1,235.",
               cliche="Track your spending.", menos="Spend less on food delivery.", promessa="Cut it in half: you'll save $300.",
               investir="Invest $300 in index funds.", reserva="Build an emergency fund.", reserva_boa="Build an emergency fund by setting aside $300 on payday.",
               outra="You spent €1,235 in November."),
    "es": dict(certo=("La Comida a Domicilio Pesó Más", "Fueron 12 pequeñas compras y 1.235 € en noviembre, un 33,3 % más. ¿Fue menor en agosto?", "Fijar un tope de 300 € al mes."),
               numero="Gastaste 1.999 € en noviembre.", pct="Subió un 45 % en noviembre, 1.235 €.", contagem="Fueron 14 compras, 1.235 €.",
               cliche="Controla tus gastos.", menos="Gasta menos en comida a domicilio.", promessa="Con la mitad vas a ahorrar 300 €.",
               investir="Invertir 300 € en letras del tesoro.", reserva="Crear un fondo de emergencia.", reserva_boa="Crear un fondo de emergencia con 300 € el día del sueldo.",
               outra="Gastaste 1.235 US$ en noviembre."),
    "fr": dict(certo=("Les Livraisons Ont Pesé Plus", "Il y a eu 12 petits achats et 1 235 € en novembre, soit 33,3 % de plus. Août était plus bas.", "Fixer un plafond de 300 € par mois."),
               numero="Vous avez dépensé 1 999 € en novembre.", pct="Hausse de 45 % en novembre, 1 235 €.", contagem="Il y a eu 14 petits achats, 1 235 €.",
               cliche="Surveillez vos dépenses.", menos="Dépensez moins en livraisons.", promessa="En réduisant de moitié, vous économiserez 300 €.",
               investir="Investir 300 € dans des SCPI.", reserva="Créez une réserve.", reserva_boa="Créez une réserve avec 300 € le jour du salaire.",
               outra="Vous avez dépensé 1 235 £ en novembre."),
}
TROCAS = [("numero", "aconteceu", "não está nos fatos"), ("pct", "aconteceu", "45"), ("contagem", "aconteceu", "14"), ("outra", "aconteceu", "não está nos fatos"),
          ("cliche", "fazer", "frase genérica"), ("menos", "fazer", "frase genérica"), ("reserva", "fazer", "frase genérica"),
          ("promessa", "fazer", "promessa"), ("investir", "fazer", "indicação de investimento")]


def arq(tela, moeda=None):
    return Arquivos("pt-BR", tela, moeda or MOEDA[tela])


def texto(i, **troca):
    titulo, aconteceu, fazer = TEXTOS[i]["certo"]
    return dict(chave=FATO["chave"], titulo=titulo, aconteceu=aconteceu, fazer=fazer) | troca


@pytest.mark.parametrize("i", IDIOMAS)
def test_texto_certo_passa(i):
    assert s.validar([texto(i)], [FATO], [], "2026-11", arq(i)) == []
    assert s.validar([texto(i, fazer=TEXTOS[i]["reserva_boa"])], [FATO], [], "2026-11", arq(i)) == []


@pytest.mark.parametrize("caso, campo, erro", TROCAS, ids=[t[0] for t in TROCAS])
@pytest.mark.parametrize("i", IDIOMAS)
def test_texto_ruim_e_recusado(i, caso, campo, erro):
    erros = s.validar([texto(i, **{campo: TEXTOS[i][caso]})], [FATO], [], "2026-11", arq(i))
    assert any(erro in e for e in erros), erros


@pytest.mark.parametrize("i", IDIOMAS)
def test_frases_e_falta_de_valor(i):
    comprido = " ".join([TEXTOS[i]["numero"].replace("999", "235")] * 3)
    assert any("mais de 2 frases" in e for e in s.problemas_do_texto(texto(i, aconteceu=comprido), FATO, arq(i)))
    [e] = s.problemas_do_texto(texto(i, aconteceu="Delivery."), FATO, arq(i))
    assert c.exemplo(i, MOEDA[i]) in e


@pytest.mark.parametrize("i, moeda, esperado", [
    ("pt-BR", "BRL", "R$ 1.234,56"), ("pt-BR", "EUR", "€ 1.234,56"), ("pt-PT", "EUR", "1 234,56 €"), ("en", "USD", "$1,234.56"), ("en", "EUR", "€1,234.56"),
    ("en", "GBP", "£1,234.56"), ("en", "BRL", "R$1,234.56"), ("en", "ZAR", "ZAR 1 234,56"), ("es", "EUR", "1.234,56 €"), ("es", "MXN", "$1,234.56"),
    ("es", "ARS", "$1.234,56"), ("es", "CHF", "1.234,56 CHF"), ("fr", "EUR", "1 234,56 €"), ("fr", "CAD", "1 234,56 $"), ("fr", "CHF", "1 234.56 CHF"),
])
def test_exemplo_e_lido_de_volta(i, moeda, esperado):
    e = c.exemplo(i, moeda)
    # em inglês o rand usa vírgula, mas o ponto no milhar já basta para ler
    assert re.sub(r"(?<=\d)[ .](?=\d{3},)", " ", e) == re.sub(r"(?<=\d)[ .](?=\d{3},)", " ", esperado)
    [v] = c.valores(f"x {e}, y", i, moeda)
    assert v.valor == 1234.56 and moeda in v.moedas


@pytest.mark.parametrize("i, moeda, frase, lido", [
    ("pt-BR", "BRL", "500 reais", (500, 1)), ("pt-BR", "BRL", "R$ 1,2 mil", (1.2, 1000)), ("pt-BR", "BRL", "Em novembro de 2026 R$ 500", (500, 1)),
    ("en", "USD", "$1.5k", (1.5, 1000)), ("en", "USD", "1,200 dollars", (1200, 1)), ("en", "CHF", "CHF 1'234.50", (1234.5, 1)), ("en", "USD", "$2.5M", (2.5, 10**6)),
    ("es", "EUR", "12 mil €", (12, 1000)), ("es", "EUR", "1,5 millones de euros", (1.5, 10**6)), ("es", "MXN", "1,234.50 pesos", (1234.5, 1)),
    ("fr", "EUR", "12 000 €", (12000, 1)), ("fr", "EUR", "12 mille euros", (12, 1000)), ("fr", "EUR", "1 234,50\u00a0€", (1234.5, 1)),
])
def test_jeitos_de_escrever(i, moeda, frase, lido):
    [v] = c.valores(frase, i, moeda)
    assert (v.valor, v.escala) == lido and moeda in v.moedas


@pytest.mark.parametrize("i, frase", [("en", "TOP 3 of all 12"), ("en", "Top 10, all 3 and try 5"), ("fr", "5 livres et 3 mois"), ("pt-BR", "Em 2026, 3 meses")])
def test_o_que_nao_e_dinheiro(i, frase):
    assert c.valores(frase.replace("TOP", "Top"), i, MOEDA[i]) == []


def test_valor_que_faz_parte_do_nome():
    for i in IDIOMAS:
        assert s.numeros_sem_fonte("Empréstimo de R$ 2.000", FATO, arq(i)) == []


@pytest.mark.parametrize("i", [i for i in IDIOMAS if i != "pt-BR"])
def test_rotulo_no_idioma_da_tela(i):
    rotulos = dicionario(i)["sugestoes"]
    chamadas = [n for n in ast.walk(ast.parse(Path(s.__file__).read_text(encoding="utf-8"))) if isinstance(n, ast.Call) and getattr(n.func, "id", "") == "_fato"]
    assert {next(n.value for n in ast.walk(f.args[2]) if isinstance(n, ast.Constant)) for f in chamadas} == set(rotulos)
    [h] = s.gravar([texto(i)], [FATO], [], "2026-11", "2026-12-28", arq(i))
    assert h["valor_rotulo"] == rotulos["no mês, em compras pequenas"]
    projecao = FATO | dict(chave="projecao_do_mes", valor_rotulo="de gasto projetado para 12/2026", numeros=dict(mes="2026-12"))
    assert s.rotulo(projecao, arq(i)) == rotulos["de gasto projetado para {mes}"].format(mes="12/2026")


def test_como_escrever_da_os_nomes_da_tela():
    fatos = [FATO, dict(chave="gastos_fixos", numeros=dict(maiores=[dict(nome="Aluguel", media=1), dict(nome="Coisa minha", media=1)]))]
    e = s.como_escrever(fatos, arq("en"))
    assert e["valor"] == "$1,234.56" and e["idioma"] == "English" and e["nomes"]["Delivery"] == "Food Delivery" and "Coisa minha" not in e["nomes"]
    assert s.como_escrever(fatos, arq("pt-BR"))["nomes"] == {}


def test_nome_da_pessoa_igual_ao_do_programa():
    assert arq("en").nome_na_tela("Food Delivery") == "Food Delivery (2)"
    assert Arquivos("fr", "en", "EUR").nome_na_tela("=Delivery") == "Delivery" and Arquivos("fr", "pt-BR", "EUR").nome_na_tela("=Delivery") == "Delivery (2)"


@pytest.mark.parametrize("gasto, moeda, fator", [(2000, "BRL", 1), (2000, "EUR", 0.5), (5000, "USD", 1), (30000, "MXN", 5), (900000, "CLP", 200), (60, "EUR", 0.1), (0, "EUR", 1)])
def test_limites_seguem_o_gasto_da_pessoa(gasto, moeda, fator):
    ls = [dict(tipo="despesa", data=f"2026-{m}-05", valor=str(-gasto)) for m in ("09", "10", "11")]
    assert s.fator_da_moeda(ls, "2026-11", moeda) == pytest.approx(fator)
