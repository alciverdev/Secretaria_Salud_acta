import { API, leerToken } from './api.ts'

// «Evidencias de las visitas»: fotos con la marca de agua de la georreferencia. La marca la pone la app al tomar o cargar la foto
// (coordenadas, municipio, fecha y hora, número del acta y establecimiento) y la foto se achica antes de subir.
// De dónde salen las coordenadas: las que guardó la cámara en la foto (EXIF); si no las trae, el GPS del celular al tomarla
// con «Tomar foto»; y si es una foto de la galería sin ubicación, el punto marcado de la visita.

export interface Evidencia {
  id: number
  actaId: number
  lat: number | null
  lng: number | null
  precision: number | null
  municipio: string | null
  tomada: string | null
  creado: string
}
export interface Posicion {
  lat: number
  lng: number
  precision: number | null
}
export type Origen = 'foto' | 'gps' | 'visita'

const cache = new Map<number, Promise<string>>()
/** La foto (cifrada en el servidor) como dirección local para <img>; se baja una sola vez. */
export function urlFoto(id: number): Promise<string> {
  let p = cache.get(id)
  if (!p) {
    p = fetch(`${API}/api/evidencias/${id}/imagen`, { headers: { authorization: `Bearer ${leerToken()}` } }).then(async (r) => {
      if (!r.ok) throw new Error('No se pudo abrir la foto.')
      return URL.createObjectURL(await r.blob())
    })
    p.catch(() => cache.delete(id))
    cache.set(id, p)
  }
  return p
}
export const olvidarFoto = (id: number) => cache.delete(id)

/** Dónde estoy ahora (GPS). null si no hay permiso o no responde. */
export function posicionActual(espera = 15000): Promise<Posicion | null> {
  return new Promise((ok) => {
    if (!('geolocation' in navigator)) return ok(null)
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, precision: Math.round(p.coords.accuracy) }),
      () => ok(null),
      { enableHighAccuracy: true, timeout: espera, maximumAge: 30000 },
    )
  })
}

/** La ubicación y la fecha que la cámara guardó dentro de la foto (EXIF de un JPG), si las trae. */
export async function leerExif(archivo: Blob): Promise<{ pos: Posicion | null; fecha: Date | null }> {
  const nada = { pos: null, fecha: null }
  try {
    const v = new DataView(await archivo.slice(0, 262144).arrayBuffer())
    if (v.getUint16(0) !== 0xffd8) return nada
    let p = 2
    while (p + 4 <= v.byteLength) {
      const marca = v.getUint16(p)
      if ((marca & 0xff00) !== 0xff00 || marca === 0xffda) break
      // APP1 con «Exif\0\0»
      if (marca === 0xffe1 && v.getUint32(p + 4) === 0x45786966) return tiff(v, p + 10)
      p += 2 + v.getUint16(p + 2)
    }
  } catch {
    /* foto sin EXIF o dañada: se usa otra fuente */
  }
  return nada
}

