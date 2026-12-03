import { useEffect } from 'react'
import { novedadAprobada, type Content } from '../../shared/control.js'
import type { Formulario } from '../../shared/formularios/index.js'
import { APARTE_FIRMA } from '../../shared/sinSenal.js'
import { ID_PDF, NO_SE_PUDO, actaParaPdf, sinMiFirma, type MiFirmaGuardada } from '../../shared/sinSenalPdf.js'
import { api } from './api.ts'
import { abrirArchivo, traerArchivo } from './archivos.ts'
import { useSinSenalActas } from './colaActas.ts'
import { useNovedad } from './novedad.ts'
import { esCopia, motor } from './sinSenal.ts'
import { useSinSenalActivo } from './sinSenalPantalla.ts'
import type { Usuario } from './sesion.tsx'

// NOVEDAD:sin-senal-pdf — lo propio del celular para ver el PDF sin señal: guardar «Mi firma» mientras hay señal y armar y abrir el PDF.
// Sin la novedad (o fuera de la app para Android) nada se guarda ni se carga.

/** ¿Está aprobada (con las de trabajo sin señal) y esto es la app para Android? */
export function usePdfSinSenal() {
  const actas = useSinSenalActas()
  return useNovedad(ID_PDF) && actas
}

const VIGENCIA = 10 * 60 * 1000

const comoTexto = (blob: Blob) =>
  new Promise<string>((ok, mal) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result))
    r.onerror = () => mal(r.error)
    r.readAsDataURL(blob)
  })

/** Guarda lo de «Mi firma» de la cuenta que está dentro (va con las copias: cerrar sesión lo borra). */
async function guardarMiFirma(cuenta: number) {
  if (motor.estado().sin) return
  const generacion = motor.generacion()
  const ya = await motor.leerAparte(APARTE_FIRMA)
  if (ya && Date.now() - ya.fecha < VIGENCIA) return
  const d = await api<{ perfil: MiFirmaGuardada['perfil']; tieneFirma?: boolean }>('/perfil')
  if (esCopia(d)) return
  let firma: string | null = null
  if (d.tieneFirma) {
    const blob = await traerArchivo('/perfil/firma')
    if (!blob) return // sin la imagen no se guarda a medias: se intenta en la próxima vuelta
    firma = await comoTexto(blob)
  }
  await motor.guardarAparte(APARTE_FIRMA, { perfil: d.perfil, tieneFirma: Boolean(d.tieneFirma), firma }, cuenta, generacion)
}

/** Al entrar, al volver la señal y cada minuto (si lo guardado ya tiene rato). Vive donde la sesión. */
export function useGuardarMiFirma(usuario: Usuario | null, content: Content) {
  const activa = usePdfSinSenal()
  const conFirma = novedadAprobada(content, 'firma-usuario')
  const id = usuario && !usuario.borradoPedido && !usuario.borradoHecho ? usuario.id : null
  const lectura = useSinSenalActivo() // con la copia sin señal encendida, retirar la novedad (o la de actas) quita la firma guardada
  useEffect(() => {
    if (id === null) return
    if (!activa || !conFirma) {
      if (lectura) void motor.quitarAparte(APARTE_FIRMA)
      return
    }
    const probar = () => {
      if (document.visibilityState === 'visible') void guardarMiFirma(id).catch(() => {})
    }
    probar()
    const t = window.setInterval(probar, 60000)
    const quitar = motor.alVolver(probar)
    window.addEventListener('online', probar)
    return () => {
      window.clearInterval(t)
      quitar()
      window.removeEventListener('online', probar)
    }
  }, [activa, lectura, conFirma, id])
}

/** Arma el PDF en el celular y lo abre con el lector del teléfono. No se envía ni se guarda en el servidor. */
export async function verPdfEnTelefono(o: { def: Formulario; datos: Record<string, unknown>; finalizada: boolean; finalizadoEn: string | null; nacidaAqui: boolean; fechaFija: string; usuario: Usuario; content: Content; nombre: string }) {
  const mio = novedadAprobada(o.content, 'firma-usuario') ? (((await motor.leerAparte(APARTE_FIRMA))?.datos as MiFirmaGuardada | undefined) ?? null) : sinMiFirma(o.usuario)
  const r = actaParaPdf({ ...o, mio })
  if (!r.acta) throw new Error(r.motivo)
  let bytes: Uint8Array<ArrayBuffer>
  try {
    const { pdfEnTelefono } = await import('./pdfTelefono/entrada.js') // lo pesado se carga solo aquí
    bytes = await pdfEnTelefono(r.acta, o.content)
  } catch (e) {
    const m = (e as Error).message ?? ''
    console.error('pdf en el celular', e)
    throw new Error(/^(Esta acta|Ese formato)/.test(m) ? m : NO_SE_PUDO)
  }
  await abrirArchivo(new Blob([bytes], { type: 'application/pdf' }), `${o.nombre}.pdf`, { descargar: true })
}
