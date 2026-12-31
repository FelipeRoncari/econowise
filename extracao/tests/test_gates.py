import copy
import re

import pytest

import gates
import guarda

D = gates.carregar()
SKILLS = {"x": " ".join(f"`pergunta:{g['id']}`" for g in D["gates"])}


def test_plugin_sem_erro_e_mapa_em_dia():
    assert gates.problemas(D, gates.ler_skills()) == []
    assert gates.MAPA.read_text(encoding="utf-8") == gates.pagina(D), "rodar: uv run python gates.py desenhar"


def mudar(**k):
    d = copy.deepcopy(D)
    next(g for g in d["gates"] if g["id"] == "conferir_previa").update(k)
    return d


@pytest.mark.parametrize("d, erro", [
    (mudar(opcoes=[dict(resposta="a", acao="", destino="nada"), dict(resposta="b", acao="", destino="fim")]), "destino não existe: nada"),
    (mudar(opcoes=[dict(resposta=str(i), acao="", destino="fim") for i in range(5)]), "5 opções"),
    (mudar(opcoes=[dict(resposta="a", acao="", destino="fim"), dict(resposta="b", acao="", destino="fim", recomendada=True)]), "a primeira"),
    (mudar(pergunta="Confira"), "não termina com ?"),
    (mudar(trava="nenhuma"), "trava inválida"),
])
def test_erro_no_arquivo_aparece(d, erro):
    assert any(erro in p for p in gates.problemas(d, SKILLS))


def test_citacao_errada_e_pergunta_esquecida():
    p = gates.problemas(D, {"x": SKILLS["x"].replace("`pergunta:conflito`", "`pergunta:conflitos`")})
    assert p == ["skill x: cita pergunta que não existe: conflitos", "conflito: nenhuma skill cita esta pergunta"]


def test_pergunta_sem_caminho():
    d = copy.deepcopy(D)
    ligar = [g for g in d["gates"] if g["id"] == "privacidade"][0]
    for o in [*ligar["opcoes"], ligar["texto"]]:
        o["destino"] = "fim"  # ninguém passa da primeira: o resto da configuração fica solto
    assert "nome: nenhum caminho chega nesta pergunta" in gates.problemas(d, SKILLS)


def test_pergunta_de_fato_nao_sugere_resposta():
    for i in ("conferir_previa", "saldo_final", "receita_fora_do_padrao", "ordem_da_data", "saldo_inicial", "classificar_item", "classificar_lote", "classificar_miudos",
              "dinheiro_de_conta_sua"):
        g = next(g for g in D["gates"] if g["id"] == i)
        assert not any(o.get("recomendada") for o in g["opcoes"])


def test_configurar_sempre_deixa_escrever():
    for g in gates.da_fase(D, "configurar"):
        assert g["texto"]["pedir"], g["id"]
    t = gates.texto(D, "configurar")
    assert "campo de texto, a pessoa escreve o nome ou apelido" in t and "(pode marcar mais de uma)" in t


def test_idioma_vem_antes_de_tudo():
    """A pessoa precisa entender a pergunta de privacidade: ninguém chega nela sem escolher o idioma."""
    ls = gates.da_fase(D, "configurar")
    assert [g["id"] for g in ls[:3]] == ["idioma", "idioma_portugues", "privacidade"]
    assert [o["resposta"] for o in ls[0]["opcoes"]] == ["English", "Português", "Español", "Français"]
    assert [o["resposta"] for o in ls[1]["opcoes"]] == ["Brasil", "Portugal"]
    assert not any(o["destino"] == "fim" for o in gates.respostas(ls[0]) + gates.respostas(ls[1]))


def test_idioma_dos_arquivos_avisa_que_nao_muda():
    g = next(g for g in D["gates"] if g["id"] == "idioma_arquivos")
    assert g["quando"] == "O idioma não é português do Brasil"  # os arquivos já são em pt-BR
    assert "não" in g["pergunta"].split("?")[0] and "depois" in g["pergunta"]


