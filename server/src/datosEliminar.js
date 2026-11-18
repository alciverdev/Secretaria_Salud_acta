import crypto from 'node:crypto'
import { asegurarLlavesParciales, escribirLocal, leerLocal } from './datos.js'
import { HttpError } from './security.js'
import { pg } from './store.js'

// NOVEDAD:eliminar-logico — «Eliminar y restaurar cualquier registro»: BORRADO LÓGICO (nunca físico) de personas, contratos, actas de contrato, actas de
// evaluación, evidencias, visitas, componentes y subcomponentes, con su cascada. Todo lo que cae junto comparte un LOTE (columna eliminado_lote):
// «Restaurar» devuelve exactamente lo de ese lote, sin resucitar lo que se había eliminado antes por otra causa.
// Dos caminos con la misma lógica: Postgres (transacción, FOR UPDATE) y archivo local (todo en una sola pasada, sin esperas).
// SEGURIDAD: los tipos salen de una lista blanca, los ids son enteros, y el SQL solo lleva texto fijo de este archivo: del cliente nunca entra SQL.

export const TIPOS = ['persona', 'contrato', 'acta-contrato', 'acta', 'evidencia', 'visita', 'componente', 'subcomponente']
export const NOMBRE_TIPO = { persona: 'la persona', contrato: 'el contrato', 'acta-contrato': 'el acta del contrato', acta: 'el acta de evaluación', evidencia: 'la evidencia', visita: 'la visita', componente: 'el componente', subcomponente: 'el subcomponente' }

const RAIZ = { persona: 'app_users', contrato: 'app_contratos', 'acta-contrato': 'app_contrato_actas', acta: 'app_actas', evidencia: 'app_evidencias', visita: 'app_visits', componente: 'app_componentes', subcomponente: 'app_subcomponentes' }
const COL = { app_users: 'users', app_contratos: 'contratos', app_contrato_actas: 'contrato_actas', app_contrato_pagos: 'contrato_pagos', app_supervisores: 'supervisores', app_activaciones: 'activaciones', app_actas: 'actas', app_evidencias: 'evidencias', app_archivos: 'archivos', app_visits: 'visits', app_componentes: 'componentes', app_subcomponentes: 'subcomponentes' }
const ETIQUETA = {
  app_users: ['cuenta', 'cuentas'], app_contratos: ['contrato', 'contratos'], app_contrato_actas: ['acta de contrato', 'actas de contrato'], app_contrato_pagos: ['pago', 'pagos'], app_supervisores: ['supervisor', 'supervisores'],
  app_activaciones: ['enlace de primer ingreso', 'enlaces de primer ingreso'], app_actas: ['acta de evaluación', 'actas de evaluación'], app_evidencias: ['evidencia', 'evidencias'], app_archivos: ['archivo de identidad', 'archivos de identidad'],
  app_visits: ['visita', 'visitas'], app_componentes: ['componente', 'componentes'], app_subcomponentes: ['subcomponente', 'subcomponentes'],
}
const TABLAS = Object.keys(COL)

