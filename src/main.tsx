import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { MarcaAvisoConsola, MarcaConsolaLimpia, iniciarAvisoConsola, iniciarRecargaAssets } from './lib/consolaLimpia.tsx'
import { ControlProvider, PorPausa } from './lib/control.tsx'
import { GuiaProvider } from './lib/guia.tsx'
import { SesionProvider } from './lib/sesion.tsx'

iniciarRecargaAssets() // NOVEDAD:consola-limpia (solo actúa si está aprobada)
iniciarAvisoConsola() // NOVEDAD:consola-aviso (solo imprime si está aprobada)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ControlProvider>
      <MarcaConsolaLimpia />
      <MarcaAvisoConsola />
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
