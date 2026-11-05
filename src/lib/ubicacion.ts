import { useEffect, useState } from 'react'

export type Ubicacion = { lat: number; lng: number; precision: number }

/** Mi ubicación en tiempo real (mientras la pantalla está abierta). No se guarda el recorrido: solo los puntos que la persona marca. */
export function useUbicacion() {
  const [yo, setYo] = useState<Ubicacion | null>(null)
  const [error, setError] = useState(() => ('geolocation' in navigator ? '' : 'Este dispositivo no da la ubicación. Toca el mapa para marcar el punto.'))
  useEffect(() => {
    if (!('geolocation' in navigator)) return
    const id = navigator.geolocation.watchPosition(
      (p) => {
        setYo({ lat: p.coords.latitude, lng: p.coords.longitude, precision: Math.round(p.coords.accuracy) })
        setError('')
      },
      (e) => setError(e.code === e.PERMISSION_DENIED ? 'No diste permiso de ubicación. Actívalo en el navegador o en el celular, o toca el mapa para marcar el punto.' : 'No se pudo obtener tu ubicación. Toca el mapa para marcar el punto.'),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    )
    return () => navigator.geolocation.clearWatch(id)
  }, [])
  return { yo, error }
}

/** Inicio del día de hoy en Colombia (para «las visitas de hoy»). */
export function hoyCO() {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  return new Date(`${f}T00:00:00-05:00`).toISOString()
}