// lo que cae en cascada con cada tipo (además de la fila principal). sql: condición con $1 = el id; js: la misma condición sobre el archivo local.
const DE_PERSONA = 'contrato_id IN (SELECT id FROM app_contratos WHERE user_id = $1)'
const contratosDe = (d, id) => new Set((d.contratos ?? []).filter((c) => c.user_id === id).map((c) => c.id))
const actasDe = (d, id) => new Set((d.actas ?? []).filter((a) => a.user_id === id).map((a) => a.id))
const DE_CONTRATO_DEL_ACTA = 'contrato_id IN (SELECT contrato_id FROM app_contrato_actas WHERE id = $1)'
const contratoDelActa = (d, id) => (d.contrato_actas ?? []).find((a) => a.id === id)?.contrato_id
const HIJOS = {
  persona: [
    { t: 'app_contratos', sql: 'user_id = $1', js: (d, id) => (x) => x.user_id === id },
    { t: 'app_contrato_actas', sql: DE_PERSONA, js: (d, id) => { const s = contratosDe(d, id); return (x) => s.has(x.contrato_id) } },
    { t: 'app_contrato_pagos', sql: DE_PERSONA, js: (d, id) => { const s = contratosDe(d, id); return (x) => s.has(x.contrato_id) } },
    { t: 'app_supervisores', sql: DE_PERSONA, js: (d, id) => { const s = contratosDe(d, id); return (x) => s.has(x.contrato_id) } },
    { t: 'app_activaciones', sql: `user_id = $1 OR ${DE_PERSONA}`, js: (d, id) => { const s = contratosDe(d, id); return (x) => x.user_id === id || s.has(x.contrato_id) } },
    { t: 'app_actas', sql: 'user_id = $1', js: (d, id) => (x) => x.user_id === id },
    { t: 'app_evidencias', sql: 'user_id = $1 OR acta_id IN (SELECT id FROM app_actas WHERE user_id = $1)', js: (d, id) => { const s = actasDe(d, id); return (x) => x.user_id === id || s.has(x.acta_id) } },
    { t: 'app_archivos', sql: 'user_id = $1', js: (d, id) => (x) => x.user_id === id },
    { t: 'app_visits', sql: 'user_id = $1', js: (d, id) => (x) => x.user_id === id },
  ],
  contrato: [
    { t: 'app_contrato_actas', sql: 'contrato_id = $1', js: (d, id) => (x) => x.contrato_id === id },
    { t: 'app_contrato_pagos', sql: 'contrato_id = $1', js: (d, id) => (x) => x.contrato_id === id },
    { t: 'app_supervisores', sql: 'contrato_id = $1', js: (d, id) => (x) => x.contrato_id === id },
    { t: 'app_activaciones', sql: 'contrato_id = $1', js: (d, id) => (x) => x.contrato_id === id },
  ],
  'acta-contrato': [
    { t: 'app_contrato_pagos', sql: `origen = 'acta' AND ${DE_CONTRATO_DEL_ACTA}`, js: (d, id) => { const c = contratoDelActa(d, id); return (x) => x.origen === 'acta' && x.contrato_id === c } },
    { t: 'app_supervisores', sql: DE_CONTRATO_DEL_ACTA, js: (d, id) => { const c = contratoDelActa(d, id); return (x) => x.contrato_id === c } },
  ],
  acta: [{ t: 'app_evidencias', sql: 'acta_id = $1', js: (d, id) => (x) => x.acta_id === id }],
  evidencia: [],
  visita: [],
  componente: [{ t: 'app_subcomponentes', sql: 'componente_id = $1', js: (d, id) => (x) => x.componente_id === id }],
  subcomponente: [],
}

// lo que «cuelga» de un componente o subcomponente y NO cae con él: se avisa y hay que confirmar
const CUELGA = {
  componente: [
    { et: 'personas', t: 'app_users', sql: 'componente_id = $1 OR admin_componentes @> to_jsonb($1::int)', js: (id) => (x) => x.componente_id === id || (x.admin_componentes ?? []).includes(id) },
    { et: 'actas de evaluación', t: 'app_actas', sql: 'componente_id = $1', js: (id) => (x) => x.componente_id === id },
  ],
  subcomponente: [
    { et: 'personas', t: 'app_users', sql: 'subcomponente_id = $1 OR apoyo @> to_jsonb($1::int)', js: (id) => (x) => x.subcomponente_id === id || (x.apoyo ?? []).includes(id) },
    { et: 'actas de evaluación', t: 'app_actas', sql: 'subcomponente_id = $1', js: (id) => (x) => x.subcomponente_id === id },
  ],
}

// para restaurar algo suelto, lo de lo que depende debe estar vivo
const PADRE = {
  persona: { t: 'app_componentes', fk: 'componente_id', opcional: true, msg: 'El componente de esa persona sigue eliminado: restaura primero el componente.' },
  evidencia: { t: 'app_actas', fk: 'acta_id', msg: 'El acta de esa foto sigue eliminada: restaura primero el acta.' },
  acta: { t: 'app_users', fk: 'user_id', msg: 'La persona dueña de esa acta sigue eliminada: restaura primero a la persona.' },
  contrato: { t: 'app_users', fk: 'user_id', msg: 'La persona de ese contrato sigue eliminada: restaura primero a la persona.' },
  'acta-contrato': { t: 'app_contratos', fk: 'contrato_id', msg: 'El contrato de esa acta sigue eliminado: restaura primero el contrato.' },
  visita: { t: 'app_users', fk: 'user_id', msg: 'La persona de esa visita sigue eliminada: restaura primero a la persona.' },
  subcomponente: { t: 'app_componentes', fk: 'componente_id', msg: 'El componente de ese subcomponente sigue eliminado: restaura primero el componente.' },
}

