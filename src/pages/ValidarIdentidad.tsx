import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { CEDULA_OK, CORREO_OK, REGLAS_CLAVE, claveSegura, limpiarCedula } from '../../shared/identidad.js'
import { api } from '../lib/api.ts'
import { aJpg, analizarCedula, lienzo, ponerFondoBlanco, rostros, tieneFondoBlanco, type ResultadoCedula } from '../lib/identidad/analisis.ts'
import { useNovedad } from '../lib/novedad.ts'
import { useSesion, type Usuario } from '../lib/sesion.tsx'

// Validación de identidad (novedad «identidad-verificacion»): la persona no usa la app hasta terminarla.
// 1 Datos (cédula, contraseña segura y correo, dos veces cada uno) · 2 Confirmar el correo · 3 Cédula en PDF · 4 Foto con fondo blanco.

interface Estado {
  estado: string
  email: string | null
  cuenta: string
  motivo: string | null
  numeroCoincide: boolean | null
}

const campo = 'min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 outline-none focus:border-sky-600 focus:ring-4 focus:ring-sky-600/15'
const boton = 'min-h-12 w-full rounded-xl bg-sky-700 px-5 font-bold text-white disabled:opacity-60 sm:w-auto'
const PASOS = ['Tus datos', 'Tu correo', 'Tu cédula', 'Tu foto']
const pasoDe = (e: string) => (['pendiente'].includes(e) ? 0 : e === 'correo' ? 1 : ['cedula', 'rechazada'].includes(e) ? 2 : e === 'foto' ? 3 : 4)

function Marco({ paso, children }: { paso: number; children: ReactNode }) {
  const { salir } = useSesion()
  const escudo = useNovedad('diseno-escudo')
  return (
    <main className="min-h-dvh bg-slate-50 pb-10 text-slate-900">
      <header className="pt-safe bg-sky-900 text-white">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          {escudo && <img src="/escudo-128.webp" alt="" className="w-10" />}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-widest opacity-80">Secretaría de Salud</p>
            <h1 className="text-lg font-bold">Valida tu identidad</h1>
          </div>
          <button type="button" onClick={salir} className="min-h-11 rounded-lg px-3 text-sm underline">Salir</button>
        </div>
      </header>
      {paso < 4 && (
        <ol className="mx-auto mt-5 grid max-w-2xl grid-cols-4 gap-2 px-4" aria-label="Pasos">
          {PASOS.map((p, i) => (
            <li key={p} aria-current={i === paso ? 'step' : undefined} className="text-center text-xs">
              <span className={`mb-1 block h-1.5 rounded-full ${i < paso ? 'bg-sky-700' : i === paso ? 'bg-sky-400' : 'bg-slate-200'}`} />
              <span className={i === paso ? 'font-semibold text-sky-900' : 'text-slate-500'}>{p}</span>
            </li>
          ))}
        </ol>
      )}
      <section className="mx-auto mt-5 max-w-2xl px-4">
        <div className="space-y-5 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5 sm:p-7">{children}</div>
      </section>
    </main>
  )
}

/** Ventanita de carga mientras se analiza. */
function Procesando({ texto }: { texto: string }) {
  return (
    <div role="dialog" aria-modal="true" aria-label="Procesando" className="fixed inset-0 z-[1300] grid place-items-center bg-black/50 p-4">
      <div className="w-full max-w-xs rounded-2xl bg-white p-6 text-center shadow-2xl">
        <div aria-hidden className="mx-auto size-12 animate-spin rounded-full border-4 border-sky-100 border-t-sky-700" />
        <p className="mt-4 font-semibold" aria-live="polite">{texto}</p>
        <p className="mt-1 text-sm text-slate-500">Se hace en tu equipo; la primera vez puede tardar un poco más.</p>
      </div>
    </div>
  )
}

function Error({ texto }: { texto: string }) {
  return texto ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{texto}</p> : null
}

