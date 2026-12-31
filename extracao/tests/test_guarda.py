"""Só confere textos de comando: nada aqui executa ou toca em arquivo de verdade. O mesmo arquivo serve ao app e ao plugin."""

import io
import json
from pathlib import Path

import pytest

import guarda
from normalizar import DADOS

D = DADOS.as_posix()
ACIMA = DADOS.parent.as_posix()  # no app, é o repositório
GIT_BASH = f"/{D[0].lower()}{D[2:]}" if D[1:2] == ":" else D
NOME = DADOS.name


def rodar(c, cwd="", ferramenta="Bash"):
    r = guarda.decidir(dict(tool_name=ferramenta, tool_input=dict(command=c), cwd=cwd))
    return r and r[0]


@pytest.mark.parametrize("c", [
    f"rm -rf {D}/brutos/Faturas/2026",
    f"rm -rf {GIT_BASH}/brutos",
    f'cd "{D}/lancamentos" && rm *.csv',
    f'cd "{D}/lancamentos" && for f in *.csv; do rm "$f"; done',
    f'for f in {D}/lancamentos/*; do rm "$f"; done',
    f"rm {D}/cadastros/regras.csv",
    f"rm -rf {D}",
    f"rm -rf {ACIMA}",
    "rm -rf /",
    f"mv {D} /tmp/x",
    'rm -r "$ECONOWISE_DADOS/lancamentos"',
    'rm -r "${ECONOWISE_DADOS}"/lancamentos',
    f"find {D}/brutos -name '*.pdf' -delete",
    f"find {D}/brutos -name '*.pdf' -exec rm {{}} \\;",
    f"find {D}/brutos -name '*.pdf' | xargs rm",
    f'cp novo.ofx "{D}/brutos/Faturas/2026/Banco/Extrato Bancário/2026-01_banco_extrato.ofx"',
    f"echo x > {D}/lancamentos/a.csv",
    f"sed -i s/a/b/ {D}/lancamentos/a.csv",
    f"cd {D}/lancamentos && sed -i s/a/b/ a.csv",
])
def test_apagar_ou_trocar_dados_pergunta(c):
    assert rodar(c, "/outra/pasta") == rodar(c) == "ask"


@pytest.mark.parametrize("c", [
    f"rm -rf {NOME}",
    f"rm -rf ./{NOME}/lancamentos",
    f"mv {NOME}/brutos/a.ofx /tmp/",
    "rm -rf *",
    "rm -rf ./*",
    "rm -rf .",
    f"cd {NOME} && rm -rf brutos",
    f"(cd outra && rm x); rm -rf {NOME}",
    "git clean -fdx",
    "git clean -xdf",
])
def test_caminho_relativo_a_pasta_atual(c):
    """No app a pasta de dados fica dentro do repositório: apagar tudo da pasta atual leva os dados junto."""
    assert rodar(c, ACIMA) == "ask"
    assert rodar(c, "/outra/pasta") is None


def test_sem_saber_a_pasta_atual_olha_o_nome():
    assert rodar("mv dados/brutos/a.ofx /tmp/") == "ask"


@pytest.mark.parametrize("c", ["rm -rf ~", "rm -rf ~/EconoWise", "rm -rf $HOME/EconoWise/dados/brutos", "cd ~ && rm -rf EconoWise"])
def test_pasta_padrao_na_casa_da_pessoa(c, monkeypatch):
    monkeypatch.setattr(guarda, "DADOS", Path.home() / "EconoWise" / "dados")
    assert rodar(c, "/outra/pasta") == "ask"


@pytest.mark.parametrize("c", [
    f"Remove-Item -Recurse -Force '{D}/brutos'".replace("/", "\\"),
    f"Get-ChildItem {D}/brutos | Remove-Item",
    f"Get-ChildItem {D}/brutos | ForEach-Object {{ Remove-Item $_ }}",
    f"Move-Item {D}/brutos/a.ofx C:/tmp",
    f"Set-Location {D}/brutos; del a.ofx",
    f"Copy-Item -Destination {D}/brutos -Path C:/x/a.ofx",
    f"Remove-Item C:/tmp/a, {D}/lancamentos/a.csv",
])
def test_powershell(c):
    assert rodar(c, "C:/outra", "PowerShell") == "ask"


@pytest.mark.parametrize("c", [
    "npm test",
    "rm -rf node_modules",
    "rm -rf dashboard/dist && pnpm build",
    "rm *.tmp",
    "mv a.txt b.txt",
    "mv dashboard/a.txt .",
    "git clean -fd",
    "git clean -ndx",
    f"cd {ACIMA} && rm x.tmp",
    f"cd {ACIMA}/extracao && rm -rf .pytest_cache",
    "cd /tmp/teste && rm -rf dados/lancamentos *",
    f"ls {D}/brutos 2>&1",
    f"cd {D}/lancamentos && ls 2>&1 | head -5",
    f"cat {D}/lancamentos/a.csv | grep del",
    f"cp {D}/lancamentos/a.csv /tmp/copia.csv",
    f"cp -r {D} /tmp/copia",
    f"cat {D}/lancamentos/a.csv > /tmp/copia.csv",
    f"echo 'x,y' >> {D}/cadastros/regras.csv",
    'uv run python inventario.py "C:/Users/x/Downloads" --de 2026-01 --ate 2026-02 --aplicar',
    'uv run python adicionar.py a.pdf --instituicao "Itaú" --tipo extrato',
    'uv run python confirmar.py --tipo despesa --categoria "Outros" --subcategoria "Outras despesas" --id x --obs "mover"',
    'uv run python taxonomia.py mudar "Padaria" --juntar-em "Lanches"',
    'uv run python taxonomia.py mudar "Padaria" --novo-nome "Padaria e café" --aplicar',
    'uv run python taxonomia.py tirar "Padaria"',
    'uv run python cadastrar.py tirar dividas "id=emprestimo" --aplicar',
    'uv run python cadastrar.py contas "instituicao=Banco Exemplo" --aplicar',
    'uv run python regra.py --tirar --contem "MERCADO" --soltar --aplicar',
    f'uv run python mascara.py "{D}/brutos/Faturas/a.csv" | head -20',
    '[ -n "$ECONOWISE_PDF_SENHA" ] && echo definida',
])
def test_uso_normal_passa(c):
    assert rodar(c, ACIMA) is None


