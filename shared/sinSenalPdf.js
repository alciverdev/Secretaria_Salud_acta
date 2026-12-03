// NOVEDAD:sin-senal-pdf — en la app para Android, el PDF de un acta que solo está en el celular (o de un borrador visto sin señal) se arma
// ahí mismo con el MISMO código de PDF del servidor. Aquí va lo que se decide antes de dibujar; sin DOM, así se prueba con node.
// Regla: nunca sale un PDF incompleto en silencio. Si falta algo que el servidor pondría (la firma guardada, los datos de quien firma),
// se dice y no se genera.
import { diaCO } from './fechaActa.js'
import { firmasDe } from './formularios/index.js'
import { comoPrimerFuncionario, completarConPersona } from './funcionarioActa.js'
import { PENDIENTE_NUMERO } from './sinSenalActas.js'

export const ID_PDF = 'sin-senal-pdf'
export const BOTON_PDF = 'Ver PDF'
export const NECESITA_INTERNET_CON_PDF = `El PDF se puede ver aquí mismo y donde va el número dice «${PENDIENTE_NUMERO}»: no se envía ni se guarda en el servidor. El envío por correo y las fotos necesitan internet: se podrán hacer cuando el acta suba y tenga su número.`
export const FALTA_MIS_DATOS = 'No se hizo el PDF porque saldría incompleto: este celular todavía no tiene guardados tus datos de firma («Mi firma»). Busca señal una vez y vuelve a intentarlo.'
export const FALTA_MI_FIRMA = 'No se hizo el PDF porque saldría sin tu firma: este celular no tiene tu firma guardada. Busca señal una vez, o dibújala en «Firmas».'
export const NO_SE_PUDO = 'El celular no pudo armar el PDF. Cierra la aplicación, ábrela e inténtalo de nuevo; lo escrito sigue guardado.'
const INSTITUCION = 'Secretaría de Salud Departamental del Cesar'

/**
 * Los formatos que no tienen dónde escribir el número del acta (o lo tapa el «número de inscripción» ya escrito): en ellos «Pendiente de
 * número» va arriba, en el margen de cada hoja.
 */
export const sinHuecoDeNumero = (def, datos) => def.id === 'capacitacion' || def.id === 'toma-muestras-alimentos' || (def.grupo === 'fichas' && Boolean(datos?.inscripcion))

/** Lo de quien hace el acta cuando «Mi firma» no está aprobada: lo mismo que usa el servidor. */
export const sinMiFirma = (usuario) => ({ perfil: { documento: usuario.identidad === 'verificada' ? usuario.usuario : '', cargo: '', institucion: INSTITUCION }, tieneFirma: false, firma: null })

/**
 * El acta tal como la dibujaría el servidor. `finalizada`: finalizada sin señal, esperando número. `nacidaAqui`: se creó en este celular.
 * `fechaFija`: la fecha principal de un borrador, cuando se impone. `mio`: { perfil, tieneFirma, firma } guardado en el celular, o null.
 * → { acta } o { motivo }.
 */
export function actaParaPdf({ def, datos, finalizada = false, finalizadoEn = null, nacidaAqui = false, fechaFija = '', usuario, mio }) {
  let d = datos
  if (!finalizada && fechaFija) d = { ...d, fecha: fechaFija }
  if ((finalizada || nacidaAqui) && firmasDe(def).some((g) => g.grupo === 'funcionarios')) {
    if (!mio) return { motivo: FALTA_MIS_DATOS }
    const persona = { ...mio.perfil, nombre: usuario.nombre }
    if (nacidaAqui) d = completarConPersona(d, persona)
    if (finalizada) {
      if (mio.tieneFirma && !mio.firma) return { motivo: FALTA_MI_FIRMA }
      const firma = (mio.tieneFirma && mio.firma) || d.firmas?.funcionarios?.[0]?.firma
      if (!firma) return { motivo: FALTA_MI_FIRMA }
      d = comoPrimerFuncionario(d, { ...persona, email: usuario.email, firma })
    }
  }
  // en lo finalizado, las líneas de constancia dicen el día de la visita, como en el servidor después de subir
  const dia = !finalizada ? null : typeof d.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.fecha) ? d.fecha : diaCO(finalizadoEn ?? Date.now())
  return { acta: { tipo: def.id, estado: finalizada ? 'finalizada' : 'borrador', numero: null, datos: d, finalizadoEn: dia } }
}
