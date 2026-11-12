// NOVEDAD:contratos-carga — lo que comparten la web (parte B) y el servidor sobre la carga de contratos iniciales.
export { analizarContrato, camposVacios, legibilidad, textoDePaginas, MENSAJE_ILEGIBLE, MENSAJE_FRAGMENTADO, MENSAJE_NO_ES_CONTRATO } from './analizar.js'
export { validarFicha, CAMPOS_TEXTO, MAX_FILAS } from './validar.js'
export * from './normalizar.js'
export { MAX_PDF_TANDA, particionar, quitar, puedeQuitar, reiniciar, pagina, avisosDeZip, mensajeDeAnalisis, editableDe, aFila, erroresDe, revisarTanda } from './lote.js'
export { leerZip, nombreBase, esPdf, esDeSistema, esRutaPeligrosa, hayDescompresor, MAX_PDF_BYTES, MAX_ZIP_BYTES, MENSAJE_SIN_ZIP, MENSAJE_ZIP_GRANDE } from './zip.js'
