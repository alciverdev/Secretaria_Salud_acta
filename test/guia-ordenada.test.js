import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

// Novedad «guia-ordenada»: la guía nueva (GUIA_ORDENADA), hecha desde cero por módulo. Sin ella la guía es la de hoy.
process.env.DATABASE_URL = ''

const ORDEN = ['inicio', 'actas', 'llenar', 'mi-contrato', 'contratos', 'usuarios', 'permisos', 'componentes', 'evidencias', 'visitas', 'historial', 'eliminados', 'ajustes']

// los data-guia que existen en las pantallas
const existentes = new Set()
const leer = (d) => {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const ruta = path.join(d, f.name)
    if (f.isDirectory()) leer(ruta)
    else if (/\.tsx$/.test(f.name)) for (const m of fs.readFileSync(ruta, 'utf8').matchAll(/(?:data-guia|[ {]guia)="([^"]+)"/g)) existentes.add(m[1])
  }
}
leer(fileURLToPath(new URL('../src', import.meta.url)))
// los que la pantalla pone según el estado (data-guia={cond ? 'x' : undefined}) o solo cuando hay un acta/ficha/vista previa abierta
const DINAMICOS = ['subcomponentes-primero', 'usuarios-persona', 'usuarios-filtro-identidad', 'acta-finalizar', 'acta-firmas', 'permisos-casillas']
const hay = (o) => existentes.has(o) || DINAMICOS.includes(o)

// pantalla (archivos) de cada ruta de la guía, y de las pantallas a las que «llevaA» abre
const src = (...f) => f.map((x) => fs.readFileSync(new URL(`../src/${x}`, import.meta.url), 'utf8'))
const GLOBAL = src('components/LayoutEscudo.tsx', 'components/AvisoSinSenal.tsx', 'components/Campana.tsx', 'components/DescargarApk.tsx', 'lib/guia.tsx')
const ARCHIVOS = {
  '/inicio': [...src('pages/InicioEscudo.tsx', 'pages/InicioResumen.tsx'), ...GLOBAL],
  '/nueva': src('pages/ActasDigitales.tsx', 'components/MarcarVisita.tsx'),
  '/actas': src('pages/ActasDigitales.tsx', 'components/FiltroConcepto.tsx', 'components/PendientesActas.tsx', 'components/CorreoEnCola.tsx', 'components/FotosEnCola.tsx'),
  '/mi-contrato': src('pages/MiContrato.tsx', 'pages/contratos/Ficha.tsx'),
  '/actas/practica': src('pages/EditorActa.tsx', 'components/CorrectorOrtografico.tsx'),
  '/actas/practica/final': src('pages/EditorActa.tsx'),
  '/contratos': src('pages/Contratos.tsx'),
  '/contratos/cargar': src('pages/contratos/Cargar.tsx', 'components/GuardarPdf.tsx'),
  '/contratos/actas': src('pages/contratos/Actas.tsx'),
  '/contratos/adiciones': src('pages/contratos/Adiciones.tsx'),
  '/usuarios': src('pages/Usuarios.tsx', 'components/RevisionIdentidad.tsx'),
  '/permisos': src('pages/Permisos.tsx', 'components/PermisosEquipo.tsx', 'components/PermisosPorNivel.tsx'),
  '/componentes': src('pages/Componentes.tsx'),
  '/evidencias': src('pages/Evidencias.tsx', 'components/Fotos.tsx', 'components/FiltroConcepto.tsx'),
  '/visitas': src('pages/Visitas.tsx'),
  '/historial': src('pages/Historial.tsx'),
  '/eliminados': src('pages/Eliminados.tsx'),
  '/ajustes': src('pages/Ajustes.tsx', 'components/MiFirma.tsx', 'components/FotoPerfil.tsx', 'components/AjustesLegal.tsx', 'components/Papelera.tsx'),
}
const LLEVA = {
  borrador: src('pages/EditorActa.tsx', 'components/EvidenciasActa.tsx', 'components/CorrectorOrtografico.tsx'),
  finalizada: src('pages/EditorActa.tsx', 'components/EvidenciasActa.tsx'),
  contrato: src('pages/contratos/Ficha.tsx'),
  'contrato-activable': src('pages/contratos/Ficha.tsx'),
}
const en = (archivos, o) => archivos.some((t) => t.includes(`'${o}'`) || t.includes(`"${o}"`))
// controles que solo ve quien tiene un permiso
const PERMISO = { 'contratos-cargar': 'contratos.cargar', 'guardar-pdf': 'contratos.cargar', 'adiciones-cdp-alcanza': 'contratos.adiciones', 'adiciones-valor-contrato': 'contratos.adiciones', 'activar-correo': 'contratos.activar', 'contratos-origen': 'contratos.cargar', 'cargar-actas': 'contratos.actas', 'cargar-adiciones': 'contratos.adiciones', 'activar-enviar': 'contratos.activar', 'ficha-pagar': 'contratos.pagos', 'ficha-rp2-numero': 'contratos.adiciones', 'datos-entidad': 'usuarios.admin', papelera: 'usuarios.admin', 'admin-permisos': 'usuarios.admin', 'visitas-filtro': 'visitas.ver', 'visitas-tipo': 'visitas.registrar', 'usuarios-eliminar': 'usuarios.admin', 'contrato-eliminar': 'usuarios.admin' }

/** «Llenar un acta» como la ve quien NO tiene aprobada «guia-acta-practica»: los pasos de la guía ordenada, tal cual. */
const sinPractica = (guia) => {
  const m = guia.find((x) => x.modulo === 'llenar')
  return { ...m, pasos: m.pasos.filter((p) => [p.sinNovedad].flat().includes('guia-acta-practica')).map(({ sinNovedad, ...p }) => { const otras = [sinNovedad].flat().filter((x) => x !== 'guia-acta-practica'); return otras.length ? { ...p, sinNovedad: otras } : p }) }
}
const ctxTodo = (aprobadas, permitir = () => true) => ({ aprobada: (id) => aprobadas.includes(id), permitido: permitir, ruta: () => true })

