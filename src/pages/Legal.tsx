import { useEffect, useState, type ReactNode } from 'react'
import { novedadAprobada } from '../../shared/control.js'
import { PAGINAS_LEGALES, VIGENCIA_LEGAL, type Entidad } from '../../shared/legal.js'
import { api } from '../lib/api.ts'
import { useControl } from '../lib/control.tsx'
import { legalesAprobadas, useEntidad } from '../lib/legal.ts'
import { useSesion } from '../lib/sesion.tsx'

// Páginas legales públicas (se ven sin entrar): política de datos (Ley 1581 de 2012), términos de uso, cookies y créditos, y la
// página de baja de correos. Cada una con su novedad; los datos de la entidad salen de Ajustes → Datos de la entidad.

const vigencia = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${VIGENCIA_LEGAL}T12:00:00Z`))

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-bold text-escudo-noche">{titulo}</h2>
      <div className="space-y-2 leading-relaxed text-slate-800">{children}</div>
    </section>
  )
}
const Lista = ({ items }: { items: ReactNode[] }) => (
  <ul className="list-disc space-y-1 pl-5">
    {items.map((x, i) => <li key={i}>{x}</li>)}
  </ul>
)
const Enlace = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel={href.startsWith('http') ? 'noopener noreferrer' : undefined} className="font-medium text-sky-800 underline underline-offset-2">
    {children}
  </a>
)

/** Quién es el responsable y cómo contactarlo (lo que el administrador haya llenado). */
function DatosEntidad({ e }: { e: Entidad }) {
  const filas: [string, ReactNode][] = [
    ['Entidad', `${e.nombre}${e.entidadMayor ? ` (${e.entidadMayor})` : ''}`],
    ...(e.nit ? [['NIT', e.nit] as [string, ReactNode]] : []),
    ['Dirección', [e.direccion, e.ciudad].filter(Boolean).join(', ')],
    ...(e.telefono ? [['Teléfono', e.telefono] as [string, ReactNode]] : []),
    ...(e.correo ? [['Correo para datos personales', <Enlace key="c" href={`mailto:${e.correo}`}>{e.correo}</Enlace>] as [string, ReactNode]] : []),
    ...(e.horario ? [['Horario de atención', e.horario] as [string, ReactNode]] : []),
    ...(e.web ? [['Página web', <Enlace key="w" href={e.web}>{e.web}</Enlace>] as [string, ReactNode]] : []),
  ]
  return (
    <dl className="grid gap-x-4 gap-y-1 rounded-xl bg-white p-4 ring-1 ring-black/5 sm:grid-cols-[auto_1fr]">
      {filas.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="font-semibold text-slate-600">{k}</dt>
          <dd className="mb-2 sm:mb-0">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

function Privacidad({ e, conBorrado, conSinSenal, conPendientes, conPdf, conCorreos, conFotos }: { e: Entidad; conBorrado: boolean; conSinSenal: boolean; conPendientes: boolean; conPdf: boolean; conCorreos: boolean; conFotos: boolean }) {
  const canal = e.correo ? <>al correo <Enlace href={`mailto:${e.correo}`}>{e.correo}</Enlace></> : <>en la sede y por los canales oficiales de atención de la entidad</>
  return (
    <>
      <p>Esta política explica cómo {e.nombre} trata los datos personales en la app de actas y visitas, según la Ley 1581 de 2012 y el Decreto 1074 de 2015 (capítulo 25).</p>
      <Seccion titulo="1. Responsable del tratamiento">
        <DatosEntidad e={e} />
      </Seccion>
      <Seccion titulo="2. Qué datos se tratan y para qué">
        <p><strong>De los servidores públicos y contratistas que usan la app:</strong></p>
        <Lista
          items={[
            'Nombre, número de cédula (que es su usuario), correo electrónico y componente. La contraseña se guarda transformada de forma irreversible: nadie puede leerla.',
            'Para validar la identidad: el PDF de la cédula y una foto del rostro. La foto y la cara de la cédula son datos biométricos, que la ley considera sensibles. Se analizan en el propio dispositivo, sin enviarlos a servicios externos, y se guardan cifrados.',
            'La firma y los datos con que firma (documento, cargo e institución), para ponerlos en las actas que finaliza.',
            'La ubicación del dispositivo, solo mientras está abierto el mapa. No se guarda el recorrido: solo los puntos de las visitas que la persona marca, con la fecha y la hora.',
            'Las fotos de evidencia de cada acta, con sus coordenadas. Al prepararlas, la app quita los datos internos de la cámara (modelo del celular y otros) y deja solo la marca de agua.',
          ]}
        />
        <p>Finalidades: dar acceso seguro a la app, verificar la identidad de quien firma, numerar y firmar las actas, registrar las visitas de campo y sus evidencias, y enviar avisos dentro de la app.</p>
        <p><strong>De los establecimientos y de las personas que atienden las visitas:</strong> los datos que piden los formatos oficiales (nombre o razón social, NIT o cédula, dirección, teléfono, correo, representante legal, quienes atienden la visita y sus firmas), lo encontrado en la inspección y las fotos de evidencia.</p>
        <p>Finalidades: ejercer las funciones de inspección, vigilancia y control sanitario, expedir y conservar las actas, y enviar una copia del acta al correo que la persona acepte.</p>
      </Seccion>
      <Seccion titulo="3. Autorización">
        <p>Los datos de los establecimientos y de quienes atienden las visitas se tratan en ejercicio de funciones legales de la autoridad sanitaria, por lo que no requieren autorización (Ley 1581 de 2012, artículo 10, literal a). Aun así, se informa a la persona antes de firmar el acta.</p>
        <p>La autorización para validar la identidad, incluidos los datos biométricos, la da cada funcionario de forma expresa en la app y queda registrada con la fecha. Las preguntas sobre datos sensibles son de respuesta facultativa: nadie está obligado a autorizar su tratamiento.</p>
      </Seccion>
      <Seccion titulo="4. Sus derechos">
        <Lista
          items={[
            'Conocer, actualizar y rectificar sus datos personales.',
            'Pedir prueba de la autorización que dio, cuando se haya requerido.',
            'Saber, si lo pide, qué uso se les ha dado a sus datos.',
            'Revocar la autorización o pedir que se supriman sus datos cuando no se respeten los principios, derechos y garantías de la ley. No procede cuando hay un deber legal de conservarlos: las actas son documentos públicos que la entidad guarda según sus tablas de retención documental.',
            'Acceder gratis a sus datos.',
            'Presentar quejas ante la Superintendencia de Industria y Comercio, después de hacer la consulta o el reclamo ante la entidad.',
          ]}
        />
      </Seccion>
      <Seccion titulo="5. Cómo ejercerlos">
        <p>Escriba {canal}, con su nombre, su documento, lo que pide y cómo quiere recibir la respuesta.</p>
        {conBorrado && <p>Si usa la app, también puede pedir que borren sus datos en Ajustes → Mis datos personales.</p>}
        <p>Las consultas se responden en máximo 10 días hábiles (prorrogables 5 más) y los reclamos en máximo 15 días hábiles (prorrogables 8 más), como dicen los artículos 14 y 15 de la Ley 1581 de 2012.</p>
      </Seccion>
      <Seccion titulo="6. Quién más ve los datos">
        <p>La app funciona sobre servicios de proveedores tecnológicos contratados para prestarla (alojamiento de la app, base de datos y envío de correos), que actúan como encargados del tratamiento y pueden estar ubicados fuera de Colombia. Solo usan los datos para prestar ese servicio.</p>
        <p>Al mostrar el mapa, el dispositivo descarga las imágenes del mapa de OpenStreetMap, que recibe la dirección IP del equipo (<Enlace href="https://osmfoundation.org/wiki/Privacy_Policy">política de privacidad de la Fundación OpenStreetMap</Enlace>).</p>
        <p>Los datos no se venden ni se comparten con fines comerciales. La app no tiene publicidad ni herramientas de analítica.</p>
      </Seccion>
      <Seccion titulo="7. Seguridad">
        <p>Conexión cifrada, acceso con usuario, contraseña y permisos por persona, y los archivos de identidad, las firmas y las fotos de evidencia guardados cifrados.</p>
        {/* NOVEDAD:sin-senal-lectura */}
        {conSinSenal && <p>La app para Android guarda en el teléfono una copia de lo que cada persona consulta (su cuenta sin la contraseña, actas, su contrato y visitas) para verlo sin señal. Es de esa cuenta, se borra al cerrar la sesión y sin conexión sirve máximo un día.</p>}
        {/* NOVEDAD:sin-senal-actas */}
        {conPendientes && <p>Las actas hechas sin señal, con sus datos y firmas, quedan guardadas en el celular hasta que suben al servidor, aunque se cierre la sesión. Solo la cuenta que las hizo puede verlas y subirlas.</p>}
        {/* NOVEDAD:sin-senal-correo */}
        {conCorreos && <p>Si dejas en cola el correo de un acta, los destinatarios, la aceptación de quien atiende, la fecha y tu cuenta quedan guardados en el celular hasta que salga o lo canceles, aunque cierres la sesión. El PDF no se guarda en el celular: lo arma el servidor al enviarlo.</p>}
        {/* NOVEDAD:sin-senal-fotos */}
        {conFotos && <p>Las fotos de evidencia que tomes o cargues en la app para Android quedan guardadas en el celular, con su fecha, hora, ubicación, municipio, el nombre de quien las tomó y tu cuenta, hasta que el servidor confirma que las recibió o hasta que las quites, aunque cierres la sesión. Mientras el acta no tiene número también se guardan el nombre del establecimiento, el tipo de acta, el municipio, de dónde salió la ubicación (la foto, el GPS del celular o el punto de la visita) y el nombre de quien tomó la foto. Solo tu cuenta puede verlas y subirlas en la app.</p>}
        {/* NOVEDAD:sin-senal-pdf */}
        {conPdf && <p>Para ver sin señal el PDF de un acta, la app para Android guarda además en el teléfono tu firma guardada y tus datos de firma; se borran al cerrar la sesión.</p>}
      </Seccion>
      <Seccion titulo="8. Cuánto tiempo se guardan">
        <p>Los datos de la cuenta, mientras la persona use la app. Las actas, las visitas y sus evidencias, el tiempo que fijen las tablas de retención documental de la entidad, por ser documentos públicos.</p>
      </Seccion>
      <Seccion titulo="9. Niñas, niños y adolescentes">
        <p>La app es solo para servidores públicos y contratistas mayores de edad. Si en una visita se registran datos de un menor de edad, se tratan respetando su interés superior y sus derechos fundamentales (Ley 1581 de 2012, artículo 7).</p>
      </Seccion>
      <Seccion titulo="10. Cambios a esta política">
        <p>Cualquier cambio se publica en esta página con su nueva fecha de vigencia.</p>
      </Seccion>
    </>
  )
}

function Terminos({ e }: { e: Entidad }) {
  return (
    <>
      <p>Estos términos rigen el uso de la app de actas y visitas de {e.nombre}.</p>
      <Seccion titulo="1. Para qué es">
        <p>Para diligenciar las actas y formatos oficiales de la Secretaría, registrar las visitas de campo y cargar sus evidencias.</p>
      </Seccion>
      <Seccion titulo="2. Quién la usa">
        <p>Solo los servidores públicos y contratistas autorizados por la Secretaría, mayores de edad. Las cuentas las crea el administrador de la app.</p>
      </Seccion>
      <Seccion titulo="3. La cuenta es personal">
        <p>No comparta su contraseña. Cierre la sesión en equipos compartidos y avise al administrador si cree que alguien más usa su cuenta.</p>
      </Seccion>
      <Seccion titulo="4. Uso permitido">
        <p>Use la app solo para las funciones de la Secretaría, con información veraz. No intente entrar a datos o cuentas de otras personas ni alterar el funcionamiento de la app.</p>
      </Seccion>
      <Seccion titulo="5. Firmas y actas">
        <p>Al finalizar un acta, la app le pone su firma guardada y el número que le corresponde; desde ahí el acta no se puede cambiar. Las firmas de quienes atienden la visita se toman en el dispositivo durante la visita.</p>
      </Seccion>
      <Seccion titulo="6. Sin costo">
        <p>La app no vende ni cobra nada: no tiene compras, pagos, suscripciones ni cargos, y no pide datos de tarjetas. Por eso no aplican reembolsos ni derecho de retracto. Tampoco tiene publicidad ni reseñas.</p>
      </Seccion>
      <Seccion titulo="7. Disponibilidad">
        <p>Se procura que la app esté disponible, pero puede haber interrupciones por mantenimiento o fallas. Los borradores se guardan solos mientras hay conexión.</p>
      </Seccion>
      <Seccion titulo="8. Datos personales">
        <p>Se tratan según la <Enlace href="#/privacidad">política de tratamiento de datos personales</Enlace>.</p>
      </Seccion>
      <Seccion titulo="9. Formatos, escudos y logos">
        <p>Los formatos oficiales, los escudos y los logos son de las entidades públicas que los expiden y se usan solo con fines institucionales.</p>
      </Seccion>
      <Seccion titulo="10. Cambios y ley aplicable">
        <p>Los cambios a estos términos se publican en esta página con su fecha. Se rigen por las leyes de la República de Colombia.</p>
      </Seccion>
    </>
  )
}

function Cookies({ conSinSenal, conPendientes, conPdf, conCorreos, conFotos }: { conSinSenal: boolean; conPendientes: boolean; conPdf: boolean; conCorreos: boolean; conFotos: boolean }) {
  const filas: [string, string, string][] = [
    // NOVEDAD:sin-senal-lectura
    ...(conSinSenal ? [['sin-senal (solo en la app para Android)', 'Ver sin señal lo que ya consultaste: tu cuenta (sin la contraseña), actas, tu contrato y sus documentos descargados, y visitas.', 'Hasta cerrar la sesión. Sin conectarte, sirve máximo 1 día.'] as [string, string, string]] : []),
    // NOVEDAD:sin-senal-pdf
    ...(conPdf ? [['sin-senal, tu firma (solo en la app para Android)', 'Tu firma guardada y tus datos de firma, para ver sin señal el PDF de un acta.', 'Hasta cerrar la sesión.'] as [string, string, string]] : []),
    // NOVEDAD:sin-senal-correo
    ...(conCorreos ? [['sin-senal-correos (solo en la app para Android)', 'Guardar los correos de actas dejados en cola: destinatarios, aceptación, fecha y cuenta.', 'Hasta que salen o los cancelas. Cerrar la sesión no los borra.'] as [string, string, string]] : []),
    // NOVEDAD:sin-senal-fotos
    ...(conFotos ? [['sin-senal-fotos (solo en la app para Android)', 'Guardar las fotos de evidencia en cola, con su fecha, ubicación y cuenta, hasta subirlas al servidor. Mientras el acta no tiene número, también el nombre del establecimiento, el tipo de acta, el municipio, el origen de la ubicación y el nombre de quien tomó la foto.', 'Hasta que suben o las quitas. Cerrar la sesión no las borra.'] as [string, string, string]] : []),
    // NOVEDAD:sin-senal-actas
    ...(conPendientes ? [['sin-senal-cola (solo en la app para Android)', 'Guardar las actas hechas sin señal, con sus datos y firmas, hasta subirlas al servidor (y recordar si tienes una firma guardada y la hora de tu última conexión).', 'Hasta que suben o las quitas. Cerrar la sesión no las borra.'] as [string, string, string]] : []),
    ['sesion-token', 'Mantener tu sesión abierta para no pedirte la contraseña a cada rato.', 'Hasta que cierres la sesión.'],
    ['control-estado', 'Recordar qué partes de la app están activas, para que abra más rápido.', 'Se actualiza sola.'],
    ['guia-vistas-…', 'Recordar qué guías ya viste, para no repetirlas.', 'Hasta que borres los datos del navegador.'],
    ['aviso-almacenamiento', 'Recordar que ya viste el aviso de esta página.', 'Hasta que borres los datos del navegador.'],
    ['dev-key', 'Solo para el proveedor de la app (modo desarrollador).', 'Mientras la pestaña esté abierta.'],
  ]
  return (
    <>
      <Seccion titulo="1. Esta app no usa cookies">
        <p>Las cookies son archivos pequeños que algunos sitios guardan en el navegador, muchas veces para hacer seguimiento o mostrar publicidad. Esta app no usa cookies, ni publicidad, ni herramientas de analítica o seguimiento.</p>
      </Seccion>
      <Seccion titulo="2. Lo que sí guarda en tu dispositivo">
        <p>Guarda en el almacenamiento del navegador (o de la app del celular) solo lo necesario para funcionar:</p>
        <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-black/5">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-slate-600">
              <tr>
                <th scope="col" className="p-3">Nombre</th>
                <th scope="col" className="p-3">Para qué</th>
                <th scope="col" className="p-3">Cuánto dura</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filas.map(([n, p, d]) => (
                <tr key={n}>
                  <th scope="row" className="p-3 font-mono text-xs font-normal">{n}</th>
                  <td className="p-3">{p}</td>
                  <td className="p-3">{d}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Seccion>
      <Seccion titulo="3. El mapa">
        <p>Al mostrar el mapa, el dispositivo descarga sus imágenes de OpenStreetMap, que recibe la dirección IP del equipo y el tipo de navegador (<Enlace href="https://osmfoundation.org/wiki/Privacy_Policy">su política de privacidad</Enlace>).</p>
      </Seccion>
      <Seccion titulo="4. No hay nada que aceptar o rechazar">
        <p>Como todo lo que se guarda es necesario para que la app funcione, no se pide aceptar ni rechazar nada. Si algún día se agrega algo opcional, como analítica, la app pedirá permiso antes, con «Aceptar» y «Rechazar» del mismo tamaño.</p>
      </Seccion>
      <Seccion titulo="5. Cómo borrarlo">
        {conSinSenal && <p>En la app para Android, la copia para ver sin señal queda en el espacio privado de la app y se borra al cerrar la sesión, si se revoca tu sesión o si pides borrar tus datos personales.</p>}
        <p>Al cerrar la sesión se borra la sesión. El resto se borra desde la configuración del navegador o del celular (borrar los datos del sitio o de la app).</p>
      </Seccion>
    </>
  )
}

function Licencias() {
  const filas: [string, string, string, string?][] = [
    ['Datos del mapa', '© colaboradores de OpenStreetMap', 'Open Database License (ODbL)', 'https://www.openstreetmap.org/copyright'],
    ['Biblioteca del mapa', 'Leaflet', 'BSD de 2 cláusulas', 'https://leafletjs.com'],
    ['Íconos', 'Lucide', 'ISC', 'https://lucide.dev'],
    ['Letra', 'Plus Jakarta Sans', 'SIL Open Font License 1.1', 'https://github.com/tokotype/PlusJakartaSans'],
    ['Lectura de la cara (en el dispositivo)', 'face-api (Vladimir Mandic)', 'MIT', 'https://github.com/vladmandic/face-api'],
    ['Fondo blanco de la foto (en el dispositivo)', 'MediaPipe (Google)', 'Apache 2.0', 'https://ai.google.dev/edge/mediapipe'],
    ['Lectura del número de la cédula (en el dispositivo)', 'Tesseract.js', 'Apache 2.0', 'https://github.com/naptha/tesseract.js'],
    ['Pantallas y servidor', 'React, Vite, Tailwind CSS, Capacitor, Express, PDFKit y node-postgres', 'MIT'],
    ['Envío de correos', 'Nodemailer', 'MIT-0'],
  ]
  return (
    <>
      <Seccion titulo="Lo que usa la app">
        <ul className="space-y-2">
          {filas.map(([que, quien, licencia, url]) => (
            <li key={que} className="rounded-xl bg-white p-3 ring-1 ring-black/5">
              <p className="text-sm text-slate-600">{que}</p>
              <p className="font-semibold">{url ? <Enlace href={url}>{quien}</Enlace> : quien}</p>
              <p className="text-sm">Licencia: {licencia}</p>
            </li>
          ))}
        </ul>
      </Seccion>
      <Seccion titulo="Escudos y logos">
        <p>El escudo del departamento del Cesar y los logos de la Gobernación del Cesar, del Ministerio de Salud y Protección Social, del INVIMA y de «Prosperidad para todos» son símbolos de entidades públicas. Salen en los formatos oficiales tal como esas entidades los expiden y se usan solo con fines institucionales.</p>
      </Seccion>
      <Seccion titulo="Fotos de evidencia">
        <p>Las toman los funcionarios en las visitas y forman parte de los documentos de la Secretaría.</p>
      </Seccion>
    </>
  )
}

/** Página «No quiero recibir más correos»: la baja es con un clic (no hace falta entrar a la app). */
export function Baja() {
  const t = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('t') ?? ''
  const [estado, setEstado] = useState<{ correo: string; deBaja: boolean } | null>(null)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  useEffect(() => {
    api<{ correo: string; deBaja: boolean }>(`/legal/baja?t=${encodeURIComponent(t)}`)
      .then(setEstado)
      .catch((e) => setError(e.message))
  }, [t])
  const confirmar = async () => {
    setEnviando(true)
    setError('')
    try {
      const r = await api<{ correo: string }>(`/legal/baja?t=${encodeURIComponent(t)}`, { method: 'POST' })
      setEstado({ correo: r.correo, deBaja: true })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setEnviando(false)
    }
  }
  return (
    <Marco titulo="Correos de la Secretaría">
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-800">{error}</p>}
      {!estado && !error && <p className="text-slate-600">Un momento…</p>}
      {estado?.deBaja && (
        <p role="status" className="rounded-xl bg-green-50 p-4 text-green-900">
          Listo: {estado.correo} ya no recibirá más correos de la app de la Secretaría. Las actas que ya se firmaron se conservan, porque son documentos públicos; si necesita una copia, pídala en la Secretaría.
        </p>
      )}
      {estado && !estado.deBaja && (
        <div className="space-y-4">
          <p>¿Quiere dejar de recibir correos de la app de la Secretaría en {estado.correo}?</p>
          <button type="button" disabled={enviando} onClick={confirmar} className="min-h-12 rounded-xl bg-escudo-verde-oscuro px-6 font-bold text-white disabled:opacity-60">
            {enviando ? 'Un momento…' : 'Sí, no quiero recibir más correos'}
          </button>
        </div>
      )}
    </Marco>
  )
}

/** Estructura de las páginas públicas: escudo, título, contenido y enlaces a las demás. */
function Marco({ titulo, children, conVigencia = false }: { titulo: string; children: ReactNode; conVigencia?: boolean }) {
  const { content } = useControl()
  const { usuario } = useSesion()
  const otras = legalesAprobadas(content)
  useEffect(() => {
    document.title = `${titulo} · Secretaría de Salud`
    window.scrollTo(0, 0)
    return () => {
      document.title = 'Secretaría de Salud - Actas'
    }
  }, [titulo])
  return (
    <div className="min-h-dvh bg-escudo-crema-suave text-slate-900">
      <header className="bg-escudo-verde-oscuro text-white">
        <div className="pt-safe mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <img src="/escudo-128.webp" alt="" width={128} height={143} className="w-10" />
          <p className="flex-1 leading-tight">
            <span className="block text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-escudo-amarillo">Secretaría de</span>
            <span className="text-lg font-extrabold">Salud</span>
          </p>
          <a href="#/inicio" className="grid min-h-11 place-items-center rounded-xl bg-white/10 px-4 text-sm font-semibold hover:bg-white/20">{usuario ? 'Volver a la app' : 'Ir a la entrada'}</a>
        </div>
        <div className="franja-escudo h-1" />
      </header>
      <main id="contenido" tabIndex={-1} className="mx-auto max-w-3xl space-y-6 px-4 py-8 outline-none">
        <div>
          <h1 className="text-2xl font-extrabold sm:text-3xl">{titulo}</h1>
          {conVigencia && <p className="text-sm text-slate-600">Vigente desde el {vigencia}.</p>}
        </div>
        {children}
      </main>
      {otras.length > 0 && (
        <footer className="pb-safe border-t border-black/5 bg-white">
          <nav aria-label="Páginas legales" className="mx-auto flex max-w-3xl flex-wrap gap-x-5 gap-y-1 px-4 py-4 text-sm">
            {otras.map((p) => (
              <a key={p.ruta} href={`#${p.ruta}`} className="min-h-11 content-center text-sky-800 underline underline-offset-2">{p.corto}</a>
            ))}
          </nav>
        </footer>
      )}
    </div>
  )
}

