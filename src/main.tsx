import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ControlProvider, PorPausa } from './lib/control.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ControlProvider>
      <PorPausa>
        <App />
      </PorPausa>
    </ControlProvider>
  </StrictMode>,
)