const MSG_CHOQUE = 'Algo de lo que se restaura choca con un registro que se volvió a crear (la cédula, el número de contrato o de acta, la sigla o el nombre). Cambia o elimina ese registro y vuelve a intentar.'

// ---------- validaciones ----------
export function tipoValido(t) {
  if (typeof t !== 'string' || !TIPOS.includes(t)) throw new HttpError(400, 'Tipo no válido.')
  return t
}
export function idValido(v) {
  const n = typeof v === 'string' && /^\d{1,9}$/.test(v) ? Number(v) : v
  if (!Number.isSafeInteger(n) || n < 1 || n > 2147483647) throw new HttpError(400, 'Número no válido.')
  return n
}
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().replace(/\s+/g, ' ').toLowerCase()
const nuevoLote = (tipo, id) => `${tipo}-${id}-${crypto.randomBytes(6).toString('hex')}`
const LOTE_RE = /^(acta-contrato|persona|contrato|acta|evidencia|visita|componente|subcomponente)-(\d+)-[0-9a-f]{12}$/
export const raizDeLote = (lote) => {
  const m = LOTE_RE.exec(String(lote ?? ''))
  return m ? { tipo: m[1], id: Number(m[2]) } : null
}
const reRaiz = (tipo) => `^${tipo}-[0-9]+-[0-9a-f]{12}$`

/** Lo que la persona debe escribir para confirmar: cédula, número o nombre. */
export function rotulo(tipo, r) {
  if (tipo === 'persona') return r.usuario
  if (tipo === 'contrato') return r.numero
  if (tipo === 'acta-contrato') return r.numero_acta
  if (tipo === 'acta') return r.numero ?? String(r.id)
  if (tipo === 'componente' || tipo === 'subcomponente') return r.nombre
  return String(r.id)
}
function describirFila(tipo, r) {
  const ficha = r.ficha && typeof r.ficha === 'object' ? r.ficha : {}
  if (tipo === 'persona') return { titulo: r.nombre || `Persona número ${r.id}`, detalle: `Usuario ${r.usuario}` }
  if (tipo === 'contrato') return { titulo: `Contrato ${r.numero}`, detalle: `${ficha.nombres ?? ''} ${ficha.apellidos ?? ''}`.trim() || `Persona número ${r.user_id}` }
  if (tipo === 'acta-contrato') return { titulo: `Acta de inicio ${r.numero_acta}`, detalle: `Contrato número ${r.contrato_id}` }
  if (tipo === 'acta') return { titulo: `Acta ${r.numero ?? 'en borrador'} (número interno ${r.id})`, detalle: `Formato ${r.tipo}` }
  if (tipo === 'evidencia') return { titulo: `Foto número ${r.id}`, detalle: `Del acta número ${r.acta_id}` }
  if (tipo === 'visita') return { titulo: `Visita número ${r.id}`, detalle: `${r.tipo ?? ''} · ${r.nombre ?? ''}`.trim() }
  if (tipo === 'componente') return { titulo: `${r.nombre} (${r.sigla})`, detalle: '' }
  return { titulo: r.nombre, detalle: `Del componente número ${r.componente_id}` }
}
const textoN = (t, n) => `${n} ${ETIQUETA[t]?.[n === 1 ? 0 : 1] ?? t}`
const etiquetar = (lista) => lista.filter((x) => x.n > 0).map((x) => ({ etiqueta: ETIQUETA[x.t]?.[x.n === 1 ? 0 : 1] ?? x.t, n: x.n, texto: textoN(x.t, x.n) }))
const iso = (v) => (v ? new Date(v).toISOString() : null)

