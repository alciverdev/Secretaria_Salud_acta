// Construye la app de Android PARA UN CLIENTE, sin importar dónde esté su servidor (Vercel, Hostinger, AWS, un VPS…).
// La dirección de la API se mete en la app al construirla; el cliente solo recibe el archivo.
//
//   node scripts/build-movil.mjs --api https://actas.cliente.com --name "Actas Salud" --id co.gov.cliente.actas [--version 1.2 --code 3]
//
// Deja el APK en server/descargas/<id>.apk (la API lo sirve en /descargas/<id>.apk para bajarlo por internet o ponerlo en un enlace).
// Es un APK que se instala directo en el celular. Para Play Store / App Store hay que firmar con tu llave: ver movil/LEEME.md.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d }
const api = (arg('api') ?? '').replace(/\/$/, '')
const name = arg('name', 'Actas')
const id = arg('id', 'co.gov.secretariasalud.actas')
const version = arg('version', '1.0')
const code = arg('code', '1')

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

  run('npm', ['run', 'build'], root, { VITE_API_URL: api })
  run('npx', ['cap', 'sync', 'android'])
  run(`"${path.join(android, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew')}"`, ['assembleDebug'], android)

  const apk = path.join(android, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk')
  const out = path.join(root, 'server', 'descargas')
  fs.mkdirSync(out, { recursive: true })
  fs.copyFileSync(apk, path.join(out, `${id}.apk`))
  console.log(`\nListo: ${path.join(out, `${id}.apk`)}\nSe baja desde: ${api}/descargas/${id}.apk (si la API de ese cliente tiene el archivo en su carpeta server/descargas)`)
} finally {
  for (const [f, text] of originals) fs.writeFileSync(f, text)
}
