// NOVEDAD:contratos-carga — lo que comparten la web (parte B) y el servidor sobre la carga de contratos iniciales.
export { analizarContrato, camposVacios, legibilidad, textoDePaginas, MENSAJE_ILEGIBLE, MENSAJE_FRAGMENTADO, MENSAJE_NO_ES_CONTRATO } from './analizar.js'
export { validarFicha, CAMPOS_TEXTO, MAX_FILAS } from './validar.js'
export * from './normalizar.js'
export { MAX_PDF_TANDA, particionar, quitar, puedeQuitar, reiniciar, pagina, avisosDeZip, mensajeDeAnalisis, editableDe, aFila, erroresDe, revisarTanda } from './lote.js'
export { leerZip, nombreBase, esPdf, esDeSistema, esRutaPeligrosa, hayDescompresor, MAX_PDF_BYTES, MAX_ZIP_BYTES, MENSAJE_SIN_ZIP, MENSAJE_ZIP_GRANDE } from './zip.js'
// NOVEDAD:contratos-actas-inicio — lector del acta de inicio (SIRCC II, Formato No. 1088), sus verificaciones y su validación en el servidor
export { analizarActa, verificarActa, camposActaVacios, legibilidadActa, calcularFin, diasDePeriodo, dineroCentavos, fechaDMA, sumarDias, diasEntre, MENSAJE_NO_ES_ACTA, MAX_CRONOGRAMA, MAX_IMPUESTOS, MAX_GARANTIAS, MAX_SUPERVISORES } from './actas.js'
export { validarActa, MAX_FILAS_ACTAS } from './validarActa.js'
// NOVEDAD:contratos-ficha-unica — el dato vigente del contrato y del acta, una sola vez y con su origen
export { contieneFrase, mezclarContratoActa, separarActa, reconstruirActa, compararComunes, rellenarActa, COMUNES } from './vigente.js'
// NOVEDAD:contratos-adiciones — lector del anexo de adición, su cálculo (nuevo fin y pagos) y su validación en el servidor
export { analizarAdicion, verificarAdicion, calcularAdicion, unirPagosAdiciones, pagoMezclaDosAdiciones, MENSAJE_DOS_ADICIONES, rpTexto, proponerValorRp2, avisoRp2Valor, acompanaRp2, avisosServidorVigentes, camposAdicionVacios, finLogico360, legibilidadAdicion, sumarPlazo30, dias360, MENSAJE_NO_ES_ADICION, MAX_FILAS_ADICIONES, MAX_PAGOS_ADICION } from './adiciones.js'
export { validarAdicion } from './validarAdicion.js'
export { aplicarAdiciones } from './vigente.js'
// NOVEDAD:contratos-cronograma-saldos — saldos por RP y por CDP a partir del cronograma, y ¿el CDP alcanza para una adición?
export { calcularSaldos, evaluarCdpAdicion, resolverCdpAdicion, saldosDeContrato, cdpInicial, mensualidadDeFicha, valorDelContrato, plazoOriginalDias, TOLERANCIA_PESOS_RP1 } from './saldos.js'
// NOVEDAD:contratos-pagos-marcados — la ventana de marcado (del día 1 al 10 del mes siguiente, hora de Colombia); los días se cambian en un solo sitio (ventana.js)
export { VENTANA_MARCADO, ZONA_VENTANA, hoyEnBogota, ventanaDePago } from './ventana.js'
// NOVEDAD:cdp-rp-tablas / cdp-carga / rp-carga — lectura (solo texto) y revisión de CDP y RP, y los números que un contrato ya cita
export { analizarCdp, analizarRp, validarCdp, validarRp, normNumero, parsearDinero, parsearFecha, referenciasDeContrato, conocidoDeRefs, combinarConConocido, rotuloOrigen, avisoDeDiferencia, mensajeDeAviso, MENSAJE_SIN_TEXTO, MENSAJE_SIN_TEXTO_A_MANO, corregirDigitos, normalizarOcr, crucesRpCdp, MENSAJE_NO_ES_CDP, MENSAJE_NO_ES_RP, TIPOS_RP, MAX_FILAS_CDP_RP } from './cdpRp.js'
// NOVEDAD:cdp-rp-ocr — partes puras de la lectura por OCR: catálogo de valores conocidos, zonas por etiqueta, confianza y evidencia por campo
export { distanciaEdicion, aplicarCatalogo, ordenarPalabras, zonaTrasEtiqueta, textoEnZona, ZONAS, valorDeZona, reconciliarZonas, ubicarValor, evidenciaPorCampo, esDudoso, dudososPorCatalogo, CAMPOS_DE_CATALOGO } from './ocrZonas.js'
