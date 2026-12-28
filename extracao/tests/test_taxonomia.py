"""Cadastros de cada país e os itens que a pessoa cria ou tira. Nomes e valores inventados."""

import re

import pytest

import conferencia
import taxonomia
from idioma import Arquivos
from mercado import OPERACOES_RDB  # noqa: F401  (garante que o módulo carrega com qualquer país)
from normalizar import COLUNAS, sem_acentos

PAISES = ["BR", *taxonomia.paises()]
FORA = [p for p in PAISES if p != "BR"]
# nomes que só existem no Brasil
BRASIL = re.compile(r"\b(?:Pix|INSS|FGTS|DARF|DAS|MEI|IPTU|IPVA|IOF|CDI|Selic|CDB|LCI|LCA|PGBL|VGBL|FII|JCP|FGC|Simples Nacional|Receita Federal|SUS|Consignado|Tesouro (?:Selic|IPCA|Prefixado)|B3)\b")


@pytest.mark.parametrize("p", PAISES)
def test_cadastros_do_pais_fecham(p):
    c = taxonomia.cadastros_de(p)
    linhas = {a: ls for a, (_, ls) in c.items()}
    categorias = {(l["tipo"], l["categoria"]) for l in linhas["categorias"]}
    subs = [(l["tipo"], l["categoria"], l["subcategoria"]) for l in linhas["subcategorias"]]
    assert {s[:2] for s in subs} == categorias  # nenhuma categoria vazia, nenhuma inventada
    assert len(subs) == len(set(subs))
    assert {l["classe"] for l in linhas["tipos_investimento"]} <= {l["classe"] for l in linhas["classes_investimento"]}
    movs = {("movimentacao", l["grupo"], l["movimentacao"]) for l in linhas["movimentacoes"]}
    for r in linhas["regras"]:
        assert (r["tipo"], r["categoria"], r["subcategoria"]) in {*subs, *movs}, r
    for a, chave in taxonomia.CHAVE.items():
        for l in linhas[a]:
            assert (l.get("descricao") or l["efeito"]).strip(), (a, l[chave])


@pytest.mark.parametrize("p", PAISES)
def test_categorias_classes_e_grupos_sao_os_mesmos(p):
    """As contas do dashboard e das sugestões dependem deles."""
    br, c = taxonomia.cadastros_de("BR"), taxonomia.cadastros_de(p)
    for a, chave in (("categorias", "categoria"), ("classes_investimento", "classe")):
        assert [l[chave] for l in c[a][1]] == [l[chave] for l in br[a][1]]
    assert {l["grupo"] for l in c["movimentacoes"][1]} == {l["grupo"] for l in br["movimentacoes"][1]}


@pytest.mark.parametrize("p", FORA)
def test_nada_do_brasil_em_outro_pais(p):
    for a, (_, linhas) in taxonomia.cadastros_de(p).items():
        for l in linhas:
            achou = [v for v in l.values() if BRASIL.search(v)]
            assert not achou, (p, a, achou)
    assert not any(l["tratamento_ir"] for l in taxonomia.cadastros_de(p)["subcategorias"][1])


@pytest.mark.parametrize("p", FORA)
def test_sem_porcentagem_de_imposto(p):
    """Alíquota muda todo ano: fora do Brasil a regra vai em palavras."""
    assert not [l for l in taxonomia.cadastros_de(p)["tipos_investimento"][1] if "%" in l["tributacao"] + l["descricao"]]


@pytest.mark.parametrize("p", FORA)
def test_regra_inicial_nao_e_palavra_curta(p):
    for r in taxonomia.cadastros_de(p)["regras"][1]:
        assert len(r["contem"]) >= 4, r["contem"]


def test_pais_sem_lista_fica_com_a_neutra():
    assert not taxonomia.tem_lista("MX") and not taxonomia.tem_lista("neutro") and taxonomia.tem_lista("PT")
    assert taxonomia.cadastros_de("MX") == taxonomia.cadastros_de("neutro")


def test_nome_errado_em_paises_e_erro(monkeypatch):
    camada = {"tirar": {"subcategorias": ["Não existe"]}, "mudar": {}, "por": {}}
    monkeypatch.setattr(taxonomia, "camadas", lambda pais: [camada])
    with pytest.raises(ValueError, match="Não existe"):
        taxonomia.cadastros_de("PT")


# --- itens da pessoa ---


@pytest.fixture(params=["pt-BR", "en"])
def pasta(request, tmp_path, monkeypatch):
    """Pasta de quem mora em Portugal, com os arquivos em português ou em inglês."""
    a = Arquivos(request.param, request.param, "EUR", pais="PT")
    for modulo in ("taxonomia", "classificar", "normalizar"):
        monkeypatch.setattr(f"{modulo}.ARQ", a)
        monkeypatch.setattr(f"{modulo}.CADASTROS", tmp_path / "cadastros")
    monkeypatch.setattr(taxonomia, "LANCAMENTOS", tmp_path / "lancamentos")
    (tmp_path / "lancamentos").mkdir()
    for radical, (colunas, linhas) in taxonomia.cadastros_de("PT").items():
        a.gravar(tmp_path / "cadastros" / a.arquivo(f"{radical}.csv"), colunas, linhas)
    return a, tmp_path


