import { useEffect, useState } from 'react'
import { archivoLocal } from './api.ts'
import { useNovedad } from './novedad.ts'
import { useSesion } from './sesion.tsx'

/** Se dispara al cambiar o quitar la foto de perfil, para que la barra la vuelva a pedir. */
export const FOTO_CAMBIO = 'mi-foto-cambio'

/**
 * La foto de perfil de quien está en la sesión, o null para mostrar sus iniciales (la de su validación de identidad).
 * Con «Perfil completo y foto de perfil», primero la foto que la persona eligió; si no tiene, la de su validación.
 */
export function useMiFoto(): string | null {
  const { usuario } = useSesion()
  const conIdentidad = useNovedad('identidad-verificacion')
  const conPropia = useNovedad('perfil-completo')
  const verificada = conIdentidad && usuario?.identidad === 'verificada'
  const [foto, setFoto] = useState<string | null>(null)
  const [vuelta, setVuelta] = useState(0)
  useEffect(() => {
    const otra = () => setVuelta((n) => n + 1)
    window.addEventListener(FOTO_CAMBIO, otra)
    return () => window.removeEventListener(FOTO_CAMBIO, otra)
  }, [])
  useEffect(() => {
    if (!verificada && !conPropia) return
    let vivo = true
    let url: string | null = null
    void (async () => {
      url = (conPropia ? await archivoLocal('/perfil/foto') : null) ?? (verificada ? await archivoLocal('/identidad/mi-foto') : null)
      if (vivo) setFoto(url)
    })()
    return () => {
      vivo = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [verificada, conPropia, usuario?.id, vuelta])
  return verificada || conPropia ? foto : null
}
