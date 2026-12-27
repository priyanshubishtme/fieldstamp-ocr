import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Studio } from './Studio'
import '@fontsource-variable/inter/latin.css'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Studio />
  </StrictMode>,
)