test('registro: nueva, con guía de 1 paso, justo después de «filtro-por-concepto» y antes de «primera-apertura», y requiere la guía anterior', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const ids = NOVEDADES.map((x) => x.id)
  const n = NOVEDADES.find((x) => x.id === 'guia-ordenada')
  assert.ok(n && !n.interna)
  assert.equal(ids.indexOf('guia-ordenada'), ids.indexOf('filtro-por-concepto') + 1)
  assert.equal(ids.indexOf('guia-ordenada') + 1, ids.indexOf('sin-senal-lectura')) // «sin-senal-lectura» va entre ella y «primera-apertura»
  assert.equal(ids.indexOf('sin-senal-lectura') + 1, ids.indexOf('sin-senal-actas')) // y su parte 2, antes de «primera-apertura»
  assert.equal(ids.indexOf('sin-senal-actas') + 1, ids.indexOf('acta-fecha-del-dia'))
  assert.equal(ids.indexOf('acta-fecha-del-dia') + 15, ids.indexOf('primera-apertura')) // entre ellas, seis correcciones y el PDF sin señal
  assert.ok(n.corto.split(/\s+/).length <= 8)
  assert.equal(n.pasos.length, 1)
  assert.ok(existentes.has(n.pasos[0].objetivo))
  for (const r of n.requiere) assert.ok(ids.indexOf(r) >= 0 && ids.indexOf(r) < ids.indexOf('guia-ordenada'), `${r}`)
})

test('sin la novedad la guía es la de hoy; con ella es solo GUIA_ORDENADA', async () => {
  const { GUIA, GUIA_ORDENADA, guiaCompleta, modulosDeGuia, pasosDeModulo } = await import('../shared/guia.js')
  const sin = ctxTodo(['guia-por-modulo', 'guia-cubre-todo'])
  assert.equal(modulosDeGuia(sin), GUIA)
  assert.deepEqual(guiaCompleta(sin), GUIA.flatMap((m) => pasosDeModulo(m, sin)))
  const con = ctxTodo(['guia-por-modulo', 'guia-ordenada'])
  assert.equal(modulosDeGuia(con), GUIA_ORDENADA)
  assert.deepEqual(guiaCompleta(con), GUIA_ORDENADA.flatMap((m) => pasosDeModulo(m, con)))
  assert.deepEqual(guiaCompleta(con, 'actas'), pasosDeModulo(GUIA_ORDENADA.find((m) => m.modulo === 'actas'), con))
})

test('guía nueva: módulos en orden, topes de pasos y límites de título y texto', async () => {
  const { GUIA_ORDENADA } = await import('../shared/guia.js')
  assert.deepEqual(GUIA_ORDENADA.map((m) => m.modulo), ORDEN)
  for (const m of [...GUIA_ORDENADA.filter((x) => x.modulo !== 'llenar'), sinPractica(GUIA_ORDENADA)]) {
    const tope = (({ contratos: 17, llenar: 10, ajustes: 7 })[m.modulo] ?? 6)
    const cuantos = m.pasos.filter((p) => !['sin-senal-lectura', 'sin-senal-actas', 'sin-senal-formatos', 'sin-senal-correo', 'sin-senal-fotos'].includes(p.novedad) && !(m.modulo === 'llenar' && p.novedad === 'acta-fecha-del-dia')).length // sin señal: solo Android; el de la fecha SUSTITUYE a otro (abajo se mide lo que de verdad se ve)
    assert.ok(cuantos >= 3 && cuantos <= tope, `${m.modulo}: ${cuantos} pasos`)
    for (const p of m.pasos) {
      assert.ok(p.titulo.split(/\s+/).length <= 4, `${m.modulo}/${p.titulo}: título largo`)
      assert.ok(p.texto.split(/\s+/).length <= 14, `${m.modulo}/${p.titulo}: texto largo`)
    }
  }
})

test('el recorrido real no crece con las novedades nuevas (con y sin acta de práctica)', async () => {
  const { GUIA, GUIA_ORDENADA, pasosDeModulo } = await import('../shared/guia.js')
  const NUEVAS = ['sin-senal-actas', 'acta-fecha-del-dia']
  for (const [guia, nombre] of [[GUIA_ORDENADA, 'ordenada'], [GUIA, 'anterior']]) {
    for (const m of guia) {
      for (const practica of [true, false]) {
        for (const puede of [true, false]) {
          const vistos = (sin) => pasosDeModulo(m, { aprobada: (id) => !sin.includes(id) && (practica || id !== 'guia-acta-practica'), permitido: (x) => puede || x !== 'actas.descartar', ruta: () => true }).length
          assert.ok(vistos([]) <= vistos(NUEVAS), `${nombre}/${m.modulo} (práctica ${practica}): ${vistos([])} frente a ${vistos(NUEVAS)}`)
        }
      }
    }
  }
})

test('guía nueva: cada objetivo existe en src, las rutas existen y los ejemplos van rotulados y sin datos reales', async () => {
  const { GUIA_ORDENADA } = await import('../shared/guia.js')
  const { NOVEDADES } = await import('../shared/control.js')
  const acceso = fs.readFileSync(new URL('../src/lib/acceso-rutas.ts', import.meta.url), 'utf8')
  const rutas = new Set([...acceso.matchAll(/^\s*'(\/[a-z-]+)':/gm)].map((x) => x[1]))
  for (const m of GUIA_ORDENADA) {
    assert.ok(rutas.has(m.ruta), `${m.modulo}: ruta ${m.ruta}`)
    for (const p of m.pasos) {
      assert.ok(rutas.has('/' + (p.ruta ?? m.ruta).split('/')[1]), `${p.titulo}: ruta ${p.ruta}`)
      // cada marcador está en el archivo de LA pantalla de la ruta del paso (o, para fichas y actas abiertas, en la pantalla a la que lleva)
      const pantalla = p.llevaA ? LLEVA[p.llevaA] : null
      for (const o of [p.objetivo, p.objetivoExacto, p.objetivoRecorre].flat().filter(Boolean)) assert.ok(en(ARCHIVOS[p.ruta ?? m.ruta] ?? [], o) || (pantalla && en(pantalla, o)), `${m.modulo}/${p.titulo}: «${o}» no está en la pantalla ${p.ruta ?? m.ruta}`)
      for (const o of [p.objetivoActa].flat().filter(Boolean)) assert.ok(en(pantalla ?? [], o), `${m.modulo}/${p.titulo}: «${o}» no está en la pantalla a la que lleva`)
      // cada control con permiso propio lleva ese permiso en el paso
      for (const o of [p.objetivo, p.objetivoActa].flat().filter(Boolean)) if (PERMISO[o]) assert.ok([p.perm].flat().includes(PERMISO[o]), `${m.modulo}/${p.titulo}: falta el permiso ${PERMISO[o]}`)
      if (p.novedad) assert.ok(NOVEDADES.some((x) => x.id === p.novedad), p.novedad)
      for (const c of [p.conNovedad, p.sinNovedad].flat().filter(Boolean)) assert.ok(NOVEDADES.some((x) => x.id === c), c)
      for (const e of [p.ejemplo, p.ejemploExacto, p.ejemploPasos].filter(Boolean)) {
        assert.ok(/^Ejemplo ilustrativo/.test(e.etiqueta ?? ''), `${p.titulo}: el ejemplo va rotulado`)
        assert.ok(e.filas.length >= 1 && e.filas.length <= 3)
        for (const f of e.filas) {
          assert.ok(f.principal.length <= 70 && (f.secundario ?? '').length <= 70)
          assert.ok(!/@(?!ejemplo\.com)/.test(`${f.principal} ${f.secundario ?? ''}`), 'sin correos reales')
        }
      }
      // si el paso explica algo que no siempre existe, lleva su ejemplo o es fijo
      if (!p.fijo && p.objetivo) assert.ok(p.ejemplo || p.ejemploExacto || p.ejemploPasos || p.llevaA, `${m.modulo}/${p.titulo}: sin ejemplo ni fijo`)
    }
  }
})

