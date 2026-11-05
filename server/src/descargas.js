import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Carpeta de las apps móviles para bajar por internet (server/descargas, o DESCARGAS_DIR). Solo .apk y .aab con nombre simple.
export const DESCARGAS = process.env.DESCARGAS_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'descargas')
export const NOMBRE_OK = /^[A-Za-z0-9._-]{1,120}\.(apk|aab)$/

/** El APK más reciente disponible: { file, size } o null si no hay. */
export function ultimoApk() {
  try {
    const l = fs.readdirSync(DESCARGAS).filter((f) => f.endsWith('.apk') && NOMBRE_OK.test(f)).map((f) => ({ file: f, size: fs.statSync(path.join(DESCARGAS, f)).size, t: fs.statSync(path.join(DESCARGAS, f)).mtimeMs }))
    l.sort((a, b) => b.t - a.t)
    return l[0] ? { file: l[0].file, size: l[0].size } : null
  } catch {
    return null
  }
}
