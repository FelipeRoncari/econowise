"""Pasta de dados de uma pessoa inventada, para ver o dashboard antes de trazer os próprios extratos.

    uv run python demonstracao.py <pasta nova> [--idioma en] [--arquivos en] [--moeda GBP] [--pais GB] [--hoje 2026-12-16]

Para abrir: `pnpm dev` com ECONOWISE_DADOS apontando para a pasta criada. Nada aqui é de alguém: pessoa, bancos, valores e até as taxas de
mercado são inventados. Só grava em pasta que não existe ou está vazia, então nunca toca nos dados da pessoa.
"""

from __future__ import annotations

import argparse
import os
import random
import sys
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

from idioma import IDIOMAS, PADRAO, Arquivos, codigo_da_moeda, codigo_do_pais, gravar_perfil

MESES = 18
ESCALA = {"BRL": 1.0, "EUR": 0.3, "USD": 0.3, "GBP": 0.26}

# nomes que a pessoa escreveria: por isso não estão nos dicionários
NOMES = {
    "pt-BR": dict(banco="Banco Exemplo", banco2="Banco Modelo", conta="Conta Corrente", cartao="Cartão do Dia a Dia", cartao2="Cartão de Viagem",
                  carro="Financiamento do Carro", emprestimo="Empréstimo da Reforma", quitada="Empréstimo do Curso", viagem="Viagem de Férias", notebook="Notebook Novo",
                  casa="Entrada do Apartamento", feita="Curso de Inglês", reserva="Reserva de Emergência", longo="Título para 2028", prefixado="Título Prefixado",
                  antigo="Título Antigo", compras=["Geladeira", "Passagens Aéreas", "Celular", "Sofá", "Óculos", "Fogão", "Curso de Fotografia"], duvida=["Loja 0412", "PG 8841 Serviços", "Parcelado 77"],
                  empresa="Empresa Exemplo", cliente="Cliente Exemplo", feira="Feira do Bairro", aula="Aula Particular", porque="Falar com clientes de fora"),
    "pt-PT": dict(banco="Banco Exemplo", banco2="Banco Modelo", conta="Conta à Ordem", cartao="Cartão do Dia a Dia", cartao2="Cartão de Viagem",
                  carro="Crédito do Carro", emprestimo="Crédito das Obras", quitada="Crédito do Curso", viagem="Viagem de Férias", notebook="Portátil Novo",
                  casa="Entrada do Apartamento", feita="Curso de Inglês", reserva="Fundo de Emergência", longo="Título para 2028", prefixado="Título de Taxa Fixa",
                  antigo="Título Antigo", compras=["Frigorífico", "Bilhetes de Avião", "Telemóvel", "Sofá", "Óculos", "Fogão", "Curso de Fotografia"], duvida=["Loja 0412", "PG 8841 Serviços", "Prestação 77"],
                  empresa="Empresa Exemplo", cliente="Cliente Exemplo", feira="Mercado do Bairro", aula="Explicação Particular", porque="Falar com clientes de fora"),
    "en": dict(banco="Example Bank", banco2="Sample Bank", conta="Current Account", cartao="Everyday Card", cartao2="Travel Card",
               carro="Car Loan", emprestimo="Home Improvement Loan", quitada="Course Loan", viagem="Summer Holiday", notebook="New Laptop",
               casa="Flat Deposit", feita="Language Course", reserva="Emergency Fund", longo="Bond to 2028", prefixado="Fixed-Rate Bond",
               antigo="Old Savings", compras=["Fridge", "Flights", "Phone", "Sofa", "Glasses", "Cooker", "Photography Course"], duvida=["Shop 0412", "PMT 8841 Services", "Order 77"],
               empresa="Example Company", cliente="Sample Client", feira="Farmers' Market", aula="Private Lesson", porque="Talk to clients abroad"),
    "es": dict(banco="Banco Ejemplo", banco2="Banco Modelo", conta="Cuenta Corriente", cartao="Tarjeta Diaria", cartao2="Tarjeta de Viaje",
               carro="Préstamo del Coche", emprestimo="Préstamo de la Reforma", quitada="Préstamo del Curso", viagem="Viaje de Vacaciones", notebook="Portátil Nuevo",
               casa="Entrada del Piso", feita="Curso de Inglés", reserva="Fondo de Emergencia", longo="Bono a 2028", prefixado="Bono a Tipo Fijo",
               antigo="Ahorro Antiguo", compras=["Nevera", "Billetes de Avión", "Móvil", "Sofá", "Gafas", "Cocina", "Curso de Fotografía"], duvida=["Tienda 0412", "PG 8841 Servicios", "Pedido 77"],
               empresa="Empresa Ejemplo", cliente="Cliente Ejemplo", feira="Mercado del Barrio", aula="Clase Particular", porque="Hablar con clientes de fuera"),
    "fr": dict(banco="Banque Exemple", banco2="Banque Modèle", conta="Compte Courant", cartao="Carte du Quotidien", cartao2="Carte de Voyage",
               carro="Crédit Auto", emprestimo="Crédit Travaux", quitada="Crédit Formation", viagem="Vacances d'Été", notebook="Nouvel Ordinateur",
               casa="Apport de l'Appartement", feita="Cours d'Anglais", reserva="Épargne de Précaution", longo="Obligation 2028", prefixado="Obligation à Taux Fixe",
               antigo="Ancienne Épargne", compras=["Réfrigérateur", "Billets d'Avion", "Téléphone", "Canapé", "Lunettes", "Cuisinière", "Cours de Photo"], duvida=["Magasin 0412", "PMT 8841 Services", "Commande 77"],
               empresa="Entreprise Exemple", cliente="Client Exemple", feira="Marché du Quartier", aula="Cours Particulier", porque="Parler avec des clients à l'étranger"),
}