// ---------- Postgres ----------
function adaptadorPg(cli) {
  const q = (sql, vals) => cli.query(sql, vals)
  return {
    async bloquearAdmins() {
      await q("SELECT id FROM app_users WHERE rol = 'admin' ORDER BY id FOR UPDATE")
    },
    async raiz(tipo, id, bloquear) {
      return (await q(`SELECT * FROM ${RAIZ[tipo]} WHERE id = $1${bloquear ? ' FOR UPDATE' : ''}`, [id])).rows[0]
    },
    async hijos(tipo, id) {
      const out = []
      for (const h of HIJOS[tipo]) out.push({ t: h.t, n: (await q(`SELECT COUNT(*)::int AS n FROM ${h.t} WHERE eliminado IS NULL AND (${h.sql})`, [id])).rows[0].n })
      return out
    },
    async cuelga(tipo, id) {
      const out = []
      for (const c of CUELGA[tipo] ?? []) out.push({ et: c.et, n: (await q(`SELECT COUNT(*)::int AS n FROM ${c.t} WHERE eliminado IS NULL AND (${c.sql})`, [id])).rows[0].n })
      return out
    },
    async adminsRestantes(excluir) {
      return (await q("SELECT COUNT(*)::int AS n FROM app_users WHERE rol = 'admin' AND activo AND eliminado IS NULL AND id <> $1", [excluir])).rows[0].n
    },
    async marcar(tipo, id, { por, motivo, lote }) {
      const out = []
      for (const h of HIJOS[tipo]) {
        const r = await q(`UPDATE ${h.t} SET eliminado = now(), eliminado_por = $2, eliminado_motivo = $3, eliminado_lote = $4${h.t === 'app_supervisores' ? ', actual = false' : ''} WHERE eliminado IS NULL AND (${h.sql})`, [id, por, motivo, lote])
        out.push({ t: h.t, n: r.rowCount })
      }
      const r = await q(`UPDATE ${RAIZ[tipo]} SET eliminado = now(), eliminado_por = $2, eliminado_motivo = $3, eliminado_lote = $4 WHERE id = $1 AND eliminado IS NULL`, [id, por, motivo, lote])
      out.unshift({ t: RAIZ[tipo], n: r.rowCount })
      return out
    },
    async lote(lote) {
      const out = []
      for (const t of TABLAS) out.push({ t, n: (await q(`SELECT COUNT(*)::int AS n FROM ${t} WHERE eliminado_lote = $1`, [lote])).rows[0].n })
      return out
    },
    async restaurarLote(lote, { invalidarEnlaces = false, maxFotos = null } = {}) {
      // NOVEDAD:seguridad-ronda-1: con `maxFotos`, las fotos del lote que vuelven a un acta VIVA no la pasan del tope (se bloquea el acta como lo hacen las cargas); si pasa, 409 y no se restaura nada
      if (maxFotos) {
        await q('SELECT id FROM app_actas WHERE id IN (SELECT acta_id FROM app_evidencias WHERE eliminado_lote = $1) ORDER BY id FOR UPDATE', [lote])
        const r = await q('SELECT e.acta_id FROM app_evidencias e JOIN app_actas a ON a.id = e.acta_id AND (a.eliminado IS NULL OR a.eliminado_lote = $1) WHERE e.eliminado_lote = $1 GROUP BY e.acta_id HAVING count(*) + (SELECT count(*) FROM app_evidencias v WHERE v.acta_id = e.acta_id AND v.eliminado IS NULL) > $2 LIMIT 1', [lote, maxFotos])
        if (r.rowCount) throw new HttpError(409, `Restaurar esas fotos pasaría de ${maxFotos} fotos en un acta. Quita alguna foto del acta y vuelve a intentar.`, { code: 'EVIDENCIAS_TOPE' })
      }
      // NOVEDAD:seguridad-ronda-1: los enlaces de primer ingreso que estaban vigentes al eliminar NO reviven al restaurar (pasan a «reemplazado»); quien corresponda manda uno nuevo
      if (invalidarEnlaces) await q("UPDATE app_activaciones SET estado = 'reemplazado' WHERE eliminado_lote = $1 AND estado = 'vigente'", [lote])
      await q('UPDATE app_supervisores s SET actual = true WHERE s.eliminado_lote = $1 AND s.id = (SELECT min(x.id) FROM app_supervisores x WHERE x.contrato_id = s.contrato_id AND x.eliminado_lote = $1) AND NOT EXISTS (SELECT 1 FROM app_supervisores y WHERE y.contrato_id = s.contrato_id AND y.actual AND y.eliminado IS NULL)', [lote])
      const out = []
      for (const t of TABLAS) out.push({ t, n: (await q(`UPDATE ${t} SET eliminado = NULL, eliminado_por = NULL, eliminado_motivo = NULL, eliminado_lote = NULL WHERE eliminado_lote = $1`, [lote])).rowCount })
      return out
    },
    async choques(tipo, id, lote) {
      const hay = async (sql) => (await q(sql, [lote])).rowCount > 0
      if (await hay('SELECT 1 FROM app_users x WHERE x.eliminado_lote = $1 AND EXISTS (SELECT 1 FROM app_users y WHERE y.usuario = x.usuario AND y.eliminado IS NULL)')) return 'Esa cédula ya la tiene otra cuenta (se volvió a crear). Cambia o elimina esa cuenta y vuelve a intentar.'
      if (await hay('SELECT 1 FROM app_contratos x WHERE x.eliminado_lote = $1 AND EXISTS (SELECT 1 FROM app_contratos y WHERE y.numero = x.numero AND y.eliminado IS NULL)')) return 'Ese número de contrato ya lo tiene otro contrato (se volvió a cargar).'
      if (await hay('SELECT 1 FROM app_contrato_actas x WHERE x.eliminado_lote = $1 AND EXISTS (SELECT 1 FROM app_contrato_actas y WHERE (y.numero_acta = x.numero_acta OR y.contrato_id = x.contrato_id) AND y.eliminado IS NULL)')) return 'Esa acta (o el contrato al que pertenece) ya tiene otra acta cargada.'
      if (await hay('SELECT 1 FROM app_componentes x WHERE x.eliminado_lote = $1 AND EXISTS (SELECT 1 FROM app_componentes y WHERE y.sigla = x.sigla AND y.eliminado IS NULL)')) return 'Esa sigla ya la tiene otro componente (se volvió a crear).'
      if (await hay('SELECT 1 FROM app_subcomponentes x WHERE x.eliminado_lote = $1 AND EXISTS (SELECT 1 FROM app_subcomponentes y WHERE y.componente_id = x.componente_id AND y.nombre = x.nombre AND y.eliminado IS NULL)')) return 'Ese componente ya tiene otro subcomponente con ese nombre.'
      const p = PADRE[tipo]
      if (p) {
        const r = (await q(`SELECT r.${p.fk} AS fk, p.id AS pid, p.eliminado AS pe FROM ${RAIZ[tipo]} r LEFT JOIN ${p.t} p ON p.id = r.${p.fk} WHERE r.id = $1`, [id])).rows[0]
        if (!r || (r.fk == null ? !p.opcional : !r.pid || r.pe)) return p.msg
      }
      return null
    },
    async raices(tipo) {
      return (await q(`SELECT * FROM ${RAIZ[tipo]} WHERE eliminado_lote ~ $1 ORDER BY eliminado DESC, id DESC LIMIT 1000`, [reRaiz(tipo)])).rows
    },
    async conteos() {
      const out = {}
      for (const t of TIPOS) out[t] = (await q(`SELECT COUNT(*)::int AS n FROM ${RAIZ[t]} WHERE eliminado_lote ~ $1`, [reRaiz(t)])).rows[0].n
      return out
    },
    async nombres(ids) {
      if (!ids.length) return new Map()
      return new Map((await q('SELECT id, nombre FROM app_users WHERE id = ANY($1)', [ids])).rows.map((r) => [r.id, r.nombre]))
    },
  }
}

