#!/usr/bin/env node
// Lista las novedades aprobadas en producción hace 30 días o más (por defecto) y dónde está su código condicionado.
// Solo LEE (GET a /api/config) y busca texto en el código; no cambia nada.
// Uso:  node scripts/novedades-limpiables.mjs [días=30] [URL_BASE]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const DIAS = Number(process.argv[2] ?? 30)
const BASE = process.argv[3] ?? 'https://secretaria-salud-acta.vercel.app'
const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const CARPETAS = ['shared', 'src', 'server/src']
const EXT = /\.(js|mjs|ts|tsx)$/

const aFecha = (v) => {
  const t = Date.parse(String(v))
  if (!Number.isNaN(t)) return new Date(t)
  const m = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})$/.exec(String(v)) // mes/día/año
  return m ? new Date(+m[3], +m[1] - 1, +m[2], +m[4], +m[5], +m[6]) : null
}

function* archivos(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name !== 'node_modules') yield* archivos(p)
    } else if (EXT.test(e.name)) yield p
  }
}

const res = await fetch(`${BASE}/api/config`)
if (!res.ok) throw new Error(`No se pudo leer ${BASE}/api/config (${res.status})`)
const aprobadas = (await res.json())?.content?.devNovedades ?? {}
const ahora = Date.now()
const candidatas = Object.entries(aprobadas)
  .map(([id, v]) => ({ id, fecha: aFecha(v) }))
  .filter((n) => n.fecha)
  .map((n) => ({ ...n, dias: Math.floor((ahora - n.fecha.getTime()) / 86400000) }))
  .filter((n) => n.dias >= DIAS)
  .sort((a, b) => b.dias - a.dias)

if (!candidatas.length) {
  console.log(`Ninguna novedad lleva ${DIAS} días o más aprobada (${Object.keys(aprobadas).length} aprobadas en total).`)
  process.exit(0)
}

const textos = []
for (const c of CARPETAS) {
  const d = path.join(RAIZ, c)
  if (fs.existsSync(d)) for (const f of archivos(d)) textos.push([path.relative(RAIZ, f).replace(/\\/g, '/'), fs.readFileSync(f, 'utf8')])
}

console.log(`Novedades aprobadas hace ${DIAS} días o más (candidatas a consolidar):\n`)
for (const n of candidatas) {
  const usos = textos.filter(([f, t]) => f !== 'shared/control.js' && t.includes(`'${n.id}'`)).map(([f]) => f)
  console.log(`- ${n.id} — ${n.dias} días — código condicionado en: ${usos.length ? usos.join(', ') : '(solo en el catálogo)'}`)
}