def test_pais_vem_antes_do_que_depende_dele():
    ids = [g["id"] for g in gates.da_fase(D, "configurar")]
    assert ids.index("pais") < ids.index("moeda") < ids.index("bancos") < ids.index("itens_do_pais")
    g = next(g for g in D["gates"] if g["id"] == "pais")
    assert "não muda depois" in g["pergunta"] and "não é escondido" in g["texto"]["acao"]


def test_o_que_falta_no_pais_e_a_taxa_sao_fatos_da_pessoa():
    for i in ("pais", "itens_do_pais", "taxa_referencia"):
        g = next(g for g in D["gates"] if g["id"] == i)
        assert g["texto"]["pedir"] and not any(o.get("recomendada") for o in g["opcoes"]), i


def test_toda_lista_de_pais_aparece_na_pergunta():
    import taxonomia

    g = next(g for g in D["gates"] if g["id"] == "pais")
    nomes = {"BR": "Brasil", "PT": "Portugal", "ES": "Espanha", "FR": "França", "GB": "Reino Unido", "US": "Estados Unidos"}
    assert nomes.keys() == {"BR", *taxonomia.paises()} - {"neutro"} and all(n in g["ajuste"] for n in nomes.values())


def test_instalacao_diz_o_que_instala():
    g = next(g for g in D["gates"] if g["id"] == "instalar_ferramentas")
    assert all(x in g["pergunta"] for x in ("uv", "Node.js", "pnpm", "Python"))


def test_campo_de_texto_incompleto_aparece():
    d = mudar(texto=dict(pedir="", acao="x", destino="nada"))
    p = gates.problemas(d, SKILLS)
    assert "conferir_previa: o campo de texto precisa de 'pedir' e 'acao'" in p and "conferir_previa: destino não existe: nada" in p


def test_toda_trava_de_tela_existe_no_guarda():
    assert guarda.PERGUNTAS == {g["id"]: g["pergunta"] for g in D["gates"] if g["trava"] == "hook"}


def test_nada_solto_no_diagrama():
    """Todo nó, menos o primeiro da fase, tem uma seta chegando."""
    for f in D["fases"]:
        linhas = gates.diagrama(D, f).splitlines()
        nos = [m.group(1) for l in linhas if (m := re.match(r"  (\w+)[\[({]", l))]
        chegam = {l.rsplit("--> ", 1)[1] for l in linhas if "--> " in l}
        assert set(nos[1:]) <= chegam, f["id"]
        assert chegam <= set(nos), f["id"]


def test_mostrar_uma_fase():
    t = gates.texto(D, "mercado")
    assert "caixinha" in t and "conferir_previa" not in t


def test_perguntas_de_classificar_seguem_o_que_o_programa_separa():
    import pendentes

    por_id = {g["id"]: g for g in D["gates"]}
    assert f"até {pendentes.POR_LOTE} " in por_id["classificar_lote"]["pergunta"]
    assert "nunca para lote" in por_id["virar_regra"]["ajuste"]
    skill = gates.ler_skills()["econowise"]
    assert all(b in skill for b in ("**UM POR UM:**", "**LOTE:**", "**MIÚDOS:**", "SEM SALDO INICIAL", "SALDO INICIAL DIFERENTE"))


def test_dados_do_cartao_vem_depois_do_banco_e_nao_travam():
    por_id = {g["id"]: g for g in D["gates"]}
    ids = [g["id"] for g in gates.da_fase(D, "configurar")]
    assert ids[ids.index("cartoes") + 1] == "dados_do_cartao"
    assert not re.search(r"fecha|vence", por_id["cartoes"]["pergunta"] + por_id["cartoes"]["texto"]["pedir"])
    g = por_id["dados_do_cartao"]
    assert all(x in g["pergunta"] for x in ("fecha", "vence", "limite"))
    assert g["opcoes"][0]["destino"] == "seguir"  # quem não sabe agora cadastra o cartão do mesmo jeito


def test_cadastrar_comeca_sozinha_e_a_skill_cita_todo_cadastro():
    import cadastrar

    assert next(f for f in D["fases"] if f["id"] == "cadastrar")["inicio"]
    skill = gates.ler_skills()["econowise"]
    assert all(f"`{nome}`" in skill for nome in cadastrar.TABELAS)