// ---------------- paso 1 ----------------
function PasoDatos({ alTerminar }: { alTerminar: (e: Estado) => void }) {
  const { renovar } = useSesion()
  // «Política de tratamiento de datos»: la autorización enlaza la política y declara la mayoría de edad
  const conPolitica = useNovedad('legal-privacidad')
  const [f, setF] = useState({ cedula: '', cedula2: '', clave: '', clave2: '', email: '', email2: '', acepto: false })
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const ced = limpiarCedula(f.cedula)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!CEDULA_OK.test(ced)) return setError('Escribe tu número de cédula: solo números, de 6 a 10 cifras.')
    if (ced !== limpiarCedula(f.cedula2)) return setError('Las dos cédulas no son iguales.')
    if (!claveSegura(f.clave)) return setError('La contraseña todavía no cumple todas las reglas.')
    if (f.clave !== f.clave2) return setError('Las dos contraseñas no son iguales.')
    if (!CORREO_OK.test(f.email.trim())) return setError('Escribe un correo válido.')
    if (f.email.trim().toLowerCase() !== f.email2.trim().toLowerCase()) return setError('Los dos correos no son iguales.')
    if (!f.acepto) return setError('Para seguir debes autorizar el tratamiento de tus datos.')
    setEnviando(true)
    try {
      const d = await api<Estado & { token: string; usuario: Usuario }>('/identidad/datos', { method: 'PUT', body: { ...f, cedula: ced } })
      renovar(d.token, d.usuario)
      alTerminar(d)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <form onSubmit={enviar} className="space-y-5" noValidate>
      <div>
        <h2 className="text-xl font-bold">Tus datos</h2>
        <p className="text-sm text-slate-600">Desde ahora entrarás con tu número de cédula y la contraseña que escribas aquí.</p>
      </div>
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">Cédula de ciudadanía</legend>
        <label className="block space-y-1"><span className="text-sm">Número</span><input inputMode="numeric" autoComplete="off" value={f.cedula} onChange={set('cedula')} className={campo} /></label>
        <label className="block space-y-1"><span className="text-sm">Repite el número</span><input inputMode="numeric" autoComplete="off" value={f.cedula2} onChange={set('cedula2')} onPaste={(e) => e.preventDefault()} className={campo} /></label>
      </fieldset>
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">Contraseña nueva</legend>
        <label className="block space-y-1"><span className="text-sm">Contraseña</span><input type="password" autoComplete="new-password" value={f.clave} onChange={set('clave')} className={campo} /></label>
        <label className="block space-y-1"><span className="text-sm">Repite la contraseña</span><input type="password" autoComplete="new-password" value={f.clave2} onChange={set('clave2')} onPaste={(e) => e.preventDefault()} className={campo} /></label>
        <ul className="grid gap-1 text-sm sm:col-span-2 sm:grid-cols-2" aria-label="Reglas de la contraseña">
          {REGLAS_CLAVE.map((r) => {
            const ok = r.cumple(f.clave)
            return <li key={r.id} className={ok ? 'text-green-800' : 'text-slate-500'}>{ok ? '✓' : '○'} {r.texto}</li>
          })}
          <li className={f.clave && f.clave === f.clave2 ? 'text-green-800' : 'text-slate-500'}>{f.clave && f.clave === f.clave2 ? '✓' : '○'} Las dos son iguales</li>
        </ul>
      </fieldset>
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">Correo electrónico</legend>
        <label className="block space-y-1"><span className="text-sm">Correo</span><input type="email" inputMode="email" autoComplete="email" value={f.email} onChange={set('email')} className={campo} /></label>
        <label className="block space-y-1"><span className="text-sm">Repite el correo</span><input type="email" inputMode="email" autoComplete="off" value={f.email2} onChange={set('email2')} onPaste={(e) => e.preventDefault()} className={campo} /></label>
      </fieldset>
      <label className="flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm">
        <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={f.acepto} onChange={(e) => setF({ ...f, acepto: e.target.checked })} />
        {conPolitica ? (
          <span>
            Declaro que soy mayor de edad y autorizo a la Secretaría de Salud a tratar mis datos personales, mi cédula y mi foto —datos biométricos, que son sensibles— solo para verificar mi identidad en esta app, según la Ley 1581 de 2012 y la{' '}
            <a href="#/privacidad" target="_blank" rel="noopener" className="font-medium text-sky-800 underline">política de tratamiento de datos</a>. Sé que no estoy obligado a entregar datos sensibles y que puedo pedir conocerlos, corregirlos o eliminarlos.
          </span>
        ) : (
          <span>Autorizo a la Secretaría de Salud a tratar mis datos personales, mi cédula y mi foto —datos biométricos, que son sensibles— solo para verificar mi identidad en esta app, según la Ley 1581 de 2012. Sé que no estoy obligado a entregar datos sensibles y que puedo pedir conocerlos, corregirlos o eliminarlos.</span>
        )}
      </label>
      <Error texto={error} />
      <button disabled={enviando} className={boton}>{enviando ? 'Guardando…' : 'Guardar y seguir'}</button>
    </form>
  )
}

