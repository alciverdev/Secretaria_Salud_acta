import { useSyncExternalStore } from 'react'

// Navegación por «#/ruta»: funciona igual en la web, en cualquier servidor y dentro de la app móvil, sin configurar nada en el servidor.
// Entrar por «/admin» (como en las tiendas) lleva al panel de Usuarios; si la persona no es administradora, App la manda a su inicio.
const inicial = () => (/^\/admin\/?$/.test(window.location.pathname) ? '/usuarios' : '/inicio')
const actual = () => (window.location.hash.replace(/^#/, '') || inicial()).split('?')[0]

const suscribir = (aviso: () => void) => {
  window.addEventListener('hashchange', aviso)
  return () => window.removeEventListener('hashchange', aviso)
}

/** La ruta de ahora. Se lee directamente de la dirección, así no se pierde un cambio hecho antes de empezar a escuchar. */
export const useRuta = () => useSyncExternalStore(suscribir, actual)

export const navegar = (ruta: string) => {
  if (actual() !== ruta) window.location.hash = ruta
}