test('guía nueva: ningún paso seguido repite el resaltado del anterior', async () => {
  const { GUIA_ORDENADA, pasosDeModulo } = await import('../shared/guia.js')
  const clave = (p) => JSON.stringify(p.objetivoExacto ?? p.objetivo ?? null)
  for (const sinConsulta of [true, false]) {
    const ctx = ctxTodo(sinConsulta ? [] : ['visitas-solo-consulta'], () => true)
    ctx.aprobada = (id) => (id === 'visitas-solo-consulta' ? !sinConsulta : true)
    for (const m of GUIA_ORDENADA) {
      const pasos = pasosDeModulo(m, ctx)
      for (let i = 1; i < pasos.length; i++) {
        if (clave(pasos[i]) === 'null') continue
        assert.notEqual(`${pasos[i].ruta}|${clave(pasos[i])}`, `${pasos[i - 1].ruta}|${clave(pasos[i - 1])}`, `${m.modulo}: «${pasos[i].titulo}» repite el resaltado`)
      }
    }
  }
})

test('guía nueva: nada de las cargas de CDP y RP ni de siglas informáticas', async () => {
  const { GUIA_ORDENADA } = await import('../shared/guia.js')
  for (const m of GUIA_ORDENADA) {
    for (const p of m.pasos) {
      const t = `${p.titulo} ${p.texto} ${JSON.stringify(p.ejemplo ?? p.ejemploExacto ?? p.ejemploPasos ?? '')}`
      assert.ok(!/cargar (el )?(cdp|rp)\b|cargue de (cdp|rp)|sin asignar|escaneado/i.test(t), `${p.titulo}: menciona la carga de CDP o RP`)
      assert.ok(!/\b(OCR|API|ZIP|URL|IP|HTTP|JSON)\b/.test(t), `${p.titulo}: siglas informáticas`)
      for (const o of [p.objetivo, p.objetivoActa].flat().filter(Boolean)) assert.ok(!/^(cdp|rp)-?(cargar|carga|origen)/.test(o), o)
    }
  }
})

test('guía nueva: cada paso sale solo a quien tiene la función (perm o novedad)', async () => {
  const { GUIA_ORDENADA, pasosDeModulo } = await import('../shared/guia.js')
  const por = (id) => (id === 'llenar' ? sinPractica(GUIA_ORDENADA) : GUIA_ORDENADA.find((m) => m.modulo === id))
  // Contratos: todos con su novedad y su permiso
  for (const p of por('contratos').pasos) assert.ok(p.novedad && p.perm, `contratos/${p.titulo}`)
  // Eliminados: solo el administrador general, con su novedad
  for (const p of por('eliminados').pasos) assert.ok(p.novedad === 'eliminar-logico' && p.perm === 'usuarios.admin', `eliminados/${p.titulo}`)
  // sin novedades aprobadas ni permisos, solo salen los pasos que siempre existen
  const nada = { aprobada: () => false, permitido: () => false, ruta: () => true }
  for (const m of GUIA_ORDENADA) for (const p of pasosDeModulo(m, nada)) assert.ok(p.fijo || (!p.novedad && !p.perm) || p.objetivo, `${m.modulo}/${p.titulo}`)
  assert.equal(pasosDeModulo(por('contratos'), nada).length, 0)
  assert.equal(pasosDeModulo(por('eliminados'), nada).length, 0)
  // solo con el permiso de cargar adiciones: nada de cargar contratos ni de marcar pagos
  const soloAdic = { aprobada: () => true, permitido: (x) => x === 'contratos.adiciones', ruta: () => true }
  const t = pasosDeModulo(por('contratos'), soloAdic).map((p) => p.titulo)
  assert.ok(t.includes('Adiciones') && t.includes('Guarda sin el número'))
  assert.ok(!t.includes('Cargar contratos') && !t.includes('Cronograma y pagos') && !t.includes('Enviar el enlace'))
  // visitas: en solo consulta no se enseña a registrar; el filtro del equipo solo con su permiso
  const ctx = { aprobada: () => true, permitido: (x) => x === 'visitas.registrar', ruta: () => true }
  const v = pasosDeModulo(por('visitas'), ctx).map((p) => p.titulo)
  assert.ok(!v.includes('Registra la visita') && v.includes('Cómo se marcan') && !v.includes('Visitas del equipo'))
})

test('guía nueva: los pasos que abren fichas y borradores piden una con el control, y los de Ajustes respetan quién ve cada cosa', async () => {
  const { GUIA_ORDENADA, pasosDeModulo } = await import('../shared/guia.js')
  const guia = fs.readFileSync(new URL('../src/lib/guia.tsx', import.meta.url), 'utf8')
  const por = (id) => (id === 'llenar' ? sinPractica(GUIA_ORDENADA) : GUIA_ORDENADA.find((m) => m.modulo === id))
  for (const p of por('llenar').pasos) assert.equal(p.soloPropia, true, `llenar/${p.titulo}`)
  assert.equal(por('contratos').pasos.find((p) => p.titulo === 'Número del RP 2').fichaCon, 'rp2-sin-numero')
  assert.ok(guia.includes('actaDelPaso(d.actas, paso') && guia.includes("paso.fichaCon === 'rp2-sin-numero'") && guia.includes('puedeEscribirRp2'))
  // «Tus datos» no sale al administrador general (Ajustes se lo oculta) y «Tu firma» no promete lo del perfil completo
  const aj = por('ajustes')
  const ctxAdmin = { aprobada: () => true, permitido: () => true, ruta: () => true }
  const ctxPersona = { aprobada: () => true, permitido: () => false, ruta: () => true }
  assert.ok(!pasosDeModulo(aj, ctxAdmin).some((p) => p.titulo === 'Tus datos'))
  assert.ok(pasosDeModulo(aj, ctxPersona).some((p) => p.titulo === 'Tus datos'))
  assert.ok(!/sin ellos|obligatori/i.test(aj.pasos.find((p) => p.titulo === 'Tu firma').texto))
})

