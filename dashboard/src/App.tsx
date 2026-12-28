import { BrowserRouter, Route, Routes } from 'react-router'
import { DadosProvider } from '@/dados/contexto'
import { Layout, PAGINAS } from '@/componentes/Layout'
import VisaoGeral from '@/paginas/VisaoGeral'
import EmConstrucao from '@/paginas/EmConstrucao'
import Receitas from '@/paginas/Receitas'
import Despesas from '@/paginas/Despesas'

export default function App() {
  return (
    <DadosProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<VisaoGeral />} />
            <Route path="receitas" element={<Receitas />} />
            <Route path="despesas" element={<Despesas />} />
            {PAGINAS.filter((p) => !['/', '/receitas', '/despesas'].includes(p.rota)).map((p) => (
              <Route key={p.rota} path={p.rota.slice(1)} element={<EmConstrucao titulo={p.nome} />} />
            ))}
          </Route>
        </Routes>
      </BrowserRouter>
    </DadosProvider>
  )
}