// ---------- archivo local ----------
function adaptadorJson(d) {
  const real = (x) => x.__ref ?? x
  const filas = (t) => (t === 'app_archivos' ? Object.entries(d.archivos ?? {}).map(([k, v]) => ({ user_id: Number(k.split(':')[0]), __ref: v })) : d[COL[t]] ?? [])
  const marca = (motivo, por, lote) => ({ eliminado: new Date().toISOString(), eliminado_por: por, eliminado_motivo: motivo, eliminado_lote: lote })
  return {
    async bloquearAdmins() {},
    async raiz(tipo, id) {
      return filas(RAIZ[tipo]).find((x) => x.id === id)
    },
    async hijos(tipo, id) {
      return HIJOS[tipo].map((h) => {
        const p = h.js(d, id)
        return { t: h.t, n: filas(h.t).filter((x) => !real(x).eliminado && p(x)).length }
      })
    },
    async cuelga(tipo, id) {
      return (CUELGA[tipo] ?? []).map((c) => ({ et: c.et, n: filas(c.t).filter((x) => !x.eliminado && c.js(id)(x)).length }))
    },
    async adminsRestantes(excluir) {
      return d.users.filter((u) => u.rol === 'admin' && u.activo !== false && !u.eliminado && u.id !== excluir).length
    },
    async marcar(tipo, id, { por, motivo, lote }) {
      const m = marca(motivo, por, lote)
      const out = []
      for (const h of HIJOS[tipo]) {
        const p = h.js(d, id)
        const cuales = filas(h.t).filter((x) => !real(x).eliminado && p(x))
        for (const x of cuales) Object.assign(real(x), m, h.t === 'app_supervisores' ? { actual: false } : {})
        out.push({ t: h.t, n: cuales.length })
      }
      const r = filas(RAIZ[tipo]).find((x) => x.id === id && !x.eliminado)
      if (r) Object.assign(r, m)
      out.unshift({ t: RAIZ[tipo], n: r ? 1 : 0 })
      return out
    },
    async lote(lote) {
      return TABLAS.map((t) => ({ t, n: filas(t).filter((x) => real(x).eliminado_lote === lote).length }))
    },
    async restaurarLote(lote, { invalidarEnlaces = false, maxFotos = null } = {}) {
      if (maxFotos) {
        // el acta queda viva tras restaurar si ya lo está O si vuelve en este mismo lote
        const vivas = (a) => filas('app_actas').some((x) => x.id === a && (!x.eliminado || x.eliminado_lote === lote))
        const porActa = new Map()
        for (const e of filas('app_evidencias').filter((x) => real(x).eliminado_lote === lote)) porActa.set(e.acta_id, (porActa.get(e.acta_id) ?? 0) + 1)
        for (const [a, n] of porActa) if (vivas(a) && n + filas('app_evidencias').filter((x) => x.acta_id === a && !x.eliminado).length > maxFotos) throw new HttpError(409, `Restaurar esas fotos pasaría de ${maxFotos} fotos en un acta. Quita alguna foto del acta y vuelve a intentar.`, { code: 'EVIDENCIAS_TOPE' })
      }
      if (invalidarEnlaces) for (const x of filas('app_activaciones').filter((y) => real(y).eliminado_lote === lote && y.estado === 'vigente')) x.estado = 'reemplazado' // NOVEDAD:seguridad-ronda-1
      const sups = filas('app_supervisores').filter((x) => x.eliminado_lote === lote)
      for (const x of sups) if (x.id === Math.min(...sups.filter((y) => y.contrato_id === x.contrato_id).map((y) => y.id)) && !filas('app_supervisores').some((y) => y.contrato_id === x.contrato_id && y.actual && !y.eliminado)) x.actual = true
      return TABLAS.map((t) => {
        const cuales = filas(t).filter((x) => real(x).eliminado_lote === lote)
        for (const x of cuales) Object.assign(real(x), { eliminado: null, eliminado_por: null, eliminado_motivo: null, eliminado_lote: null })
        return { t, n: cuales.length }
      })
    },
    async choques(tipo, id, lote) {
      const en = (t) => filas(t).filter((x) => x.eliminado_lote === lote)
      const vivas = (t) => filas(t).filter((x) => !x.eliminado)
      if (en('app_users').some((x) => vivas('app_users').some((y) => y.usuario === x.usuario))) return 'Esa cédula ya la tiene otra cuenta (se volvió a crear). Cambia o elimina esa cuenta y vuelve a intentar.'
      if (en('app_contratos').some((x) => vivas('app_contratos').some((y) => y.numero === x.numero))) return 'Ese número de contrato ya lo tiene otro contrato (se volvió a cargar).'
      if (en('app_contrato_actas').some((x) => vivas('app_contrato_actas').some((y) => y.numero_acta === x.numero_acta || y.contrato_id === x.contrato_id))) return 'Esa acta (o el contrato al que pertenece) ya tiene otra acta cargada.'
      if (en('app_componentes').some((x) => vivas('app_componentes').some((y) => y.sigla === x.sigla))) return 'Esa sigla ya la tiene otro componente (se volvió a crear).'
      if (en('app_subcomponentes').some((x) => vivas('app_subcomponentes').some((y) => y.componente_id === x.componente_id && y.nombre === x.nombre))) return 'Ese componente ya tiene otro subcomponente con ese nombre.'
      const p = PADRE[tipo]
      if (p) {
        const r = filas(RAIZ[tipo]).find((x) => x.id === id)
        if (!r || (r[p.fk] == null || r[p.fk] === undefined ? !p.opcional : !vivas(p.t).some((x) => x.id === r[p.fk]))) return p.msg
      }
      return null
    },
    async raices(tipo) {
      const re = new RegExp(reRaiz(tipo))
      return filas(RAIZ[tipo]).filter((x) => re.test(x.eliminado_lote ?? '')).sort((a, b) => (a.eliminado < b.eliminado ? 1 : a.eliminado > b.eliminado ? -1 : b.id - a.id))
    },
    async conteos() {
      const out = {}
      for (const t of TIPOS) {
        const re = new RegExp(reRaiz(t))
        out[t] = filas(RAIZ[t]).filter((x) => re.test(x.eliminado_lote ?? '')).length
      }
      return out
    },
    async nombres(ids) {
      return new Map(d.users.filter((u) => ids.includes(u.id)).map((u) => [u.id, u.nombre]))
    },
  }
}