// ---------------- paso 2 ----------------
function PasoCorreo({ estado, recargar }: { estado: Estado; recargar: () => void }) {
  const [aviso, setAviso] = useState('')
  useEffect(() => {
    const t = window.setInterval(recargar, 5000) // apenas abra el enlace, sigue solo
    return () => window.clearInterval(t)
  }, [recargar])
  const reenviar = async () => {
    setAviso('')
    try {
      await api('/identidad/correo/reenviar', { method: 'POST' })
      setAviso('Te enviamos el enlace otra vez.')
    } catch (e) {
      setAviso((e as Error).message)
    }
  }
  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold">Confirma tu correo</h2>
      <p>Te enviamos un enlace a <strong className="break-all">{estado.email}</strong>. Ábrelo desde tu correo (revisa también «spam» o «no deseado»). Esta pantalla sigue sola cuando lo confirmes.</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={recargar} className={boton}>Ya lo confirmé</button>
        <button type="button" onClick={reenviar} className="min-h-12 rounded-xl border border-slate-300 px-5">Reenviar el enlace</button>
      </div>
      {aviso && <p role="status" className="text-sm text-slate-700">{aviso}</p>}
    </div>
  )
}

// ---------------- paso 3 ----------------
function PasoCedula({ estado, alTerminar }: { estado: Estado; alTerminar: (e: Estado) => void }) {
  const [procesando, setProcesando] = useState('')
  const [error, setError] = useState('')
  const [resultado, setResultado] = useState<{ r: ResultadoCedula; pdf: string } | null>(null)

  const elegir = async (archivo: File | undefined) => {
    setError('')
    setResultado(null)
    if (!archivo) return
    if (archivo.type !== 'application/pdf' && !archivo.name.toLowerCase().endsWith('.pdf')) return setError('La cédula debe ser un archivo PDF.')
    if (archivo.size > 3 * 1048576) return setError('El PDF pesa más de 3 MB. Escanéalo con menos resolución.')
    try {
      const r = await analizarCedula(archivo, estado.cuenta, setProcesando)
      const pdf = await new Promise<string>((ok) => {
        const fr = new FileReader()
        fr.onload = () => ok(String(fr.result).split(',')[1])
        fr.readAsDataURL(archivo)
      })
      setResultado({ r, pdf })
    } catch (e) {
      setError((e as Error).message || 'No se pudo analizar el PDF.')
    } finally {
      setProcesando('')
    }
  }

  const enviar = async () => {
    if (!resultado) return
    setProcesando('Guardando tu cédula…')
    try {
      alTerminar(await api<Estado>('/identidad/cedula', { method: 'POST', body: { pdf: resultado.pdf, numeroCoincide: resultado.r.numeroCoincide, metodo: resultado.r.metodo, cara: resultado.r.cara, huella: resultado.r.huella } }))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setProcesando('')
    }
  }

  const r = resultado?.r
  return (
    <div className="space-y-4">
      {estado.estado === 'rechazada' && (
        <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <strong>El administrador no aprobó tu validación.</strong> {estado.motivo} Vuelve a cargar tu cédula y tu foto.
        </p>
      )}
      <h2 className="text-xl font-bold">Tu cédula en PDF</h2>
      <p className="text-sm text-slate-600">Carga tu cédula completa (las dos caras) en un PDF que se lea bien. Revisamos que el número sea el que escribiste ({estado.cuenta}) y tomamos la foto de la cédula para compararla con la tuya.</p>
      <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-sky-300 bg-sky-50 p-4 text-center">
        <span className="font-semibold text-sky-900">Elegir el PDF de la cédula</span>
        <span className="text-xs text-slate-600">Máximo 3 MB</span>
        <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => elegir(e.target.files?.[0])} />
      </label>
      <Error texto={error} />
      {r && (
        <div className="space-y-3 rounded-xl bg-slate-50 p-4">
          <p className={r.numeroCoincide ? 'text-green-800' : 'text-amber-800'}>{r.numeroCoincide ? `✓ El número ${estado.cuenta} coincide con tu cédula.` : `No pudimos leer el número ${estado.cuenta} en el PDF.`}</p>
          <div className="flex items-center gap-3">
            {r.cara && <img src={`data:image/jpeg;base64,${r.cara}`} alt="Cara encontrada en la cédula" className="size-20 rounded-xl object-cover ring-1 ring-black/10" />}
            <p className={r.cara ? 'text-green-800' : 'text-amber-800'}>{r.cara ? '✓ Encontramos la foto de tu cédula.' : 'No encontramos la foto en la cédula.'}</p>
          </div>
          {(!r.numeroCoincide || !r.cara) && <p className="text-sm text-slate-700">Puedes cargar un PDF más legible, o seguir así: un administrador lo revisará antes de que puedas usar la app.</p>}
          <button type="button" onClick={enviar} className={boton}>Seguir con la foto</button>
        </div>
      )}
      {procesando && <Procesando texto={procesando} />}
    </div>
  )
}

