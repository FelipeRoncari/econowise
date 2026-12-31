"""Dados inventados."""

import pytest

import sugestoes as s


def linha(data, valor, desc="Loja", cat="Alimentação", sub="Delivery", tipo="despesa", origem="fatura", **k):
    linha.n += 1
    return {"id": f"id{linha.n}", "data": data, "valor": f"{valor:.2f}", "descricao": desc, "categoria": cat, "subcategoria": sub,
            "tipo": tipo, "origem": origem, "forma_pagamento": "credito", "parcela": "", **k}


linha.n = 0


def meses(valores, **k):
    """valores: gasto por compra em ago, set, out, nov (3 compras em cada mês)."""
    return [linha(f"2026-{m:02d}-{d:02d}", -v, **k) for m, v in zip((8, 9, 10, 11), valores) for d in (5, 15, 25)]


def test_mes_completo_ignora_mes_parcial():
    ls = [linha("2026-12-26", -1, origem="extrato"), linha("2026-12-20", -1)]
    assert s.mes_completo(ls) == "2026-11"
    assert s.mes_completo([linha("2026-11-30", -1, origem="extrato")]) == "2026-11"
    # fatura parada em outubro: novembro ainda não está completo
    assert s.mes_completo([linha("2026-12-26", -1, origem="extrato"), linha("2026-11-03", -1)]) == "2026-10"


def test_acima_da_media():
    [f] = s.acima_da_media(meses([100, 100, 100, 200]), "2026-11")
    assert f["valor"] == 300 and f["numeros"]["alta_pct"] == 100 and len(f["lancamentos"]) == 3
    assert s.acima_da_media(meses([100, 100, 100, 110]), "2026-11") == []


def test_conta_paga_duas_vezes_no_mes_nao_e_alta():
    ls = [linha(d, -700, sub="Condomínio") for d in ("2026-08-10", "2026-09-10", "2026-10-10", "2026-11-01", "2026-11-30")]
    assert s.acima_da_media(ls, "2026-11") == []


def test_assinatura_e_reajuste():
    ls = [linha(f"2026-{m:02d}-10", -v, desc="Filmes", cat="Lazer e Entretenimento") for m, v in ((8, 40), (9, 40), (10, 40), (11, 50))]
    ls += [linha(f"2026-{m:02d}-12", -20, desc="Musica", cat="Lazer e Entretenimento") for m in (9, 10, 11)]
    ls += [linha(f"2026-{m:02d}-{d}", -6, desc="Cafe", cat="Lazer e Entretenimento") for m in (9, 10, 11) for d in (10, 11, 12)]
    ls += [linha(f"2026-{m:02d}-14", -15, desc="Uber", cat="Transporte") for m in (9, 10, 11)]
    fatos = {f["chave"]: f for f in s.assinaturas(ls, "2026-11")}
    assert fatos["assinaturas"]["numeros"]["itens"] == [{"nome": "Musica", "valor": 20.0}]
    assert fatos["reajuste:filmes"]["valor"] == 10


def test_divida_mais_cara():
    cad = [dict(id=i, nome=i, saldo_devedor=sd, taxa_mensal=t, parcela_valor="100", data_saldo="", status=st)
           for i, sd, t, st in (("a", "1000", "3", "ativo"), ("b", "500", "6", "ativo"), ("c", "900", "9", "quitado"))]
    [f] = s.dividas(cad, [], "2026-11")
    assert f["chave"] == "divida_mais_cara:b" and f["valor"] == 30 and f["numeros"]["juros_mes_todas"] == 60


def test_projecao_so_com_mes_em_andamento():
    ls = meses([100, 100, 100, 100]) + [linha("2026-12-05", -100), linha("2026-12-15", -100)]
    [f] = s.projecao(ls, "2026-11", "2026-12-20")
    assert f["numeros"]["gasto_ate_agora"] == 200 and f["valor"] == 300
    assert s.projecao(ls, "2026-11", "2026-11-30") == []


FATO = dict(chave="x", valor=300.4, valor_rotulo="r", numeros=dict(gasto=1234.56, pct=33.3), lancamentos=["id1", "id2"])
BOA = dict(chave="x", titulo="Título", aconteceu="Gastou R$ 1.235, alta de 33%.", fazer="Reduzir R$ 300.")