function tiff(v: DataView, t: number): { pos: Posicion | null; fecha: Date | null } {
  const le = v.getUint16(t) === 0x4949
  const u16 = (o: number) => v.getUint16(t + o, le)
  const u32 = (o: number) => v.getUint32(t + o, le)
  const entradas = (ifd: number) => {
    const m = new Map<number, number>()
    const n = u16(ifd)
    for (let i = 0; i < n; i++) m.set(u16(ifd + 2 + i * 12), ifd + 2 + i * 12)
    return m
  }
  const texto = (e: number) => {
    const n = u32(e + 4)
    const o = n <= 4 ? e + 8 : u32(e + 8)
    let s = ''
    for (let i = 0; i < n; i++) {
      const c = v.getUint8(t + o + i)
      if (!c) break
      s += String.fromCharCode(c)
    }
    return s
  }
  const racional = (o: number) => u32(o) / (u32(o + 4) || 1)
  const grados = (e: number) => {
    const o = u32(e + 8)
    return racional(o) + racional(o + 8) / 60 + racional(o + 16) / 3600
  }
  const ifd0 = entradas(u32(4))
  let pos: Posicion | null = null
  const gpsE = ifd0.get(0x8825)
  if (gpsE != null) {
    const g = entradas(u32(gpsE + 8))
    const latE = g.get(2)
    const lngE = g.get(4)
    if (latE != null && lngE != null) {
      let lat = grados(latE)
      let lng = grados(lngE)
      if (g.has(1) && texto(g.get(1)!).startsWith('S')) lat = -lat
      if (g.has(3) && texto(g.get(3)!).startsWith('W')) lng = -lng
      const err = g.get(0x1f)
      if (Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180)
        pos = { lat, lng, precision: err != null ? Math.round(racional(u32(err + 8))) || null : null }
    }
  }
  let fecha: Date | null = null
  const exE = ifd0.get(0x8769)
  if (exE != null) {
    const ex = entradas(u32(exE + 8))
    const d = ex.get(0x9003) ?? ex.get(0x9004)
    const m = d != null ? /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(texto(d)) : null
    if (m) {
      const off = ex.has(0x9011) ? texto(ex.get(0x9011)!) : ''
      // sin zona en la foto: se toma la hora de Colombia
      const f = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${/^[+-]\d{2}:\d{2}$/.test(off) ? off : '-05:00'}`)
      if (!Number.isNaN(f.getTime()) && f.getTime() <= Date.now() + 86400000) fecha = f
    }
  }
  return { pos, fecha }
}

async function imagenDe(archivo: Blob): Promise<CanvasImageSource & { width: number; height: number }> {
  try {
    // respeta la orientación de la foto del celular
    return await createImageBitmap(archivo, { imageOrientation: 'from-image' })
  } catch {
    const url = URL.createObjectURL(archivo)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      return img
    } catch {
      throw new Error('Este dispositivo no pudo abrir esa foto. Usa una foto JPG o PNG.')
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

/** Achica la foto (máximo 1600 px) y le pone abajo la marca de agua con las líneas dadas. Devuelve un JPG (data URL). */
export async function prepararFoto(archivo: Blob, lineas: string[], calidad = 0.82): Promise<string> {
  const img = await imagenDe(archivo)
  const MAX = 1600
  const escala = Math.min(1, MAX / Math.max(img.width, img.height))
  const w = Math.round(img.width * escala)
  const h = Math.round(img.height * escala)
  const lienzo = document.createElement('canvas')
  lienzo.width = w
  lienzo.height = h
  const ctx = lienzo.getContext('2d')
  if (!ctx) throw new Error('Este dispositivo no pudo preparar la foto.')
  ctx.drawImage(img, 0, 0, w, h)
  // marca de agua: franja oscura con las líneas en blanco
  const letra = Math.max(14, Math.round(w / 46))
  const alto = Math.round(lineas.length * letra * 1.35 + letra)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.58)'
  if (lineas.length) ctx.fillRect(0, h - alto, w, alto) // NOVEDAD:sin-senal-fotos: sin líneas (acta aún sin número) la marca se pone al subir
  ctx.fillStyle = '#ffffff'
  ctx.textBaseline = 'top'
  lineas.forEach((t, i) => {
    ctx.font = `${i === 0 ? '700' : '500'} ${letra}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`
    ctx.fillText(t, Math.round(letra * 0.6), h - alto + Math.round(letra * 0.5) + Math.round(i * letra * 1.35), w - letra)
  })
  return lienzo.toDataURL('image/jpeg', calidad)
}

/** Fecha y hora cortas de Colombia: «05/11/2026, 3:42 p. m.» */
export const fechaCorta = (d: Date | string) =>
  new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(d))

const ORIGEN: Record<Origen, string> = { foto: '', gps: '', visita: ' · punto de la visita' }

/** Las líneas de la marca de agua. */
export function lineasMarca({ numero, establecimiento, pos, origen, municipio, cuando, quien }: { numero: string | null; establecimiento: string; pos: Posicion | null; origen?: Origen; municipio: string; cuando: Date; quien: string }) {
  return [
    `${numero ?? 'Acta en borrador'} · ${establecimiento || 'Sin nombre'}`,
    pos ? `Lat ${pos.lat.toFixed(6)}  Lon ${pos.lng.toFixed(6)}${pos.precision ? `  (±${pos.precision} m)` : ''}${origen ? ORIGEN[origen] : ''}` : 'Sin ubicación del GPS',
    `${municipio ? `${municipio}, Cesar · ` : ''}${fechaCorta(cuando)}`,
    `${quien} · Secretaría de Salud Departamental del Cesar`,
  ]
}
