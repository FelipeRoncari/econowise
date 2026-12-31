"""Trava das ações que só a pessoa pode autorizar. O Claude Code chama antes de cada ferramenta (hook PreToolUse).

Lê o evento em JSON na entrada e responde com "ask" (pergunta à pessoa, na tela), "deny" (recusa e explica ao Claude) ou nada.

- ask:  copiar arquivo que só passou por prévia; apagar, mover ou trocar arquivo da pasta de dados; juntar duas subcategorias.
- deny: editar direto os originais ou os lançamentos; ler um original sem esconder os CPFs; gravar na pasta do plugin
        instalado; mostrar ou escrever a senha do PDF.

Confere o texto do comando, então não pega tudo (um script em Python que apague arquivos passa). É uma segunda barreira:
a primeira são os scripts, que nunca sobrescrevem um original.

As pastas protegidas valem em todos os idiomas ao mesmo tempo (bank-files, archivos-banco...): perfil.csv errado ou apagado não
desliga a proteção.

Este arquivo é o mesmo no app e no plugin: mudou num, copiar para o outro.
"""

from __future__ import annotations

import json
import os
import posixpath
import re
import sys
from fnmatch import fnmatchcase
from pathlib import Path

from idioma import variantes
from normalizar import DADOS, RAIZ

# no plugin, o mesmo texto está em gates.json (test_gates.py confere)
PERGUNTAS = {
    "conferir_previa": "O total da prévia é igual ao que aparece no app do seu banco?",
    "apagar_dados": "Isto pode apagar ou trocar arquivos da sua pasta de dados. Autoriza?",
    "juntar_item": "Isto junta duas subcategorias, e depois não dá para saber o que era de cada uma. Autoriza?",
}
ORIGINAL = "Arquivo original do banco: nunca é alterado. Para incluir outro, use o script de importação."
GERADO = "Este CSV é gerado pela importação. Para corrigir uma classificação, use confirmar.py ou uma regra e rode importar.py."
PLUGIN = "A pasta do plugin é trocada a cada atualização. Dados e ajustes da pessoa ficam na pasta de dados."
SENHA = "A senha do PDF não pode aparecer na conversa. A própria pessoa define ECONOWISE_PDF_SENHA, fora daqui."
LER = ('O original do banco pode ter CPF. Leia com os CPFs escondidos: na pasta "' + (RAIZ / "extracao").as_posix()
       + '", uv run python mascara.py "<arquivo>" [--contem TEXTO]')

APAGA = r"(rm|rmdir|rd|ri|del|erase|unlink|shred|mv|move|remove-item|move-item|rename-item|clear-content)(?=\s|$)"
MOVE = {"mv", "move", "move-item"}
TROCA = r"(cp|copy|copy-item|tee|truncate|set-content|out-file|sed\s+(?:-\S+\s+)*-i\S*)(?=\s)"
COPIA = {"cp", "copy", "copy-item"}
LE = r"(cat|head|tail|less|more|grep|rg|sed|awk|strings|diff|type|gc|sls|get-content|select-string)(?=\s)"
VAI = r"(?:cd|chdir|pushd|set-location|sl)\b"
# o que pode vir antes do comando: sudo, xargs, X=1, powershell -c ", (, then...
ANTES = (r"^\s*(?:(?:sudo|command|xargs|then|do|else|time|foreach-object|powershell(?:\.exe)?|pwsh|bash|sh|cmd)\b(?:\s+[-/]\S+)*\s*"
         r"|\w+=\S*\s+|[({&/%'\"]\s*)*")
BRUTOS, LANCAMENTOS = variantes("brutos"), variantes("lancamentos")
# editados à mão ou refeitos sempre
LIVRES = {"..", *(n for p in ("cadastros", "mercado", "sugestoes") for n in variantes(p))}
_PASTAS = "|".join(re.escape(n) for n in sorted(BRUTOS | LANCAMENTOS | variantes("cadastros")))
_DADOS = "|".join(sorted(variantes("dados")))


