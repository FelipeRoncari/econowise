"""Perguntas do EconoWise à pessoa: quando aparecem, para onde cada resposta leva e o que fica parado até ela responder.

    uv run python gates.py mostrar [fase]   perguntas da fase, na ordem (sem fase: todas)
    uv run python gates.py desenhar         grava docs/perguntas.md a partir de gates.json
    uv run python gates.py conferir         aponta erros; sai com 1 se houver algum

A fonte é gates.json. docs/perguntas.md é gerado: nunca editar à mão.

- Dentro da fase, as perguntas seguem a ordem do arquivo. Com `quando`, a pergunta só aparece se a condição valer.
- `texto`: o campo de texto da pergunta, para a pessoa escrever em vez de escolher. `pedir` diz o que escrever. Na tela é a resposta livre que
  o Claude Code já põe em toda pergunta com opções; por isso não conta como opção.
- `varias`: a pessoa pode marcar mais de uma opção. `ajuste`: o que mudar na pergunta antes de mostrar.
- `destino`: "seguir" (próxima pergunta da fase ou próxima fase), "fim" ou o id de outra pergunta.
- `trava`: "hook" (o Claude Code pede a autorização da pessoa), "programa" (o script não faz a ação, ou repete o aviso, até a resposta) ou "conversa"
  (só a instrução da skill).
- `recomendada`: só em decisão, e na primeira opção. Pergunta de fato ("o total é igual?") não tem: sugerir a resposta
  faria a pessoa confirmar sem olhar.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ARQUIVO = RAIZ / "gates.json"
MAPA = RAIZ / "docs" / "perguntas.md"
TRAVAS = {"hook": "Autorização na tela", "programa": "Programa", "conversa": "Conversa"}


def carregar() -> dict:
    return json.loads(ARQUIVO.read_text(encoding="utf-8"))


def da_fase(d: dict, fase: str) -> list[dict]:
    return [g for g in d["gates"] if g["fase"] == fase]


def respostas(g: dict) -> list[dict]:
    """Opções e, se houver, o campo de texto: tudo que leva a algum lugar."""
    escrita = [dict(g["texto"], resposta="Campo de texto")] if g.get("texto") else []
    return g.get("opcoes", []) + escrita


# --- conferência ---------------------------------------------------------------------------------------------------

def alcancaveis(d: dict) -> set[str]:
    """Perguntas a que se chega a partir de uma fase inicial."""
    fases = {f["id"]: f for f in d["fases"]}
    gates = {g["id"]: g for g in d["gates"]}
    vistos: set[str] = set()
    fila: list[tuple[str, int]] = [(f["id"], 0) for f in d["fases"] if f.get("inicio")]  # (fase, posição)
    feitos: set[tuple[str, int]] = set()
    while fila:
        fase, i = fila.pop()
        if (fase, i) in feitos or fase not in fases:
            continue
        feitos.add((fase, i))
        ls = da_fase(d, fase)
        if i >= len(ls):
            fila.append((fases[fase]["proxima"], 0))
            continue
        g = ls[i]
        vistos.add(g["id"])
        destinos = {o["destino"] for o in respostas(g)} or {"seguir"}
        if g.get("quando") or "seguir" in destinos:
            fila.append((fase, i + 1))
        for x in destinos & gates.keys():
            fila.append((gates[x]["fase"], da_fase(d, gates[x]["fase"]).index(gates[x])))
    return vistos


def problemas(d: dict, skills: dict[str, str]) -> list[str]:
    """skills: nome -> texto do SKILL.md, para conferir as citações `pergunta:id`."""
    out = []
    ids = [g["id"] for g in d["gates"]]
    fases = {f["id"] for f in d["fases"]}
    out += [f"{i}: id repetido" for i in sorted({i for i in ids if ids.count(i) > 1})]
    out += [f"fase {f['id']}: próxima fase não existe: {f['proxima']}" for f in d["fases"] if f["proxima"] not in fases | {"fim"}]
    for g in d["gates"]:
        i, ops = g["id"], g.get("opcoes", [])
        if g["fase"] not in fases:
            out.append(f"{i}: fase não existe: {g['fase']}")
        if g["trava"] not in TRAVAS:
            out.append(f"{i}: trava inválida: {g['trava']}")
        if not g["pergunta"].endswith("?"):
            out.append(f"{i}: a pergunta não termina com ?")
        if g.get("aberta") and (ops or not g.get("dados")):
            out.append(f"{i}: pergunta aberta tem 'dados' e não tem opções")
        if not g.get("aberta") and not 2 <= len(ops) <= 4:
            out.append(f"{i}: {len(ops)} opções; o Claude Code aceita de 2 a 4")
        if any(o.get("recomendada") for o in ops[1:]):
            out.append(f"{i}: a recomendada tem de ser a primeira opção")
        if g.get("texto") and not (g["texto"].get("pedir") and g["texto"].get("acao")):
            out.append(f"{i}: o campo de texto precisa de 'pedir' e 'acao'")
        out += [f"{i}: destino não existe: {o['destino']}" for o in respostas(g) if o["destino"] not in {"seguir", "fim", *ids}]
    citadas = {(n, x) for n, t in skills.items() for x in re.findall(r"`pergunta:(\w+)`", t)}
    out += [f"skill {n}: cita pergunta que não existe: {x}" for n, x in sorted(citadas) if x not in ids]
    out += [f"{i}: nenhuma skill cita esta pergunta" for i in ids if i not in {x for _, x in citadas}]
    if not out:  # com destino quebrado, a lista de alcançáveis não diz nada
        chega = alcancaveis(d)
        out += [f"{i}: nenhum caminho chega nesta pergunta" for i in ids if i not in chega]
    return out


def ler_skills() -> dict[str, str]:
    return {p.parent.name: p.read_text(encoding="utf-8") for p in sorted((RAIZ / "skills").glob("*/SKILL.md"))}


# --- texto e desenho -----------------------------------------------------------------------------------------------

def texto(d: dict, fase: str = "") -> str:
    out = []
    for f in d["fases"]:
        if fase and f["id"] != fase:
            continue
        out.append(f"## {f['nome']}")
        for g in da_fase(d, f["id"]):
            out.append(f"\n{g['id']} · parado até responder: {g['bloqueia']}")
            if g.get("quando"):
                out.append(f"  quando: {g['quando']}")
            out.append(f"  pergunta: {g['pergunta']}{' (pode marcar mais de uma)' if g.get('varias') else ''}")
            if g.get("ajuste"):
                out.append(f"  antes de mostrar: {g['ajuste']}")
            if g.get("dados"):
                out.append(f"  pedir: {'; '.join(g['dados'])}")
            for o in g.get("opcoes", []):
                out.append(f"  - {o['resposta']}{' (recomendada)' if o.get('recomendada') else ''}: {o['acao']}. Vai para: {o['destino']}")
            if x := g.get("texto"):
                out.append(f"  - campo de texto, a pessoa escreve {x['pedir']}: {x['acao']}. Vai para: {x['destino']}")
        out.append("")
    return "\n".join(out).rstrip()


def _no(t: str) -> str:
    return '"' + t.replace('"', "'") + '"'


def diagrama(d: dict, fase: dict) -> str:
    ls = da_fase(d, fase["id"])
    nomes = {f["id"]: f["nome"] for f in d["fases"]}
    ids = {g["id"] for g in ls}
    fora = {g["id"]: g for g in d["gates"] if g["id"] not in ids}
    depois = f"fase_{fase['proxima']}" if fase["proxima"] != "fim" else "fim"
    # a condição só vira losango se a sequência passa por ela; se só uma resposta leva à pergunta, a seta vai direto
    com_losango: set[str] = set()
    for i, g in enumerate(ls):
        antes = ls[i - 1] if i else None
        passa = not antes or antes["id"] in com_losango or "seguir" in ({o["destino"] for o in respostas(antes)} or {"seguir"})
        if g.get("quando") and passa:
            com_losango.add(g["id"])
    entrada = {g["id"]: f"{g['id']}_c" if g["id"] in com_losango else g["id"] for g in ls}
    linhas, extras = [], {}

    def alvo(i: int, destino: str) -> str:
        if destino == "seguir":
            destino = entrada[ls[i + 1]["id"]] if i + 1 < len(ls) else depois
        elif destino in fora:
            extras[destino] = f"  {destino}([{_no(nomes[fora[destino]['fase']] + ': ' + fora[destino]['pergunta'])}])"
        if destino == "fim":
            extras["fim"] = "  fim([Fim])"
        elif destino == depois:
            extras[depois] = f"  {depois}([{_no('Fase: ' + nomes[fase['proxima']])}])"
        return destino

    for i, g in enumerate(ls):
        if g["id"] in com_losango:
            linhas.append(f"  {g['id']}_c{{{_no(g['quando'] + '?')}}}")
            linhas.append(f"  {g['id']}_c -- Sim --> {g['id']}")
            linhas.append(f"  {g['id']}_c -- Não --> {alvo(i, 'seguir')}")
        linhas.append(f"  {g['id']}[/{_no(g['pergunta'])}/]")
        for o in respostas(g) or [dict(resposta="Respondeu", destino="seguir")]:
            linhas.append(f"  {g['id']} -- {_no(o['resposta'])} --> {alvo(i, o['destino'])}")
    travados = [g["id"] for g in ls if g["trava"] == "hook"]
    estilo = ["  classDef pessoa fill:#fde68a,stroke:#b45309,color:#111827", f"  class {','.join(g['id'] for g in ls)} pessoa"]
    if travados:
        estilo += ["  classDef trava fill:#fde68a,stroke:#b91c1c,stroke-width:4px,color:#111827", f"  class {','.join(travados)} trava"]
    return "\n".join(["```mermaid", "flowchart TD", *linhas, *extras.values(), *estilo, "```"])


def pagina(d: dict) -> str:
    n = len(d["gates"])
    out = ["# EconoWise: mapa das perguntas", "",
           "<!-- Gerado por extracao/gates.py a partir de gates.json. Não editar à mão. -->", "",
           f"As {n} perguntas que o EconoWise faz, quando aparecem e para onde cada resposta leva. Amarelo = você decide. "
           "Borda vermelha = o próprio Claude Code pede a sua autorização na tela.", "",
           "Toda pergunta com opções aceita também uma resposta escrita. Onde ela é importante, a tabela diz o que escrever em *Campo de texto*.", "",
           "Cada fase também pode começar sozinha, quando você pede (\"importar\", \"classificar\").", "",
           "**Quem segura:** *Autorização na tela* é a trava mais forte. *Programa* é o script que não faz a ação, ou repete o aviso, até a resposta. "
           "*Conversa* é uma instrução ao Claude, sem trava por fora.", ""]
    for f in d["fases"]:
        ls = da_fase(d, f["id"])
        out += [f"## {f['nome']}", "", diagrama(d, f), "", "| Pergunta | Respostas | Parado até responder | Quem segura |", "|---|---|---|---|"]
        for g in ls:
            ops = "<br>".join(f"**{o['resposta']}**: {o['acao']}" for o in g.get("opcoes", [])) or "Aberta: " + "; ".join(g["dados"])
            if x := g.get("texto"):
                ops += f"<br>**Campo de texto** ({x['pedir']}): {x['acao']}"
            out.append(f"| {g['pergunta']} | {ops} | {g['bloqueia']} | {TRAVAS[g['trava']]} |")
        out.append("")
    return "\n".join(out).rstrip() + "\n"


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    argv = sys.argv[1:] if argv is None else argv
    d = carregar()
    fases = [f["id"] for f in d["fases"]]
    if argv[:1] == ["mostrar"] and len(argv) <= 2 and set(argv[1:]) <= set(fases):
        print(texto(d, *argv[1:]))
        return 0
    if argv == ["desenhar"]:
        MAPA.write_text(pagina(d), encoding="utf-8", newline="\n")
        print(f"{len(d['gates'])} perguntas em {MAPA}")
        return 0
    if argv == ["conferir"]:
        erros = problemas(d, ler_skills())
        if not erros and (not MAPA.exists() or MAPA.read_text(encoding="utf-8") != pagina(d)):
            erros = ["docs/perguntas.md está desatualizado: rodar gates.py desenhar"]
        print("\n".join(f"- {e}" for e in erros) or f"{len(d['gates'])} perguntas, sem erro")
        return 1 if erros else 0
    print(f"{__doc__}\nFases: {', '.join(fases)}", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
