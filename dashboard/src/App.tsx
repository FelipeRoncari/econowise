import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { DadosProvider } from '@/dados/contexto'
import { Layout } from '@/componentes/Layout'
import VisaoGeral from '@/paginas/VisaoGeral'
import Receitas from '@/paginas/Receitas'
import Despesas from '@/paginas/Despesas'
import Orcamento from '@/paginas/Orcamento'
import Cartoes from '@/paginas/Cartoes'
import Dividas from '@/paginas/Dividas'
import Metas from '@/paginas/Metas'
import Investimentos from '@/paginas/Investimentos'
import Categorias from '@/paginas/Categorias'
import Lancamentos from '@/paginas/Lancamentos'

export default function App() {
  return (
    <DadosProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<VisaoGeral />} />
            <Route path="receitas" element={<Receitas />} />
            <Route path="despesas" element={<Despesas />} />
            <Route path="orcamento" element={<Orcamento />} />
            <Route path="cartoes" element={<Cartoes />} />
            <Route path="dividas" element={<Dividas />} />
            <Route path="metas" element={<Metas />} />
            <Route path="investimentos" element={<Investimentos />} />
            <Route path="categorias" element={<Categorias />} />
            <Route path="lancamentos" element={<Lancamentos />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </DadosProvider>
  )
}