def test_numero_inventado_e_recusado():
    assert s.numeros_sem_fonte("R$ 1.234,56, R$ 1.235, R$ 1,2 mil e 33,3%.", FATO) == []
    assert s.numeros_sem_fonte("Economize R$ 999 (50%)", FATO) == ["R$ 999", "50%"]
    assert s.numeros_sem_fonte("Quitar o de R$ 2.000", {**FATO, "numeros": {"nome": "Empréstimo de R$ 2.000 (out)"}}) == []
    with pytest.raises(SystemExit, match="R\\$ 999"):
        s.gravar([{**BOA, "fazer": "Economize R$ 999."}], [FATO], [], "2026-11", "2026-12-27")


def test_quantidade_inventada_e_recusada():
    fato = {**FATO, "numeros": {**FATO["numeros"], "compras": 11}}
    assert s.problemas_do_texto({**BOA, "aconteceu": "Foram 11 compras, R$ 1.235."}, fato) == []
    assert s.problemas_do_texto({**BOA, "aconteceu": "Foram 14 compras, R$ 1.235."}, fato) == ["'14 compras' não está nos fatos"]


@pytest.mark.parametrize("campo, texto, erro", [
    ("titulo", "T" * 61, "61 letras"),
    ("aconteceu", "Gastou R$ 1.235. Subiu 33%. Foi em novembro.", "mais de 2 frases"),
    ("aconteceu", "Gastou bem mais que o normal.", "sem nenhum valor"),
    ("fazer", "Acompanhe seus gastos.", "frase genérica"),
    ("fazer", "Considere gastar menos em delivery.", "frase genérica"),
    ("fazer", "Criar uma reserva de emergência.", "frase genérica"),
    ("fazer", "Cancelar uma delas: vai economizar R$ 300.", "promessa"),
    ("fazer", "Investir em Tesouro Selic.", "indicação de investimento"),
])
def test_texto_fraco_e_recusado(campo, texto, erro):
    assert any(erro in p for p in s.problemas_do_texto({**BOA, campo: texto}, FATO))


def test_texto_concreto_passa():
    assert s.problemas_do_texto({**BOA, "fazer": "Criar uma reserva guardando R$ 300 no dia do salário."}, FATO) == []
    assert s.problemas_do_texto({**BOA, "fazer": "Combinar um teto de R$ 300 por semana. Conferir no domingo."}, FATO) == []


def test_ciclo_gravar_responder_nao_voltar():
    h = s.gravar([BOA], [FATO], [], "2026-11", "2026-12-27")
    assert h[0]["valor"] == "300.40" and h[0]["lancamentos"] == "id1 id2"
    # sem resposta, gravar de novo substitui
    assert len(s.gravar([BOA], [FATO], h, "2026-11", "2026-12-27")) == 1
    h = s.responder(h, "x", "nao_serve", "não quero", "2026-12-28")
    with pytest.raises(SystemExit, match="não serve"):
        s.gravar([BOA], [FATO], h, "2026-12", "2027-01-05")


def doze():
    return [{**FATO, "chave": str(i)} for i in range(12)]


def test_sempre_dez_e_chave_desconhecida():
    escrever = lambda n: [{**BOA, "chave": str(i)} for i in range(n)]
    assert s.validar(escrever(10), doze(), [], "2026-11") == []
    for n in (9, 11):
        assert any("são 10 sugestões" in e for e in s.validar(escrever(n), doze(), [], "2026-11"))
    # só 3 fatos no mês: 3, sem inventar o resto
    assert s.validar(escrever(3), doze()[:3], [], "2026-11") == []
    assert any("não existe" in e for e in s.validar([{**BOA, "chave": "z"}], doze(), [], "2026-11"))


