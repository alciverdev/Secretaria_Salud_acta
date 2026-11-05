import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // en desarrollo la API (npm run server) corre en el puerto 4000
  server: { proxy: { '/api': 'http://localhost:4000' } },
})
