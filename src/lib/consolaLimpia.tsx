import { useEffect } from 'react'
import { CLAVE_ACTIVA, instalarRecargaAssets, marcarLimpio, marcarSucio } from '../../shared/recargaAssets.js'
import { CLAVE_AVISO, imprimirAviso } from '../../shared/avisoConsola.js'
import { useNovedad } from './novedad.ts'

// NOVEDAD:consola-limpia — el auto-reintento ante archivos de un despliegue anterior se engancha antes de pintar nada (un archivo que falla puede
// fallar antes de que llegue lo aprobado), así que lee una marca que se guarda cuando la novedad está aprobada. Sin la novedad nunca se escribe.
const leer = () => {
  try {
    return localStorage.getItem(CLAVE_ACTIVA) === '1'
  } catch {
    return false
  }
}

export function iniciarRecargaAssets() {
  try {
    instalarRecargaAssets(window, { activa: leer, storage: sessionStorage })
  } catch {
    /* sin sessionStorage no se reintenta */
  }
}

/** Guarda (o quita) la marca según la novedad. No pinta nada. */
export function MarcaConsolaLimpia() {
  const activa = useNovedad('consola-limpia')
  useEffect(() => {
    try {
      if (activa) localStorage.setItem(CLAVE_ACTIVA, '1')
      else localStorage.removeItem(CLAVE_ACTIVA)
    } catch {
      /* sin almacenamiento */
    }
  }, [activa])
  return null
}

/** Avisa que esta pantalla tiene cambios sin guardar: la recarga automática espera a que no los haya o a salir de la pantalla. Solo con la novedad. */
export function useSucio(clave: string, sucio: boolean) {
  const activa = useNovedad('consola-limpia')
  const hay = activa && sucio
  useEffect(() => {
    if (!hay) return
    marcarSucio(clave)
    return () => marcarLimpio(clave)
  }, [hay, clave])
}

// NOVEDAD:consola-aviso — aviso anti self-XSS en la consola. Como el de arriba, al arrancar aún no llegó lo aprobado: se lee una marca que se
// guarda cuando la novedad está aprobada. Sin la novedad nunca se escribe ni se imprime nada.
const estadoAviso: { impreso?: boolean } = {}
const avisoActivo = () => {
  try {
    return localStorage.getItem(CLAVE_AVISO) === '1'
  } catch {
    return false
  }
}

export function iniciarAvisoConsola() {
  if (avisoActivo()) imprimirAviso(console, estadoAviso)
}

/** Guarda (o quita) la marca del aviso según la novedad y lo imprime (una vez por carga) si es la primera vez que se aprueba. No pinta nada. */
export function MarcaAvisoConsola() {
  const activa = useNovedad('consola-aviso')
  useEffect(() => {
    try {
      if (activa) localStorage.setItem(CLAVE_AVISO, '1')
      else localStorage.removeItem(CLAVE_AVISO)
    } catch {
      /* sin almacenamiento */
    }
    if (activa) imprimirAviso(console, estadoAviso)
  }, [activa])
  return null
}
