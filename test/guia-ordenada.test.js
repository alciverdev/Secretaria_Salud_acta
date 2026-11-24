import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

// Novedad «guia-ordenada»: la guía nueva (GUIA_ORDENADA), hecha desde cero por módulo. Sin ella la guía es la de hoy.
process.env.DATABASE_URL = ''

const ORDEN = ['inicio', 'actas', 'llenar', 'contratos', 'usuarios', 'permisos', 'componentes', 'evidencias', 'visitas', 'historial', 'eliminados', 'ajustes']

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
const GLOBAL = src('components/LayoutEscudo.tsx', 'components/Campana.tsx', 'components/DescargarApk.tsx', 'lib/guia.tsx')
const ARCHIVOS = {
  '/inicio': [...src('pages/InicioEscudo.tsx', 'pages/InicioResumen.tsx'), ...GLOBAL],
  '/nueva': src('pages/ActasDigitales.tsx', 'components/MarcarVisita.tsx'),
  '/actas': src('pages/ActasDigitales.tsx', 'components/FiltroConcepto.tsx'),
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
  borrador: src('pages/EditorActa.tsx', 'components/EvidenciasActa.tsx'),
  finalizada: src('pages/EditorActa.tsx', 'components/EvidenciasActa.tsx'),
  contrato: src('pages/contratos/Ficha.tsx'),
  'contrato-activable': src('pages/contratos/Ficha.tsx'),
}
const en = (archivos, o) => archivos.some((t) => t.includes(`'${o}'`) || t.includes(`"${o}"`))
// controles que solo ve quien tiene un permiso
const PERMISO = { 'contratos-cargar': 'contratos.cargar', 'guardar-pdf': 'contratos.cargar', 'adiciones-cdp-alcanza': 'contratos.adiciones', 'adiciones-valor-contrato': 'contratos.adiciones', 'activar-correo': 'contratos.activar', 'contratos-origen': 'contratos.cargar', 'cargar-actas': 'contratos.actas', 'cargar-adiciones': 'contratos.adiciones', 'activar-enviar': 'contratos.activar', 'ficha-pagar': 'contratos.pagos', 'ficha-rp2-numero': 'contratos.adiciones', 'datos-entidad': 'usuarios.admin', papelera: 'usuarios.admin', 'admin-permisos': 'usuarios.admin', 'visitas-filtro': 'visitas.ver', 'visitas-tipo': 'visitas.registrar', 'usuarios-eliminar': 'usuarios.admin', 'contrato-eliminar': 'usuarios.admin' }

const ctxTodo = (aprobadas, permitir = () => true) => ({ aprobada: (id) => aprobadas.includes(id), permitido: permitir, ruta: () => true })

test('registro: nueva, con guía de 1 paso, justo después de «filtro-por-concepto» y antes de «primera-apertura», y requiere la guía anterior', async () => {
  const { NOVEDADES } = await import('../shared/control.js')
  const ids = NOVEDADES.map((x) => x.id)
  const n = NOVEDADES.find((x) => x.id === 'guia-ordenada')
  assert.ok(n && !n.interna)
  assert.equal(ids.indexOf('guia-ordenada'), ids.indexOf('filtro-por-concepto') + 1)
  assert.equal(ids.indexOf('guia-ordenada') + 1, ids.indexOf('primera-apertura'))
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
  for (const m of GUIA_ORDENADA) {
    assert.ok(m.pasos.length >= 3 && m.pasos.length <= (({ contratos: 16, llenar: 10, ajustes: 7 })[m.modulo] ?? 6), `${m.modulo}: ${m.pasos.length} pasos`)
    for (const p of m.pasos) {
      assert.ok(p.titulo.split(/\s+/).length <= 4, `${m.modulo}/${p.titulo}: título largo`)
      assert.ok(p.texto.split(/\s+/).length <= 14, `${m.modulo}/${p.titulo}: texto largo`)
    }
  }
})

