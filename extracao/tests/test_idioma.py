"""A pessoa em qualquer idioma tem os mesmos números. Cada idioma roda num processo à parte, com a própria pasta de dados."""

import csv
import json
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

import guarda
import conferencia
import idioma
import sugestoes
import taxonomia
from idioma import IDIOMAS, PADRAO, TRADUZIDAS, Arquivos

RAIZ = Path(__file__).resolve().parent.parent.parent
EXTRACAO = RAIZ / "extracao"
OUTROS = [i for i in IDIOMAS if i != PADRAO]
MODELOS = sorted((RAIZ / "modelos" / "cadastros").glob("*.csv"))
PAISES = ["BR", *taxonomia.paises()]  # "neutro" é quem mora em país sem lista própria

FATURA = "date,title,amount\n2026-01-05,Ifood *Loja,\"40,00\"\n2026-01-06,Netflix,\"30,00\"\n2026-01-07,Loja Sem Regra,\"20,00\"\n2026-01-08,Pagamento recebido,\"- 90,00\"\n"
OFX = """OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>{moeda}<BANKACCTFROM><BANKID>0341<ACCTID>1</BANKACCTFROM><BANKTRANLIST>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260105<TRNAMT>3000.00<FITID>1<MEMO>EMPRESA EXEMPLO
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260110<TRNAMT>-90.00<FITID>2<MEMO>Pagamento de fatura
</BANKTRANLIST><LEDGERBAL><BALAMT>2910.00<DTASOF>20260131</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>"""


def rodar(dados: Path, *args: str, codigo: int = 0) -> str:
    amb = {**os.environ, "ECONOWISE_DADOS": str(dados), "PYTHONIOENCODING": "utf-8"}
    r = subprocess.run([sys.executable, *args], cwd=EXTRACAO, env=amb, capture_output=True, text=True, encoding="utf-8")
    assert r.returncode == codigo, r.stdout + r.stderr
    return r.stdout + r.stderr


# --- dicionários -----------------------------------------------------------------------------------------------------

def test_dicionarios_completos_e_sem_duas_palavras_iguais():
    base = idioma.dicionario("en")
    for i in OUTROS:
        d = idioma.dicionario(i)
        for secao in ("pastas", "arquivos", "colunas", "nomes"):
            assert d[secao].keys() == base[secao].keys(), (i, secao)
            assert len(set(d[secao].values())) == len(d[secao]), (i, secao)
        assert d["textos"].keys() == base["textos"].keys()
        for k, v in d["textos"].items():
            assert set(re.findall(r"{\w+}", k)) == set(re.findall(r"{\w+}", v)), (i, k)
        for v in [*d["pastas"].values(), *d["arquivos"].values(), *d["colunas"].values()]:
            assert v == v.strip() and not re.search(r'[\\/:*?"<>|]', v)
        for v in [*d["arquivos"].values(), *d["colunas"].values()]:
            assert re.fullmatch(r"[a-z0-9_]+", v), (i, v)
        for s in ("extrato", "fatura", "ajuste", "fatos"):  # vêm depois do último _ no nome do arquivo
            assert "_" not in d["arquivos"][s], (i, s)
        assert not any("/" in d["nomes"][k] for k in d["nomes"])  # a chave da sugestão usa categoria/subcategoria


def test_todo_nome_dos_cadastros_iniciais_tem_traducao():
    d = idioma.dicionario("en")
    for p in PAISES:
        for radical, (colunas, linhas) in taxonomia.cadastros_de(p).items():
            assert radical in d["arquivos"]
            assert set(colunas) <= d["colunas"].keys(), radical
            faltam = {v for l in linhas for c, v in l.items() if v and c in TRADUZIDAS and v not in d["nomes"]}
            assert not faltam, (p, radical, faltam)


