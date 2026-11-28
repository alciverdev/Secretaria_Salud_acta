import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { FileOpener } from '@capacitor-community/file-opener'
import { API, cabeceraSin404, leerToken } from './api.ts'
import { anotarArchivo, marcarCopia, motor, sinSenalActivo } from './sinSenal.ts' // NOVEDAD:sin-senal-lectura

// «Ver y descargar archivos en la app del celular» (app-abrir-archivos): en la web se abre/descarga con el navegador; en la app
// del celular el WebView no abre direcciones blob:, así que el archivo se guarda en el celular y se abre con su visor (PDF, imagen).

const aBase64 = (blob: Blob) =>
  new Promise<string>((ok, mal) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result).split(',')[1] ?? '')
    r.onerror = () => mal(r.error)
    r.readAsDataURL(blob)
  })

/** Trae un archivo protegido (con la sesión). null si no existe o no se puede. */
export async function traerArchivo(ruta: string): Promise<Blob | null> {
  if (sinSenalActivo()) return conCopia(ruta) // NOVEDAD:sin-senal-lectura
  const r = await fetch(`${API}/api${ruta}`, { headers: { authorization: `Bearer ${leerToken()}`, ...cabeceraSin404() } }).catch(() => null)
  if (!r?.ok) return null
  if (r.status === 204) return null // NOVEDAD:consola-limpia: «sin archivo»
  return r.blob()
}

/** NOVEDAD:sin-senal-lectura: el documento del servidor y, si falla la señal, el que ya se había descargado en este teléfono. */
async function conCopia(ruta: string): Promise<Blob | null> {
  const token = leerToken()
  try {
    const { datos, copia } = await motor.pedir<Blob | null>(ruta, token, async (signal) => {
      const r = await fetch(`${API}/api${ruta}`, { headers: { authorization: `Bearer ${token}`, ...cabeceraSin404() }, signal })
      if (!r.ok) throw Object.assign(new Error('No disponible.'), { status: r.status })
      return r.status === 204 ? null : r.blob()
    })
    if (copia) marcarCopia(datos) // quien lo abre avisa que es la copia guardada (esCopia)
    return datos
  } catch {
    return null
  }
}

/**
 * Muestra el archivo. nativa (con la novedad aprobada): lo guarda en el celular y lo abre con la app que tenga para ese tipo.
 * Web: descarga con su nombre (descargar) o lo abre en otra pestaña.
 */
export async function abrirArchivo(blob: Blob, nombre: string, { descargar = false, nativo = true } = {}) {
  if (nativo && Capacitor.isNativePlatform()) {
    // una app del celular de antes (sin estas piezas) no puede abrir archivos: hay que actualizarla
    if (!Capacitor.isPluginAvailable('FileOpener') || !Capacitor.isPluginAvailable('Filesystem'))
      throw new Error('Para ver archivos en el celular, actualiza la app (botón «Actualizar» o descárgala de nuevo desde la web).')
    const limpio = nombre.replace(/[^\w.-]+/g, '_')
    if (sinSenalActivo()) anotarArchivo(limpio) // NOVEDAD:sin-senal-lectura: se borra al cerrar la sesión
    const { uri } = await Filesystem.writeFile({ path: limpio, data: await aBase64(blob), directory: Directory.Cache })
    try {
      await FileOpener.open({ filePath: uri, contentType: blob.type || 'application/pdf', openWithDefault: true })
    } catch {
      throw new Error('No hay una app en el celular para abrir este archivo. Instala un lector de PDF (por ejemplo Google Drive o Adobe Acrobat).')
    }
    return
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  if (descargar) a.download = nombre
  a.target = '_blank'
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