async function conAdaptador(escribe, fn) {
  const db = await pg()
  if (db) {
    if (escribe) await asegurarLlavesParciales() // perezoso y solo aquí (con la novedad aprobada)
    const cli = await db.connect()
    try {
      await cli.query('BEGIN')
      const r = await fn(adaptadorPg(cli))
      await cli.query('COMMIT')
      return r
    } catch (err) {
      await cli.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      cli.release()
    }
  }
  // archivo local: todo ocurre sin esperas reales, así que ninguna otra petición se cuela en medio; si algo falla no se guarda nada
  const d = leerLocal()
  const r = await fn(adaptadorJson(d))
  if (escribe) escribirLocal(d)
  return r
}

async function bloqueoDe(A, tipo, row, por) {
  if (tipo !== 'persona') return null
  if (row.id === por) return 'No puedes eliminar tu propia cuenta.'
  if (row.rol === 'admin' && (await A.adminsRestantes(row.id)) < 1) return 'No se puede eliminar la última cuenta de administrador general: la app se quedaría sin quien la administre.'
  return null
}
const textoCuelga = (cuelga) => cuelga.filter((c) => c.n > 0).map((c) => `${c.n} ${c.et}`).join(' y ')

// ---------- lo que se usa desde las rutas ----------
/** Qué caería en cascada, qué cuelga sin caer, si hay un bloqueo y qué hay que escribir para confirmar. No cambia nada. */
export async function previaEliminar({ tipo, id, por }) {
  tipo = tipoValido(tipo)
  id = idValido(id)
  return conAdaptador(false, async (A) => {
    const row = await A.raiz(tipo, id)
    if (!row) throw new HttpError(404, 'Eso no existe.')
    const d = describirFila(tipo, row)
    if (row.eliminado) return { tipo, id, ...d, yaEliminado: true, escribir: null, resumen: [], cuelga: [], bloqueo: null }
    const resumen = etiquetar([{ t: RAIZ[tipo], n: 1 }, ...(await A.hijos(tipo, id))])
    const cuelga = (await A.cuelga(tipo, id)).filter((c) => c.n > 0)
    return { tipo, id, ...d, yaEliminado: false, escribir: rotulo(tipo, row), resumen, cuelga, bloqueo: await bloqueoDe(A, tipo, row, por) }
  })
}

