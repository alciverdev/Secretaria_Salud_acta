// Construye la app de Android PARA UN CLIENTE, sin importar dónde esté su servidor (Vercel, Hostinger, AWS, un VPS…).
// La dirección de la API se mete en la app al construirla; el cliente solo recibe el archivo.
//
//   node scripts/build-movil.mjs --api https://actas.cliente.com --name "Secretaría Salud" --id co.gov.cliente.actas [--version 1.2 --code 3]
//
// Deja el APK en server/descargas/<id>.apk (la API lo sirve en /descargas/<id>.apk para bajarlo por internet o ponerlo en un enlace).
// Es un APK que se instala directo en el celular, de PUBLICACIÓN (sin depuración) y firmado con la llave propia, que vive fuera del
// proyecto: --llave <ruta del .properties> o la variable ACTAS_LLAVE (por defecto ~/.civersoft/llaves/actas-salud-release.properties).
// --debug construye la de pruebas (firmada con la llave de depuración) solo para probar en el emulador.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d }
const api = (arg('api') ?? '').replace(/\/$/, '')
const name = arg('name', 'Secretaría Salud')
const id = arg('id', 'co.gov.secretariasalud.actas')
const version = arg('version', '1.0')
const code = arg('code', '1')
const depuracion = process.argv.includes('--debug')
const llave = arg('llave', process.env.ACTAS_LLAVE || path.join(os.homedir(), '.civersoft', 'llaves', 'actas-salud-release.properties'))
if (!depuracion && !fs.existsSync(llave)) { console.error(`No está la llave de firma (${llave}). Sin ella no se puede publicar la app; ver movil/LEEME.md.`); process.exit(1) }

if (!/^https:\/\/[^\s/]+(\/[^\s]*)?$/.test(api)) { console.error('Falta --api con la dirección https de la API del cliente (ej. https://actas.cliente.com).'); process.exit(1) }
if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(id)) { console.error('--id no es válido (ej. co.gov.cliente.actas).'); process.exit(1) }
if (!/^[^<>&"']{1,40}$/.test(name)) { console.error('--name no es válido (hasta 40 caracteres, sin < > & " \').'); process.exit(1) }

const root = path.resolve(import.meta.dirname, '..')
const android = path.join(root, 'movil', 'android')
const gradle = path.join(android, 'app', 'build.gradle')
const strings = path.join(android, 'app', 'src', 'main', 'res', 'values', 'strings.xml')
const originals = new Map([gradle, strings].map((f) => [f, fs.readFileSync(f, 'utf8')]))

const run = (cmd, args, cwd = root, env = {}) => {
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: true, env: { ...process.env, ...env } })
  if (r.status !== 0) throw new Error(`Falló: ${cmd} ${args.join(' ')}`)
}

try {
  // Datos del cliente en los archivos de Android (se restauran al terminar, haya salido bien o mal)
  fs.writeFileSync(gradle, originals.get(gradle).replace(/applicationId ".*"/, `applicationId "${id}"`).replace(/versionCode \d+/, `versionCode ${code}`).replace(/versionName ".*"/, `versionName "${version}"`))
  fs.writeFileSync(strings, originals.get(strings).replace(/(name="(?:app_name|title_activity_main)">)[^<]*/g, `$1${name}`).replace(/(name="(?:package_name|custom_url_scheme)">)[^<]*/g, `$1${id}`))

  run('npm', ['run', 'build'], root, { VITE_API_URL: api, VITE_APK_VERSION: version, VITE_APK_CODE: String(code) })
  // la web lleva la app publicada (public/app): esa carpeta NO va dentro de la app (si no, cada APK cargaría al anterior adentro)
  fs.rmSync(path.join(root, 'dist', 'app'), { recursive: true, force: true })
  // los modelos de la validación de identidad (~50 MB) tampoco: la app los pide al servidor del cliente solo cuando los usa
  fs.rmSync(path.join(root, 'dist', 'modelos'), { recursive: true, force: true })
  run('npx', ['cap', 'sync', 'android'])
  run(`"${path.join(android, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew')}"`, [depuracion ? 'assembleDebug' : 'assembleRelease'], android, depuracion ? {} : { ACTAS_LLAVE: llave })

  // El APK va a la carpeta pública de la web (public/app): viaja con el código en cada despliegue (también los automáticos de git)
  // y lo sirve cualquier servidor como archivo normal, sin pasar por la API. apk.json le dice a la web qué archivo es y cuánto pesa.
  const apk = depuracion ? path.join(android, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk') : path.join(android, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk')
  const out = path.join(root, 'public', 'app')
  fs.mkdirSync(out, { recursive: true })
  for (const f of fs.readdirSync(out)) if (f.endsWith('.apk')) fs.rmSync(path.join(out, f)) // solo la versión actual
  // sin puntos de más en el nombre (2.2 → v2-2): con «secretaria-salud-2.2.apk» WhatsApp y el instalador de Android no reconocen el .apk
  const archivo = `secretaria-salud-v${String(version).replace(/\./g, '-')}.apk`
  fs.copyFileSync(apk, path.join(out, archivo))
  // y también en la carpeta de descargas del servidor (como antes, mientras no se apruebe «App publicada junto con la web»)
  const delServidor = path.join(root, 'server', 'descargas')
  fs.mkdirSync(delServidor, { recursive: true })
  fs.copyFileSync(apk, path.join(delServidor, `${id}.apk`))
  fs.writeFileSync(path.join(out, 'apk.json'), JSON.stringify({ file: archivo, size: fs.statSync(apk).size, version, code: Number(code), creado: new Date().toISOString() }, null, 2) + '\n')
  console.log(`\nListo: ${path.join(out, archivo)}\nSe publica con el siguiente despliegue y se baja desde la web: /app/${archivo} (botón «Descargar app»).`)
} finally {
  for (const [f, text] of originals) fs.writeFileSync(f, text)
}