@pytest.mark.parametrize("c", [
    'uv run python taxonomia.py mudar "Padaria" --juntar-em "Lanches" --aplicar',
    'cd extracao && uv run python taxonomia.py mudar "Padaria" --aplicar --juntar-em "Lanches"',
])
def test_juntar_nao_tem_volta_e_pergunta(c):
    tipo, motivo = guarda.comando(c)
    assert tipo == "ask" and "o que era de cada uma" in motivo


def test_copiar_sem_conferir_pergunta():
    tipo, motivo = guarda.comando('cd extracao && uv run python adicionar.py "a.pdf" --instituicao "Itaú" --tipo fatura --mes 2026-11 --aplicar')
    assert tipo == "ask" and "app do seu banco" in motivo


@pytest.mark.parametrize("c", [
    'uv run python adicionar.py "a.pdf" \\\n  --instituicao "Itaú" --tipo fatura --mes 2026-11 \\\n  --aplicar',
    'uv run python adicionar.py "a.pdf" `\r\n  --mes 2026-11 `\r\n  --aplicar',
    'uv run python taxonomia.py mudar "Padaria" \\\n  --juntar-em "Lanches" \\\n  --aplicar',
    f"rm -rf \\\n  {D}/brutos",
])
def test_comando_em_varias_linhas(c):
    assert rodar(c) == "ask"


@pytest.mark.parametrize("c", ["export ECONOWISE_PDF_SENHA=12345", '$env:ECONOWISE_PDF_SENHA = "12345"', "echo $ECONOWISE_PDF_SENHA"])
def test_senha_nao_passa_pela_conversa(c):
    assert rodar(c) == "deny"


@pytest.mark.parametrize("c", [
    f"cat {D}/brutos/Faturas/a.csv",
    f"cd {D}/brutos && head -5 a.csv",
    f"grep -rn uber {D}/brutos",
    f"grep -rn uber {D}",
    f"Get-Content {D}/brutos/a.ofx | Select-Object -First 5",
])
def test_original_so_com_cpf_escondido(c):
    assert rodar(c) == "deny"


def test_ferramentas_de_arquivo():
    def usar(p, ferramenta="Edit", campo="file_path"):
        r = guarda.decidir(dict(tool_name=ferramenta, tool_input={campo: str(p)}, cwd=str(DADOS)))
        return r and r[0]

    assert usar(DADOS / "brutos" / "a.csv") == "deny"
    assert usar(DADOS / "lancamentos" / "a.csv") == "deny"
    assert usar("lancamentos/a.csv") == "deny"
    assert usar(DADOS / "cadastros" / "regras.csv") is None
    assert usar(DADOS.parent / "outro.txt") is None
    assert usar(DADOS / "brutos" / "a.pdf", "Read") == "deny"
    assert usar(DADOS / "brutos", "Grep", "path") == "deny"
    assert usar(DADOS / "lancamentos" / "a.csv", "Read") is None  # já vem com o CPF escondido


def test_pasta_do_plugin_instalado(monkeypatch, tmp_path):
    instalado = tmp_path / ".claude" / "plugins" / "cache" / "econowise"
    monkeypatch.setattr(guarda, "RAIZ", instalado)
    assert guarda.arquivo(str(instalado / "gates.json"), "")[0] == "deny"
    monkeypatch.setattr(guarda, "RAIZ", tmp_path / "repositorio")  # quem desenvolve o plugin pode editar
    assert guarda.arquivo(str(tmp_path / "repositorio" / "gates.json"), "") is None


def test_resposta_no_formato_do_claude_code(monkeypatch):
    evento = dict(tool_name="Bash", tool_input=dict(command=f"rm -rf {D}/brutos"), cwd="x")
    monkeypatch.setattr("sys.stdin", io.TextIOWrapper(io.BytesIO(json.dumps(evento).encode())))
    monkeypatch.setattr("sys.stdout", io.TextIOWrapper(saida := io.BytesIO(), encoding="utf-8"))
    guarda.main()
    guarda.sys.stdout.flush()
    r = json.loads(saida.getvalue().decode("utf-8"))["hookSpecificOutput"]
    assert r["hookEventName"] == "PreToolUse" and r["permissionDecision"] == "ask" and r["permissionDecisionReason"].startswith("EconoWise: ")