/** Elimina (borrado lógico) lo pedido y todo lo que cuelga de ello en un mismo lote. Eliminar dos veces es igual a eliminar una: la segunda responde ya: true. */
export async function eliminar({ tipo, id, por, confirmacion, razon, confirmarCuelga }) {
  tipo = tipoValido(tipo)
  id = idValido(id)
  const motivo = typeof razon === 'string' && razon.trim() ? razon.trim().slice(0, 200) : null
  return conAdaptador(true, async (A) => {
    if (tipo === 'persona') await A.bloquearAdmins() // dos eliminaciones a la vez de administradores se turnan: no pueden dejar la app sin ninguno
    const row = await A.raiz(tipo, id, true)
    if (!row) throw new HttpError(404, 'Eso no existe.')
    if (row.eliminado) return { ok: true, ya: true, resumen: [] }
    const bloqueo = await bloqueoDe(A, tipo, row, por)
    if (bloqueo) throw new HttpError(409, bloqueo, { code: 'BLOQUEADO' })
    if (norm(confirmacion) !== norm(rotulo(tipo, row))) throw new HttpError(400, 'Escribe exactamente el texto que se te pide para confirmar.', { code: 'CONFIRMACION' })
    const cuelga = await A.cuelga(tipo, id)
    if (cuelga.some((c) => c.n > 0) && confirmarCuelga !== true) throw new HttpError(409, `Todavía cuelgan de esto ${textoCuelga(cuelga)}. No se eliminan con ${NOMBRE_TIPO[tipo]}: quedan como están. Confirma que quieres seguir.`, { code: 'CUELGA' })
    const lote = nuevoLote(tipo, id)
    const marcadas = await A.marcar(tipo, id, { por, motivo, lote })
    return { ok: true, ya: false, resumen: etiquetar(marcadas) }
  })
}