SALARIO, SALARIO_NOVO = 10700, 11200
# subcategoria, valor, dia do mês
FIXAS = [("Aluguel", 2100, 5), ("Condomínio", 480, 10), ("Internet Residência", 109.9, 12), ("Celular", 59.9, 15), ("Plano de saúde", 428, 8), ("Academia e esportes", 109.9, 6)]
CONSUMO = [("Energia elétrica", 176, 0.25, 14), ("Água e esgoto", 88, 0.12, 16)]
ASSINATURAS = [("Streaming e música", 44.9, 9), ("Streaming e música", 27.9, 17), ("Apps, nuvem e planos premium", 19.9, 22)]
# subcategoria, vezes por mês, valor médio, chance de aparecer no mês
CARTAO_1 = [("Supermercado e Açougue", 4, 248, 1), ("Feira e Hortifruti", 4, 54, 1), ("Padaria", 5, 18, 1), ("Delivery", 5, 48, 1), ("Restaurantes, bares e cafés", 4, 72, 1), ("Farmácia", 2, 48, 0.9),
            ("Combustível", 3, 158, 1), ("Apps de transporte e táxi", 3, 27, 0.9), ("Roupas e calçados", 1, 190, 0.6), ("Higiene pessoal", 1, 64, 0.9), ("Limpeza da casa", 1, 71, 0.9),
            ("Cabeleireiro e barbearia", 1, 65, 0.9), ("Passeios e eventos", 1, 120, 0.7), ("Ração e higiene", 1, 130, 0.9), ("Livros", 1, 58, 0.35), ("Manutenção do veículo", 1, 480, 0.18)]
CARTAO_2 = [("Compras online", 2, 95, 0.8), ("Hobbies e jogos", 1, 110, 0.5), ("Presentes e comemorações", 1, 160, 0.45), ("Estética e cosméticos", 1, 88, 0.4), ("Viagens e hospedagens", 1, 640, 0.2)]
# meses antes do último, cartão, subcategoria, total, parcelas (o nome vem de NOMES["compras"])
PARCELADAS = [(15, 1, "Móveis e utilidades do lar", 3480, 12), (13, 2, "Viagens e hospedagens", 2160, 6), (7, 1, "Compras online", 2890, 10), (5, 1, "Móveis e utilidades do lar", 3190, 10),
              (4, 1, "Consultas e exames", 890, 5), (3, 1, "Móveis e utilidades do lar", 1590, 6), (1, 2, "Cursos Complementares", 1180, 8)]


def mais_meses(d: date, n: int) -> date:
    ano, mes = divmod(d.year * 12 + d.month - 1 + n, 12)
    return date(ano, mes + 1, min(d.day, 28))


