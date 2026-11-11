import { useRef, useState, type FormEvent } from 'react'
import ModoDesarrollador from '../components/ModoDesarrollador.tsx'
import MiFirma from '../components/MiFirma.tsx'
import Pestanas from '../components/Pestanas.tsx'
import Papelera from '../components/Papelera.tsx'
import { useSucio } from '../lib/consolaLimpia.tsx'
import { gestionaCon } from '../lib/acceso-rutas.ts'
import { novedadAprobada, opcionVisible } from '../../shared/control.js'
import { DatosEntidad, MisDatos, SeccionLegal } from '../components/AjustesLegal.tsx'
import { api } from '../lib/api.ts'
import { useControl } from '../lib/control.tsx'
import { useGuia } from '../lib/guia.tsx'
import { useSesion, type Usuario } from '../lib/sesion.tsx'

const campo = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3'

export default function Ajustes() {
  const { usuario, salir, renovar } = useSesion()
  // con «Ajustes al diseño», «Cerrar sesión» está siempre a la vista (barra lateral y menú de la cuenta) y la guía se abre con el «?»: aquí no se repiten
  const { content } = useControl()
  const ajustes = novedadAprobada(content, 'diseno-ajustes')
  // «Modo desarrollador» (interna): 4 toques seguidos en el título lo abren (pide la clave del desarrollador)
  const conModoDev = novedadAprobada(content, 'modo-desarrollador')
  // «Mi firma»: la firma y los datos con que se firman las actas
  const conFirma = novedadAprobada(content, 'firma-usuario')
  // cumplimiento: datos de la entidad (administrador), pedir que borren mis datos y las páginas legales
  const conEntidad = novedadAprobada(content, 'legal-datos-entidad') && opcionVisible(content, 'entidad')
  const conBorrado = novedadAprobada(content, 'borrar-mis-datos')
  const [modoDev, setModoDev] = useState(false)
  const toques = useRef<number[]>([])
  const tocarTitulo = () => {
    if (!conModoDev) return
    const ahora = Date.now()
    toques.current = [...toques.current.filter((t) => ahora - t < 2500), ahora]
    if (toques.current.length >= 4) {
      toques.current = []
      setModoDev(true)
    }
  }
  const salirAqui = !ajustes
  const { disponibles, iniciar, porModulo, modulos, iniciarGuia } = useGuia()
  const [actual, setActual] = useState('')
  const [nueva, setNueva] = useState('')
  useSucio('ajustes-clave', Boolean(actual || nueva)) // NOVEDAD:consola-limpia
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null)

  const cambiarClave = async (e: FormEvent) => {
    e.preventDefault()
    setMensaje(null)
    try {
      const d = await api<{ token: string; usuario: Usuario }>('/session/clave', { method: 'PUT', body: { actual, nueva } })
      renovar(d.token, d.usuario)
      setActual('')
      setNueva('')
      setMensaje({ ok: true, texto: 'Contraseña cambiada.' })
    } catch (err) {
      setMensaje({ ok: false, texto: (err as Error).message })
    }
  }

  // «Ajustes en pestañas» (ajustes-secciones): cada parte en su pestaña, solo las que la persona tiene
  if (novedadAprobada(content, 'ajustes-secciones')) {
    const verPapelera = Boolean(usuario) && novedadAprobada(content, 'papelera') && gestionaCon(content, usuario, 'papelera.componente')
    const cuenta = usuario && (
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="font-semibold">Mi cuenta</h3>
        <p className="text-sm text-slate-700">
          {usuario.nombre} · usuario «{usuario.usuario}»{usuario.rol === 'admin' ? ' · Administrador' : ''}
        </p>
        <form onSubmit={cambiarClave} data-guia="cuenta-clave" className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium">Contraseña actual</span>
            <input required type="password" autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} className={campo} />
          </label>
          <label className="block">
            <span className="text-sm font-medium">Contraseña nueva (mínimo 8)</span>
            <input required minLength={8} type="password" autoComplete="new-password" value={nueva} onChange={(e) => setNueva(e.target.value)} className={campo} />
          </label>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button className="min-h-11 rounded-lg bg-sky-700 px-5 font-medium text-white">Cambiar contraseña</button>
            <button type="button" onClick={salir} className="min-h-11 rounded-lg border border-slate-300 px-4">Cerrar sesión</button>
          </div>
          {mensaje && <p role="status" className={`text-sm sm:col-span-2 ${mensaje.ok ? 'text-green-800' : 'text-red-700'}`}>{mensaje.texto}</p>}
        </form>
      </section>
    )
    // «Guía por módulo»: la guía completa o la de un solo módulo
    const guiaModulos = (
      <section data-guia="guia-completa" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="font-semibold">Guía</h3>
        <p className="text-sm text-slate-600">Elige un módulo o recórrelos todos.</p>
        <button type="button" onClick={() => iniciarGuia()} className="min-h-11 rounded-lg bg-sky-700 px-4 font-medium text-white">Ver la guía completa</button>
        <ul className="space-y-1">
          {modulos.map((m) => (
            <li key={m.modulo}>
              <button type="button" onClick={() => iniciarGuia(m.modulo)} className="min-h-11 text-left text-sky-800 underline">
                {m.titulo}
              </button>
            </li>
          ))}
        </ul>
      </section>
    )
    const guia = porModulo ? guiaModulos : (
      <section data-guia="guia-completa" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="font-semibold">Guía</h3>
        <p className="text-sm text-slate-600">Te acompaño paso a paso por lo que tienes disponible.</p>
        <button type="button" onClick={() => iniciar(disponibles)} className="min-h-11 rounded-lg bg-sky-700 px-4 font-medium text-white">Ver la guía completa</button>
        <ul className="space-y-1">
          {disponibles.map((n) => (
            <li key={n.id}>
              <button type="button" onClick={() => iniciar([n])} className="min-h-11 text-left text-sky-800 underline">
                {n.modulo}: {n.titulo}
              </button>
            </li>
          ))}
        </ul>
      </section>
    )
    const pestanas = [
      ...(cuenta ? [{ id: 'cuenta', titulo: 'Mi cuenta', guias: ['cuenta-clave'], contenido: cuenta }] : []),
      ...(usuario && conFirma ? [{ id: 'firma', titulo: 'Firma y foto', guias: ['mi-firma', 'foto-perfil'], contenido: <MiFirma /> }] : []),
      ...(usuario?.rol === 'admin' && conEntidad ? [{ id: 'entidad', titulo: 'Entidad', guias: ['datos-entidad'], contenido: <DatosEntidad /> }] : []),
      ...(verPapelera ? [{ id: 'papelera', titulo: 'Papelera', guias: ['papelera'], contenido: <Papelera /> }] : []),
      {
        id: 'legal',
        titulo: 'Legal y datos',
        guias: ['mis-datos', 'legal-enlaces'],
        contenido: (
          <>
            {usuario && usuario.rol !== 'admin' && conBorrado && <MisDatos />}
            <SeccionLegal />
          </>
        ),
      },
      ...((porModulo ? modulos.length : disponibles.length) > 0 ? [{ id: 'guia', titulo: 'Guía', guias: ['guia-completa'], contenido: guia }] : []),
    ]
    return (
      <div className="space-y-5">
        <h2 onClick={tocarTitulo} className="select-none text-xl font-bold sm:text-2xl">Ajustes</h2>
        {modoDev && <ModoDesarrollador alCerrar={() => setModoDev(false)} />}
        <Pestanas pestanas={pestanas} etiqueta="Secciones de Ajustes" guia="ajustes-pestanas" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <h2 onClick={tocarTitulo} className="select-none text-xl font-bold sm:text-2xl">Ajustes</h2>
      {modoDev && <ModoDesarrollador alCerrar={() => setModoDev(false)} />}

      {usuario && (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="font-semibold">Mi cuenta</h3>
          <p className="text-sm text-slate-700">
            {usuario.nombre} · usuario «{usuario.usuario}»{usuario.rol === 'admin' ? ' · Administrador' : ''}
          </p>
          <form onSubmit={cambiarClave} data-guia="cuenta-clave" className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-sm font-medium">Contraseña actual</span>
              <input required type="password" autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} className={campo} />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Contraseña nueva (mínimo 8)</span>
              <input required minLength={8} type="password" autoComplete="new-password" value={nueva} onChange={(e) => setNueva(e.target.value)} className={campo} />
            </label>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
              <button className="min-h-11 rounded-lg bg-sky-700 px-5 font-medium text-white">Cambiar contraseña</button>
              {salirAqui && <button type="button" onClick={salir} className="min-h-11 rounded-lg border border-slate-300 px-4">Cerrar sesión</button>}
            </div>
            {mensaje && <p role="status" className={`text-sm sm:col-span-2 ${mensaje.ok ? 'text-green-800' : 'text-red-700'}`}>{mensaje.texto}</p>}
          </form>
        </section>
      )}

      {usuario && conFirma && <MiFirma />}

      {usuario?.rol === 'admin' && conEntidad && <DatosEntidad />}
      {/* «Papelera»: el administrador (general o de componente) recupera lo que se borró */}
      {usuario && novedadAprobada(content, 'papelera') && gestionaCon(content, usuario, 'papelera.componente') && <Papelera />}
      {usuario && usuario.rol !== 'admin' && conBorrado && <MisDatos />}
      <SeccionLegal />

      {!ajustes && disponibles.length > 0 && (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="font-semibold">Guía</h3>
          <p className="text-sm text-slate-600">Te acompaño paso a paso por lo que tienes disponible.</p>
          <button type="button" onClick={() => iniciar(disponibles)} className="min-h-11 rounded-lg bg-sky-700 px-4 font-medium text-white">Ver la guía completa</button>
          <ul className="space-y-1">
            {disponibles.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => iniciar([n])} className="min-h-11 text-left text-sky-800 underline">
                  {n.modulo}: {n.titulo}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
