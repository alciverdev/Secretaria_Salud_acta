import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

// NOVEDAD:guia-contratos — el módulo «Contratos» de la guía por módulo (solo funciones puras y lectura del código; sin navegador).
process.env.DATABASE_URL = ''

const CONTRATOS = ['contratos-carga', 'contratos-actas-inicio', 'primer-ingreso-cedula']
const ELEGIR = 'contratos-elegir-dato' // NOVEDAD:contratos-elegir-dato: su único paso vive en la ficha y sale a quien puede elegir
const ADICIONES = 'contratos-adiciones' // NOVEDAD:contratos-adiciones: sus tres pasos solo salen a quien tiene contratos.adiciones (o al general)
const FECHAS = 'contratos-adiciones-fechas' // NOVEDAD:contratos-adiciones-fechas: su único paso señala el bloque del CDP y solo sale a quien tiene contratos.adiciones
const PAGO_UNICO = 'contratos-adiciones-pago-unico' // NOVEDAD:contratos-adiciones-pago-unico: dos pasos (vista previa y cronograma de la ficha) solo para quien tiene contratos.adiciones
const RP2_VALOR = 'contratos-adiciones-rp2-valor' // NOVEDAD:contratos-adiciones-rp2-valor: un paso que señala el bloque del RP 2 y solo sale a quien tiene contratos.adiciones
const SALDOS = 'contratos-cronograma-saldos' // NOVEDAD:contratos-cronograma-saldos: un paso en la ficha (saldos, a quien ve montos) y otro en la vista previa (¿alcanza el CDP?, a quien carga adiciones)
const PDF_GUARDADO = 'pdf-guardado-cargas' // NOVEDAD:pdf-guardado-cargas: un paso por pantalla de carga, solo a quien carga ese documento
const CDP_RP = ['cdp-rp-permiso-carga', 'cdp-carga', 'rp-carga', 'cdp-rp-ocr', 'cdp-rp-sin-asignar'] // NOVEDAD:cdp-carga / rp-carga / cdp-rp-ocr: sus pasos solo salen a quien tiene contratos.cdp-rp
const PAGOS = 'contratos-pagos-marcados' // NOVEDAD:contratos-pagos-marcados: un paso en la ficha, solo a quien tiene contratos.pagos (o al general)
const UNICA = 'contratos-ficha-unica' // NOVEDAD:contratos-ficha-unica: su único paso vive en la ficha y sale a quien ve fichas
const PERM = { 'contratos-carga': 'contratos.cargar', 'contratos-actas-inicio': 'contratos.actas', 'primer-ingreso-cedula': 'contratos.activar' }
// espejo de rutaPermitida('/contratos') en src/lib/acceso-rutas.ts: la novedad de carga y algún permiso de contratos
const ctxDe = (aprobadas, permisos) => {
  const aprobada = (id) => aprobadas.includes(id)
  const permitido = (p) => permisos.includes(p)
  const ruta = (r) => !r.startsWith('/contratos') || (aprobada('contratos-carga') && ['usuarios.admin', 'contratos.ver', 'contratos.cargar', 'contratos.actas', 'contratos.activar'].some(permitido))
  return { aprobada, permitido, ruta }
}
const titulos = (pasos) => pasos.map((p) => p.titulo)

test('guía de Contratos: sin las novedades el módulo no existe y la guía queda como antes', async () => {
  const { GUIA, guiaCompleta, pasosDeModulo } = await import('../shared/guia.js')
  const m = GUIA.find((x) => x.modulo === 'contratos')
  assert.ok(m)
  const todosLosPermisos = ['usuarios.admin', ...Object.values(PERM), 'contratos.ver']
  const sin = ctxDe(['guia-por-modulo'], todosLosPermisos)
  assert.equal(pasosDeModulo(m, sin).length, 0)
  assert.ok(!guiaCompleta(sin).some((p) => p.ruta.startsWith('/contratos')))
  // la guía de los demás módulos es la misma con o sin el módulo nuevo
  const otros = guiaCompleta(sin).map((p) => `${p.ruta}|${p.titulo}`)
  const sinModulo = GUIA.filter((x) => x.modulo !== 'contratos').flatMap((x) => pasosDeModulo(x, sin)).map((p) => `${p.ruta}|${p.titulo}`)
  assert.deepEqual(otros, sinModulo)
})