def descricoes() -> set[str]:
    """Todo texto dos cadastros iniciais que não é nome, cor, número, data nem o texto procurado por uma regra."""
    out = set()
    for p in PAISES:
        for _, linhas in taxonomia.cadastros_de(p).values():
            out |= {v for l in linhas for c, v in l.items() if v and c not in TRADUZIDAS | {"contem"} and not re.fullmatch(r"#[0-9a-f]{6}|[\d.-]+", v)}
    return out - idioma.dicionario("en")["textos"].keys()


@pytest.mark.parametrize("i", OUTROS)
def test_toda_descricao_dos_cadastros_tem_traducao_fiel(i):
    d = idioma.dicionario(i)
    assert d["cadastros"].keys() == descricoes()
    numeros = lambda s: sorted(re.findall(r"\d+", re.sub(r"D\+\d+|20 mil|35 mil|20[.,  ]000|35[.,  ]000|\b1/3|R\$", "", s)))  # noqa: E731
    siglas = lambda s: set(re.findall(r"\b(?:CDI|FGC|PGBL|VGBL|JCP|FII|CDB|LCI|LCA|CRI|CRA|BDR|COE|FIDC|IOF|INSS|FGTS|Selic|Ibovespa|B3|P2P|ITCMD)", s))  # noqa: E731
    for pt, v in d["cadastros"].items():
        assert v == v.strip() and v[-1:] == pt[-1:] or not pt.endswith("."), (i, pt)
        if not re.search(r"D\+\d", pt) and "13º" not in pt:
            assert numeros(pt) == numeros(v), (i, pt, v)
        assert siglas(pt) <= siglas(v), (i, pt, v)


@pytest.mark.parametrize("i", OUTROS)
def test_descricao_cita_o_nome_que_a_pessoa_ve(i):
    """"Fundo de obras vai em Reparos e manutenção": o nome citado é o traduzido."""
    d = idioma.dicionario(i)
    compostos = [n for n in d["nomes"] if " " in n and n[0].isupper()]
    for pt, v in d["cadastros"].items():
        citados = [n for n in compostos if re.search(rf"(?:em|vão em|›|ficam em) {re.escape(n)}\b", pt)]
        assert all(d["nomes"][n] in v for n in citados), (i, pt, v)


@pytest.mark.parametrize("i", IDIOMAS)
def test_nome_de_categoria_nao_e_barrado_nas_sugestoes(i):
    """"Assurance vie", que em francês é investimento, já foi nome de categoria."""
    a = Arquivos(tela=i)
    for p in PAISES:
        cadastros = taxonomia.cadastros_de(p)
        for arquivo, coluna in (("categorias", "categoria"), ("subcategorias", "subcategoria")):
            for l in cadastros[arquivo][1]:
                n = a.nome_na_tela(l[coluna])
                assert l["tipo"] != "despesa" or conferencia.frases_ruins(n, n, n, i, "EUR") == [], (p, n)


def test_nome_usado_no_codigo_tem_traducao():
    import cadastrar
    import folha
    import importar
    import juros_cartao
    import mercado
    import sugestoes as s

    nomes = idioma.dicionario("en")["nomes"].keys()
    usados = (s.SUBS_JUROS | s.COMER_FORA | s.MERCADO | s.SEM_ASSINATURA | s.DEVOLUCOES | s.RESPOSTAS | s.MOTIVOS | s.TIPO_DO_FATO.keys()
              | juros_cartao.SUBS_FINANCIAMENTO | importar.RECORRENTES | mercado.ENTRADAS | mercado.SAIDAS | {folha.FORMA})
    assert usados <= nomes
    assert {*taxonomia.PERIODICIDADES, *taxonomia.SEGMENTOS, *taxonomia.TIPOS_DE_RENDA, *taxonomia.RISCOS} <= nomes
    assert {"Taxa de referência", "Taxa variável", "Prefixado"} <= nomes  # indexadores que mercado.py calcula fora do real
    assert {v for c in cadastrar.TABELAS.values() for campo in c.campos.values() if " | " in campo.como for v in campo.como.split(" | ")} <= nomes
    arquivos = idioma.dicionario("en")["arquivos"].keys()
    assert {*mercado.SGS, *(t.arquivo for t in mercado.REFERENCIAS.values()), "referencia", "inflacao", "taxa_referencia"} <= arquivos
    from normalizar import COLUNAS
    assert {*COLUNAS, *s.CAMPOS, *mercado.COLUNAS_MOV, *mercado.COLUNAS_DIARIA, *mercado.COLUNAS_RESUMO, *mercado.COLUNAS_TAXA} <= idioma.dicionario("en")["colunas"].keys()


