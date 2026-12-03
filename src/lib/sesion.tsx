import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { novedadAprobada } from '../../shared/control.js'
import { API, api, guardarToken, leerToken, SESION_TERMINADA } from './api.ts'
import { useControl } from './control.tsx'
import { precargar } from './precarga.ts' // NOVEDAD:sin-senal-lectura
import { borrarCopias, esCopia, motor, sinSenalActivo } from './sinSenal.ts' // NOVEDAD:sin-senal-lectura
import { useSinSenalActivo } from './sinSenalPantalla.ts' // NOVEDAD:sin-senal-lectura
import { useSubidaDePendientes } from './colaActas.ts' // NOVEDAD:sin-senal-actas
import { useEnvioDeCorreos } from './colaCorreo.ts' // NOVEDAD:sin-senal-correo
import { useSubidaDeFotos } from './colaFotos.ts' // NOVEDAD:sin-senal-fotos
import { useGuardarMiFirma } from './pdfTelefono.ts' // NOVEDAD:sin-senal-pdf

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
  /** el componente en el que trabaja */
  componenteId?: number | null
  /** «Administradores de componente»: los componentes que administra */
  adminComponentes?: number[]
  /** Cuándo entró la vez anterior (null = es la primera vez, o sea una persona nueva). Solo viene al entrar y al preguntar quién soy. */
  anterior?: string | null
  /** NOVEDAD:contratos-mi-ficha — es titular de un contrato (solo viene con la novedad aprobada) */
  tieneContrato?: boolean
}

interface Sesion {
  /** ¿La app pide usuario y contraseña? (novedad «Usuarios y contraseñas» aprobada en el Centro) */
  conAcceso: boolean
  usuario: Usuario | null
  cargando: boolean
  /** NOVEDAD:sin-senal-lectura — hay sesión en el teléfono pero para entrar hace falta señal (más de un día sin contacto, o nada guardado) */
  pideConexion?: string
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

  const [pideConexion, setPideConexion] = useState('') // NOVEDAD:sin-senal-lectura

  // la sesión ya no sirve (el servidor la rechazó): solo se limpia aquí, sin avisar al servidor
  const salir = useCallback(() => {
    guardarToken('')
    borrarCopias() // NOVEDAD:sin-senal-lectura: al salir o al revocar la sesión se borra lo guardado, haya señal o no
    setPideConexion('')
    setUsuario(null)
  }, [])

  // NOVEDAD:sesion-cierre-real — al salir por voluntad propia, con la novedad el servidor también revoca el token. Si falla la red no se bloquea la salida.
  const cierreReal = novedadAprobada(content, 'sesion-cierre-real')
  const cerrarSesion = useCallback(() => {
    const token = leerToken()
    salir()
    if (!cierreReal || !token) return
    try {
      fetch(`${API}/api/session/salir`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, keepalive: true }).catch(() => {})
    } catch {
      /* sin red: la salida ya se hizo */
    }
  }, [salir, cierreReal])

  useEffect(() => {
    if (!leerToken()) borrarCopias() // NOVEDAD:sin-senal-lectura: sin sesión no queda nada guardado
    if (!conAcceso || !leerToken()) return
    let vivo = true
    api<{ usuario: Usuario }>('/session')
      .then((d) => vivo && setUsuario(d.usuario))
      .catch((e) => {
        if (vivo && (e.status === 401 || e.status === 403)) salir()
        else if (vivo && sinSenalActivo() && (e.code === 'SIN_SENAL_VENCIDA' || !e.status)) setPideConexion(e.message) // NOVEDAD:sin-senal-lectura: no se borra nada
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
    if (sinSenalActivo()) void motor.guardarSesion(d.usuario, d.token, Date.now()) // NOVEDAD:sin-senal-lectura: la cuenta queda puesta antes de pintar
    setUsuario(d.usuario)
  }
  const renovar = (token: string, u: Usuario) => {
    guardarToken(token)
    if (sinSenalActivo()) void motor.guardarSesion(u, token) // NOVEDAD:sin-senal-lectura
    setUsuario((antes) => ({ ...u, anterior: u.anterior !== undefined ? u.anterior : antes?.anterior, tieneContrato: u.tieneContrato ?? (antes?.id === u.id ? antes?.tieneContrato : undefined) /* NOVEDAD:contratos-mi-ficha */ }))
  }

  const refrescar = useCallback(async () => {
    const d = await api<{ usuario: Usuario }>('/session')
    if (!esCopia(d)) setUsuario(d.usuario) // NOVEDAD:sin-senal-lectura: lo guardado no reemplaza lo que ya está en pantalla
  }, [])

  // NOVEDAD:sin-senal-lectura — guarda la cuenta, precarga en segundo plano y, sin señal, prueba cada 20 s hasta que vuelva
  const sinSenal = useSinSenalActivo()
  useEffect(() => {
    if (!sinSenal || !usuario) return
    void motor.guardarSesion(usuario, leerToken()).then(() => precargar(usuario, content))
    // quién soy y mis permisos, tal como están en el servidor
    const alDia = () =>
      void refrescar().catch((e) => {
        if (e.status === 403 && e.code !== 'PAUSED') salir()
      })
    const probar = () => {
      if (document.visibilityState === 'visible' && motor.estado().sin) alDia()
    }
    const caida = () => motor.fallo()
    const t = window.setInterval(probar, 20000)
    // si otra consulta respondió antes (o el /session del arranque tardó), la cuenta de la copia también se refresca
    const quitar = motor.alVolver(() => {
      alDia()
      void precargar(usuario, content)
    })
    window.addEventListener('online', probar)
    window.addEventListener('offline', caida)
    document.addEventListener('visibilitychange', probar)
    return () => {
      window.clearInterval(t)
      quitar()
      window.removeEventListener('online', probar)
      window.removeEventListener('offline', caida)
      document.removeEventListener('visibilitychange', probar)
    }
  }, [sinSenal, usuario, content, refrescar, salir])

  useSubidaDePendientes(usuario, content) // NOVEDAD:sin-senal-actas: lo pendiente de ESTA cuenta sube solo (cerrar sesión no lo borra)
  useEnvioDeCorreos(usuario) // NOVEDAD:sin-senal-correo: los correos en cola de ESTA cuenta salen solos (cerrar sesión no los borra)
  useSubidaDeFotos(usuario) // NOVEDAD:sin-senal-fotos: las fotos en cola de ESTA cuenta suben solas (cerrar sesión no las borra)
  useGuardarMiFirma(usuario, content) // NOVEDAD:sin-senal-pdf: se guarda mientras hay señal, para el PDF sin ella

  return <Ctx.Provider value={{ conAcceso, usuario, cargando, pideConexion, entrar, salir: cerrarSesion, renovar, refrescar }}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useSesion = () => useContext(Ctx)
// eslint-disable-next-line react-refresh/only-export-components
export const puede = (u: Usuario | null, perm: string) => Boolean(u && u.permisos.includes(perm))
