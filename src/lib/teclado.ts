import { useEffect, useRef } from 'react'
import { useNovedad } from './novedad.ts'

/** «App accesible»: la ventana abierta se cierra con Esc (sin la novedad aprobada, como antes). */
export function useEscape(abierto: boolean, alSalir: () => void) {
  const activa = useNovedad('app-accesible')
  const fn = useRef(alSalir)
  useEffect(() => {
    fn.current = alSalir
  }, [alSalir])
  useEffect(() => {
    if (!activa || !abierto) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && fn.current()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [activa, abierto])
}

/** «App accesible»: botón «Saltar al contenido» (lo primero al usar Tab). Lleva el foco al contenido sin cambiar la ruta. */
export const saltarAlContenido = () => {
  const m = document.getElementById('contenido')
  m?.focus()
  m?.scrollIntoView({ block: 'start' })
}