@pytest.mark.parametrize("i", OUTROS)
def test_ida_e_volta(i, tmp_path):
    a = Arquivos(i)
    for n in idioma.dicionario(i)["nomes"]:
        assert a.dentro(a.fora(n)) == n
    # nome da pessoa: igual a uma palavra de dentro, igual a uma tradução ou qualquer outro; o arquivo volta igual
    for n in ("Delivery", "Aluguel", "=x", "Meu clube", "", *idioma.dicionario(i)["nomes"].values()):
        assert a.fora(a.dentro(n)) == n
    linhas = [dict(mes="2026-01", chave=c, observacao=o, resposta="nao_serve") for c, o in (
        ("acima_da_media:Alimentação/Delivery", "[obvio] já sabia"), ("orcamento:Moradia", ""), ("reajuste:loja/x", "[nota] solta"), ("reserva", ""))]
    a.gravar(tmp_path / "x.csv", ["mes", "chave", "observacao", "resposta"], linhas)
    assert a.ler(tmp_path / "x.csv") == linhas
    texto = (tmp_path / "x.csv").read_text(encoding="utf-8")
    if i != "pt-PT":  # em Portugal esses códigos são iguais
        assert "acima_da_media" not in texto and "reajuste" not in texto and "[obvio]" not in texto.replace("[obvio]", "" if i == "es" else "[obvio]")


def test_cabecalho_em_portugues_no_meio_de_outro_idioma_para(tmp_path):
    (tmp_path / "rules.csv").write_text("contem,tipo\nx,despesa\n", encoding="utf-8")
    with pytest.raises(SystemExit, match="'contains'"):
        Arquivos("en").ler(tmp_path / "rules.csv")


# --- configuração ----------------------------------------------------------------------------------------------------

def test_portugues_do_brasil_copia_os_modelos_sem_mudar_nada(tmp_path):
    rodar(tmp_path, "iniciar.py", "--nome", "Ana")
    assert (tmp_path / "perfil.csv").read_text(encoding="utf-8") == "nome,idioma,idioma_arquivos,moeda,pais\nAna,pt-BR,pt-BR,BRL,BR\n"
    for m in MODELOS:
        assert (tmp_path / "cadastros" / m.name).read_bytes() == m.read_bytes().replace(b"\r\n", b"\n"), m.name


def test_idioma_dos_arquivos_nao_muda_e_a_tela_muda(tmp_path):
    rodar(tmp_path, "iniciar.py", "--idioma", "fr", "--arquivos", "fr", "--moeda", "eur", "--pais", "fr")
    assert "não muda" in rodar(tmp_path, "iniciar.py", "--idioma", "en", "--arquivos", "en", codigo=1)
    assert "mesmo idioma da tela" in rodar(tmp_path / "outra", "iniciar.py", "--idioma", "en", "--arquivos", "fr", codigo=1)
    rodar(tmp_path, "idioma.py", "mudar", "--tela", "es")
    assert (tmp_path / "perfil.csv").read_text(encoding="utf-8").endswith(",es,fr,EUR,FR\n")
    assert "regles.csv" in rodar(tmp_path, "idioma.py") and "contient" in rodar(tmp_path, "idioma.py", "regras.csv")
    assert "código de moeda" in rodar(tmp_path, "idioma.py", "mudar", "--moeda", "euros", codigo=2)