test('«Llenar un acta»: recorrido completo del editor en orden, con el borrador propio y los marcadores de la pantalla real', async () => {
  const { GUIA_ORDENADA, pasosDeModulo } = await import('../shared/guia.js')
  const m = sinPractica(GUIA_ORDENADA)
  assert.equal(m.ruta, '/actas') // mismo acceso que Actas
  assert.deepEqual(m.pasos.map((p) => p.objetivoActa), ['acta-datos', 'acta-fecha', 'acta-aspectos', 'acta-hallazgos', 'acta-medida', 'acta-firmas', 'acta-finalizar', 'acta-autoguardado', 'acta-evidencias', 'acta-ver-pdf', 'acta-enviar'])
  const editor = fs.readFileSync(new URL('../src/pages/EditorActa.tsx', import.meta.url), 'utf8')
  for (const p of m.pasos) assert.ok(p.ejemploPasos && p.llevaA && p.soloPropia, p.titulo)
  for (const o of ['acta-datos', 'acta-aspectos', 'acta-hallazgos', 'acta-medida']) assert.ok(editor.includes(`'${o}'`) || editor.includes(`"${o}"`), o)
  // sin las novedades de cada paso solo salen los que siempre existen; las funciones sin su novedad no se enseñan
  const base = { aprobada: (id) => id === 'actas-formatos-completos' || id === 'guia-lleva-al-acta', permitido: () => true, ruta: () => true }
  const t = pasosDeModulo(m, base).map((p) => p.titulo)
  assert.deepEqual(t, ['Datos de arriba', 'Califica cada aspecto', 'Medida sanitaria', 'Firmas', 'Finaliza el acta', 'PDF y envío'])
})

test('el editor anterior de actas (sin «actas-formatos-completos») solo recibe pasos de controles que sí tiene', async () => {
  const { GUIA_ORDENADA, pasosDeModulo } = await import('../shared/guia.js')
  const v1 = fs.readFileSync(new URL('../src/pages/v1/EditorActa.tsx', import.meta.url), 'utf8')
  const v1l = fs.readFileSync(new URL('../src/pages/v1/ActasDigitales.tsx', import.meta.url), 'utf8')
  const ctx = { aprobada: (id) => id !== 'actas-formatos-completos', permitido: () => true, ruta: () => true }
  for (const id of ['actas', 'llenar']) {
    for (const p of pasosDeModulo((id === 'llenar' ? sinPractica(GUIA_ORDENADA) : GUIA_ORDENADA.find((m) => m.modulo === id)), ctx)) {
      for (const o of [p.objetivo, p.objetivoActa].flat().filter(Boolean)) assert.ok(v1.includes(`"${o}"`) || v1.includes(`'${o}'`) || v1l.includes(`"${o}"`) || v1l.includes(`'${o}'`), `${id}/${p.titulo}: «${o}» no está en el editor anterior`)
    }
  }
})

test('los textos de «Llenar un acta» no prometen lo que un formato no tiene ni lo que se pierde sin conexión', async () => {
  const { GUIA_ORDENADA } = await import('../shared/guia.js')
  const m = sinPractica(GUIA_ORDENADA)
  const f = m.pasos.find((p) => p.objetivoActa === 'acta-firmas')
  assert.ok(!/quien atiende/i.test(f.texto + JSON.stringify(f.ejemploPasos)))
  assert.ok(!/no se pierde/i.test(JSON.stringify(m.pasos.find((p) => p.objetivoActa === 'acta-autoguardado'))))
})

test('pasos de llenado: borrador propio primero, si no la finalizada más reciente, si no el ejemplo; el administrador general no necesita actas propias', async () => {
  const { GUIA_ORDENADA } = await import('../shared/guia.js')
  const guia = fs.readFileSync(new URL('../src/lib/guia.tsx', import.meta.url), 'utf8')
  const editor = fs.readFileSync(new URL('../src/pages/EditorActa.tsx', import.meta.url), 'utf8')
  assert.ok(guia.includes('actaDelPaso(d.actas, paso'))
  // la misma elección que hace la pantalla, con la lista de actas
  const elegir = (actas, p) => {
    const mas = (f) => actas.filter(f).sort((x, y) => String(y.actualizado).localeCompare(String(x.actualizado)))[0]
    return mas((x) => x.estado === p.llevaA && (!p.soloPropia || x.propia)) ?? (p.llevaATambien ? (mas((x) => x.estado === p.llevaATambien && x.propia) ?? mas((x) => x.estado === p.llevaATambien)) : undefined)
  }
  const m = sinPractica(GUIA_ORDENADA)
  const datos = m.pasos.find((p) => p.objetivoActa === 'acta-datos')
  const fin = m.pasos.find((p) => p.objetivoActa === 'acta-finalizar')
  const propiaBorr = { id: 1, estado: 'borrador', propia: true, actualizado: '2026-01-01' }
  const ajenaBorr = { id: 2, estado: 'borrador', propia: false, actualizado: '2026-03-01' }
  const finalA = { id: 3, estado: 'finalizada', propia: true, actualizado: '2026-02-01' }
  const finalB = { id: 4, estado: 'finalizada', propia: false, actualizado: '2026-04-01' }
  assert.equal(elegir([finalA, finalB, ajenaBorr, propiaBorr], datos).id, 1) // borrador propio primero
  assert.equal(elegir([finalA, finalB, ajenaBorr], datos).id, 3) // sin borrador propio: la finalizada propia
  assert.equal(elegir([finalB, ajenaBorr], datos).id, 4) // administrador general: la finalizada más reciente que ve
  assert.equal(elegir([], datos), undefined) // sin nada: el ejemplo
  assert.equal(elegir([finalA], fin), undefined) // Finalizar y «Se guarda solo» exigen borrador propio
  // los pasos que sirven en una acta finalizada traen sus marcadores en esa pantalla (el formulario se ve en solo lectura)
  const tambien = m.pasos.filter((p) => p.llevaATambien)
  assert.deepEqual(tambien.map((p) => p.objetivoActa), ['acta-datos', 'acta-aspectos', 'acta-hallazgos', 'acta-medida', 'acta-firmas', 'acta-evidencias'])
  // aspectos, hallazgos y medida solo existen en formatos de inspección; las fotos se suben en finalizadas propias
  for (const o of ['acta-aspectos', 'acta-hallazgos', 'acta-medida']) assert.equal(m.pasos.find((p) => p.objetivoActa === o).formato, 'inspeccion')
  assert.equal(m.pasos.find((p) => p.objetivoActa === 'acta-evidencias').llevaA, 'finalizada')
  assert.ok(/finalizadas/.test(m.pasos.find((p) => p.objetivoActa === 'acta-evidencias').texto) && !/firma guardada/.test(JSON.stringify(m.pasos.find((p) => p.objetivoActa === 'acta-firmas'))))
  assert.ok(!m.pasos.find((p) => p.objetivoActa === 'acta-autoguardado').llevaATambien)
  assert.ok(editor.includes('disabled={!editable}') && editor.includes('acta-datos') && editor.includes('acta-firmas'))
  // el ejemplo de respaldo enseña varias filas útiles
  for (const p of tambien) assert.ok(p.ejemploPasos.filas.length >= 2 && p.ejemploPasos.filas.length <= 3, p.titulo)
  assert.equal(datos.ejemploPasos.filas.length, 3)
})

