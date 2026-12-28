import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { carregarIdioma, idiomaDaTela } from './lib/idioma'

await carregarIdioma()
document.documentElement.lang = idiomaDaTela()
// só agora: os textos e formatos dos outros módulos são montados na importação
const { default: App } = await import('./App.tsx')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