test('guía nueva: cada objetivo existe en src, las rutas existen y los ejemplos van rotulados y sin datos reales', async () => {
  const { GUIA_ORDENADA } = await import('../shared/guia.js')
  const { NOVEDADES } = await import('../shared/control.js')
  const acceso = fs.readFileSync(new URL('../src/lib/acceso-rutas.ts', import.meta.url), 'utf8')
  const rutas = new Set([...acceso.matchAll(/^\s*'(\/[a-z]+)':/gm)].map((x) => x[1]))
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
      for (const c of [p.conNovedad, p.sinNovedad].filter(Boolean)) assert.ok(NOVEDADES.some((x) => x.id === c), c)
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
  const por = (id) => GUIA_ORDENADA.find((m) => m.modulo === id)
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
  const por = (id) => GUIA_ORDENADA.find((m) => m.modulo === id)
  for (const p of por('llenar').pasos) assert.equal(p.soloPropia, true, `llenar/${p.titulo}`)
  assert.equal(por('contratos').pasos.find((p) => p.titulo === 'Número del RP 2').fichaCon, 'rp2-sin-numero')
  assert.ok(guia.includes('paso.soloPropia || x.propia') && guia.includes("paso.fichaCon === 'rp2-sin-numero'") && guia.includes('puedeEscribirRp2'))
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
  const m = GUIA_ORDENADA.find((x) => x.modulo === 'llenar')
  assert.equal(m.ruta, '/actas') // mismo acceso que Actas
  assert.deepEqual(m.pasos.map((p) => p.objetivoActa), ['acta-datos', 'acta-aspectos', 'acta-hallazgos', 'acta-medida', 'acta-evidencias', 'acta-firmas', 'acta-finalizar', 'acta-autoguardado', 'acta-ver-pdf', 'acta-enviar'])
  const editor = fs.readFileSync(new URL('../src/pages/EditorActa.tsx', import.meta.url), 'utf8')
  for (const p of m.pasos) assert.ok(p.ejemploPasos && p.llevaA && p.soloPropia, p.titulo)
  for (const o of ['acta-datos', 'acta-aspectos', 'acta-hallazgos', 'acta-medida']) assert.ok(editor.includes(`'${o}'`) || editor.includes(`"${o}"`), o)
  // sin las novedades de cada paso solo salen los que siempre existen; las funciones sin su novedad no se enseñan
  const base = { aprobada: (id) => id === 'actas-formatos-completos', permitido: () => true, ruta: () => true }
  const t = pasosDeModulo(m, base).map((p) => p.titulo)
  assert.deepEqual(t, ['Datos de arriba', 'Califica cada aspecto', 'Medida sanitaria', 'Firmas', 'Finaliza el acta', 'PDF y envío'])
})

test('el editor anterior de actas (sin «actas-formatos-completos») solo recibe pasos de controles que sí tiene', async () => {
  const { GUIA_ORDENADA, pasosDeModulo } = await import('../shared/guia.js')
  const v1 = fs.readFileSync(new URL('../src/pages/v1/EditorActa.tsx', import.meta.url), 'utf8')
  const v1l = fs.readFileSync(new URL('../src/pages/v1/ActasDigitales.tsx', import.meta.url), 'utf8')
  const ctx = { aprobada: (id) => id !== 'actas-formatos-completos', permitido: () => true, ruta: () => true }
  for (const id of ['actas', 'llenar']) {
    for (const p of pasosDeModulo(GUIA_ORDENADA.find((m) => m.modulo === id), ctx)) {
      for (const o of [p.objetivo, p.objetivoActa].flat().filter(Boolean)) assert.ok(v1.includes(`"${o}"`) || v1.includes(`'${o}'`) || v1l.includes(`"${o}"`) || v1l.includes(`'${o}'`), `${id}/${p.titulo}: «${o}» no está en el editor anterior`)
    }
  }
})

test('los textos de «Llenar un acta» no prometen lo que un formato no tiene ni lo que se pierde sin conexión', async () => {
  const { GUIA_ORDENADA } = await import('../shared/guia.js')
  const m = GUIA_ORDENADA.find((x) => x.modulo === 'llenar')
  const f = m.pasos.find((p) => p.objetivoActa === 'acta-firmas')
  assert.ok(!/quien atiende/i.test(f.texto + JSON.stringify(f.ejemploPasos)))
  assert.ok(!/no se pierde/i.test(JSON.stringify(m.pasos.find((p) => p.objetivoActa === 'acta-autoguardado'))))
})
