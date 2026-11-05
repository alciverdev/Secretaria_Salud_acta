import { useEffect, useState } from 'react'

// Navegación por «#/ruta»: funciona igual en la web, en cualquier servidor y dentro de la app móvil, sin configurar nada en el servidor.
const actual = () => (window.location.hash.replace(/^#/, '') || '/inicio').split('?')[0]

export function useRuta() {
  const [ruta, setRuta] = useState(actual)
  useEffect(() => {
    const cambio = () => setRuta(actual())
    window.addEventListener('hashchange', cambio)
    return () => window.removeEventListener('hashchange', cambio)
  }, [])
  return ruta
}

export const navegar = (ruta: string) => {
  if (actual() !== ruta) window.location.hash = ruta
}
