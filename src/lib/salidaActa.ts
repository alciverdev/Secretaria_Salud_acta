import { useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { debeAvisarAlSalir, type Retencion } from '../../shared/retenerRuta.js'
import { retenerRuta } from './ruta.ts'

// NOVEDAD:guardado-sin-pisar — solo en la web (en el celular lo escrito queda en el teléfono): con el aviso de conflicto y cambios sin
// guardar, salir del acta se pregunta antes. `destino` distinto de null: mostrar la pregunta.
export function useAvisoAlSalir(o: { conflicto: boolean; enTelefono?: boolean; guardado: string }) {
  const avisar = debeAvisarAlSalir({ web: !Capacitor.isNativePlatform(), ...o })
  const [destino, setDestino] = useState<string | null>(null)
  const retencion = useRef<Retencion | null>(null)
  useEffect(() => {
    if (!avisar) return
    const r = retenerRuta(setDestino)
    retencion.current = r
    return () => {
      r.soltar()
      retencion.current = null
      setDestino(null)
    }
  }, [avisar])
  return {
    destino: avisar ? destino : null,
    seguir: () => setDestino(null),
    salir: () => destino !== null && retencion.current?.salir(destino),
    /** El acta ya no existe (se eliminó): no hay nada que preguntar. */
    soltar: () => retencion.current?.soltar(),
  }
}