test('el recorrido de actas: formato con la sección, una sola consulta por recorrido y sin navegar de nuevo a la misma acta; sin «guia-lleva-al-acta» no salen los pasos de llenado', async () => {
  const { GUIA_ORDENADA, pasosDeModulo } = await import('../shared/guia.js')
  const { formulario } = await import('../shared/formularios/index.js')
  const guia = fs.readFileSync(new URL('../src/lib/guia.tsx', import.meta.url), 'utf8')
  // formato: los que no son de inspección no tienen aspectos, hallazgos ni medida
  const todos = ['capacitacion', 'ficha-1', 'medida-aplicacion', 'toma-muestras-alimentos'].map(formulario).filter(Boolean)
  assert.ok(todos.length >= 1 && todos.every((f) => f.familia !== 'inspeccion'))
  assert.ok(guia.includes('(tipo: string) => formulario(tipo)?.familia'))
  // una consulta por recorrido y sin navegar de nuevo
  assert.ok(guia.includes('listaDeRecorrido(memoActas.current') && guia.includes('memoActas.current = {}'))
  assert.ok(guia.includes('rutaActual() !== rutaActa') && guia.includes("paso.soloPropia && rutaActual().startsWith('/actas/')"))
  // sin la novedad de llevar al acta, ningún paso de llenado
  const m = sinPractica(GUIA_ORDENADA)
  const sin = { aprobada: (id) => id !== 'guia-lleva-al-acta', permitido: () => true, ruta: () => true }
  assert.equal(pasosDeModulo(m, sin).length, 0)
})

test('la lista de actas del recorrido va ligada a la persona y al recorrido, y una respuesta tardía no navega', async () => {
  const { listaDeRecorrido, puedeLlevarAlActa } = await import('../shared/guia.js')
  const guia = fs.readFileSync(new URL('../src/lib/guia.tsx', import.meta.url), 'utf8')
  let pedidas = 0
  const ok = (v) => () => (pedidas++, Promise.resolve(v))
  const memo = {}
  // una sola consulta por recorrido y persona
  const a = listaDeRecorrido(memo, '7|1', ok('a'))
  assert.equal(listaDeRecorrido(memo, '7|1', ok('x')), a)
  assert.equal(pedidas, 1)
  // otra persona o otro recorrido: de cero
  assert.notEqual(listaDeRecorrido(memo, '8|1', ok('b')), a)
  assert.notEqual(listaDeRecorrido(memo, '8|2', ok('c')), a)
  assert.equal(pedidas, 3)
  // una petición vieja que falla no borra la del recorrido vigente
  const viejo = {}
  let rechazar
  const lenta = listaDeRecorrido(viejo, '7|1', () => new Promise((_, r) => { rechazar = r }))
  const nueva = listaDeRecorrido(viejo, '7|2', ok('nueva'))
  rechazar(new Error('falló'))
  await lenta.catch(() => {})
  await new Promise((r) => setTimeout(r, 5))
  assert.equal(viejo.lista, nueva)
  // una que falla en el recorrido vigente sí se borra, para poder reintentar
  const m2 = {}
  const mala = listaDeRecorrido(m2, '1|1', () => Promise.reject(new Error('x')))
  await mala.catch(() => {})
  await new Promise((r) => setTimeout(r, 5))
  assert.equal(m2.lista, undefined)
  // respuesta tardía: no navega si el paso se cerró o ya mostró el ejemplo
  assert.equal(puedeLlevarAlActa({ vivo: true, ejemploMostrado: false }), true)
  assert.equal(puedeLlevarAlActa({ vivo: false, ejemploMostrado: false }), false)
  assert.equal(puedeLlevarAlActa({ vivo: true, ejemploMostrado: true }), false)
  // la pantalla usa esas funciones, ata la clave a la persona y sube el recorrido al abrir la guía
  assert.ok(guia.includes('listaDeRecorrido(memoActas.current, clave') && guia.includes("`${usuario?.id ?? ''}|${recorrido.current}`") && guia.includes('puedeLlevarAlActa({ vivo, ejemploMostrado, vigente: vigente() })') && guia.includes('ejemploMostrado = true'))
  assert.ok((guia.match(/recorrido\.current\+\+/g) ?? []).length >= 4)
})

