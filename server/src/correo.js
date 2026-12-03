import fs from 'node:fs'
import path from 'node:path'
import nodemailer from 'nodemailer'
import { descifrarTexto } from './archivos.js'
import { readContent } from './store.js'

// Envío de correos (verificar el correo de cada persona). La cuenta se configura en el modo desarrollador de la app (4 toques en Ajustes,
// con la clave del desarrollador) y se guarda en el contenido interno (devCorreo, la contraseña cifrada). Si no está, se usan las variables
// SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS y MAIL_FROM.
// Pruebas: con CORREO_SIMULADO=<archivo> no se envía nada; cada correo se agrega a ese archivo (JSON).

export async function configCorreo() {
  const c = (await readContent())?.devCorreo
  if (c?.host) return { host: c.host, port: Number(c.port) || 587, user: c.user, pass: c.pass ? descifrarTexto(c.pass) : '', from: c.from || c.user, origen: 'modo desarrollador' }
  if (process.env.SMTP_HOST) return { host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT) || 587, user: process.env.SMTP_USER, pass: process.env.SMTP_PASS, from: process.env.MAIL_FROM || process.env.SMTP_USER, origen: 'variables' }
  return null
}

export async function enviarCorreo({ para, copia, asunto, texto, html, adjuntos, encabezados }) {
  const simulado = process.env.CORREO_SIMULADO
  if (simulado) {
    // solo pruebas: CORREO_SIMULADO_FALLA=<direcciones separadas por coma> hace fallar el envío a esas direcciones
    if (process.env.CORREO_SIMULADO_FALLA?.split(',').includes(String(para))) throw Object.assign(new Error('El servidor de correo rechazó esa dirección.'), { expose: true })
    let lista = []
    try {
      lista = JSON.parse(fs.readFileSync(simulado, 'utf8'))
    } catch {
      /* primero */
    }
    lista.push({ para, copia: copia ?? null, asunto, texto, ...(encabezados ? { encabezados } : {}), adjuntos: (adjuntos ?? []).map((a) => ({ nombre: a.filename, bytes: a.content.length, inicio: a.content.subarray(0, 5).toString() })), at: new Date().toISOString() })
    fs.mkdirSync(path.dirname(simulado), { recursive: true })
    fs.writeFileSync(simulado, JSON.stringify(lista, null, 2))
    // solo pruebas: CORREO_SIMULADO_ESPERA=<ms> tarda en contestar; CORREO_SIMULADO_SIN_SABER=<direcciones> lo entrega y se corta (no se sabe si salió)
    if (process.env.CORREO_SIMULADO_ESPERA) await new Promise((ok) => setTimeout(ok, Number(process.env.CORREO_SIMULADO_ESPERA)))
    if (process.env.CORREO_SIMULADO_SIN_SABER?.split(',').includes(String(para))) throw Object.assign(new Error('Timeout'), { code: 'ETIMEDOUT', command: 'CONN', timeoutType: 'SOCKET_TIMEOUT' })
    return
  }
  const c = await configCorreo()
  if (!c) throw Object.assign(new Error('El correo de la app no está configurado. Avísale al proveedor.'), { status: 503, expose: true, code: 'NO_MAIL' })
  const t = nodemailer.createTransport({ host: c.host, port: c.port, secure: c.port === 465, auth: c.user ? { user: c.user, pass: c.pass } : undefined, connectionTimeout: 15000 })
  await t.sendMail({ from: c.from, to: para, cc: copia, subject: asunto, text: texto, html, attachments: adjuntos, headers: encabezados })
}
