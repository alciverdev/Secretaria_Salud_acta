import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
// @ts-expect-error — complemento propio en JavaScript
import { pdfTelefono } from './scripts/vite-pdf-telefono.mjs' // NOVEDAD:sin-senal-pdf

// https://vite.dev/config/
export default defineConfig({
  plugins: [pdfTelefono(), react(), tailwindcss()],
  // en desarrollo la API (npm run server) corre en el puerto 4000
  server: { proxy: { '/api': 'http://localhost:4000' } },
})