test('pasos seguidos del llenado siguen en la misma acta de trabajo; las fotos van junto al PDF, ya finalizada', async () => {
  const { GUIA_ORDENADA, actaDelPaso } = await import('../shared/guia.js')
  const guia = fs.readFileSync(new URL('../src/lib/guia.tsx', import.meta.url), 'utf8')
  const m = sinPractica(GUIA_ORDENADA)
  const por = (o) => m.pasos.find((p) => p.objetivoActa === o)
  const fam = () => 'inspeccion'
  const borr1 = { id: 4, estado: 'borrador', propia: true, actualizado: '2026-01-02', tipo: 'x' }
  const borr2 = { id: 5, estado: 'borrador', propia: true, actualizado: '2026-01-03', tipo: 'x' }
  const fin = { id: 3, estado: 'finalizada', propia: true, actualizado: '2026-01-09', tipo: 'x' }
  const lista = [fin, borr1, borr2]
  // la acta de trabajo (ya elegida) manda aunque haya otra borrador más reciente
  for (const o of ['acta-datos', 'acta-aspectos', 'acta-hallazgos', 'acta-medida', 'acta-firmas', 'acta-finalizar', 'acta-autoguardado']) assert.equal(actaDelPaso(lista, por(o), fam, 4).id, 4, o)
  assert.equal(actaDelPaso(lista, por('acta-datos'), fam, null).id, 5) // sin acta de trabajo: la más reciente
  // las fotos y el PDF van a la finalizada, una detrás de otra, y Finaliza no usa la finalizada
  assert.equal(actaDelPaso(lista, por('acta-evidencias'), fam, 4).id, 3)
  assert.equal(actaDelPaso(lista, por('acta-ver-pdf'), fam, 4).id, 3)
  assert.equal(actaDelPaso([fin], por('acta-finalizar'), fam, null), undefined)
  // pasos seguidos de Fotos y PDF: ninguna salida a otra acta entre el borrador y la finalizada
  const ob = m.pasos.map((p) => p.llevaA)
  assert.deepEqual(ob.filter((x, i) => i > 0 && x !== ob[i - 1]), ['finalizada'])
  // la pantalla espera a que la acta nueva se pinte: sondeo y tope más largo
  assert.ok(guia.includes('window.setInterval(() => { if (!vivo || terminado)') && guia.includes('prorrogado = true') && guia.includes('memoActas.current.trabajo'))
})

test('acta de trabajo: los pasos viejos no la usan, vive con la clave, se descarta si cambió y los pasos de formato o de fotos no la cambian ni usan actas ajenas', async () => {
  const { actaDelPaso, descartarTrabajo, listaDeRecorrido, GUIA_ORDENADA } = await import('../shared/guia.js')
  const guia = fs.readFileSync(new URL('../src/lib/guia.tsx', import.meta.url), 'utf8')
  const m = sinPractica(GUIA_ORDENADA)
  const por = (o) => m.pasos.find((p) => p.objetivoActa === o)
  const insp = (tipo) => (tipo === 'ficha' ? 'formulario' : 'inspeccion')
  const b = (id, tipo, d, propia = true) => ({ id, tipo, estado: 'borrador', propia, actualizado: d })
  // 5: un paso que no es de la guía nueva (soloPropia falso) nunca usa la acta de trabajo
  const viejo = { llevaA: 'borrador' }
  assert.equal(actaDelPaso([b(1, 'x', '2026-01-01'), b(2, 'x', '2026-01-02')], viejo, insp, 1).id, 2)
  assert.ok(guia.includes('duenoDelTrabajo(paso) && a && a.estado') && !/\n\s*if \(a && a.estado === 'borrador' && a.propia\) memoActas/.test(guia))
  // 1: cambiar de persona o de recorrido borra la acta de trabajo junto con la lista
  const memo = {}
  listaDeRecorrido(memo, '7|1', () => Promise.resolve({ actas: [] }))
  memo.trabajo = 4
  listaDeRecorrido(memo, '7|1', () => Promise.resolve({ actas: [] }))
  assert.equal(memo.trabajo, 4)
  listaDeRecorrido(memo, '8|1', () => Promise.resolve({ actas: [] }))
  assert.equal(memo.trabajo, undefined)
  memo.trabajo = 9
  listaDeRecorrido(memo, '8|2', () => Promise.resolve({ actas: [] }))
  assert.equal(memo.trabajo, undefined)
  // 2: un borrador que ya no sirve se descarta (y la lista se pide otra vez), y la elección sigue con lo vigente
  memo.trabajo = 4
  descartarTrabajo(memo)
  assert.equal(memo.trabajo, undefined)
  assert.equal(memo.lista, undefined)
  const fresca = [{ id: 4, tipo: 'x', estado: 'finalizada', propia: true, actualizado: '2026-01-05' }, b(5, 'x', '2026-01-03')]
  assert.equal(actaDelPaso(fresca, por('acta-datos'), insp, undefined).id, 5)
  assert.ok(guia.includes('descartarTrabajo(memoActas.current)') && guia.includes('/actas/${a.id}`') && guia.includes('debeValidarTrabajo({ paso, acta: a'))
  // 3: si el borrador de trabajo no es de inspección, los pasos que lo exigen no cambian de acta (ejemplo) y no fijan otra
  const lista = [b(1, 'ficha', '2026-01-01'), b(2, 'x', '2026-01-09')]
  assert.equal(actaDelPaso(lista, por('acta-aspectos'), insp, 1), undefined)
  assert.equal(actaDelPaso(lista, por('acta-datos'), insp, 1).id, 1)
  assert.equal(actaDelPaso(lista, por('acta-aspectos'), insp, undefined).id, 2)
  for (const o of ['acta-aspectos', 'acta-hallazgos', 'acta-medida']) assert.ok(por(o).formato === 'inspeccion')
  // 4: las fotos solo usan actas propias (nunca una ajena); sin propia, ejemplo
  const fotos = por('acta-evidencias')
  assert.equal(actaDelPaso([b(7, 'x', '2026-01-01', false), { id: 8, tipo: 'x', estado: 'finalizada', propia: false, actualizado: '2026-01-02' }], fotos, insp, undefined), undefined)
  assert.equal(actaDelPaso([b(7, 'x', '2026-01-01', false), b(9, 'x', '2026-01-01')], fotos, insp, undefined).id, 9)
  // una finalizada ajena sigue sirviendo para solo mirar (los pasos de datos)
  assert.equal(actaDelPaso([{ id: 8, tipo: 'x', estado: 'finalizada', propia: false, actualizado: '2026-01-02' }], por('acta-datos'), insp, undefined).id, 8)
})

