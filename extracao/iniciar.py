"""Prepara a pasta de dados da pessoa (ECONOWISE_DADOS ou ~/EconoWise/dados) com os cadastros iniciais.

    uv run python iniciar.py [--nome "Seu nome"] [--idioma en|es|fr|pt-BR|pt-PT] [--arquivos <idioma>] [--moeda BRL] [--pais BR]

- --idioma: tela, conversa e sugestões. --arquivos: pastas, nomes de arquivo, colunas e categorias; sem ele, português do Brasil.
- Os arquivos ficam em português do Brasil ou no idioma da tela, e isso não muda depois.
- --pais: define subcategorias, tipos de investimento e regras iniciais (taxonomia.py). Obrigatório fora do real; também não muda depois.
Seguro para rodar de novo: nunca sobrescreve um arquivo que já existe. Para trocar a tela ou a moeda: idioma.py mudar.
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

from idioma import IDIOMAS, PADRAO, PERFIL, TRADUZIDAS, Arquivos, codigo_da_moeda, codigo_do_pais, gravar_perfil
from normalizar import DADOS
from taxonomia import cadastros_de, tem_lista


def pasta_nova(idioma_arquivos: str) -> Path:
    """Sem ECONOWISE_DADOS e sem pasta criada, a própria pasta já nasce com o nome no idioma: ~/EconoWise/data."""
    if os.environ.get("ECONOWISE_DADOS") or (DADOS / PERFIL).exists():
        return DADOS
    return DADOS.parent / Arquivos(idioma_arquivos).pasta("dados")


def iniciar(nome: str = "", tela: str = PADRAO, arquivos: str = PADRAO, moeda: str = "BRL", pais: str = "") -> tuple[Path, list[str]]:
    pais = pais or ("BR" if moeda == "BRL" else "")
    if not pais:
        raise SystemExit("Falta --pais: fora do real não dá para supor o país, e as subcategorias e os investimentos dependem dele.")
    if arquivos not in (PADRAO, tela):
        raise SystemExit("Os arquivos ficam em português do Brasil ou no mesmo idioma da tela.")
    dados, criados = pasta_nova(arquivos), []
    if (dados / PERFIL).exists():
        a = Arquivos.da_pasta(dados)
        a._conferir()
        if a.idioma != arquivos:
            raise SystemExit(f"Os arquivos desta pasta já são em {IDIOMAS[a.idioma]}, e isso não muda. Para trocar só a tela: idioma.py mudar --tela {tela}")
        if a.pais and a.pais != pais:
            raise SystemExit(f"O país desta pasta já é {a.pais}, e isso não muda. Para incluir ou tirar um item: taxonomia.py")
    else:
        existente = Arquivos.da_pasta(dados)
        if existente.erro and not (dados / Arquivos(arquivos).pasta("cadastros")).is_dir():
            raise SystemExit(existente.erro)
        a = Arquivos(arquivos, tela, moeda, nome, pais=pais)
        gravar_perfil(dados, a)
        criados.append(PERFIL)
    for p in ("brutos", "cadastros", "lancamentos", "mercado"):
        (dados / a.pasta(p)).mkdir(parents=True, exist_ok=True)
    for radical, (colunas, modelo) in cadastros_de(pais).items():
        alvo = dados / a.pasta("cadastros") / a.arquivo(f"{radical}.csv")
        if alvo.exists():
            continue
        a.gravar(alvo, colunas, [{c: v if c in TRADUZIDAS or not v or c == "contem" else a.texto_livre(v) for c, v in l.items()} for l in modelo])
        criados.append(alvo.name)
    return dados, criados


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--nome", default="")
    ap.add_argument("--idioma", default=PADRAO, choices=list(IDIOMAS))
    ap.add_argument("--arquivos", default=PADRAO, choices=list(IDIOMAS))
    ap.add_argument("--moeda", default="BRL", type=codigo_da_moeda)
    ap.add_argument("--pais", type=codigo_do_pais)
    a = ap.parse_args(argv)
    dados, criados = iniciar(a.nome, a.idioma, a.arquivos, a.moeda, a.pais or "")
    print(f"Pasta de dados: {dados}\nCriados: {', '.join(criados) or 'nada (já estava pronta)'}")
    if a.pais and not tem_lista(a.pais):
        print(f"{a.pais} não tem lista própria: a pessoa começa com os itens neutros. Pergunte o que falta (taxonomia.py pais).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