def parcela_fixa(valor: float, taxa: float, n: int) -> float:
    return valor * taxa / (1 - (1 + taxa) ** -n)


def saldo_apos(valor: float, taxa: float, n: int, pagas: int) -> float:
    p = parcela_fixa(valor, taxa, n)
    return p * (1 - (1 + taxa) ** -(n - pagas)) / taxa


class Demonstracao:
    """Monta tudo em memória e grava no fim. Uma semente fixa: a mesma entrada gera sempre os mesmos arquivos."""

    def __init__(self, hoje: date) -> None:
        # importados aqui: leem a pasta e o idioma na importação, e main() só os define antes de criar o objeto
        import normalizar

        self.n, self.arq, self.hoje = normalizar, normalizar.ARQ, hoje
        self.txt = NOMES[self.arq.tela]
        self.k = ESCALA.get(self.arq.moeda, 1.0)
        self.sorte = random.Random(20261216)
        self.inicio = mais_meses(hoje.replace(day=1), -(MESES - 1))
        self.subs = {l["subcategoria"]: l for l in self.ler("subcategorias.csv") if l["tipo"] in ("despesa", "receita")}
        self.brasil = self.arq.pais == "BR"
        self.boleto, self.pix = ("boleto", "pix") if self.brasil else ("debito_automatico", "transferencia")
        self.conta, self.cartoes = "exemplo_conta", {1: "exemplo_cartao", 2: "modelo_cartao"}
        self.corte = {1: (3, 10), 2: (20, 28)}  # dia de fechamento, dia de vencimento
        self.extrato: list = []
        self.compras: dict[int, list] = {1: [], 2: []}

    # --- arquivos ---

    def ler(self, nome: str) -> list[dict[str, str]]:
        return self.arq.ler(self.n.CADASTROS / self.arq.arquivo(nome))

    def gravar(self, nome: str, linhas: list[dict]) -> None:
        import iniciar

        colunas = iniciar.cadastros_de(self.arq.pais)[nome.removesuffix(".csv")][0]
        colunas = [*colunas, *dict.fromkeys(k for l in linhas for k in l if k not in colunas)]  # as opcionais, como o CET da dívida
        self.arq.gravar(self.n.CADASTROS / self.arq.arquivo(nome), colunas, [{k: l.get(k, "") for k in colunas} for l in linhas])

    # --- lançamentos ---

    def lanc(self, d: date, valor: float, sub: str, conta: str, forma: str, descricao: str = "", parcela: str = "", movimento: tuple[str, str] | None = None, incerto: bool = False):
        """`movimento` = (categoria, nome) de uma movimentação; sem ele, `sub` é uma subcategoria que precisa existir no país."""
        c = {} if movimento or incerto else self.subs[sub]
        descricao = descricao or self.arq.nome_na_tela(movimento[1] if movimento else sub)
        banco = self.txt["banco2"] if conta == self.cartoes[2] else self.txt["banco"]
        return self.n.Lancamento(
            data=d, descricao_original=f"{descricao} {parcela}".strip(), descricao=descricao, valor=Decimal(f"{valor:.2f}"), instituicao=banco, conta_ou_cartao=conta,
            forma_pagamento=forma, arquivo_origem="demonstracao", tipo="movimentacao" if movimento else c.get("tipo", ""),  # sem classificação, o tipo fica vazio
            categoria=movimento[0] if movimento else c.get("categoria", ""), subcategoria=movimento[1] if movimento else ("" if incerto else sub),
            segmento=c.get("segmento", ""), periodicidade=c.get("periodicidade", ""), parcela=parcela, status="para_classificar" if incerto else "classificado")

    def perto(self, valor: float, folga: float = 0.35) -> float:
        return round(valor * self.k * self.sorte.uniform(1 - folga, 1 + folga), 2)

    def na_conta(self, d: date, valor: float, sub: str, forma: str = "", **k) -> None:
        if self.inicio <= d <= self.hoje:
            self.extrato.append(self.lanc(d, valor, sub, self.conta, forma or self.pix, **k))

    def no_cartao(self, n: int, d: date, valor: float, sub: str, **k) -> None:
        if self.inicio <= d <= self.hoje:
            self.compras[n].append(self.lanc(d, valor, sub, self.cartoes[n], "credito", **k))

    def montar_mes(self, mes: date, i: int) -> None:
        dia = lambda x: mes.replace(day=x)  # noqa: E731
        alta = 1 + 0.004 * i  # preços sobem um pouco a cada mês
        aniversario = i >= 9
        self.na_conta(dia(5), (SALARIO_NOVO if aniversario else SALARIO) * self.k, "Salário", "transferencia", descricao=f"{self.arq.nome_na_tela('Salário')} {self.txt['empresa']}")
        if i % 3 != 1:
            self.na_conta(dia(18), self.perto(1250, 0.45), "Projetos e consultorias", descricao=self.txt["cliente"])
        if mes.month == 12 and "13º salário" in self.subs:
            self.na_conta(dia(12), SALARIO_NOVO * 0.72 * self.k, "13º salário", "transferencia")
        for sub, valor, d in FIXAS:
            reajuste = 1.06 if aniversario and sub in ("Aluguel", "Plano de saúde") else 1
            self.na_conta(dia(d), -valor * reajuste * self.k, sub, self.boleto if valor > 200 else "debito_automatico")
        for sub, valor, folga, d in CONSUMO:
            self.na_conta(dia(d), -self.perto(valor * alta, folga), sub, self.boleto)
        if i % 12 == 4:
            self.na_conta(dia(20), -1690 * self.k, "Seguro do veículo", self.boleto)
        if mes.month == 12:
            self.na_conta(dia(14), -300 * self.k, "Doações")
        for sub, valor, d in ASSINATURAS:
            self.no_cartao(1, dia(d), -valor * self.k, sub)
        self.no_cartao(2, dia(12), -29.9 * self.k, "Tarifas bancárias")
        for n, lista in ((1, CARTAO_1), (2, CARTAO_2)):
            for sub, vezes, valor, chance in lista:
                aparece = self.sorte.random() <= chance
                for x in range(vezes if aparece else 0):
                    d = dia(self.sorte.randint(1 + 28 * x // vezes, 28 * (x + 1) // vezes))  # espalhadas: compra de mercado não cai toda na mesma semana
                    exagero = 1.55 if sub in ("Delivery", "Restaurantes, bares e cafés") and i >= MESES - 3 else 1  # aparece nos alertas
                    self.no_cartao(n, d, -self.perto(valor * alta * exagero), sub)
        self.no_cartao(1, dia(27), 14.5 * self.k, "", movimento=("Ajustes", "Cashback de compra"))
        if i == 6:
            self.no_cartao(2, dia(16), 118 * self.k, "", movimento=("Cartões", "Estorno no cartão"))

    def montar_parceladas(self) -> None:
        for nome, (antes, n, sub, total, vezes) in zip(self.txt["compras"], PARCELADAS):
            compra = mais_meses(self.hoje.replace(day=8), -antes)
            for x in range(vezes):
                self.no_cartao(n, mais_meses(compra, x), -total * self.k / vezes, sub, descricao=nome, parcela=f"{x + 1}/{vezes}")

    def montar_duvidas(self) -> None:
        for x, nome in enumerate(self.txt["duvida"]):
            self.no_cartao(1, self.hoje - timedelta(days=2 + 3 * x), -self.perto(80), "", descricao=nome, incerto=True)
        # loja que já foi classificada antes: a tela de revisão sugere o mesmo lugar
        self.no_cartao(1, self.hoje - timedelta(days=4), -self.perto(48), "", descricao=self.arq.nome_na_tela("Farmácia"), incerto=True)

    def montar_manuais(self) -> int:
        """O que não passa pelo banco: feira paga em dinheiro e uma aula recebida em mãos."""
        import manuais

        linhas = [("feira", d, 46.5, "despesa", "Alimentação", "Feira e Hortifruti") for d in (6, 34, 62)] + [("aula", d, 180, "receita", "Autônomo e PJ", "Projetos e consultorias") for d in (10, 41)]
        self.gravar("lancamentos_manuais.csv", [
            dict(id=f"{nome}-{d}", data=(self.hoje - timedelta(days=d)).isoformat(), descricao=self.txt[nome], valor=f"{valor * self.k:.2f}", tipo=tipo, categoria=c, subcategoria=s, forma_pagamento="dinheiro")
            for nome, d, valor, tipo, c, s in linhas])
        return manuais.gerar()

    # --- faturas ---

    def mes_da_fatura(self, n: int, d: date) -> date:
        """Mês do vencimento da fatura em que cai uma compra do dia `d`."""
        fecha, _ = self.corte[n]  # nos dois cartões o fechamento vem antes do vencimento, no mesmo mês
        return mais_meses(d.replace(day=1), 1 if d.day > fecha else 0)

    def fechar_faturas(self) -> dict[int, dict[date, list]]:
        faturas: dict[int, dict[date, list]] = {}
        pago = ("Cartões", "Pagamento da fatura")
        for n, compras in self.compras.items():
            por_mes: dict[date, list] = {}
            for l in sorted(compras, key=lambda l: l.data):
                por_mes.setdefault(self.mes_da_fatura(n, l.data), []).append(l)
            for mes in sorted(por_mes):
                vence = mes.replace(day=self.corte[n][1])
                total = -float(sum(l.valor for l in por_mes[mes] if l.subcategoria != pago[1]))  # o pagamento que aparece nela quitou a fatura anterior
                if vence <= self.hoje and total > 0:
                    self.na_conta(vence, -total, "", "debito_automatico", movimento=pago, descricao=f"{self.arq.nome_na_tela(pago[1])} {self.txt['cartao' if n == 1 else 'cartao2']}")
                    recebido = self.lanc(vence, total, "", self.cartoes[n], "credito", movimento=pago)
                    por_mes.setdefault(self.mes_da_fatura(n, vence), []).append(recebido)
            faturas[n] = por_mes
        return faturas

    # --- cadastros ---

    def montar_dividas(self) -> None:
        linhas = []
        for id_, nome, sub, valor, taxa, n, pagas, dia, quitada in (
            ("carro", self.txt["carro"], "Financiamento de veículo", 38000, 0.0135, 48, 21, 15, False),
            ("reforma", self.txt["emprestimo"], "Empréstimo pessoal", 9000, 0.026, 18, 7, 20, False),
            ("curso", self.txt["quitada"], "Empréstimo pessoal", 6000, 0.019, 24, 16, 20, True),
        ):
            valor, taxa = valor * self.k, taxa if self.brasil else taxa / 3
            p = parcela_fixa(valor, taxa, n)
            ultima = self.hoje.replace(day=dia) if self.hoje.day >= dia else mais_meses(self.hoje.replace(day=dia), -1)
            if quitada:
                ultima = mais_meses(ultima, -3)
            inicio = mais_meses(ultima, -pagas)
            for x in range(1, pagas + 1):
                self.na_conta(mais_meses(inicio, x), -p, sub, self.boleto, descricao=nome, parcela=f"{x}/{n}")
            if quitada:  # o que faltava foi pago de uma vez, com desconto dos juros
                self.na_conta(ultima, -saldo_apos(valor, taxa, n, pagas), "", self.boleto, movimento=("Futuro · Aportes", "Amortização extra de dívida"), descricao=nome)
            fim = ultima if quitada else mais_meses(inicio, n)
            linhas.append(dict(
                id=id_, nome=nome, credor=self.txt["banco2"], categoria="Dívidas", subcategoria=sub, valor_contratado=f"{valor:.2f}",
                saldo_devedor="0.00" if quitada else f"{saldo_apos(valor, taxa, n, pagas):.2f}", data_saldo=ultima.isoformat(), taxa_mensal=f"{taxa * 100:.2f}", parcela_valor=f"{p:.2f}",
                parcelas_total=n, parcelas_pagas=pagas, dia_vencimento=dia, inicio=f"{mais_meses(inicio, 1):%Y-%m}", fim=f"{fim:%Y-%m}", status="quitado" if quitada else "ativo",
                cet_anual=f"{((1 + taxa) ** 12 - 1) * 100 + 1.9:.2f}" if id_ == "carro" else ""))
        self.gravar("dividas.csv", linhas)

    def montar_investimentos(self) -> None:
        """Os aportes saem da conta e entram na carteira no mesmo dia."""
        fixo = "Renda Fixa"
        if self.brasil:
            tipos = [("CDB pós-fixado", "CDI", "101% CDI"), ("Tesouro Selic", "Selic", "100% Selic"), ("LCI", "CDI", "93% CDI"), ("CDB prefixado", "Prefixado", "12.8% a.a."), ("CDB pós-fixado", "CDI", "98% CDI")]
        else:
            tipos = [("Poupança", "Taxa variável", "3.4%"), ("Poupança", "Taxa variável", "3%"), ("Título de empresa", "Prefixado", "4.4%"), ("Título de empresa", "Prefixado", "4.9%"), ("Poupança", "Taxa variável", "2.6%")]
        aporte = lambda nome: ("Futuro · Aportes", nome)  # noqa: E731
        plano = [  # id, nome, finalidade, liquidez, vencimento, aporte por mês, dia, movimentação, valor inicial
            ("reserva", self.txt["reserva"], "Reserva", "D+0", "", 520, 7, aporte("Aporte na reserva de emergência"), 9800),
            ("viagem", self.txt["viagem"], "Meta", "D+1", "", 340, 7, aporte("Aporte em metas e sonhos"), 0),
            ("longo", self.txt["longo"], "Longo prazo", "", mais_meses(self.hoje, 15), 0, 7, aporte("Aporte em investimentos"), 7500),
            ("prefixado", self.txt["prefixado"], "Meta", "", mais_meses(self.hoje, 34), 1000, 9, aporte("Aporte em investimentos"), 0),
            ("antigo", self.txt["antigo"], "Longo prazo", "", "", 0, 7, aporte("Aporte em investimentos"), 4200),
        ]
        ativos, movs = [], []

        def mover(ativo: str, d: date, operacao: str, valor: float) -> None:
            movs.append(dict(id=f"{ativo}-{len(movs) + 1:03d}", data=d.isoformat(), ativo_id=ativo, operacao=operacao, quantidade="", preco_unitario="", valor=f"{valor:.2f}", taxas="0.00",
                             lancamento_id="", observacao=""))

        for (id_, nome, finalidade, liquidez, vence, mensal, dia, mov, inicial), (tipo, indexador, taxa) in zip(plano, tipos):
            comeco = self.inicio + timedelta(days=9)
            if inicial:
                mover(id_, comeco, "aplicacao", inicial * self.k)
                self.na_conta(comeco, -inicial * self.k, "", "transferencia", movimento=mov, descricao=nome)
            for i in range(MESES):
                d = mais_meses(self.inicio, i).replace(day=dia)
                if mensal and i % 7 != 5 and comeco < d <= self.hoje:
                    mover(id_, d, "aplicacao", mensal * self.k)
                    self.na_conta(d, -mensal * self.k, "", "transferencia", movimento=mov, descricao=nome)
            resgates = {"reserva": [(mais_meses(self.hoje.replace(day=22), -5), 1300)], "antigo": [(mais_meses(self.hoje.replace(day=22), -6), 4200 * (1.105 if self.brasil else 1.026))]}
            for d, valor in resgates.get(id_, []):
                mover(id_, d, "resgate", valor * self.k)
                self.na_conta(d, valor * self.k, "", "transferencia", movimento=("Investimentos", "Resgate"), descricao=nome)
            ativos.append(dict(id=id_, nome=nome, classe=fixo, tipo=tipo, ticker="", instituicao=self.txt["banco2" if id_ in ("longo", "prefixado") else "banco"], indexador=indexador, taxa_contrato=taxa,
                               vencimento=vence.isoformat() if vence else "", finalidade=finalidade, liquidez=liquidez, data_inicio=comeco.isoformat(), ativo="nao" if id_ == "antigo" else "sim"))
        self.gravar("ativos.csv", ativos)
        self.gravar("classes_investimento.csv", [c | dict(alocacao_alvo={"Renda Fixa": "80", "Renda Variável": "20"}.get(c["classe"], "")) for c in self.ler("classes_investimento.csv")])
        self.gravar("movimentos_carteira.csv", sorted(movs, key=lambda m: (m["data"], m["id"])))

    def montar_metas(self) -> None:
        k, em = self.k, lambda n: mais_meses(self.hoje, n).isoformat()  # noqa: E731
        self.gravar("metas.csv", [
            dict(id="viagem", nome=self.txt["viagem"], tipo="", valor_alvo=f"{9000 * k:.2f}", valor_atual="", data_alvo=em(8), aporte_mensal=f"{340 * k:.2f}", ativo_vinculado="viagem", prioridade="1", status="ativo"),
            dict(id="notebook", nome=self.txt["notebook"], tipo="", valor_alvo=f"{6500 * k:.2f}", valor_atual=f"{4100 * k:.2f}", data_alvo=em(9), aporte_mensal=f"{300 * k:.2f}", ativo_vinculado="", prioridade="2", status="ativo"),
            dict(id="casa", nome=self.txt["casa"], tipo="", valor_alvo=f"{50000 * k:.2f}", valor_atual="", data_alvo=em(46), aporte_mensal=f"{1000 * k:.2f}", ativo_vinculado="prefixado", prioridade="3", status="ativo"),
            dict(id="curso", nome=self.txt["feita"], tipo="", valor_alvo=f"{2400 * k:.2f}", valor_atual=f"{2400 * k:.2f}", data_alvo=em(-2), aporte_mensal="", ativo_vinculado="", prioridade="", status="concluida",
                 observacao=self.txt["porque"], realizada_em=em(-3)),
        ])

    def montar_orcamento(self) -> None:
        futuro = "Futuro · Aportes"
        linhas = [("receita", "Salário e Trabalho", "Salário", SALARIO_NOVO), ("receita", "Autônomo e PJ", "Projetos e consultorias", 800),
                  ("despesa", "Moradia", "", 3500), ("despesa", "Alimentação", "Supermercado e Açougue", 1200), ("despesa", "Alimentação", "Feira e Hortifruti", 260), ("despesa", "Alimentação", "Padaria", 110),
                  ("despesa", "Alimentação", "Delivery", 280), ("despesa", "Alimentação", "Restaurantes, bares e cafés", 340), ("despesa", "Transporte", "", 660), ("despesa", "Saúde", "", 640), ("despesa", "Dívidas", "", 1720),
                  ("despesa", "Lazer e Entretenimento", "", 220), ("despesa", "Vestuário", "", 150), ("despesa", "Higiene e Limpeza", "", 210), ("despesa", "Pets", "", 140), ("despesa", "Outros", "", 120), ("despesa", "Educação", "", 160),
                  ("movimentacao", futuro, "Aporte na reserva de emergência", 520), ("movimentacao", futuro, "Aporte em metas e sonhos", 640), ("movimentacao", futuro, "Aporte em investimentos", 1000)]
        ini, novo = f"{self.inicio:%Y-%m-%d}", f"{mais_meses(self.inicio, 9):%Y-%m-%d}"
        base = [dict(tipo=t, categoria=c, subcategoria=s, valor_mensal=f"{v * self.k:.2f}", vigencia_inicio=ini, observacao="") for t, c, s, v in linhas]
        base.append(dict(base[3], valor_mensal=f"{1250 * self.k:.2f}", vigencia_inicio=novo))  # valor que mudou no meio do caminho
        self.gravar("orcamento.csv", base)

    def montar_contas(self) -> None:
        self.gravar("contas.csv", [dict(id=self.conta, instituicao=self.txt["banco"], apelido=self.txt["conta"], tipo="corrente", agencia="", conta_mascarada="", saldo_inicial=f"{20500 * self.k:.2f}",
                                        data_saldo_inicial=(self.inicio - timedelta(days=1)).isoformat(), ativa="sim")])
        self.gravar("cartoes.csv", [
            dict(id=self.cartoes[n], instituicao=self.txt[banco], apelido=self.txt[nome], bandeira="", final="", dia_fechamento=self.corte[n][0], dia_vencimento=self.corte[n][1],
                 limite=f"{limite * self.k:.2f}", conta_pagamento=self.conta, ativo="sim")
            for n, banco, nome, limite in ((1, "banco", "cartao", 12000), (2, "banco2", "cartao2", 6000))])

    # --- mercado ---

    def montar_mercado(self) -> None:
        import mercado

        comeco = self.inicio - timedelta(days=5)
        dias = [comeco + timedelta(days=i) for i in range((self.hoje - comeco).days + 1)]
        meses = [mais_meses(self.inicio, i) for i in range(MESES - 1)]
        if self.arq.moeda == "BRL":
            uteis = [d for d in dias if d.weekday() < 5]
            for nome in ("cdi", "selic"):
                mercado._gravar(mercado.MERCADO / f"{nome}.csv", ["data", "valor"], [dict(data=d.isoformat(), valor=f"{0.0531 - 0.000008 * i:.6f}") for i, d in enumerate(uteis)])
        else:
            mercado._gravar(mercado.MERCADO / "referencia.csv", ["data", "valor", "nome"], [dict(data=d.isoformat(), valor=f"{0.0082:.10f}", nome={"EUR": "€STR", "USD": "SOFR", "GBP": "SONIA"}.get(self.arq.moeda, "REF")) for d in dias])
        if self.brasil:
            mercado._gravar(mercado.MERCADO / "ipca.csv", ["data", "valor"], [dict(data=m.isoformat(), valor=f"{0.38 + 0.12 * ((i * 5) % 7 - 3) / 3:.2f}") for i, m in enumerate(meses)])
        else:
            mercado._gravar(mercado.MERCADO / "inflacao.csv", ["data", "valor", "nome"], [dict(data=m.isoformat(), valor=f"{128 * 1.0019 ** i:.2f}", nome="CPI" if self.arq.pais in ("GB", "US") else "IHPC") for i, m in enumerate(meses)])
        diaria, resumo = mercado.calcular(self.hoje)
        mercado._gravar(mercado.MERCADO / "rentabilidade_diaria.csv", mercado.COLUNAS_DIARIA, diaria)
        mercado._gravar(mercado.MERCADO / "rentabilidade_resumo.csv", mercado.COLUNAS_RESUMO, resumo)

    def criar(self) -> int:
        for i in range(MESES):
            self.montar_mes(mais_meses(self.inicio, i), i)
        self.montar_parceladas()
        self.montar_duvidas()
        self.montar_dividas()
        self.montar_investimentos()
        self.montar_metas()
        self.montar_orcamento()
        self.montar_contas()
        total = 0
        for n, faturas in self.fechar_faturas().items():
            for mes, linhas in faturas.items():
                total += self._gravar_mes(mes, self.txt["banco" if n == 1 else "banco2"], "fatura", linhas)
        for mes in sorted({l.data.replace(day=1) for l in self.extrato}):
            total += self._gravar_mes(mes, self.txt["banco"], "extrato", [l for l in self.extrato if l.data.replace(day=1) == mes])
        total += self.montar_manuais()
        self.montar_mercado()
        return total

    def _gravar_mes(self, mes: date, banco: str, origem: str, linhas: list) -> int:
        linhas = sorted(linhas, key=lambda l: l.data)
        self.n.numerar_ocorrencias(linhas)
        return self.n.gravar_csv(self.n.LANCAMENTOS / self.n.nome_arquivo(f"{mes:%Y-%m}", banco, origem), linhas)


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("pasta", type=Path)
    ap.add_argument("--idioma", default=PADRAO, choices=list(IDIOMAS))
    ap.add_argument("--arquivos", default=PADRAO, choices=list(IDIOMAS))
    ap.add_argument("--moeda", default="BRL", type=codigo_da_moeda)
    ap.add_argument("--pais", type=codigo_do_pais)
    ap.add_argument("--hoje", type=date.fromisoformat, default=date.today(), help="último dia com lançamentos")
    a = ap.parse_args(argv)
    pais = a.pais or ("BR" if a.moeda == "BRL" else "")
    if not pais:
        raise SystemExit("Falta --pais: fora do real não dá para supor o país.")
    if a.arquivos not in (PADRAO, a.idioma):
        raise SystemExit("Os arquivos ficam em português do Brasil ou no mesmo idioma da tela.")
    pasta = a.pasta.expanduser().resolve()
    if pasta.exists() and (not pasta.is_dir() or any(pasta.iterdir())):
        raise SystemExit(f"{pasta} já existe e não está vazia. Escolha uma pasta nova: a demonstração nunca escreve por cima de nada.")
    # os outros módulos leem a pasta e o idioma na importação: primeiro o perfil, depois eles
    os.environ["ECONOWISE_DADOS"] = str(pasta)
    gravar_perfil(pasta, Arquivos(a.arquivos, a.idioma, a.moeda, "Ana", pais=pais))
    import iniciar

    iniciar.iniciar("Ana", a.idioma, a.arquivos, a.moeda, pais)
    total = Demonstracao(a.hoje).criar()
    print(f"Demonstração pronta: {total} lançamentos inventados em {pasta}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