def test_pais_e_obrigatorio_fora_do_real_e_nao_muda(tmp_path):
    assert "Falta --pais" in rodar(tmp_path, "iniciar.py", "--moeda", "EUR", codigo=1) and not list(tmp_path.iterdir())
    assert "código de país" in rodar(tmp_path, "iniciar.py", "--moeda", "EUR", "--pais", "Portugal", codigo=2)
    rodar(tmp_path, "iniciar.py", "--idioma", "pt-PT", "--moeda", "EUR", "--pais", "PT")
    assert "não muda" in rodar(tmp_path, "iniciar.py", "--idioma", "pt-PT", "--moeda", "EUR", "--pais", "ES", codigo=1)
    assert "não muda" in rodar(tmp_path, "idioma.py", "mudar", "--pais", "ES", codigo=1)
    assert "País: PT" in rodar(tmp_path, "idioma.py", "mudar", "--moeda", "GBP")


def test_perfil_antigo_sem_pais(tmp_path):
    """Real é Brasil; nas outras moedas o país fica em branco até a pessoa dizer."""
    (tmp_path / "perfil.csv").write_text("nome,idioma,idioma_arquivos,moeda\nAna,en,pt-BR,GBP\n", encoding="utf-8")
    assert "País: não informado" in rodar(tmp_path, "idioma.py") and "PAÍS NÃO INFORMADO" in rodar(tmp_path, "taxonomia.py", "pais")
    assert "País: GB" in rodar(tmp_path, "idioma.py", "mudar", "--pais", "uk")
    (tmp_path / "perfil.csv").write_text("nome,idioma,idioma_arquivos,moeda\nAna,en,pt-BR,BRL\n", encoding="utf-8")
    assert "País: BR" in rodar(tmp_path, "idioma.py")


def test_sem_perfil_nao_mistura_idiomas(tmp_path):
    rodar(tmp_path, "iniciar.py", "--idioma", "es", "--arquivos", "es")
    (tmp_path / "perfil.csv").unlink()
    assert "perfil.csv" in rodar(tmp_path, "importar.py", codigo=1)
    assert not (tmp_path / "lancamentos").exists() and not (tmp_path / "cadastros").exists()
    rodar(tmp_path, "iniciar.py", "--idioma", "es", "--arquivos", "es")  # recriar conserta
    rodar(tmp_path, "importar.py")


@pytest.mark.parametrize("linha", ["Ana,xx,pt-BR,BRL,BR", "Ana,en,klingon,BRL,BR", "Ana,en,en,DINHEIRO,BR", "Ana,en,en,EUR,XX"])
def test_perfil_errado_para(linha, tmp_path):
    (tmp_path / "perfil.csv").write_text(f"nome,idioma,idioma_arquivos,moeda,pais\n{linha}\n", encoding="utf-8")
    assert "desconhecido" in rodar(tmp_path, "importar.py", codigo=1)


# --- o fluxo inteiro, em cada idioma ---------------------------------------------------------------------------------