test('validar siempre la acta de trabajo (también de respaldo), los pasos de inspección no la descartan y el resaltado solo vale dentro de la acta nueva y estable', async () => {
  const { GUIA_ORDENADA, debeValidarTrabajo, duenoDelTrabajo, objetivoValido, estable } = await import('../shared/guia.js')
  const guia = fs.readFileSync(new URL('../src/lib/guia.tsx', import.meta.url), 'utf8')
  const editor = fs.readFileSync(new URL('../src/pages/EditorActa.tsx', import.meta.url), 'utf8')
  const m = sinPractica(GUIA_ORDENADA)
  const por = (o) => m.pasos.find((p) => p.objetivoActa === o)
  // B: se valida siempre que la acta elegida sea la de trabajo, también en «Fotos» (donde llega como respaldo); los pasos viejos nunca
  assert.equal(debeValidarTrabajo({ paso: por('acta-evidencias'), acta: { id: 4 }, trabajo: 4 }), true)
  assert.equal(debeValidarTrabajo({ paso: por('acta-datos'), acta: { id: 4 }, trabajo: 4 }), true)
  assert.equal(debeValidarTrabajo({ paso: por('acta-datos'), acta: { id: 5 }, trabajo: 4 }), false)
  assert.equal(debeValidarTrabajo({ paso: { llevaA: 'borrador' }, acta: { id: 4 }, trabajo: 4 }), false)
  // C: solo los pasos sin formato son dueños de la acta de trabajo (fijarla y descartarla)
  for (const o of ['acta-aspectos', 'acta-hallazgos', 'acta-medida']) assert.equal(duenoDelTrabajo(por(o)), false, o)
  for (const o of ['acta-datos', 'acta-firmas', 'acta-finalizar']) assert.equal(duenoDelTrabajo(por(o)), true, o)
  assert.equal(duenoDelTrabajo({ llevaA: 'borrador' }), false)
  assert.ok(guia.includes('if (!duenoDelTrabajo(paso)) a = undefined'))
  // A: un objetivo vale solo si está conectado y dentro de la acta abierta
  const nodo = (conectado = true) => ({ isConnected: conectado })
  const actaNueva = { contains: (x) => x.__en === 'nueva' }
  assert.equal(objetivoValido({ elemento: { ...nodo(), __en: 'nueva' }, contenedor: actaNueva }), true)
  assert.equal(objetivoValido({ elemento: { ...nodo(), __en: 'anterior' }, contenedor: actaNueva }), false) // el resto de la acta anterior
  assert.equal(objetivoValido({ elemento: { ...nodo(false), __en: 'nueva' }, contenedor: actaNueva }), false) // ya no está en la pantalla
  assert.equal(objetivoValido({ elemento: nodo(), contenedor: null }), false) // la acta nueva aún no se pintó
  const x = {}
  assert.equal(estable(null, x), false)
  assert.equal(estable(x, x), true)
  assert.equal(estable(x, {}), false)
  // la pantalla busca dentro de la acta por su id (también al saltar borrador↔finalizada) y exige dos lecturas del mismo nodo
  assert.ok(editor.includes('data-acta-id={id}') && guia.includes('[data-acta-id="${rutaActa.split') && guia.includes('objetivoValido({ elemento: el') && guia.includes('siguienteLectura({ previo: visto, actual: el })'))
})

test('cada lectura del objetivo se revalida y hay un tope duro: lecturas estables, contenedor que desaparece, nodo que cambia siempre y decisión al vencer', async () => {
  const { siguienteLectura, decidirTrasTope, TOPE_DURO_ACTA } = await import('../shared/guia.js')
  const guia = fs.readFileSync(new URL('../src/lib/guia.tsx', import.meta.url), 'utf8')
  const a = {}
  const b = {}
  // dos lecturas válidas seguidas del mismo nodo = estable
  let l = siguienteLectura({ previo: null, actual: a })
  assert.deepEqual([l.visto === a, l.estable], [true, false])
  l = siguienteLectura({ previo: l.visto, actual: a })
  assert.equal(l.estable, true)
  // el contenedor desaparece (lectura sin nodo): se olvida el nodo y hacen falta otras dos lecturas
  l = siguienteLectura({ previo: l.visto, actual: null })
  assert.deepEqual([l.visto, l.estable], [null, false])
  l = siguienteLectura({ previo: l.visto, actual: a })
  assert.equal(l.estable, false)
  // un nodo que cambia en cada lectura nunca es estable
  let previo = null
  for (const n of [a, b, a, b, a]) {
    const r = siguienteLectura({ previo, actual: n })
    assert.equal(r.estable, false)
    previo = r.visto
  }
  // al vencer el tope duro: con un nodo válido se resalta aunque no sea estable; sin nodo, el ejemplo
  assert.equal(decidirTrasTope({ nodoValido: true }), 'resaltar')
  assert.equal(decidirTrasTope({ nodoValido: false }), 'ejemplo')
  assert.ok(TOPE_DURO_ACTA >= 5000 && TOPE_DURO_ACTA <= 8000)
  // la pantalla: cada lectura de una acta abierta empieza sin nodo, no hay estabilidad solo en el movimiento natural y el tope duro limpia sondeo y observador
  assert.ok(guia.includes('if (objReal && paso.soloPropia) el = null') && guia.includes('window.setTimeout(buscar, 250) // otra lectura') && guia.includes('}, TOPE_DURO_ACTA)') && guia.includes('window.clearTimeout(duroT)'))
})