def test_recusada_e_trocada_e_aceita_fica():
    h = s.gravar([{**BOA, "chave": str(i)} for i in range(10)], doze(), [], "2026-11", "2026-12-27")
    h = s.responder(h, "0", "util", "", "2026-12-28")
    h = s.responder(h, "1", "nao_serve", "", "2026-12-28", "obvio")
    assert s.faltam(doze(), h, "2026-11") == 9
    h = s.gravar([{**BOA, "chave": str(i)} for i in range(2, 11)], doze(), h, "2026-11", "2026-12-28")
    assert sorted(int(x["chave"]) for x in h if x["resposta"] != "nao_serve") == [0, *range(2, 11)]


def test_um_assunto_por_sugestao():
    fatos = [{**FATO, "chave": c} for c in ("acima_da_media:Pets/Ração", "sobe_ha_meses:Pets/Ração", "caiu:Lazer/Jogos")]
    assert s.faltam(fatos, [], "2026-11") == 2
    erros = s.validar([{**BOA, "chave": f["chave"]} for f in fatos[:2]], fatos, [], "2026-11")
    assert erros == ["Pets/Ração: assunto repetido, escolher um só"]


def resp(chave, resposta, obs="", mes="2026-10", valor="100"):
    return dict(chave=chave, resposta=resposta, observacao=obs, mes=mes, valor=valor)


def test_calibragem_baixa_o_que_foi_recusado():
    h = [resp("caiu:a/b", "nao_serve", "[obvio] já sabia"), resp("caiu:a/c", "nao_serve"), resp("assinaturas", "util"),
         resp("reserva", "nao_serve", "[numero_errado] saldo")]
    c = s.calibragem(h)
    assert c["caiu"]["peso"] == 0.5 and c["caiu"]["motivos"] == ["obvio"] and c["assinaturas"]["peso"] == 1
    assert "reserva" not in c  # erro de cálculo não diz se o assunto interessa
    fatos = [dict(chave=k, impacto=i, valor=i) for k, i in (("caiu:a/d", 100), ("comer_fora", 60))]
    assert [f["chave"] for f in s.ordenar(fatos, h, "2026-11")] == ["comer_fora", "caiu:a/d"]


def test_repetida_sem_novidade_perde_a_vez():
    h = [resp("assinaturas", "util", valor="100")]
    [f] = s.ordenar([dict(chave="assinaturas", impacto=105, valor=105)], h, "2026-11")
    assert f["pontos"] == 52.5 and f["ja_mostrada"]["mudou_pct"] == 5
    [f] = s.ordenar([dict(chave="assinaturas", impacto=150, valor=150)], h, "2026-11")
    assert f["pontos"] == 150


def test_reabrir_depois_de_corrigir_o_numero():
    h = s.gravar([BOA], [FATO], [], "2026-11", "2026-12-27")
    h = s.responder(h, "x", "nao_serve", "saldo antigo", "2026-12-28", "numero_errado")
    assert s.faltam([FATO], h, "2026-11") == 0
    h = s.responder(h, "x", "reabrir", "", "2026-12-29")
    assert h[0]["resposta"] == "" and s.faltam([FATO], h, "2026-11") == 1
    with pytest.raises(SystemExit, match="só vale com nao_serve"):
        s.responder(h, "x", "util", "", "2026-12-29", "obvio")


def test_acompanhamento_mede_se_caiu():
    h = [dict(chave="acima_da_media:Alimentação/Delivery", mes="2026-10", resposta="util")]
    [a] = s.acompanhar(meses([0, 0, 200, 100]), h, "2026-11")
    assert (a["gasto_antes"], a["gasto_agora"], a["mudou"]) == (600, 300, -300)


def test_balanco_desconta_o_que_voltou():
    rec = [linha(f"2026-{m:02d}-01", 100, tipo="receita") for m in (9, 10, 11)]
    mov = [linha("2026-10-02", 90, tipo="movimentacao", sub="Reembolso de despesa"),
           linha("2026-10-03", 500, tipo="movimentacao", sub="Empréstimo recebido")]
    [f] = s.balanco(meses([0, 100, 100, 100]), rec, mov, "2026-11")
    assert f["numeros"]["falta_3_meses"] == 510 and f["valor"] == 170
    assert f["numeros"]["emprestimos_recebidos_3_meses"] == 500


def renda(valores):
    """receita em ago, set, out, nov"""
    return [linha(f"2026-{m:02d}-01", v, tipo="receita") for m, v in zip((8, 9, 10, 11), valores)]