def escrever_e_responder(base: Path, dados: Path, a: Arquivos, i: str, moeda: str, fatos: dict) -> None:
    """Grava as sugestões com o valor escrito como o programa pediu, recusa um valor inventado e responde uma delas."""
    assert fatos["escrever"]["moeda"] == moeda
    dec = conferencia.decimal(i, moeda)
    dinheiro = lambda v: re.sub(r"\d[\d., ]*\d", f"{v:.2f}".replace(".", dec), fatos["escrever"]["valor"])  # noqa: E731
    um_por_assunto = list({sugestoes.assunto(f["chave"]): f for f in reversed(fatos["fatos"])}.values())[:fatos["sugestoes_a_escrever"]]
    textos = [dict(chave=f["chave"], titulo="X", aconteceu=dinheiro(f["valor"]), fazer="Y") for f in um_por_assunto]
    arquivo = base / f"textos-{i}.json"
    arquivo.write_text(json.dumps([*textos[:-1], textos[-1] | dict(aconteceu=dinheiro(98765.43))]), encoding="utf-8")
    assert "não está nos fatos" in rodar(dados, "sugestoes.py", "gravar", str(arquivo), "--mes", "2026-01", codigo=1)
    arquivo.write_text(json.dumps(textos), encoding="utf-8")
    rodar(dados, "sugestoes.py", "gravar", str(arquivo), "--mes", "2026-01")
    rodar(dados, "sugestoes.py", "responder", "--chave", textos[0]["chave"], "--resposta", "nao_serve", "--motivo", "obvio")
    linhas = a.ler(dados / a.pasta("sugestoes") / a.arquivo("sugestoes.csv"))
    por_chave = {f["chave"]: f for f in um_por_assunto}
    tela = Arquivos(i, i, moeda)
    assert [l["valor_rotulo"] for l in linhas] == [sugestoes.rotulo(por_chave[l["chave"]], tela) for l in linhas] and len(linhas) == len(textos)
    assert next(l for l in linhas if l["chave"] == textos[0]["chave"])["observacao"].startswith("[obvio]")


def fluxo(base: Path, i: str, moeda: str) -> dict:
    """Configura, importa extrato e fatura, confirma, regista dívida, calcula fatos, grava e responde uma sugestão."""
    dados = base / i
    rodar(dados, "iniciar.py", "--idioma", i, "--arquivos", i, "--moeda", moeda, "--pais", "BR")  # mesmo país: as regras são as mesmas
    a, codigo = Arquivos(i), IDIOMAS[i]
    baixados = base / f"baixados-{i}"
    baixados.mkdir()
    (baixados / "x.ofx").write_text(OFX.format(moeda=moeda), encoding="utf-8")
    (baixados / "f.csv").write_text(FATURA, encoding="utf-8")
    rodar(dados, "inventario.py", str(baixados), "--de", "2026-01", "--ate", "2026-01", "--aplicar")
    rodar(dados, "adicionar.py", str(baixados / "f.csv"), "--instituicao", "Banco X", "--tipo", "fatura", "--mes", "2026-01", "--aplicar")
    cad = dados / a.pasta("cadastros")
    # como o Claude faria: uma regra e uma dívida escritas à mão, no idioma do arquivo
    with (cad / a.arquivo("regras.csv")).open("a", encoding="utf-8", newline="") as f:
        csv.writer(f, lineterminator="\n").writerow(["EMPRESA EXEMPLO", "", a.fora("receita"), a.fora("Salário e Trabalho"), a.fora("Salário"), 50, "2026-01-01", ""])
    with (cad / a.arquivo("dividas.csv")).open("a", encoding="utf-8", newline="") as f:
        csv.writer(f, lineterminator="\n").writerow(["d1", "Banco Z", "Z", a.fora("Dívidas"), a.fora("Consignado"), 1000, 900, "2026-01-01", 2, "100.00", 10, 1, 5, "2026-01", "2026-10", a.fora("ativo")])
    rodar(dados, "importar.py")
    lan = dados / a.pasta("lancamentos")
    loja = next(l for l in a.ler(lan / f"2026-01_bancox_{a.sufixo('fatura')}.csv") if l["descricao"] == "Loja Sem Regra")
    assert loja["status"] == "para_classificar", codigo
    outros, outras = a.fora("Outros"), a.fora("Outras despesas")
    codigo_grupo = next(x.split(" | ")[0] for x in rodar(dados, "pendentes.py").splitlines() if "Loja Sem Regra" in x)
    (base / f"lote-{i}.txt").write_text(f"{codigo_grupo} | 1 | -20.00 | despesa | {outros} | {outras} | ok", encoding="utf-8")
    assert outras in rodar(dados, "confirmar.py", "--lote", str(base / f"lote-{i}.txt"))
    assert "prioridade 5" in rodar(dados, "regra.py", "--contem", "Loja Sem Regra", "--tipo", "despesa", "--categoria", outros, "--subcategoria", outras, "--aplicar")
    rodar(dados, "importar.py")  # a confirmação sobrevive à reimportação
    fatos = json.loads(rodar(dados, "sugestoes.py", "fatos", "--mes", "2026-01"))
    assert fatos["para_classificar"] == 0 and fatos["fatos"]
    rodar(dados, "auditar_regras.py")
    escrever_e_responder(base, dados, a, i, moeda, fatos)
    # os limites das sugestões mudam com a moeda: para comparar os idiomas, os fatos saem todos em reais
    rodar(dados, "idioma.py", "mudar", "--moeda", "BRL")
    em_reais = json.loads(rodar(dados, "sugestoes.py", "fatos", "--mes", "2026-01"))
    tabelas = {}
    for p in sorted(dados.rglob("*.csv")):
        if p.name not in ("perfil.csv", a.arquivo("sugestoes.csv")) and a.pasta("brutos") not in p.parts:
            radical = p.stem.split("_")
            nome = f"{radical[0]}_{a.origem(radical[-1])}_{len(radical)}" if radical[0][:4].isdigit() else a._arquivos_dentro.get(p.stem, p.stem)
            tabelas[nome + ("_folha" if "ajust" in p.stem or "adjust" in p.stem else "")] = a.ler(p)
    return dict(fatos=em_reais["fatos"], tabelas=tabelas, pasta=dados)


