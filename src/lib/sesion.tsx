import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { novedadAprobada } from '../../shared/control.js'
import { api, guardarToken, leerToken, SESION_TERMINADA } from './api.ts'
import { useControl } from './control.tsx'

export interface Usuario {
  id: number
  usuario: string
  nombre: string
  rol: 'admin' | 'usuario' | 'admin-componente'
  permisos: string[]
  activo: boolean
  creado: string
  email?: string | null
  /** validación de identidad: pendiente, correo, cedula, foto, en_revision, verificada, rechazada */
  identidad?: string
  /** «Eliminación de datos personales»: cuándo lo pidió y cuándo se hizo */
  borradoPedido?: string | null
  borradoHecho?: string | null
  /** «Administradores de componente»: los componentes que administra */
  adminComponentes?: number[]
  /** Cuándo entró la vez anterior (null = es la primera vez, o sea una persona nueva). Solo viene al entrar y al preguntar quién soy. */
  anterior?: string | null
}

interface Sesion {
  /** ¿La app pide usuario y contraseña? (novedad «Usuarios y contraseñas» aprobada en el Centro) */
  conAcceso: boolean
  usuario: Usuario | null
  cargando: boolean
  /** admin: true si se entra por /admin (el servidor solo deja entrar al administrador) */
  entrar: (usuario: string, clave: string, admin?: boolean) => Promise<void>
  salir: () => void
  renovar: (token: string, u: Usuario) => void
  /** vuelve a pedir quién soy (después de un cambio, p. ej. la identidad) */
  refrescar: () => Promise<void>
}

const Ctx = createContext<Sesion>({ conAcceso: false, usuario: null, cargando: false, entrar: async () => {}, salir: () => {}, renovar: () => {}, refrescar: async () => {} })

export function SesionProvider({ children }: { children: ReactNode }) {
  const { content } = useControl()
  const conAcceso = novedadAprobada(content, 'usuarios-acceso')
  const [usuario, setUsuario] = useState<Usuario | null>(null)
  const [cargando, setCargando] = useState(() => Boolean(leerToken()))

  const salir = useCallback(() => {
    guardarToken('')
    setUsuario(null)
  }, [])

  useEffect(() => {
    if (!conAcceso || !leerToken()) return
    let vivo = true
    api<{ usuario: Usuario }>('/session')
      .then((d) => vivo && setUsuario(d.usuario))
      .catch((e) => {
        if (vivo && (e.status === 401 || e.status === 403)) salir()
      })
      .finally(() => vivo && setCargando(false))
    return () => {
      vivo = false
    }
  }, [conAcceso, salir])

  useEffect(() => {
    window.addEventListener(SESION_TERMINADA, salir)
    return () => window.removeEventListener(SESION_TERMINADA, salir)
  }, [salir])

  const entrar = async (u: string, clave: string, admin = false) => {
    const d = await api<{ token: string; usuario: Usuario }>('/session', { method: 'POST', body: { usuario: u, clave, ...(admin ? { admin: true } : {}) } })
    guardarToken(d.token)
    setUsuario(d.usuario)
  }
  const renovar = (token: string, u: Usuario) => {
    guardarToken(token)
    setUsuario((antes) => ({ ...u, anterior: u.anterior !== undefined ? u.anterior : antes?.anterior }))
  }

  const refrescar = useCallback(async () => {
    const d = await api<{ usuario: Usuario }>('/session')
    setUsuario(d.usuario)
  }, [])

  return <Ctx.Provider value={{ conAcceso, usuario, cargando, entrar, salir, renovar, refrescar }}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useSesion = () => useContext(Ctx)
// eslint-disable-next-line react-refresh/only-export-components
export const puede = (u: Usuario | null, perm: string) => Boolean(u && u.permisos.includes(perm))
