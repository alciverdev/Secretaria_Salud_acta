import { useEffect, useRef, useState } from 'react'
import { SEPARADA_A_MEDIAS, SIN_SEPARAR } from '../../shared/sinSenalFotos.js' // NOVEDAD:sin-senal-fotos
import { firmasDe, faltantes, type Formulario } from '../../shared/formularios/index.js'
import { faltantesLocales, huellaDatos, type Pendiente } from '../../shared/sinSenalActas.js'
import { cola, enviarEnSerie, momentoActual, serie, subirAhora, tieneFirmaGuardada, useSinSenalActas, useVersionCola } from './colaActas.ts'
import { navegar } from './ruta.ts'
import { useSesion } from './sesion.tsx'
import { motor } from './sinSenal.ts'

// NOVEDAD:sin-senal-actas — lo que el editor de un acta necesita para trabajar en el celular. Sin la novedad (o en la web) `activa` es
// falso: no se abre la cola ni se llama nada.

type Datos = Pendiente['datos']
interface Contexto {
  tipo: string
  formulario: string
  visitaId: number | null
  componenteId: number | null
  subcomponenteId: number | null
  /** el identificador con que ya se intentó finalizar con señal */
  envioId?: string
  /** lo que el servidor tiene o pudo recibir (para no pisar un borrador que cambió allá) */
  conocidos: (Datos | null | undefined)[]
}