def test_tendencia_precisa_de_tres_altas_seguidas():
    [f] = s.tendencias(meses([100, 120, 150, 200]), "2026-11")
    assert f["chave"] == "sobe_ha_meses:Alimentação/Delivery" and f["valor"] == 300 and f["numeros"]["aumento_pct"] == 100
    assert s.tendencias(meses([100, 150, 120, 140]), "2026-11") == []
    [f] = s.tendencias(meses([200, 200, 200, 100]), "2026-11")
    assert f["chave"].startswith("caiu:") and f["numeros"]["queda_pct"] == 50


def test_receita_extra_mostra_quanto_virou_gasto():
    [f] = s.receita_do_mes(meses([1000, 1000, 1000, 1250]), renda([5000, 5000, 5000, 6000]), "2026-11")
    assert f["chave"] == "receita_extra" and f["valor"] == 1000 and f["numeros"]["parte_do_extra_gasta_pct"] == 75
    [f] = s.receita_do_mes(meses([1000] * 4), renda([5000, 5000, 5000, 4000]), "2026-11")
    assert f["chave"] == "receita_caiu" and f["valor"] == 1000


def test_cobranca_repetida():
    ls = [linha("2026-11-05", -120, desc="Pix enviado · OPERADORA"), linha("2026-11-05", -120, desc="Pix enviado · OPERADORA NXT"),
          linha("2026-11-05", -4.9, desc="Apple"), linha("2026-11-05", -4.9, desc="Apple"),
          linha("2026-11-01", -90, desc="Escola"), linha("2026-11-30", -90, desc="Escola")]
    [f] = s.cobrancas_repetidas(ls, "2026-11")
    assert f["chave"] == "cobranca_repetida:operadora" and f["valor"] == 120 and f["numeros"]["vezes"] == 2
    # nada em outubro: pode ser a conta de outubro paga atrasada, então pesa menos
    assert f["impacto"] == 36 and "atrasada" in f["nota"]
    [f] = s.cobrancas_repetidas([*ls, linha("2026-10-05", -120, desc="Pix enviado · OPERADORA")], "2026-11")
    assert f["impacto"] == 120 and "atrasada" not in f["nota"]


def test_parcelas_do_cartao():
    [f] = s.parcelas_do_cartao([linha("2026-11-05", -100, parcela="2/12"), linha("2026-11-05", -50, parcela="6/6")], "2026-11")
    assert f["valor"] == 100 and f["numeros"]["restante_total"] == 1000 and f["numeros"]["itens"][0]["termina_em"] == "2027-09"


def test_superfluos_contra_o_que_falta():
    ls = meses([400] * 4, segmento="Supérfluos")
    [f] = s.superfluos(ls, renda([3000] * 4), 300, "2026-11")
    assert f["numeros"]["parte_da_receita_pct"] == 40 and f["numeros"]["corte_para_zerar_pct"] == 25


def test_reserva_em_meses_de_custo():
    [f] = s.reserva(meses([100] * 4), {("Alimentação", "Delivery")}, 450, "2026-11")
    assert f["valor"] == 300 and f["numeros"]["meses_cobertos"] == 1.5 and f["numeros"]["falta_para_6_meses"] == 1350
    assert s.reserva(meses([100] * 4), {("Alimentação", "Delivery")}, 1800, "2026-11") == []


def sub(categoria, nome, essencial):
    return dict(tipo="despesa", categoria=categoria, subcategoria=nome, custo_essencial="sim" if essencial else "nao")


