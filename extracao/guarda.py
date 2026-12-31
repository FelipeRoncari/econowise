"""Trava das ações que só a pessoa pode autorizar. O Claude Code chama antes de cada ferramenta (hook PreToolUse).

Lê o evento em JSON na entrada e responde com "ask" (pergunta à pessoa, na tela), "deny" (recusa e explica ao Claude) ou nada.

- ask:  copiar arquivo que só passou por prévia; apagar, mover ou trocar arquivo da pasta de dados; juntar duas subcategorias.
- deny: editar direto os originais ou os lançamentos; ler um original sem esconder os CPFs, também numa busca que passe por
        ele; gravar na pasta do plugin instalado; mostrar ou escrever a senha do PDF.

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
       + '", uv run python mascara.py "<arquivo>" [--contem TEXTO]. Para procurar em tudo, use a pasta de lançamentos: '
       'lá os CPFs já estão escondidos.')

APAGA = r"(rm|rmdir|rd|ri|del|erase|unlink|shred|mv|move|remove-item|move-item|rename-item|clear-content)(?=\s|$)"
MOVE = {"mv", "move", "move-item"}
TROCA = r"(cp|copy|copy-item|tee|truncate|set-content|out-file|sed\s+(?:-\S+\s+)*-i\S*)(?=\s)"
COPIA = {"cp", "copy", "copy-item"}
LE = (r"(cat|head|tail|less|more|grep|rg|sed|awk|strings|diff|type|gc|sls|get-content|select-string|import-csv|cut|sort|uniq|nl"
      r"|tac|od|xxd|base64|iconv|column|pdftotext|perl)(?=[\s\"')}]|$)")
BUSCA = {"grep", "rg", "sed", "awk", "perl", "select-string", "sls"}  # o primeiro argumento é o texto procurado, não um arquivo
LE_LISTA = {"get-content", "gc", "import-csv", "select-string", "sls"}  # no PowerShell, abrem os arquivos que chegam pelo |
# python -c "...", python - <<EOF, [IO.File]::ReadAllText(...)
CODIGO = (r"(?<![.\w-])(?:python[\d.]*|py|node|ruby)(?:\.exe)?(?:\s+-\S+|\s+utf8)*?\s+(?:-[ce](?=[\s\"']|$)|-(?=\s|$)|<<)"
          r"|\]::(?:read|open)")
# F=a.csv, for f in *.csv, $f = 'a.csv', foreach ($f in ...)
RECEBE = r"(?:^|(?<=[\s(]))\$?(\w+)(?:\s*=\s*|\s+in\s+)(?=(\S.{0,300}))"
VAI = r"(?:cd|chdir|pushd|set-location|sl)\b"
# o que pode vir antes do comando: sudo, xargs, X=1, powershell -c ", (, then...
ANTES = (r"^\s*(?:(?:sudo|command|xargs|then|do|else|time|foreach-object|powershell(?:\.exe)?|pwsh|bash|sh|cmd)\b(?:\s+[-/]\S+)*\s*"
         r"|\w+=\S*\s+|[({&/%'\"]\s*)*")
COMECO = r"(?:^\s*(?:if|elif|while|until|env)\s+|" + ANTES + r"|[$<]\(\s*|(?<!\$)\{\s*|`\s*)"  # também dentro de $(...) e { ... }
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


def _palavras(parte: str, pular: int = 0) -> list[str]:
    """Argumentos sem aspas, com a lista a,b do PowerShell separada e sem as opções (-rf). pular=1 tira o primeiro."""
    juntas = [p for p in re.findall(r"""(?:"[^"]*"|'[^']*'|[^\s"'])+""", parte) if not p.startswith("-")][pular:]
    soltas = [x.strip("(){}<") for p in juntas for x in re.sub(r"[\"']", "", p).split(",")]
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


def _abrir(palavras: list[str], nomes: dict[str, list[str]]) -> list[str]:
    """Troca $f por tudo o que f recebeu antes no mesmo comando."""
    out = []
    for p in palavras:
        m = re.search(r"\$\{?(\w+)\b\}?(?:\.(?:fullname|pspath|name)\b)?", p)
        valores = nomes.get(m[1]) if m else None
        out += [p[:m.start()] + v + p[m.end():] for v in valores] if valores else [p]
    return out[:50]