def _normal(t: str) -> str:
    """Caminhos comparáveis: minúsculas, barras normais e /c/ no lugar de C:/."""
    def unidade(x: str) -> str:
        return re.sub(r"\b([a-z]):(?=/)", r"/\1", x)

    casa = unidade(Path.home().as_posix().lower())
    t = unidade(re.sub(r"\\+", "/", t).lower())
    return re.sub(r"(\$\{?home\b\}?|\$env:userprofile\b|(?<![\w/$])~)(?=[/\s'\"]|$)", lambda _: casa, t)


def _palavras(parte: str) -> list[str]:
    """Argumentos sem aspas, com a lista a,b do PowerShell separada e sem as opções (-rf)."""
    juntas = re.findall(r"""(?:"[^"]*"|'[^']*'|[^\s"'])+""", parte)
    soltas = [x.strip("(){}") for p in juntas for x in re.sub(r"[\"']", "", p).split(",")]
    return [x for x in soltas if x and not x.startswith("-")]


def _nos_dados(palavra: str, onde: str) -> list[str] | None:
    """Onde o caminho cai em relação à pasta de dados.

    None: fora dela. [".."]: uma pasta acima. []: ela mesma. ["brutos", "a.csv"]: o que vem depois dela.
    """
    dados = _normal(DADOS.as_posix())
    c = re.sub(r"\$\{?(?:env:)?econowise_dados\b\}?", lambda _: dados, palavra)
    c = c if c.startswith(("/", "$")) else posixpath.join(onde, c)
    if "$" in c or not c.startswith("/"):  # variável ou pasta atual desconhecida: só dá para olhar o nome
        m = re.search(rf"(?:^|/)(?:{_DADOS})/((?:{_PASTAS})\b.*)", c)
        return m[1].split("/") if m else None
    partes, alvo = ([x for x in posixpath.normpath(p).split("/") if x] for p in (c, dados))
    if not all(fnmatchcase(a, p) for a, p in zip(alvo, partes)):  # o * do comando vale
        return None
    return partes[len(alvo):] if len(partes) >= len(alvo) else [".."]


def _apaga(partes: list[str], i: int, onde: str, citou: bool) -> bool:
    m = re.search(ANTES + APAGA, partes[i])
    if not m:
        return False
    args = _palavras(partes[i][m.end():])
    if m[1] in MOVE and len(args) > 1 and _nos_dados(args[-1], onde) == [".."]:
        args.pop()  # trazer um arquivo para a pasta acima não mexe nos dados
    if any(_nos_dados(a, onde) is not None or ("$" in a and citou) for a in args):
        return True
    return any(_nos_dados(p, onde) is not None for anterior in partes[:i] for p in _palavras(anterior))  # ls dados | xargs rm


def _destinos(parte: str) -> list[str]:
    """Arquivos que o comando grava. Copiar de dentro para fora é livre: na cópia só importa o destino."""
    out = _palavras(" ".join(re.findall(r">{1,2}\s*(\"[^\"]*\"|'[^']*'|[^\s'\"&]+)", parte)))
    if m := re.search(ANTES + TROCA, parte):
        args = _palavras(parte[m.end():])
        out += args[-1:] if m[1] in COPIA else args
        out += _palavras(" ".join(re.findall(r"-destination\s+(\"[^\"]*\"|'[^']*'|\S+)", parte)))
    return out