test('guía de Contratos: cada novedad aprobada da sus pasos solo a quien tiene el permiso, y nada sin permiso ni novedad', async () => {
  const { GUIA, guiaCompleta, pasosDeModulo } = await import('../shared/guia.js')
  const m = GUIA.find((x) => x.modulo === 'contratos')
  const esperado = {
    'contratos-carga': ['Contratos cargados', 'Cargar contratos', 'Carpeta, ZIP o PDF'],
    'contratos-actas-inicio': ['Cargar actas', 'Carpeta con las actas', 'Vista previa'],
    'primer-ingreso-cedula': ['Enviar a varias personas', 'Correo de la persona', 'Enviar el enlace'],
  }
  const cadena = []
  for (const id of CONTRATOS) {
    cadena.push(id)
    const propios = esperado[id]
    const conPermiso = pasosDeModulo(m, ctxDe(['guia-por-modulo', ...cadena], [PERM[id]]))
    for (const t of propios) assert.ok(titulos(conPermiso).includes(t), `${id}: falta «${t}»`)
    for (const otro of CONTRATOS.filter((x) => !cadena.includes(x))) for (const t of esperado[otro]) assert.ok(!titulos(conPermiso).includes(t), `${id}: «${t}» no debe salir sin ${otro}`)
    // con la novedad pero SIN el permiso: no hay pasos de esa función
    const sinPerm = pasosDeModulo(m, ctxDe(['guia-por-modulo', ...cadena], ['contratos.ver']))
    for (const t of propios.filter((x) => x !== 'Contratos cargados')) assert.ok(!titulos(sinPerm).includes(t), `${id}: «${t}» salió sin permiso`)
    // sin la novedad pero con el permiso: tampoco
    const sinNov = pasosDeModulo(m, ctxDe(['guia-por-modulo', 'contratos-carga', ...cadena.filter((x) => x !== id)], [PERM[id], 'usuarios.admin']))
    if (id !== 'contratos-carga') for (const t of propios) assert.ok(!titulos(sinNov).includes(t), `${id}: «${t}» salió sin la novedad`)
  }
  // el administrador general con todo aprobado ve los 9 pasos, en la guía completa y en la del módulo
  const admin = ctxDe(['guia-por-modulo', ...CONTRATOS], ['usuarios.admin'])
  assert.equal(pasosDeModulo(m, admin).length, 9)
  assert.equal(guiaCompleta(admin, 'contratos').length, 9)
  // con la novedad de la ficha única: un paso más, a quien ve fichas, y nada sin permiso
  const conUnica = ['guia-por-modulo', ...CONTRATOS, UNICA]
  assert.equal(pasosDeModulo(m, ctxDe(conUnica, ['usuarios.admin'])).length, 10)
  assert.equal(pasosDeModulo(m, ctxDe([...conUnica, ELEGIR], ['usuarios.admin'])).length, 11)
  assert.ok(titulos(pasosDeModulo(m, ctxDe([...conUnica, ELEGIR], ['contratos.cargar']))).includes('Elegir el dato'))
  assert.ok(!titulos(pasosDeModulo(m, ctxDe([...conUnica, ELEGIR], ['contratos.ver']))).includes('Elegir el dato'))
  assert.deepEqual(titulos(pasosDeModulo(m, ctxDe(conUnica, ['contratos.ver']))), ['Contratos cargados', 'CDP y rubro'])
  assert.ok(!titulos(pasosDeModulo(m, ctxDe(conUnica, ['contratos.activar']))).includes('CDP y rubro'))
  // quien solo ve contratos (contratos.ver) solo ve la lista
  assert.deepEqual(titulos(pasosDeModulo(m, ctxDe(['guia-por-modulo', ...CONTRATOS], ['contratos.ver']))), ['Contratos cargados'])
  // sin acceso a la pantalla, nada
  assert.equal(guiaCompleta(ctxDe(['guia-por-modulo', ...CONTRATOS], []), 'contratos').length, 0)
})