def _ignorada() -> bool:
    """No app, dados/ está no .gitignore: o rg e a ferramenta Grep não entram nela a partir de cima."""
    f = DADOS.parent / ".gitignore"
    return f.is_file() and DADOS.name in {x.strip().strip("/") for x in f.read_text(encoding="utf-8", errors="replace").splitlines()}


def _de_cima(texto: str) -> bool:
    """A busca desce as pastas e chega nos originais? Com filtro de nome (--include='*.py'), só se ele pegar arquivo de banco."""
    if re.search(rf"--exclude-dir[=\s]+\S*\b(?:{'|'.join(map(re.escape, [DADOS.name.lower(), *variantes('dados'), *BRUTOS]))})\b", texto):
        return False
    filtro = re.findall(r"\s--?(?:include|i?name|glob|g|filter)[=\s]+(\S+)", texto)
    desce = re.search(r"\bfind\b|\s-[a-z]*r[a-z]*(?=\s|$)|--recursive", texto) or (re.search(r"\brg\b", texto) and not _ignorada())
    return bool(desce) and (not filtro or re.search(r"csv|ofx|pdf|txt", " ".join(filtro)) is not None)


def _original(palavras: list[str], onde: str, de_cima: bool = False) -> bool:
    lidos = [r for p in palavras if p != "/" and (r := _nos_dados(p, onde)) is not None]  # / sozinha vem de \; ou de \"
    return any((de_cima and r == [".."]) or fnmatchcase(b, (r or ["*"])[0]) for r in lidos for b in BRUTOS)


def _le(partes: list[str], i: int, onde: str, nomes: dict[str, list[str]]) -> bool:
    """A parte i mostra o conteúdo de um original? nomes["_"] é o que chega pelo |: ls | xargs cat."""
    parte, texto = partes[i], partes[i]
    if "mascara.py" in parte:
        return False
    lidos = _palavras(" ".join(re.findall(r"(?<!<)<\s*(\"[^\"]*\"|'[^']*'|[^\s'\"&(<]+)", parte)))  # done < a.csv
    if re.search(rf"\bfind\b.*?\s-(?:exec|execdir|ok)\b.*?\s['\"]?{LE}", parte):
        lidos += _palavras(parte)
    elif m := re.search(rf"\bxargs\b.*?\s{LE}", parte):
        lidos += nomes.get("_", []) + _palavras(parte[m.end():])
        texto = "|".join(partes[:i + 1])
    elif m := re.search(COMECO + LE, parte):
        nomeado = re.search(r"\s-(?:path|literalpath|pattern)\b", parte)
        resto = re.sub(r"\s-pattern\s+(\"[^\"]*\"|'[^']*'|\S+)", " ", parte[m.end():])
        args = _palavras(resto)
        cortada = parte.count('"') % 2 or parte.count("'") % 2  # parou no meio das aspas; a outra leitura vê inteira
        if m[1] in BUSCA and not nomeado and (i or len(args) > 1):
            args = _palavras(resto, 1)
        elif m[1] in ("grep", "rg") and not cortada and _de_cima(parte):
            args.append(".")  # grep -r texto: sem pasta, procura na atual
        # depois de um |, a entrada é o texto que chega: só conta o que tem cara de caminho
        lidos += [p for p in args if not p.isdigit() and (not i or re.search(r"[/.*$]", p))]
        if i and m[1] in LE_LISTA and not (m[1] in BUSCA and re.search(r"\s-name\b", partes[i - 1])):
            lidos += nomes.get("_", [])
            texto = "|".join(partes[:i + 1])
    return _original(_abrir(lidos, nomes), onde, _de_cima(texto))


def _codigo_le(frases: list[str], onde: str) -> bool:
    """Código solto no comando que abre um original."""
    if not (m := re.search(CODIGO, frases[0])):
        return False
    codigo = "\n".join(frases)
    if "mascara" in codigo or not re.search(r"open|read", codigo):
        return False
    textos = re.findall(r"\"([^\"\n]+)\"", codigo) + re.findall(r"'([^'\n]+)'", codigo)
    return any((r := _nos_dados(p, onde)) and r[0] in BRUTOS for p in textos)