// ---------------- paso 4 ----------------
function Camara({ alTomar, alCerrar }: { alTomar: (c: HTMLCanvasElement) => void; alCerrar: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let stream: MediaStream | null = null
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false })
      .then((s) => {
        stream = s
        if (video.current) video.current.srcObject = s
      })
      .catch(() => setError('No se pudo abrir la cámara. Da el permiso de cámara o carga una foto.'))
    return () => stream?.getTracks().forEach((t) => t.stop())
  }, [])
  const tomar = async () => {
    if (!video.current?.videoWidth) return
    alTomar(await lienzo(video.current))
  }
  return (
    <div role="dialog" aria-modal="true" aria-label="Tomar foto" className="fixed inset-0 z-[1250] flex flex-col bg-black">
      <video ref={video} autoPlay playsInline muted className="min-h-0 flex-1 object-contain [transform:scaleX(-1)]" />
      {error && <p className="bg-red-50 p-3 text-center text-sm text-red-800">{error}</p>}
      <div className="pb-safe grid grid-cols-2 gap-3 bg-black p-4">
        <button type="button" onClick={alCerrar} className="min-h-12 rounded-xl border border-white/40 text-white">Cancelar</button>
        <button type="button" onClick={tomar} disabled={Boolean(error)} className="min-h-12 rounded-xl bg-white font-bold text-black disabled:opacity-50">Tomar foto</button>
      </div>
      <p className="bg-black px-4 pb-4 text-center text-xs text-white/70">Mira de frente, con buena luz y sin gafas oscuras ni gorra.</p>
    </div>
  )
}