def comando(texto: str, cwd: str = "") -> tuple[str, str] | None:
    if re.search(r"ECONOWISE_PDF_SENHA['\"]?\s*=\s*['\"]?[^\s'\"=]", texto) or re.search(
            r"(?i)\b(echo|printf|print|printenv|write-output|write-host)\b[^;&|\n]*ECONOWISE_PDF_SENHA", texto):
        return "deny", SENHA
    texto = re.sub(r"[\\`]\r?\n", " ", texto)  # comando em várias linhas: \ no Bash, ` no PowerShell
    onde, voltar, citou = _normal(cwd), [], False
    for frase in re.split(r"&&|\|\||[;\n]", _normal(texto)):
        if frase.lstrip().startswith("("):  # (cd x && ...) só vale dentro dos parênteses
            voltar.append(onde)
        if m := re.search(ANTES + VAI, frase):
            if destino := _palavras(frase[m.end():]):
                novo = destino[0]
                onde = novo if novo.startswith(("/", "$")) else posixpath.join(onde, novo)
        partes = frase.split("|")
        citou = citou or any(_nos_dados(p, onde) not in (None, [".."]) for parte in partes for p in _palavras(parte))
        if re.search(r"adicionar\.py\b.*--aplicar\b", frase):
            return "ask", PERGUNTAS["conferir_previa"]
        if re.search(r"taxonomia\.py\b(?=.*--juntar-em\b)(?=.*--aplicar\b)", frase):
            return "ask", PERGUNTAS["juntar_item"]
        limpa = re.search(r"\bgit\s+(?:-c\s+(\S+)\s+)?clean\b(?!.*\s(?:-\w*n|--dry-run))(?=.*\s-\w*x)", frase)  # -x leva o que está no .gitignore
        varre = re.search(r"\bfind\b.*\s-(?:delete|exec(?:dir)?\s+(?:rm|mv|unlink))\b", frase)
        if limpa and _nos_dados((limpa[1] or ".").strip("'\""), onde) is not None:
            return "ask", PERGUNTAS["apagar_dados"]
        if varre and any(_nos_dados(p, onde) is not None for p in _palavras(frase)):
            return "ask", PERGUNTAS["apagar_dados"]
        for i, parte in enumerate(partes):
            gravados = [r for d in _destinos(parte) if (r := _nos_dados(d, onde))]
            if _apaga(partes, i, onde, citou) or any(r[0] not in LIVRES for r in gravados):
                return "ask", PERGUNTAS["apagar_dados"]
            if m := re.search(ANTES + LE, parte):
                lidos = [r for p in _palavras(parte[m.end():]) if (r := _nos_dados(p, onde)) is not None]
                if any(fnmatchcase(b, (r or ["*"])[0]) for r in lidos for b in BRUTOS):
                    return "deny", LER
        if voltar and frase.rstrip().endswith(")"):
            onde = voltar.pop()
    return None


def _dentro(caminho: str, pasta: Path) -> bool:
    c, p = os.path.normcase(os.path.abspath(caminho)), os.path.normcase(os.path.abspath(pasta))
    return c == p or c.startswith(p + os.sep)


def arquivo(caminho: str, cwd: str, leitura: bool = False) -> tuple[str, str] | None:
    c = os.path.join(cwd, os.path.expanduser(caminho))
    if any(_dentro(c, DADOS / n) for n in BRUTOS):
        return "deny", LER if leitura else ORIGINAL
    if leitura:
        return None
    if any(_dentro(c, DADOS / n) for n in LANCAMENTOS):
        return "deny", GERADO
    if "/.claude/plugins/" in RAIZ.as_posix().lower() and _dentro(c, RAIZ):
        return "deny", PLUGIN
    return None


def decidir(evento: dict) -> tuple[str, str] | None:
    entrada, cwd = evento.get("tool_input") or {}, evento.get("cwd") or ""
    if evento.get("tool_name") in ("Bash", "PowerShell"):
        return comando(entrada.get("command") or "", cwd)
    caminho = entrada.get("file_path") or entrada.get("notebook_path") or entrada.get("path")
    return arquivo(caminho, cwd, evento.get("tool_name") in ("Read", "Grep")) if caminho else None


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    r = decidir(json.loads(sys.stdin.buffer.read().decode("utf-8")))
    if r:
        print(json.dumps(dict(hookSpecificOutput=dict(
            hookEventName="PreToolUse", permissionDecision=r[0], permissionDecisionReason=f"EconoWise: {r[1]}")), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