def _criar(a, **mais):
    return taxonomia.criar("despesa", **dict(categoria=a.fora("Transporte"), nome="Barco de Cacilhas", descricao="Travessia do rio.",
                                             segmento=a.fora("Essenciais"), periodicidade=a.fora("Variável"), essencial=True) | mais)


def test_criar_subcategoria(pasta):
    a, _ = pasta
    antes = taxonomia._ler("subcategorias.csv")
    _criar(a)
    linhas = taxonomia._ler("subcategorias.csv")
    nova = next(l for l in linhas if l["subcategoria"] == "Barco de Cacilhas")
    assert (nova["categoria"], nova["segmento"], nova["periodicidade"], nova["custo_essencial"], nova["bloqueada"]) == ("Transporte", "Essenciais", "Variável", "sim", "nao")
    assert [l for l in linhas if l is not nova] == antes  # o resto não muda
    i = linhas.index(nova)
    assert linhas[i - 1]["categoria"] == "Transporte" and linhas[i + 1]["categoria"] != "Transporte"
    with pytest.raises(SystemExit, match="Já existe"):
        _criar(a, nome="barco de  CACILHAS")


def test_criar_receita_e_investimento(pasta):
    a, _ = pasta
    r = taxonomia.criar("receita", a.fora("Rendimentos de Investimentos"), "Royalties", "Direitos de autor.", periodicidade=a.fora("Sazonal"), tipo_renda=a.fora("Passiva"))
    assert (r["renda_passiva"], r["entra_receita_prevista"], r["entra_regua_50_30_20"]) == ("Sim", "Sim, à parte", "Sim")
    r = taxonomia.criar("receita", a.fora("Entradas Extraordinárias"), "Herança do tio", "Bens recebidos.", periodicidade=a.fora("Variável"), tipo_renda=a.fora("Extraordinária"))
    assert (r["renda_passiva"], r["entra_receita_prevista"], r["entra_regua_50_30_20"]) == ("Não", "Não", "Não")
    taxonomia.criar("investimento", a.fora("Outros"), "Vinho", "Garrafas guardadas para vender.", risco=a.fora("Alto"))
    assert next(l for l in taxonomia._ler("tipos_investimento.csv") if l["tipo"] == "Vinho")["pode_compor_reserva"] == "Não"


def test_divida_nunca_e_custo_essencial(pasta):
    a, _ = pasta
    n = _criar(a, categoria=a.fora("Dívidas"), nome="Crédito do barco", segmento="")
    assert (n["segmento"], n["custo_essencial"]) == ("Dívidas", "nao")


@pytest.mark.parametrize("mudou, erro", [
    (dict(categoria="Foguetes"), "não existe"), (dict(segmento="Luxo"), "não existe"), (dict(periodicidade=""), "não existe"),
    (dict(nome="Barco/ferry"), "sem /"), (dict(nome="=Barco"), "sem /"), (dict(nome="x"), "2 a 60"), (dict(descricao=" "), "Falta a descrição"),
])
def test_criar_recusa(pasta, mudou, erro):
    a, _ = pasta
    antes = taxonomia._ler("subcategorias.csv")
    with pytest.raises(SystemExit, match=erro):
        _criar(a, **mudou)
    assert taxonomia._ler("subcategorias.csv") == antes


def test_criar_recusa_nome_que_ja_aparece(pasta):
    a, _ = pasta
    for nome in ("Aluguel", "Pagamento da fatura"):  # subcategoria e movimentação
        with pytest.raises(SystemExit, match="Já existe"):
            _criar(a, nome=a.fora(nome))


def test_tirar(pasta):
    a, dados = pasta
    _criar(a)
    linha = dict.fromkeys(COLUNAS, "") | dict(id="1", data="2026-01-02", descricao="Barco", descricao_original="Barco", valor="-2.00", tipo="despesa",
                                              categoria="Transporte", subcategoria="Barco de Cacilhas", status="classificado")
    lancamentos = dados / "lancamentos" / "2026-01_x_extrato.csv"
    a.gravar(lancamentos, COLUNAS, [linha])
    with pytest.raises(SystemExit, match="em uso"):
        taxonomia.tirar("Barco de Cacilhas")
    a.gravar(lancamentos, COLUNAS, [])
    taxonomia.tirar("barco de cacilhas")
    assert "Barco de Cacilhas" not in {l["subcategoria"] for l in taxonomia._ler("subcategorias.csv")}
    for nome, erro in ((a.fora("Outras despesas"), "fixo"), ("Não existe", "Não existe")):
        with pytest.raises(SystemExit, match=erro):
            taxonomia.tirar(nome)


def test_nome_de_investimento_do_pais_e_barrado_como_produto_nas_sugestoes():
    """As sugestões não recomendam produto: o nome de um investimento do país não pode aparecer nelas."""
    for texto, idioma in (("Coloque no Livret A", "fr"), ("Aplique em Certificados de Aforro", "pt-PT"), ("Open a Cash ISA", "en"), ("Compra Letras del Tesoro", "es")):
        assert conferencia.frases_ruins("X", "Y", texto, idioma, "EUR"), texto


def test_regras_iniciais_batem_com_texto_de_extrato():
    from classificar import casa
    from test_mascara import _l

    regras = taxonomia.cadastros_de("ES")["regras"][1]
    l = _l()
    l.descricao_original = l.descricao = "COMPRA " + regras[0]["contem"].upper() + " 123"
    assert casa(regras[0], l) and sem_acentos(regras[0]["contem"])
