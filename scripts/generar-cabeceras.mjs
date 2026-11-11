// NOVEDAD:csp-estricta — imprime los bloques equivalentes de la política estricta (shared/seguridad.js) para cada hosting. NO escribe nada del proyecto:
//   node scripts/generar-cabeceras.mjs                     imprime todo en pantalla
//   node scripts/generar-cabeceras.mjs --escribir salida   además guarda un archivo por bloque en la carpeta «salida» (la que indiques)
//   --api https://api.cliente.com                          origen de la API para la APK (si no, se lee VITE_API_URL)
import fs from 'node:fs'
import path from 'node:path'
import { CSP_ESTRICTA, cspComoTexto } from '../shared/seguridad.js'

const arg = (n) => {
  const i = process.argv.indexOf(n)
  return i >= 0 ? process.argv[i + 1] : undefined
}
const api = (arg('--api') ?? process.env.VITE_API_URL ?? '').replace(/\/$/, '')
const salida = arg('--escribir')
const REAL = `${CSP_ESTRICTA}; frame-ancestors 'none'` // para cuando se active de verdad (frame-ancestors solo vale en la cabecera real)
const apk = cspComoTexto(api ? { 'connect-src': [api] } : {}) // la APK llama a la API de otro origen; <meta> no admite frame-ancestors ni Report-Only

const bloques = {
  'vercel.json.txt': `// dentro de headers[] → headers de la regla "/((?!api/|descargas/).*)" (modo solo avisar)\n{ "key": "Content-Security-Policy-Report-Only", "value": ${JSON.stringify(CSP_ESTRICTA)} }\n`,
  'htaccess.txt': `# .htaccess (Hostinger / Apache, con mod_headers)\n<IfModule mod_headers.c>\n  Header always set Content-Security-Policy-Report-Only "${CSP_ESTRICTA}"\n</IfModule>\n`,
  'nginx.txt': `# dentro de server { } o location / { }\nadd_header Content-Security-Policy-Report-Only "${CSP_ESTRICTA}" always;\n`,
  'apk-meta.html': `<!-- index.html de la APK (Capacitor). OJO: una <meta> NO puede ser «solo avisar»: esta SÍ bloquea. Probar antes en un equipo. -->\n<meta http-equiv="Content-Security-Policy" content="${apk}" />\n`,
  'csp-real.txt': `# Cuando se decida activarla de verdad (cabecera Content-Security-Policy, con frame-ancestors)\n${REAL}\n`,
}

for (const [nombre, texto] of Object.entries(bloques)) {
  console.log(`\n===== ${nombre} =====\n${texto}`)
  if (salida) {
    fs.mkdirSync(salida, { recursive: true })
    fs.writeFileSync(path.join(salida, nombre), texto)
  }
}
if (!api) console.log('\n(Sin --api ni VITE_API_URL: la <meta> de la APK solo lleva connect-src \'self\'; añade el origen de la API.)')
