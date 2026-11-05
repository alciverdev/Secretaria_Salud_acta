import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef } from 'react'
import { useNovedad } from '../lib/novedad.ts'

// Mapa con OpenStreetMap (sin llave ni costo). Otra fuente de mapas: VITE_TILES_URL al construir (p. ej. un proveedor pagado para mucho uso).
const TILES = import.meta.env.VITE_TILES_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const COLOMBIA: L.LatLngTuple = [4.6, -74.08]

export interface Punto {
  id: number | string
  lat: number
  lng: number
  /** Líneas del globo al tocar el punto (se muestran como texto, nunca como HTML). */
  lineas: string[]
  color?: string
}

interface Props {
  puntos: Punto[]
  /** El punto que se está marcando para la visita nueva. */
  marcado?: { lat: number; lng: number } | null
  onMarcar?: (lat: number, lng: number) => void
  /** Mi ubicación en tiempo real. */
  yo?: { lat: number; lng: number; precision: number } | null
  /** Centra el mapa en mí la primera vez que llega la ubicación. */
  centrarEnMi?: boolean
  /** «Mapa de visitas»: los puntos como alfileres */
  alfiler?: boolean
  /** ir a ese punto y abrir su globo (n cambia en cada toque, aunque sea el mismo punto) */
  foco?: { id: number | string; n: number } | null
  className?: string
}

const globo = (lineas: string[]) => {
  const div = document.createElement('div')
  lineas.forEach((t, i) => {
    const p = document.createElement(i === 0 ? 'strong' : 'div')
    p.textContent = t
    div.appendChild(p)
  })
  return div
}

/** Alfiler: cabeza redonda del color de la persona y aguja negra; la punta marca el sitio exacto. */
const iconoAlfiler = (color: string, grande = false) => {
  const e = grande ? 1.25 : 1
  return L.divIcon({
    className: '',
    html: `<svg width="${28 * e}" height="${42 * e}" viewBox="0 0 28 42" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><line x1="14" y1="19" x2="14" y2="40" stroke="#111827" stroke-width="2.6" stroke-linecap="round"/><circle cx="14" cy="12" r="9.5" fill="${color}" stroke="#111827" stroke-width="2.6"/><circle cx="11" cy="9" r="2.6" fill="#fff" fill-opacity=".55"/></svg>`,
    iconSize: [28 * e, 42 * e],
    iconAnchor: [14 * e, 40 * e],
    popupAnchor: [0, -34 * e],
  })
}

export default function Mapa({ puntos, marcado, onMarcar, yo, centrarEnMi, alfiler, foco, className = '' }: Props) {
  const caja = useRef<HTMLDivElement>(null)
  const mapa = useRef<L.Map | null>(null)
  const capaPuntos = useRef<L.LayerGroup | null>(null)
  const capaYo = useRef<L.LayerGroup | null>(null)
  const pin = useRef<L.Layer | null>(null)
  const marcadores = useRef(new Map<number | string, L.Marker | L.CircleMarker>())
  const centrado = useRef(false)
  const marcar = useRef(onMarcar)
  // «Créditos y licencias»: el crédito de OpenStreetMap completo y con su enlace; «App accesible»: el mapa con nombre
  const credito = useNovedad('legal-licencias')
  const accesible = useNovedad('app-accesible')
  const creditoInicial = useRef(credito)
  useEffect(() => {
    marcar.current = onMarcar
  }, [onMarcar])

  useEffect(() => {
    if (!caja.current) return
    const m = L.map(caja.current, { zoomControl: true }).setView(COLOMBIA, 6)
    L.tileLayer(TILES, { maxZoom: 19, attribution: creditoInicial.current ? '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">colaboradores de OpenStreetMap</a>' : '&copy; OpenStreetMap' }).addTo(m)
    capaPuntos.current = L.layerGroup().addTo(m)
    capaYo.current = L.layerGroup().addTo(m)
    m.on('click', (e: L.LeafletMouseEvent) => marcar.current?.(e.latlng.lat, e.latlng.lng))
    mapa.current = m
    // el contenedor puede cambiar de tamaño al cargar la página
    const ro = new ResizeObserver(() => m.invalidateSize())
    ro.observe(caja.current)
    return () => {
      ro.disconnect()
      m.remove()
      mapa.current = null
    }
  }, [])

  // puntos de las visitas
  useEffect(() => {
    const capa = capaPuntos.current
    if (!capa || !mapa.current) return
    capa.clearLayers()
    marcadores.current.clear()
    for (const p of puntos) {
      const color = p.color ?? '#0369a1'
      const mk = alfiler
        ? L.marker([p.lat, p.lng], { icon: iconoAlfiler(color), keyboard: true, title: p.lineas[0] })
        : L.circleMarker([p.lat, p.lng], { radius: 8, color: '#fff', weight: 2, fillColor: color, fillOpacity: 0.95 })
      mk.bindPopup(globo(p.lineas)).addTo(capa)
      marcadores.current.set(p.id, mk)
    }
    if (puntos.length && !centrado.current && !centrarEnMi) {
      mapa.current.fitBounds(L.latLngBounds(puntos.map((p) => [p.lat, p.lng] as L.LatLngTuple)), { maxZoom: 16, padding: [30, 30] })
      centrado.current = true
    }
  }, [puntos, centrarEnMi, alfiler])

  // ir a un punto (al tocar una visita de la lista)
  useEffect(() => {
    const m = mapa.current
    if (!m || !foco) return
    const mk = marcadores.current.get(foco.id)
    if (!mk) return
    centrado.current = true
    m.flyTo(mk.getLatLng(), Math.max(m.getZoom(), 17), { duration: 0.8 })
    m.once('moveend', () => mk.openPopup())
  }, [foco])

  // mi ubicación en tiempo real
  useEffect(() => {
    const capa = capaYo.current
    if (!capa || !mapa.current) return
    capa.clearLayers()
    if (!yo) return
    L.circle([yo.lat, yo.lng], { radius: yo.precision, color: '#2563eb', weight: 1, fillOpacity: 0.1 }).addTo(capa)
    L.circleMarker([yo.lat, yo.lng], { radius: 7, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).bindTooltip('Estás aquí').addTo(capa)
    if (centrarEnMi && !centrado.current) {
      mapa.current.setView([yo.lat, yo.lng], 17)
      centrado.current = true
    }
  }, [yo, centrarEnMi])

  // el punto que se está marcando
  useEffect(() => {
    const m = mapa.current
    if (!m) return
    pin.current?.remove()
    pin.current = marcado
      ? (alfiler
          ? L.marker([marcado.lat, marcado.lng], { icon: iconoAlfiler('#dc2626', true) })
          : L.circleMarker([marcado.lat, marcado.lng], { radius: 11, color: '#fff', weight: 3, fillColor: '#dc2626', fillOpacity: 1 })
        )
          .bindTooltip('Punto de la visita')
          .addTo(m)
      : null
  }, [marcado, alfiler])

  return <div ref={caja} role={accesible ? 'region' : undefined} aria-label={accesible ? 'Mapa' : undefined} className={`z-0 h-80 w-full overflow-hidden rounded-xl border border-slate-200 md:h-[28rem] ${className}`} />
}