export function useActaEnTelefono({ id, local, practica, alCargarLocal, alSubir }: { id: number; local?: string; practica: boolean; alCargarLocal: (p: Pendiente) => void; alSubir: (acta: unknown) => void }) {
  const disponible = useSinSenalActas()
  const { usuario } = useSesion()
  const cuenta = usuario?.id ?? null
  const activa = disponible && !practica && cuenta !== null
  const [pendiente, setPendiente] = useState<Pendiente | null>(null)
  const [noEsta, setNoEsta] = useState(false)
  const [aviso, setAviso] = useState('')
  const actual = useRef<Pendiente | null>(null)
  const creando = useRef<Promise<unknown> | null>(null)
  const version = useVersionCola()
  const retrollamadas = useRef({ alCargarLocal, alSubir })
  useEffect(() => {
    retrollamadas.current = { alCargarLocal, alSubir }
  })

  /** Todo lo que el servidor tiene o puede llegar a tener: lo leído y lo que se le ha mandado. */
  const huellasConocidas = (c: Contexto) => Promise.all([...serie.versiones(id), ...c.conocidos.filter((x): x is Datos => Boolean(x))].map(huellaDatos))

  const poner = (p: Pendiente | null) => {
    actual.current = p
    setPendiente(p)
  }

  // el acta que solo está en el celular
  useEffect(() => {
    if (!activa || !local) return
    let vivo = true
    void cola.leer(cuenta!, local).then((p) => {
      if (!vivo) return
      if (!p) return setNoEsta(true)
      poner(p)
      retrollamadas.current.alCargarLocal(p)
    })
    return () => {
      vivo = false
    }
  }, [activa, local, cuenta])

  // abrir un acta que solo está aquí también la aparta de la subida automática
  useEffect(() => {
    if (!activa || !local) return
    cola.ocupar(local)
    return () => {
      cola.liberar(local)
      window.setTimeout(() => void subirAhora(), 0)
    }
  }, [activa, local])

  // el estado (rechazo, número pendiente) cambia mientras la cola sube
  const idPendiente = pendiente?.id
  useEffect(() => {
    if (!activa || !idPendiente) return
    let vivo = true
    void cola.leer(cuenta!, idPendiente).then((p) => {
      if (vivo && p && actual.current?.id === p.id) poner(p)
    })
    return () => {
      vivo = false
    }
  }, [activa, cuenta, idPendiente, version])

  // abierto para escribir: no se sube solo hasta salir del acta (o finalizar)
  useEffect(() => {
    if (!idPendiente) return
    cola.ocupar(idPendiente)
    return () => {
      cola.liberar(idPendiente)
      window.setTimeout(() => void subirAhora(), 0)
    }
  }, [idPendiente])

  useEffect(() => {
    if (!activa) return
    return cola.alSubida((s) => {
      if (s.cuenta !== cuenta || s.id !== actual.current?.id) return
      poner(null)
      if (local) return navegar(`/actas/${s.actaId}`)
      retrollamadas.current.alSubir(s.acta)
    })
  }, [activa, cuenta, local])

  return {
    activa,
    pendiente: activa ? pendiente : null,
    noEsta,
    aviso,
    subiendo: Boolean(idPendiente && cola.estaSubiendo(idPendiente)),
    /** finalizado en el celular y esperando subir: ya no se toca (si lo rechazan, se vuelve a poder corregir) */
    cerrada: Boolean(pendiente?.finalizar && pendiente.estado !== 'rechazada'),
    sinSenal: () => activa && motor.estado().sin,
    /** ¿Hay cambios sin subir de este borrador del servidor? */
    buscar: async (): Promise<Pendiente | null> => {
      if (!activa || local) return null
      const p = await cola.porActa(cuenta!, id).catch(() => null)
      poner(p)
      return p
    },
    guardar: async (datos: Datos, c: Contexto): Promise<void> => {
      if (!activa) return
      // la primera vez se crea el pendiente: lo que se escriba mientras tanto espera, en orden
      if (!actual.current && creando.current) await creando.current.catch(() => {})
      const ya = actual.current
      if (ya) {
        const p = await cola.guardar(cuenta!, ya.id, datos)
        if (p) return poner(p)
        if (local) throw new Error('El acta ya no está pendiente.')
      }
      const nuevo = (async () => {
        const bases = await huellasConocidas(c)
        poner(await cola.editarServidor(cuenta!, { ...(c.envioId ? { id: c.envioId } : {}), actaId: id, datos, bases, tipo: c.tipo, formulario: c.formulario, visitaId: c.visitaId, componenteId: c.componenteId, subcomponenteId: c.subcomponenteId }))
      })()
      creando.current = creando.current ? Promise.allSettled([creando.current, nuevo]) : nuevo
      await nuevo
    },
    /** Un guardado (o el finalizar) con señal: de a uno por acta. */
    enSerie: <T,>(datos: Datos, tarea: () => Promise<T>) => enviarEnSerie(cuenta!, id, datos, tarea),
    /** Se sale del acta con algo sin confirmar: queda en el celular y sube cuando no quede nada en camino. */
    alSalir: async (datos: Datos, c: Contexto) => {
      if (!activa || local) return
      const bases = await huellasConocidas(c)
      await cola.editarServidor(cuenta!, { actaId: id, datos, bases, tipo: c.tipo, formulario: c.formulario, visitaId: c.visitaId, componenteId: c.componenteId, subcomponenteId: c.subcomponenteId })
      void subirAhora()
    },
    faltan: (def: Formulario | null, datos: Datos, hallazgosObligatorios: boolean) =>
      def && usuario ? faltantesLocales({ def, datos, faltantes, firmasDe, nombre: usuario.nombre, tieneFirma: tieneFirmaGuardada(usuario.id), hallazgosObligatorios }) : [],
    /** La hora con que se finaliza sin señal, o por qué no se puede saber. */
    momento: () => momentoActual(cuenta!),
    finalizar: async (datos: Datos, momento: { iso?: string; sello?: string }) => {
      const ya = actual.current
      if (!activa || !ya) throw new Error('No se pudo guardar.')
      const p = await cola.finalizar(cuenta!, ya.id, datos, { en: momento.iso, sello: momento.sello })
      if (!p) throw new Error('No se pudo guardar.')
      poner(p)
      void subirAhora(p.id)
    },
    subir: async () => {
      if (!actual.current) return
      setAviso('')
      if ((await subirAhora(actual.current.id)) === 'conexion') setAviso('Todavía no hay señal: se sube sola cuando vuelva.')
    },
    aparte: async () => {
      if (!actual.current) return
      let otro
      try {
        otro = await cola.comoNueva(cuenta!, actual.current.id)
      } catch (e) {
        return setAviso((e as Error).message === SEPARADA_A_MEDIAS ? SEPARADA_A_MEDIAS : SIN_SEPARAR) // NOVEDAD:sin-senal-fotos
      }
      if (!otro) return
      poner(null)
      navegar('/actas')
      void subirAhora(otro.id)
    },
  }
}