@pytest.fixture(scope="module")
def fluxos(tmp_path_factory):
    base = tmp_path_factory.mktemp("base")
    moedas = {PADRAO: "BRL", "en": "USD"}
    with ThreadPoolExecutor(len(IDIOMAS)) as ex:  # cada um roda em processos e pasta próprios
        return dict(zip(IDIOMAS, ex.map(lambda i: fluxo(base, i, moedas.get(i, "EUR")), IDIOMAS)))


@pytest.mark.parametrize("i", OUTROS)
def test_fluxo_da_os_mesmos_numeros_em_qualquer_idioma(i, fluxos):
    r, em_portugues = fluxos[i], fluxos[PADRAO]
    assert r["tabelas"].keys() == em_portugues["tabelas"].keys()
    # texto livre do cadastro, caminho do arquivo e textos do ajuste de folha ficam no idioma; os ids do ajuste saem desse texto
    livres = {"descricao", "descricao_grupo", "efeito", "tratamento_ir", "tributacao", "garantia", "liquidez_tipica", "indexador", "observacao",
              "arquivo_origem", "pode_compor_reserva"}
    for nome, linhas in em_portugues["tabelas"].items():
        fora = livres | ({"id", "descricao_original", "instituicao"} if nome.endswith("_folha") else set())
        limpar = lambda ls: [{c: v for c, v in l.items() if c not in fora} for l in ls]  # noqa: E731
        assert limpar(r["tabelas"][nome]) == limpar(linhas), (i, nome)
    assert [(f["chave"], f["valor"], f["numeros"]) for f in r["fatos"]] == [(f["chave"], f["valor"], f["numeros"]) for f in em_portugues["fatos"]]


@pytest.mark.parametrize("i", ["en", "es", "fr"])
def test_nada_em_portugues_nos_nomes_e_colunas(i, fluxos):
    r, d = fluxos[i], idioma.dicionario(i)
    iguais = {k for s in ("pastas", "arquivos", "colunas", "nomes") for k, v in d[s].items() if k == v}
    portugues = {k for s in ("pastas", "arquivos", "colunas") for k in d[s]} - iguais - {v for s in ("pastas", "arquivos", "colunas") for v in d[s].values()}
    for p in r["pasta"].rglob("*"):
        rel = p.relative_to(r["pasta"])
        assert not portugues & {x for parte in rel.parts for x in (parte, Path(parte).stem, Path(parte).stem.split("_")[-1])}, rel
        if p.suffix == ".csv" and p.name != "perfil.csv" and d["pastas"]["brutos"] not in p.parts:
            with p.open(newline="", encoding="utf-8") as f:
                leitor = csv.DictReader(f)
                assert not portugues & set(leitor.fieldnames), p.name
                for l in leitor:
                    for c in TRADUZIDAS & {k for k, v in d["colunas"].items() if v in l}:
                        v = l[d["colunas"][c]]
                        assert v not in d["nomes"] or v in d["nomes"].values(), (p.name, c, v)