def test_custo_essencial_do_orcamento():
    subs = [sub("Alimentação", "Mercado", True), sub("Alimentação", "Delivery", False), sub("Moradia", "Aluguel", True)]
    o = dict(tipo="despesa", categoria="Alimentação", subcategoria="", valor_mensal="1000", vigencia_inicio="2026-01-01")
    casa = {**o, "categoria": "Moradia", "subcategoria": "Aluguel", "valor_mensal": "2000"}
    # a categoria inteira se divide como o gasto: 3 de cada 4 no mercado
    ls = meses([75] * 4, sub="Mercado") + meses([25] * 4)
    assert s.essencial_orcado([o, casa], ls, subs, "2026-11") == pytest.approx(2750)
    assert s.essencial_orcado([o, casa], [], subs, "2026-11") == 2500  # sem gasto, pelo número de subcategorias
    assert s.essencial_orcado([o, {**o, "valor_mensal": "1200", "vigencia_inicio": "2026-12-01"}], ls, subs, "2026-11") == pytest.approx(750)
    assert s.essencial_orcado([], ls, subs, "2026-11") == 0
    [f] = s.reserva(ls, {("Alimentação", "Mercado")}, 1000, "2026-11", 2500)
    assert f["valor"] == 2500 and f["numeros"]["custo_vem_do_orcamento"] is True


def test_mais_que_a_renda():
    anterior = [{**l, "data": l["data"].replace("2026", "2025")} for l in meses([100] * 4) + renda([5000] * 4)]
    ls = meses([300] * 4) + renda([6000] * 4) + anterior
    [f] = s.mais_que_a_renda([l for l in ls if l["tipo"] == "despesa"], [l for l in ls if l["tipo"] == "receita"], "2026-11")
    assert f["numeros"]["aumento_pct"] == 200 and f["numeros"]["aumento_da_receita_pct"] == 20


def test_orcamento_e_meta():
    o = dict(tipo="despesa", categoria="Alimentação", subcategoria="", valor_mensal="500", vigencia_inicio="2026-01")
    [f] = s.orcamento([o, {**o, "categoria": "Pets", "valor_mensal": ""}], meses([0, 0, 0, 200]), "2026-11")
    assert f["chave"] == "orcamento:Alimentação" and f["numeros"]["estouro"] == 100
    m = dict(id="viagem", nome="Viagem", valor_alvo="1300", valor_atual="100", data_alvo="2027-05-01", aporte_mensal="150", status="ativa")
    [f] = s.metas([m], "2026-11")
    assert f["numeros"]["necessario_por_mes"] == 200 and f["numeros"]["diferenca_por_mes"] == 50


def test_meta_com_investimento_proprio_usa_o_saldo_dele():
    m = dict(id="viagem", nome="Viagem", valor_alvo="3000", valor_atual="100", data_alvo="2027-05-01", aporte_mensal="900", ativo_vinculado="cdb", status="ativo")
    dia = lambda data, saldo, aporte="0", resgate="0": dict(data=data, ativo_id="cdb", saldo=saldo, aporte=aporte, resgate=resgate)
    diaria = [dia("2026-10-05", "300", "300"), dia("2026-11-05", "800", "500"), dia("2026-11-30", "900"), dia("2026-12-05", "5000", "4100")]
    [x] = s.metas_de_verdade([m], diaria, "2026-11")
    assert (x["valor_atual"], x["aporte_mensal"]) == ("900", "400.00")  # outubro e novembro: antes não havia aplicação
    # duas metas no mesmo investimento: não dá para saber de quem é o saldo
    assert s.metas_de_verdade([m, {**m, "id": "carro"}], diaria, "2026-11") == [m, {**m, "id": "carro"}]
    assert s.metas_de_verdade([m, {**m, "id": "carro", "status": "concluida"}], diaria, "2026-11")[0]["valor_atual"] == "900"
    assert s.metas_de_verdade([{**m, "ativo_vinculado": ""}], diaria, "2026-11")[0]["valor_atual"] == "100"


def test_todo_fato_tem_tipo():
    cad = dict(dividas=[], orcamento=[], metas=[], subcategorias=[], saldo_reserva=0)
    ls = [linha("2026-11-30", -1, origem="extrato", segmento="", periodicidade="")]
    ls += [{**l, "segmento": "Supérfluos", "periodicidade": "Variável"} for l in meses([100, 120, 150, 200]) + renda([450] * 4)]
    fatos = s.calcular(ls, cad, "2026-11")
    assert {"gastou_mais_que_ganhou", "sobe_ha_meses", "superfluos", "comer_fora"} <= {s.familia(f["chave"]) for f in fatos}
    assert all(f["tipo"] and f["impacto"] >= 0 for f in fatos)
