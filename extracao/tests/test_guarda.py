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
    f"git status --short | grep '{NOME}/'",
    f"git ls-files | grep -E '{NOME}/|docs/'",
    f"grep -rn '{NOME}/brutos' docs",
    'grep -rn "importar.main\\|importar" extracao docs | head -5',
    "grep -rnoE '[A-Z]{3,}( [A-Z]{2,})*' docs/*.md",
    "grep -rn uber . --include='*.py'",
    f"grep -rn uber --exclude-dir={{node_modules,{NOME}}} .",
    "find . -name '*.py' | xargs grep uber",
    f"ls {D}/brutos | grep 2026",
    f"cd {D}/brutos && ls | grep nubank | head -n 5",
    f"find {D}/brutos -type f | xargs ls -la",
    f"find {D}/brutos -type f -exec md5sum {{}} \\;",
    f'for f in {D}/brutos/*.csv; do uv run python mascara.py "$f" | grep -iE "saldo|total"; done',
    f'X=$(uv run python mascara.py "{D}/brutos/a.csv"); grep saldo <<< "$X"',
    f"python - <<'EOF'\ntexto = open('CLAUDE.md').read()\nprint('Os originais ficam em {NOME}/brutos/' in texto)\nEOF",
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
    f'grep -iE "saldo|total" {D}/brutos/a.csv',
    f"awk -F';' '{{print $2}}' {D}/brutos/a.csv",
    f"iconv -f latin1 {D}/brutos/a.csv",
    f'for f in {D}/brutos/*.csv; do echo "$f"; head -3 "$f"; done',
    f'cd {D}/brutos && for f in *.csv; do head -3 "$f"; done',
    f'F="{D}/brutos/a.csv" && head -5 "${{F}}"',
    f"find {D}/brutos -name '*.csv' -print0 | xargs -0 -n 1 head -3",
    f"find {D}/brutos -name '*.csv' -exec head -3 {{}} \\;",
    f'find {D}/brutos -name "*.csv" | while read -r f; do head -3 "$f"; done',
    f'X=$(cat {D}/brutos/a.csv); echo "$X"',
    f'while read -r l; do echo "$l"; done < {D}/brutos/a.csv',
    f"python -c \"print(open('{D}/brutos/a.csv').read())\"",
    f"uv run python - <<'EOF'\nfor l in open('{D}/brutos/a.csv'):\n    print(l)\nEOF",
])
def test_original_so_com_cpf_escondido(c):
    assert rodar(c) == "deny"


@pytest.mark.parametrize("c", [
    f"Get-ChildItem {D}/brutos -Recurse | Get-Content",
    f"Get-ChildItem {D}/brutos -Recurse | Select-String saldo",
    f"Get-ChildItem {D}/brutos | ForEach-Object {{ Get-Content $_.FullName -TotalCount 3 }}",
    f"foreach ($f in Get-ChildItem {D}/brutos) {{ Get-Content $f.FullName }}",
    f"$f = '{D}/brutos/a.csv'; Get-Content $f",
    f"Select-String -Path {D}/brutos/a.csv -Pattern saldo",
    f"[System.IO.File]::ReadAllText('{D}/brutos/a.csv')",
])
def test_original_no_powershell(c):
    assert rodar(c, "C:/outra", "PowerShell") == "deny"


@pytest.mark.parametrize("c", [
    f"uv run python mascara.py '{D}/brutos/a.csv' | Select-String saldo",
    f"Get-ChildItem {D}/brutos -Recurse -Name | Select-String nubank",
    f"Get-Content {D}/lancamentos/a.csv | Select-String saldo",
])
def test_powershell_normal_passa(c):
    assert rodar(c, ACIMA, "PowerShell") is None


@pytest.mark.parametrize("c", ["grep -rn uber .", "grep -rn uber", "find . -name '*.csv' | xargs head -2", "grep -rn uber . --include='*.csv'"])
def test_busca_a_partir_de_cima_chega_no_original(c):
    assert rodar(c, ACIMA) == "deny"
    assert rodar(c, "/outra/pasta") is None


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


@pytest.mark.parametrize("ignorada", [True, False])
def test_ferramenta_grep(ignorada, monkeypatch):
    monkeypatch.setattr(guarda, "_ignorada", lambda: ignorada)  # no app, dados/ está no .gitignore

    def buscar(pasta, **mais):
        r = guarda.decidir(dict(tool_name="Grep", tool_input=dict(pattern="uber", output_mode="content", path=pasta, **mais), cwd=ACIMA))
        return r and r[0]

    assert buscar(D) == buscar(f"{D}/brutos") == buscar(D, glob="*.csv") == "deny"
    assert buscar(None) == buscar(ACIMA) == (None if ignorada else "deny")
    assert buscar(f"{D}/lancamentos") is None and buscar(None, glob="*.py") is None and buscar(D, glob="lancamentos/*.csv") is None
    assert guarda.decidir(dict(tool_name="Grep", tool_input=dict(pattern="uber", path=D), cwd=ACIMA)) is None  # só os nomes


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
