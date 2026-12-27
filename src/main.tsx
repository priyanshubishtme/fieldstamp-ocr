import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Studio } from './Studio'
import { ExperimentalOcr } from './ExperimentalOcr'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/^\/experimental\/?$/.test(window.location.pathname) ? <ExperimentalOcr /> : <Studio />}
  </StrictMode>,
)