function PasoFoto({ alTerminar }: { alTerminar: (e: Estado) => void }) {
  // «Mejoras a la validación»: el fondo blanco respeta pelo, orejas y hombros
  const mejorado = useNovedad('identidad-mejoras')
  const [camara, setCamara] = useState(false)
  const [procesando, setProcesando] = useState('')
  const [error, setError] = useState('')
  const [lista, setLista] = useState<{ c: HTMLCanvasElement; tomada: boolean; huella: number[] } | null>(null)

  const revisar = async (c: HTMLCanvasElement, tomada: boolean) => {
    setError('')
    setLista(null)
    try {
      let foto = c
      if (tomada) {
        setProcesando('Poniendo el fondo blanco…')
        foto = await ponerFondoBlanco(c, mejorado)
      } else {
        setProcesando('Revisando el fondo de la foto…')
        const { blanco } = await tieneFondoBlanco(c, mejorado)
        if (!blanco) return setError('La foto debe tener fondo blanco. Carga otra con fondo blanco, o tómala con la cámara: ahí el fondo se pone blanco solo.')
      }
      setProcesando('Revisando tu rostro…')
      const r = await rostros(foto)
      if (r.length === 0) return setError('No encontramos un rostro. Toma la foto de frente, con buena luz.')
      if (r.length > 1) return setError('En la foto debe salir solo una persona.')
      setLista({ c: foto, tomada, huella: r[0].huella })
    } catch (e) {
      setError((e as Error).message || 'No se pudo revisar la foto.')
    } finally {
      setProcesando('')
    }
  }

  const enviar = async () => {
    if (!lista) return
    setProcesando('Comparando con tu cédula…')
    try {
      alTerminar(await api<Estado>('/identidad/foto', { method: 'POST', body: { foto: aJpg(lista.c), fondoBlanco: true, tomada: lista.tomada, huella: lista.huella } }))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setProcesando('')
    }
  }

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold">Tu foto de perfil</h2>
      <p className="text-sm text-slate-600">De frente, con fondo blanco. Si la tomas con la cámara, el fondo se pone blanco solo. Si la cargas, ya debe tener fondo blanco.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <button type="button" onClick={() => setCamara(true)} className="min-h-14 rounded-2xl bg-sky-700 font-bold text-white">📷 Tomar foto</button>
        <label className="grid min-h-14 cursor-pointer place-items-center rounded-2xl border-2 border-sky-700 font-bold text-sky-800">
          Cargar foto
          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) revisar(await lienzo(f), false) }} />
        </label>
      </div>
      <Error texto={error} />
      {lista && (
        <div className="space-y-3 rounded-xl bg-slate-50 p-4 text-center">
          <img src={lista.c.toDataURL('image/jpeg', 0.8)} alt="Tu foto" className="mx-auto max-h-80 rounded-xl ring-1 ring-black/10" />
          <div className="flex flex-wrap justify-center gap-3">
            <button type="button" onClick={enviar} className={boton}>Usar esta foto</button>
            <button type="button" onClick={() => setLista(null)} className="min-h-12 rounded-xl border border-slate-300 px-5">Otra foto</button>
          </div>
        </div>
      )}
      {camara && <Camara alCerrar={() => setCamara(false)} alTomar={(c) => { setCamara(false); revisar(c, true) }} />}
      {procesando && <Procesando texto={procesando} />}
    </div>
  )
}

// ---------------- recorrido ----------------
export default function ValidarIdentidad() {
  const { refrescar } = useSesion()
  const [estado, setEstado] = useState<Estado | null>(null)
  const [error, setError] = useState('')

  const recargar = useCallback(() => {
    api<Estado>('/identidad')
      .then(setEstado)
      .catch((e) => setError(e.message))
  }, [])
  useEffect(recargar, [recargar])

  // al quedar verificada, App deja pasar a la app
  useEffect(() => {
    if (estado?.estado === 'verificada') void refrescar()
  }, [estado?.estado, refrescar])

  // en revisión: se revisa cada 30 s por si el administrador ya decidió
  useEffect(() => {
    if (estado?.estado !== 'en_revision') return
    const t = window.setInterval(recargar, 30000)
    return () => window.clearInterval(t)
  }, [estado?.estado, recargar])

  if (!estado) return <Marco paso={0}>{error ? <Error texto={error} /> : <p className="text-slate-500">Cargando…</p>}</Marco>
  const paso = pasoDe(estado.estado)
  return (
    <Marco paso={paso}>
      {paso === 0 && <PasoDatos alTerminar={setEstado} />}
      {paso === 1 && <PasoCorreo estado={estado} recargar={recargar} />}
      {paso === 2 && <PasoCedula estado={estado} alTerminar={setEstado} />}
      {paso === 3 && <PasoFoto alTerminar={setEstado} />}
      {estado.estado === 'en_revision' && (
        <div className="space-y-2 text-center">
          <h2 className="text-xl font-bold">Tu identidad está en revisión</h2>
          <p className="text-slate-600">Un administrador va a revisar tu cédula y tu foto. Cuando la apruebe, podrás usar la app; esta pantalla se actualiza sola.</p>
        </div>
      )}
      {estado.estado === 'verificada' && <p className="text-center font-semibold text-green-800">✓ Identidad verificada. Entrando…</p>}
    </Marco>
  )
}