/** Una página legal por su ruta (/privacidad, /terminos, /cookies, /licencias). */
export default function PaginaLegal({ ruta }: { ruta: string }) {
  const e = useEntidad()
  const { content } = useControl()
  const p = PAGINAS_LEGALES.find((x) => x.ruta === ruta)!
  return (
    <Marco titulo={p.titulo} conVigencia>
      {ruta === '/privacidad' && <Privacidad e={e} conBorrado={novedadAprobada(content, 'borrar-mis-datos')} conSinSenal={novedadAprobada(content, 'sin-senal-lectura')} conPendientes={novedadAprobada(content, 'sin-senal-actas')} conPdf={novedadAprobada(content, 'sin-senal-pdf')} conCorreos={novedadAprobada(content, 'sin-senal-correo')} conFotos={novedadAprobada(content, 'sin-senal-fotos')} />}
      {ruta === '/terminos' && <Terminos e={e} />}
      {ruta === '/cookies' && <Cookies conSinSenal={novedadAprobada(content, 'sin-senal-lectura')} conPendientes={novedadAprobada(content, 'sin-senal-actas')} conPdf={novedadAprobada(content, 'sin-senal-pdf')} conCorreos={novedadAprobada(content, 'sin-senal-correo')} conFotos={novedadAprobada(content, 'sin-senal-fotos')} />}
      {ruta === '/licencias' && <Licencias />}
    </Marco>
  )
}