test('guía de Contratos: cada novedad sigue siendo nueva y condicionada, y todos los data-guia existen en el código', async () => {
  const { GUIA } = await import('../shared/guia.js')
  const { NOVEDADES } = await import('../shared/control.js')
  const existentes = new Set()
  const leer = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const ruta = path.join(d, f.name)
      if (f.isDirectory()) leer(ruta)
      else if (/\.tsx$/.test(f.name)) for (const x of fs.readFileSync(ruta, 'utf8').matchAll(/data-guia="([^"]+)"/g)) existentes.add(x[1])
    }
  }
  leer(fileURLToPath(new URL('../src', import.meta.url)))
  const m = GUIA.find((x) => x.modulo === 'contratos')
  const usadas = new Set()
  for (const p of m.pasos) {
    assert.ok(p.novedad && [...CONTRATOS, UNICA, ELEGIR, ADICIONES, FECHAS, PAGO_UNICO, RP2_VALOR, SALDOS, PAGOS, PDF_GUARDADO, ...CDP_RP].includes(p.novedad), `${p.titulo}: sin novedad de contratos`)
    if (CDP_RP.includes(p.novedad)) { // solo a quien tiene el permiso individual; los data-guia existen y los ejemplos son ilustrativos
      assert.deepEqual(p.perm, ['contratos.cdp-rp'])
      for (const o of [p.objetivo].flat().filter(Boolean)) assert.ok(existentes.has(o), `el data-guia «${o}» no existe en src`)
      if (p.ejemplo) assert.match(p.ejemplo.etiqueta, /ilustrativo/i)
      continue
    }
    if (p.novedad === SALDOS || p.novedad === PAGOS) { // NOVEDAD:contratos-cronograma-saldos / contratos-pagos-marcados
      assert.ok(p.perm.includes('usuarios.admin'))
      for (const o of [p.objetivo, p.objetivoActa].flat().filter(Boolean)) assert.ok(existentes.has(o), `el data-guia «${o}» no existe en src`)
      assert.match(p.ejemplo.etiqueta, /ilustrativo/i)
      continue
    }
    if (p.novedad === PDF_GUARDADO) {
      assert.ok(p.perm.includes('usuarios.admin') && p.perm.length === 2 && p.perm[1].startsWith('contratos.'))
      assert.equal(p.objetivo[0], 'guardar-pdf')
      for (const o of p.objetivo) assert.ok(existentes.has(o), `el data-guia «${o}» no existe en src`)
      assert.match(p.ejemplo.etiqueta, /ilustrativo/i)
      continue
    }
    if (p.novedad === FECHAS) {
      assert.deepEqual(p.perm, ['usuarios.admin', 'contratos.adiciones'])
      assert.equal(p.objetivo, 'adiciones-cdp')
      assert.ok(existentes.has(p.objetivo), 'el data-guia «adiciones-cdp» no existe en src')
      continue
    }
    if (p.novedad === PAGO_UNICO || p.novedad === RP2_VALOR) {
      assert.deepEqual(p.perm, ['usuarios.admin', 'contratos.adiciones'])
      for (const o of [p.objetivo, p.objetivoActa].flat().filter(Boolean)) assert.ok(existentes.has(o), `el data-guia «${o}» no existe en src`)
      assert.match(p.ejemplo.etiqueta, /ilustrativo/i)
      continue
    }
    if (p.novedad === ADICIONES) {
      assert.deepEqual(p.perm, ['usuarios.admin', 'contratos.adiciones'])
      for (const o of [p.objetivo, p.objetivoActa].flat().filter(Boolean)) assert.ok(existentes.has(o), `el data-guia «${o}» no existe en src`)
      continue
    }
    if (p.novedad === ELEGIR) {
      assert.deepEqual(p.perm, ['usuarios.admin', 'contratos.actas', 'contratos.cargar'])
      assert.equal(p.llevaA, 'contrato')
      continue
    }
    if (p.novedad === UNICA) {
      assert.deepEqual(p.perm, ['usuarios.admin', 'contratos.ver', 'contratos.cargar', 'contratos.actas'])
      assert.equal(p.llevaA, 'contrato')
      continue
    }
    usadas.add(p.novedad)
    assert.ok(p.titulo.split(/\s+/).length <= 4 && p.texto.split(/\s+/).length <= 14, `${p.titulo}: muy largo`)
    for (const o of [p.objetivo, p.objetivoActa].flat().filter(Boolean)) assert.ok(existentes.has(o), `el data-guia «${o}» no existe en src`)
    if (p.perm) assert.ok([].concat(p.perm).includes(PERM[p.novedad]), p.titulo)
    if (p.ejemplo) assert.match(p.ejemplo.etiqueta, /ilustrativo/i)
    // los pasos de la ficha llevan a la ficha real, no a la lista
    if (['activar-correo', 'activar-enviar'].includes(p.objetivo)) assert.equal(p.llevaA, 'contrato-activable')
  }
  assert.deepEqual([...usadas].sort(), [...CONTRATOS].sort())
  assert.ok(m.pasos.some((p) => p.novedad === UNICA))
  // las tres novedades siguen siendo nuevas y con su guía propia, y los dos pasos de la ficha de la última también llevan a ella
  for (const id of CONTRATOS) {
    const n = NOVEDADES.find((x) => x.id === id)
    assert.ok(n && !n.interna && n.pasos.length === 3)
    for (const p of n.pasos) for (const o of [p.objetivo, p.objetivoActa].filter(Boolean)) assert.ok(existentes.has(o), `${id}: «${o}» no existe`)
  }
  const n3 = NOVEDADES.find((x) => x.id === 'primer-ingreso-cedula')
  assert.deepEqual(n3.pasos.map((p) => p.llevaA), [undefined, 'contrato-activable', 'contrato-activable'])
  assert.deepEqual(n3.pasos.map((p) => p.objetivoActa), [undefined, 'activar-correo', 'activar-enviar'])
  // la guía de la pantalla sabe llevar a la ficha real del primer contrato (activable si el paso lo pide)
  const g = fs.readFileSync(new URL('../src/lib/guia.tsx', import.meta.url), 'utf8')
  assert.match(g, /llevaA === 'contrato-activable'/)
  assert.match(g, /'\/contratos', ac \?/)
  assert.ok(g.includes('rutaActa = `/contratos/${c.id}`'))
})
