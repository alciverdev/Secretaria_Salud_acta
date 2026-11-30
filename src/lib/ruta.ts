import { useSyncExternalStore } from 'react'
import { crearRetencion } from '../../shared/retenerRuta.js' // NOVEDAD:guardado-sin-pisar

// Navegación por «#/ruta»: funciona igual en la web, en cualquier servidor y dentro de la app móvil, sin configurar nada en el servidor.

/** ¿Se entró por la dirección del administrador (/admin)? Ahí solo entra el administrador; abre directo el panel de Usuarios. */
export const enEntradaAdmin = () => /^\/admin\/?$/.test(window.location.pathname)

// con la novedad «Entrada propia del administrador», /admin abre el panel de Usuarios (App la activa según lo aprobado)
let adminDirecto = false
export const configurarEntradaAdmin = (aprobada: boolean) => {
  adminDirecto = aprobada
}
const inicial = () => (adminDirecto && enEntradaAdmin() ? '/usuarios' : '/inicio')
const leida = () => (window.location.hash.replace(/^#/, '') || inicial()).split('?')[0]
// NOVEDAD:guardado-sin-pisar: sin nada retenido, `actual` es la ruta leída de la dirección
const retencion = crearRetencion(leida)
const actual = retencion.actual
export const retenerRuta = retencion.retener

const suscribir = (aviso: () => void) => {
  window.addEventListener('hashchange', aviso)
  return () => window.removeEventListener('hashchange', aviso)
}

/** La ruta de ahora. Se lee directamente de la dirección, así no se pierde un cambio hecho antes de empezar a escuchar. */
export const useRuta = () => useSyncExternalStore(suscribir, actual)
/** La ruta de ahora, fuera de React (la guía la compara con la del paso antes de buscar en la pantalla). */
export const rutaActual = actual

export const navegar = (ruta: string) => {
  if (actual() !== ruta) window.location.hash = ruta
}
