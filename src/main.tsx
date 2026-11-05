import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ControlProvider, PorPausa } from './lib/control.tsx'
import { GuiaProvider } from './lib/guia.tsx'
import { SesionProvider } from './lib/sesion.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ControlProvider>
      <PorPausa>
        <SesionProvider>
          <GuiaProvider>
            <App />
          </GuiaProvider>
        </SesionProvider>
      </PorPausa>
    </ControlProvider>
  </StrictMode>,
)