test('un solo limpiador del paso, token de paso y tope duro de una sola vez', async () => {
  const { tokenVigente, decidirDuro, puedeLlevarAlActa } = await import('../shared/guia.js')
  const guia = fs.readFileSync(new URL('../src/lib/guia.tsx', import.meta.url), 'utf8')
  // token: una respuesta de un paso anterior no actúa
  assert.equal(tokenVigente(5, 5), true)
  assert.equal(tokenVigente(6, 5), false)
  assert.equal(puedeLlevarAlActa({ vivo: true, ejemploMostrado: false, vigente: true }), true)
  assert.equal(puedeLlevarAlActa({ vivo: true, ejemploMostrado: false, vigente: false }), false)
  assert.equal(puedeLlevarAlActa({ vivo: true, ejemploMostrado: false }), true) // sin token (pasos viejos) como siempre
  // el tope duro: una sola vez, nunca después de resolver, cerrar o avanzar
  assert.equal(decidirDuro({ resuelto: false, vigente: true, vivo: true }), true)
  assert.equal(decidirDuro({ resuelto: true, vigente: true, vivo: true }), false)
  assert.equal(decidirDuro({ resuelto: false, vigente: false, vivo: true }), false)
  assert.equal(decidirDuro({ resuelto: false, vigente: true, vivo: false }), false)
  // la pantalla: una función limpia todo y se llama en cada salida (terminar, rendir, tope duro, cerrar/avanzar/desmontar) y el token se compara en las respuestas tardías
  assert.equal((guia.match(/const limpiarPasoActa = \(\) => \{/g) ?? []).length, 1)
  const cuerpo = guia.slice(guia.indexOf('const limpiarPasoActa = () => {'), guia.indexOf('const rendir = () => {'))
  for (const x of ['clearTimeout(t)', 'clearTimeout(tardoT)', 'clearTimeout(topeT)', 'clearTimeout(duroT)', 'clearInterval(sondeo)', 'mo?.disconnect()', 'visto = null']) assert.ok(cuerpo.includes(x), x)
  assert.ok((guia.match(/limpiarPasoActa\(\)/g) ?? []).length >= 5)
  const limpieza = guia.slice(guia.lastIndexOf('vivo = false\n      ac?.abort()'))
  assert.ok(/pasoToken\.current\+\+\n\s+limpiarPasoActa\(\)/.test(limpieza), 'el desmontaje (cerrar, avanzar o retroceder) limpia y cambia el token')
  assert.ok(guia.includes('decidirDuro({ resuelto, vigente: vigente(), vivo })') && guia.includes('? null : visto'))
  assert.ok(!guia.includes('clearInterval(sondeo)\n      window.clearTimeout(duroT)'), 'sin limpiezas sueltas')
})

test('regla de terminación: resaltado, ejemplo o solo texto; un paso de acta nunca se salta; tabla de casos', async () => {
  const { decidirTerminacion, decidirDuro, GUIA_ORDENADA } = await import('../shared/guia.js')
  const guia = fs.readFileSync(new URL('../src/lib/guia.tsx', import.meta.url), 'utf8')
  // tabla: movimiento natural (no cambia la decisión) × ejemplo o ejemploPasos × nodo × tarda o no (el tope duro decide lo mismo que el normal)
  for (const natural of [true, false]) {
    for (const tieneEjemplo of [true, false]) {
      for (const nodoValido of [true, false]) {
        for (const tarda of [true, false]) {
          const r = decidirTerminacion({ nodoValido, tieneEjemplo, esDeActa: true })
          const esperado = nodoValido ? 'resaltar' : tieneEjemplo ? 'ejemplo' : 'texto'
          assert.equal(r, esperado, JSON.stringify({ natural, tieneEjemplo, nodoValido, tarda }))
          assert.notEqual(r, 'segun-acceso')
        }
      }
    }
  }
  // fuera de una acta, sin ejemplo y sin su control, todo sigue como hoy (se salta para quien no lo tiene); con ejemplo nunca se salta
  assert.equal(decidirTerminacion({ nodoValido: false, tieneEjemplo: false, esDeActa: false }), 'segun-acceso')
  assert.equal(decidirTerminacion({ nodoValido: false, tieneEjemplo: true, esDeActa: false }), 'ejemplo')
  // todo paso de acta de la guía nueva tiene su ejemplo (nunca termina en salto) y el tope duro no actúa dos veces
  for (const p of sinPractica(GUIA_ORDENADA).pasos) assert.ok(p.ejemploPasos, p.titulo)
  assert.equal(decidirDuro({ resuelto: true, vigente: true, vivo: true }), false)
  // la pantalla: rendir es idempotente, el tope duro bloquea la navegación tardía y no salta pasos de acta con ejemplo
  assert.ok(guia.includes('if (rendido) return') && guia.includes('rendido = true'))
  assert.ok(guia.includes('paso.soloPropia && completos && paso.ejemploPasos') && guia.includes('segunAcceso && !paso.soloPropia'))
  assert.ok(guia.includes('ejemploMostrado = true\n        if (!objReal) {') && guia.includes("decidirTerminacion({ nodoValido: resaltado, tieneEjemplo, esDeActa: true })"))
})

test('«Llenar un acta» recorre el acta de práctica: no pide ningún acta creada y señala controles reales del editor', async () => {
  const { GUIA_ORDENADA, pasosDeModulo } = await import('../shared/guia.js')
  const todo = GUIA_ORDENADA.find((x) => x.modulo === 'llenar')
  const m = { ...todo, pasos: todo.pasos.filter((p) => [p.conNovedad].flat().includes('guia-acta-practica')) }
  assert.equal(m.ruta, '/actas') // mismo acceso que Actas
  assert.deepEqual(m.pasos.map((p) => p.objetivo), ['acta-practica', 'acta-corrector', 'acta-datos', 'acta-fecha', 'acta-aspectos', 'acta-hallazgos', 'acta-medida', 'acta-firmas', 'acta-autoguardado', 'acta-finalizar', 'acta-ver-pdf', 'acta-enviar', 'acta-evidencias'])
  // ningún paso busca, abre ni depende de un acta de la persona
  for (const p of m.pasos) assert.ok(p.ruta.startsWith('/actas/practica') && !p.llevaA && !p.soloPropia && !p.objetivoActa, p.titulo)
  const base = { aprobada: (id) => id === 'actas-formatos-completos' || id === 'guia-acta-practica', permitido: () => true, ruta: () => true }
  assert.deepEqual(pasosDeModulo(m, base).map((p) => p.titulo), ['Acta de práctica', 'Datos de arriba', 'Califica cada aspecto', 'Medida sanitaria', 'Firmas', 'Finaliza el acta', 'PDF y envío'])
})

test('acta de práctica: ninguna acción llega al servidor y solo existe con «guia-acta-practica» aprobada', async () => {
  const editor = fs.readFileSync(new URL('../src/pages/EditorActa.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
  const app = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const practica = fs.readFileSync(new URL('../src/lib/actaPractica.ts', import.meta.url), 'utf8')
  assert.ok(!/\bapi\b|fetch\(|localStorage|sessionStorage|indexedDB/.test(practica), 'la práctica vive solo en memoria')
  // cada acción del editor sale antes de llamar al servidor
  for (const corte of ['    if (practica) return\n    // NOVEDAD:guardado-sin-pisar' /* NOVEDAD:guardado-sin-pisar: la lectura puede esperar un guardado en camino */,'!pideSugerencias || practica', 'anotarPractica(enviar)', "if (practica) return setAviso({ ok: true, t: 'Es una práctica: no se envió", "if (practica) return setAviso({ ok: true, t: 'Es una práctica: no se genera el PDF", '!practica && novedadAprobada(content, \'actas-borrar-borradores\')']) assert.ok(editor.includes(corte), corte)
  assert.ok(editor.indexOf('anotarPractica(datos)') < editor.indexOf('/finalizar`'))
  assert.ok(app.includes("enPractica && completos && novedadAprobada(content, 'guia-acta-practica')") && app.includes('olvidarPractica()'))
  const { actaPractica, anotarPractica, olvidarPractica } = await import('../src/lib/actaPractica.ts').catch(() => ({}))
  if (!actaPractica) return // sin soporte para leer TypeScript en esta versión de Node
  anotarPractica({ nombreComercial: 'Otro' })
  olvidarPractica()
  assert.equal(actaPractica(false).datos.nombreComercial, 'Establecimiento de Ejemplo')
})