def comando(texto: str, cwd: str = "") -> tuple[str, str] | None:
    if re.search(r"ECONOWISE_PDF_SENHA['\"]?\s*=\s*['\"]?[^\s'\"=]", texto) or re.search(
            r"(?i)\b(echo|printf|print|printenv|write-output|write-host)\b[^;&|\n]*ECONOWISE_PDF_SENHA", texto):
        return "deny", SENHA
    texto = _normal(re.sub(r"[\\`]\r?\n", " ", texto))  # comando em várias linhas: \ no Bash, ` no PowerShell
    # lido de dois jeitos: separando também entre aspas (bash -c "a; b") e sem separar nelas (grep "a|b" arquivo)
    inteiras = re.sub(r"\"[^\"\n]*\"|'[^'\n]*'", lambda m: re.sub(r"[;|&]", " ", m[0]), texto)
    achados = [r for t in dict.fromkeys((texto, inteiras)) if (r := _conferir(t, _normal(cwd)))]
    return next((r for r in achados if r[0] == "deny"), achados[0] if achados else None)


def _conferir(texto: str, onde: str) -> tuple[str, str] | None:
    voltar, citou, nomes = [], False, {}
    frases = re.split(r"&&|\|\||[;\n]", texto)
    for k, frase in enumerate(frases):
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
        if _codigo_le(frases[k:], onde):
            return "deny", LER
        for m in re.finditer(RECEBE, frase):
            nomes[m[1]] = [] if ".py" in m[2] else _abrir(_palavras(m[2]), nomes)  # o que um script imprime não é caminho
        for i, parte in enumerate(partes):
            if i:
                lista = [p for x in partes[:i] for p in _palavras(x)]
                nomes["_"] = [] if ".py" in "|".join(partes[:i]) else _abrir(lista if len(lista) > 1 else [*lista, "."], nomes)
                if m := re.search(r"\bread\b(?:\s+-\S+)*\s+(\w+)", parte):  # ls | while read f
                    nomes[m[1]] = nomes["_"]
            gravados = [r for d in _destinos(parte) if (r := _nos_dados(d, onde))]
            if _apaga(partes, i, onde, citou) or any(r[0] not in LIVRES for r in gravados):
                return "ask", PERGUNTAS["apagar_dados"]
            if _le(partes, i, onde, nomes):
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


def busca(entrada: dict, cwd: str) -> tuple[str, str] | None:
    """Ferramenta Grep: mostrando as linhas, também não pode partir da pasta de dados ou de uma pasta acima dela."""
    onde = os.path.join(cwd, os.path.expanduser(entrada.get("path") or ""))
    if not onde:
        return None
    if entrada.get("output_mode") == "content" and _dentro(str(DADOS), Path(onde)):
        so = f"{entrada.get('glob') or ''} {entrada.get('type') or ''}".strip().lower()
        livre = so and (not re.search(r"csv|ofx|pdf|txt", so) or any(n in so for n in (LIVRES | LANCAMENTOS) - {".."}))
        if not livre and (_dentro(onde, DADOS) or not _ignorada()):
            return "deny", LER
    return arquivo(onde, cwd, True)


def decidir(evento: dict) -> tuple[str, str] | None:
    entrada, cwd = evento.get("tool_input") or {}, evento.get("cwd") or ""
    if evento.get("tool_name") in ("Bash", "PowerShell"):
        return comando(entrada.get("command") or "", cwd)
    if evento.get("tool_name") == "Grep":
        return busca(entrada, cwd)
    caminho = entrada.get("file_path") or entrada.get("notebook_path") or entrada.get("path")
    return arquivo(caminho, cwd, evento.get("tool_name") == "Read") if caminho else None


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    r = decidir(json.loads(sys.stdin.buffer.read().decode("utf-8")))
    if r:
        print(json.dumps(dict(hookSpecificOutput=dict(
            hookEventName="PreToolUse", permissionDecision=r[0], permissionDecisionReason=f"EconoWise: {r[1]}")), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