/** Restaura exactamente lo que cayó en el lote de ese registro. Si ya estaba restaurado responde ya: true. */
export async function restaurar({ tipo, id, invalidarEnlaces = false, maxFotos = null }) {
  tipo = tipoValido(tipo)
  id = idValido(id)
  try {
    return await conAdaptador(true, async (A) => {
      const row = await A.raiz(tipo, id, true)
      if (!row) throw new HttpError(404, 'Eso no existe.')
      if (!row.eliminado) return { ok: true, ya: true, resumen: [] }
      const lote = row.eliminado_lote
      if (!lote) throw new HttpError(409, 'Eso no se eliminó con «Eliminar y restaurar». Si es un borrador o una foto, está en la Papelera.', { code: 'SIN_LOTE' })
      const raiz = raizDeLote(lote)
      if (!raiz || raiz.tipo !== tipo || raiz.id !== id) throw new HttpError(409, `Eso se eliminó junto con ${NOMBRE_TIPO[raiz?.tipo] ?? 'otro registro'} número ${raiz?.id ?? '?'}: restaura ese registro y vuelve con él.`, { code: 'EN_LOTE' })
      const choque = await A.choques(tipo, id, lote)
      if (choque) throw new HttpError(409, choque, { code: 'CHOQUE' })
      return { ok: true, ya: false, resumen: etiquetar(await A.restaurarLote(lote, { invalidarEnlaces, maxFotos })) }
    })
  } catch (err) {
    if (err?.code === '23505') throw new HttpError(409, MSG_CHOQUE, { code: 'CHOQUE' })
    throw err
  }
}

/** Lo eliminado de un tipo (solo lo que se eliminó directamente, no lo que cayó en cascada), paginado y con buscador. */
export async function listarEliminadosPorTipo({ tipo, q, pagina = 1, limite = 10 }) {
  tipo = tipoValido(tipo)
  const lim = Math.min(50, Math.max(1, Number(limite) || 10))
  return conAdaptador(false, async (A) => {
    const t = norm(q)
    const todas = (await A.raices(tipo)).map((r) => ({ r, ...describirFila(tipo, r) })).filter((x) => !t || norm(`${x.titulo} ${x.detalle}`).includes(t))
    const paginas = Math.max(1, Math.ceil(todas.length / lim))
    const pag = Math.min(paginas, Math.max(1, Number(pagina) || 1))
    const trozo = todas.slice((pag - 1) * lim, pag * lim)
    const nombres = await A.nombres([...new Set(trozo.map((x) => x.r.eliminado_por).filter((v) => Number.isInteger(v)))])
    const items = []
    for (const x of trozo) {
      items.push({
        id: x.r.id,
        tipo,
        titulo: x.titulo,
        detalle: x.detalle,
        eliminado: iso(x.r.eliminado),
        por: nombres.get(x.r.eliminado_por) ?? '',
        razon: x.r.eliminado_motivo ?? '',
        resumen: etiquetar(await A.lote(x.r.eliminado_lote)),
      })
    }
    return { tipo, total: todas.length, pagina: pag, paginas, items, conteos: await A.conteos() }
  })
}
