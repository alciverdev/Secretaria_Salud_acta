import { useEffect, useState } from 'react'
import { archivoLocal } from './api.ts'
import { useNovedad } from './novedad.ts'
import { useSesion } from './sesion.tsx'

/** La foto de perfil de quien está en la sesión (la de su validación de identidad), o null para mostrar sus iniciales. */
export function useMiFoto(): string | null {
  const { usuario } = useSesion()
  const conIdentidad = useNovedad('identidad-verificacion')
  const verificada = conIdentidad && usuario?.identidad === 'verificada'
  const [foto, setFoto] = useState<string | null>(null)
  useEffect(() => {
    if (!verificada) return
    let vivo = true
    let url: string | null = null
    archivoLocal('/identidad/mi-foto').then((u) => {
      url = u
      if (vivo) setFoto(u)
    })
    return () => {
      vivo = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [verificada, usuario?.id])
  return verificada ? foto : null
}
