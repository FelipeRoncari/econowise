import { NavLink, Outlet } from 'react-router'
import { ArrowDown, ArrowUp, CreditCard, LayoutGrid, List, PieChart, ReceiptText, Tag, Target, TrendingUp } from 'lucide-react'
import { useDados } from '@/dados/contexto'
import { t, tn } from '@/lib/idioma'

export const PAGINAS = [
  { rota: '/', nome: t('Visão Geral'), icone: LayoutGrid },
  { rota: '/receitas', nome: t('Receitas'), icone: ArrowDown },
  { rota: '/despesas', nome: t('Despesas'), icone: ArrowUp },
  { rota: '/orcamento', nome: t('Orçamento'), icone: PieChart },
  { rota: '/cartoes', nome: t('Cartões e Parcelas'), icone: CreditCard },
  { rota: '/dividas', nome: t('Dívidas'), icone: ReceiptText },
  { rota: '/metas', nome: t('Metas e Sonhos'), icone: Target },
  { rota: '/investimentos', nome: t('Investimentos'), icone: TrendingUp },
  { rota: '/categorias', nome: t('Categorias e Classes'), icone: Tag, separador: true },
  { rota: '/lancamentos', nome: t('Lançamentos'), icone: List },
]

function Logo() {
  return (
    <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="#2563eb" strokeWidth="2.6" />
      <circle cx="12" cy="12" r="3.6" fill="#35e0a7" />
    </svg>
  )
}

export function Layout() {
  const { dados } = useDados()
  const nome = dados.nome || t('Você')
  const contas = dados.contas.filter((c) => c.ativa === 'sim').length
  const cartoes = dados.cartoes.filter((c) => c.ativo === 'sim').length
  return (
    <div className="flex min-h-screen bg-[#f4f5fa] text-[#1f2937]">
      <aside className="sticky top-0 flex h-screen w-[240px] shrink-0 flex-col gap-7 bg-[#1f2937] px-4 py-6">
        <div className="flex flex-col gap-2 px-2">
          <div className="flex items-center gap-2.5">
            <Logo />
            <span className="text-[20px] font-bold tracking-tight text-white">EconoWise</span>
          </div>
          <p className="m-0 text-[12px] leading-snug text-[#94a3b8]">{t('Administre suas finanças com sabedoria, tudo em um único lugar.')}</p>
        </div>
        <nav aria-label={t('Principal')} className="flex flex-col gap-1">
          {PAGINAS.map((p) => (
            <div key={p.rota}>
              {p.separador && <div role="separator" className="mx-1.5 my-2 h-px bg-[#374151]" />}
              <NavLink to={p.rota} end className="nv">
                <p.icone size={20} strokeWidth={1.8} aria-hidden />
                <span>{p.nome}</span>
              </NavLink>
            </div>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-2.5 rounded-[14px] border border-[#374151] p-3.5">
          <div className="text-[12px] font-semibold text-[#94a3b8]">{t('Perfil')}</div>
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#2563eb] text-[13px] font-semibold text-white">{nome[0].toUpperCase()}</span>
            <span className="text-[13.5px] leading-tight font-medium text-[#e2e8f0]">
              {nome}
              <br />
              <span className="text-[12px] text-[#94a3b8]">
                {tn(contas, '{n} conta', '{n} contas')} · {tn(cartoes, '{n} cartão', '{n} cartões')}
              </span>
            </span>
          </div>
        </div>
      </aside>
      <main className="flex min-w-0 flex-1 flex-col gap-5 px-8 pt-7 pb-10">
        <Outlet />
      </main>
    </div>
  )
}
