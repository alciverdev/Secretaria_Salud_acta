import crypto from 'node:crypto'

// Cifrado de los archivos de identidad (cédula y fotos) antes de guardarlos en la base: AES-256-GCM.
// La llave sale de ARCHIVOS_KEY (variable propia, recomendada). Sin ella se deriva de JWT_SECRET: si esa cambia, los archivos guardados
// ya no se podrán abrir, por eso conviene tener ARCHIVOS_KEY fija desde el principio.
const llave = () => {
  const base = process.env.ARCHIVOS_KEY || process.env.JWT_SECRET
  if (!base || base.length < 32) throw Object.assign(new Error('Falta ARCHIVOS_KEY (o JWT_SECRET) para cifrar los archivos.'), { status: 503, expose: true })
  return crypto.createHash('sha256').update(`archivos:${base}`).digest()
}

/** Buffer → Buffer cifrado (versión · iv · etiqueta · datos) */
export function cifrar(datos) {
  const iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv('aes-256-gcm', llave(), iv)
  const cuerpo = Buffer.concat([c.update(datos), c.final()])
  return Buffer.concat([Buffer.from([1]), iv, c.getAuthTag(), cuerpo])
}

export function descifrar(guardado) {
  if (guardado[0] !== 1) throw new Error('Archivo con formato desconocido.')
  const iv = guardado.subarray(1, 13)
  const etiqueta = guardado.subarray(13, 29)
  const d = crypto.createDecipheriv('aes-256-gcm', llave(), iv)
  d.setAuthTag(etiqueta)
  return Buffer.concat([d.update(guardado.subarray(29)), d.final()])
}

/** Texto corto cifrado (para la contraseña del correo en el contenido de la app). */
export const cifrarTexto = (t) => cifrar(Buffer.from(String(t))).toString('base64')
export const descifrarTexto = (b64) => descifrar(Buffer.from(String(b64), 'base64')).toString()
