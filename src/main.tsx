import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { MarcaConsolaLimpia, iniciarRecargaAssets } from './lib/consolaLimpia.tsx'
import { ControlProvider, PorPausa } from './lib/control.tsx'
import { GuiaProvider } from './lib/guia.tsx'
import { SesionProvider } from './lib/sesion.tsx'

iniciarRecargaAssets() // NOVEDAD:consola-limpia (solo actúa si está aprobada)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ControlProvider>
      <MarcaConsolaLimpia />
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
