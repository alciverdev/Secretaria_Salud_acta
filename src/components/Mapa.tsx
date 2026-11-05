import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef } from 'react'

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

export default function Mapa({ puntos, marcado, onMarcar, yo, centrarEnMi, className = '' }: Props) {
  const caja = useRef<HTMLDivElement>(null)
  const mapa = useRef<L.Map | null>(null)
  const capaPuntos = useRef<L.LayerGroup | null>(null)
  const capaYo = useRef<L.LayerGroup | null>(null)
  const pin = useRef<L.CircleMarker | null>(null)
  const centrado = useRef(false)
  const marcar = useRef(onMarcar)
  useEffect(() => {
    marcar.current = onMarcar
  }, [onMarcar])

  useEffect(() => {
    if (!caja.current) return
    const m = L.map(caja.current, { zoomControl: true }).setView(COLOMBIA, 6)
    L.tileLayer(TILES, { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(m)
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
    for (const p of puntos) {
      L.circleMarker([p.lat, p.lng], { radius: 8, color: '#fff', weight: 2, fillColor: p.color ?? '#0369a1', fillOpacity: 0.95 })
        .bindPopup(globo(p.lineas))
        .addTo(capa)
    }
    if (puntos.length && !centrado.current && !centrarEnMi) {
      mapa.current.fitBounds(L.latLngBounds(puntos.map((p) => [p.lat, p.lng] as L.LatLngTuple)), { maxZoom: 16, padding: [30, 30] })
      centrado.current = true
    }
  }, [puntos, centrarEnMi])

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
    pin.current = marcado ? L.circleMarker([marcado.lat, marcado.lng], { radius: 11, color: '#fff', weight: 3, fillColor: '#dc2626', fillOpacity: 1 }).bindTooltip('Punto de la visita').addTo(m) : null
  }, [marcado])

  return <div ref={caja} className={`z-0 h-80 w-full overflow-hidden rounded-xl border border-slate-200 md:h-[28rem] ${className}`} />
}