# --- trava -----------------------------------------------------------------------------------------------------------

@pytest.mark.parametrize("i", OUTROS)
def test_trava_vale_nas_pastas_de_todos_os_idiomas(i):
    p = idioma.dicionario(i)["pastas"]
    D = guarda.DADOS.as_posix()
    bash = lambda c, cwd="": (guarda.decidir(dict(tool_name="Bash", tool_input=dict(command=c), cwd=cwd)) or [None])[0]  # noqa: E731
    arq = lambda f, c: (guarda.decidir(dict(tool_name=f, tool_input=dict(file_path=c), cwd="")) or [None])[0]  # noqa: E731
    assert bash(f"rm -rf {D}/{p['lancamentos']}") == bash(f"rm {D}/{p['cadastros']}/x.csv") == bash(f"mv {p['dados']}/{p['brutos']}/a.ofx /tmp/") == "ask"
    assert bash(f"echo x > {D}/{p['lancamentos']}/a.csv") == bash(f"cd {D} && sed -i s/a/b/ {p['lancamentos']}/a.csv") == "ask"
    assert bash(f"cat {D}/{p['brutos']}/a.csv") == bash(f"grep -rn uber {D}/{p['brutos']}") == "deny"
    assert arq("Edit", f"{D}/{p['lancamentos']}/a.csv") == arq("Write", f"{D}/{p['brutos']}/a.csv") == arq("Read", f"{D}/{p['brutos']}/a.csv") == "deny"
    assert bash(f"cat {D}/{p['lancamentos']}/a.csv") is bash(f"echo x >> {D}/{p['cadastros']}/r.csv") is arq("Edit", f"{D}/{p['cadastros']}/r.csv") is None


def test_hooks_do_plugin_cobrem_todas_as_pastas():
    d = json.loads((RAIZ / "hooks" / "hooks.json").read_text(encoding="utf-8"))
    por = {g["matcher"]: {h["if"] for h in g["hooks"]} for g in d["hooks"]["PreToolUse"]}
    for n in idioma.variantes("brutos") | idioma.variantes("lancamentos"):
        assert {f"Bash(*{n}*)"} <= por["Bash"] and {f"PowerShell(*{n}*)"} <= por["PowerShell"], n
        assert {f"Write(//**/{n}/**)"} <= por["Write"] and {f"Edit(//**/{n}/**)"} <= por["Edit"], n
    for n in idioma.variantes("brutos"):
        assert f"Read(//**/{n}/**)" in por["Read"]
    for n in ("adicionar.py", "taxonomia.py"):  # os dois comandos que pedem autorização sem citar a pasta de dados
        assert f"Bash(*{n}*)" in por["Bash"] and f"PowerShell(*{n}*)" in por["PowerShell"], n
    # apagar cadastro ou resposta pede autorização mesmo com a pasta de dados fora de um caminho com "EconoWise"
    for n in {*idioma.variantes("cadastros"), *idioma.variantes("sugestoes"), "perfil.csv"}:
        assert f"Bash(*{n}*)" in por["Bash"] and f"PowerShell(*{n}*)" in por["PowerShell"], n


def test_pasta_protegida_nao_tem_nome_de_pasta_livre():
    assert not (guarda.BRUTOS | guarda.LANCAMENTOS) & guarda.LIVRES and not guarda.BRUTOS & guarda.LANCAMENTOS
