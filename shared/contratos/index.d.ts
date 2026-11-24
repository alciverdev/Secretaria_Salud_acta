// NOVEDAD:contratos-carga — tipos de lo que comparten la web y el servidor para cargar contratos iniciales.
export type NivelAdvertencia = 'error' | 'revisar' | 'info'
export interface Advertencia { campo: string; nivel: NivelAdvertencia; mensaje: string }
export interface CamposContrato {
  numeroContrato: string; numeroProceso: string; modalidad: string; justificacion: string; tipo: string; entidad: string; nit: string
  nombres: string; apellidos: string; tipoDocumento: 'CC' | 'CE' | 'PA' | 'TI'; numeroDocumento: string; lugarExpedicion: string; direccion: string; ciudad: string; telefono: string; correo: string; usuarioSecop: string
  objeto: string; areaConocimiento: string; nucleoBasico: string; componenteTexto: string; vigencia: string
  plazoMeses: number; plazoDias: number; lugarEjecucion: string
  valorTotal: number | null; mensualidad: number | null; baseFraccion: number; formaPago: string
  cdpNumero: string; cdpFecha: string; rubro: string; concepto: string
  obligaciones: string[]
}
export interface ResultadoAnalisis { ok: boolean; ilegible?: boolean; fragmentado?: boolean; motivo?: string; campos: CamposContrato; advertencias: Advertencia[] }
export const MENSAJE_ILEGIBLE: string
export const MENSAJE_FRAGMENTADO: string
export const MENSAJE_NO_ES_CONTRATO: string
export const MAX_TEXTO: number
export const MAX_FILAS: number
export const CAMPOS_TEXTO: Record<string, [number, boolean]>
export function analizarContrato(texto: unknown): ResultadoAnalisis
export function camposVacios(): CamposContrato
export function legibilidad(texto: string): 'ilegible' | 'fragmentado' | null
export function textoDePaginas(paginas: Array<Array<{ str?: string; hasEOL?: boolean }>>): string
export function validarFicha(fila: unknown): { ok: boolean; errores: Array<{ campo: string; mensaje: string }>; ficha: CamposContrato }
export function limpiarTexto(t: unknown): string
export function sinAcentos(s: string): string
export function comparable(s: unknown): string
export function soloDigitos(v: unknown, max?: number): string
export function normalizarCedula(v: unknown): { valor: string; conPuntos: boolean }
export function normalizarNumeroContrato(v: unknown): string
export function palabrasANumero(texto: string): number | null
export function dineroDetalle(texto: unknown): { pesos: number; decimales: string } | null
export function dineroAPesos(texto: unknown): number | null
export function parsearPlazo(texto: unknown): { meses: number; dias: number } | null
export const CORREO_RE: RegExp
export function correoValido(c: unknown): boolean
export function limpiarCorreo(crudo: unknown): { correo: string; corregido: boolean; invalido: boolean }
export function titulo(s: unknown): string
export function separarNombre(completo: unknown): { nombres: string; apellidos: string; revisar: boolean }
export function fechaDeTexto(dia: unknown, mes: unknown, anio: unknown): string
export function fechaIsoValida(s: unknown): boolean
export function ciudadOficial(texto: unknown): { nombre: string; conocida: boolean }
export function separarCiudadDeDireccion(dir: unknown): { direccion: string; ciudad: string }
export function resolverComponente<T extends { nombre: string; sigla: string; activo?: boolean }>(texto: unknown, lista: T[]): T | null

// Parte B (pantallas)
export const MAX_PDF_TANDA: number
export const MAX_PDF_BYTES: number
export function particionar<T>(lista: T[], n?: number): T[][]
export function mensajeDeAnalisis(r: { ok?: boolean; ilegible?: boolean; fragmentado?: boolean; motivo?: string } | null | undefined): string
export type Editable = Record<string, string>
export function editableDe(campos: Partial<CamposContrato> | null | undefined): Editable
export function aFila(ed: Editable, componenteId: number | '' | null | undefined): Record<string, unknown>
export function erroresDe(ed: Editable): Array<{ campo: string; mensaje: string }>
export function revisarTanda(yaElegidos: number, nuevos: number, max?: number): { ok: boolean; total: number; max: number; mensaje: string }
export interface EntradaZip { nombre: string; ruta: string; tamano: number; leer(): Promise<Uint8Array> }
export function leerZip(datos: ArrayBuffer | Uint8Array, opc?: { maxPdf?: number }): { entradas: EntradaZip[]; omitidas: number; cifradas: number; grandes: number; ignoradas: number; noLegibles: number }
export function nombreBase(ruta: string): string
export function esPdf(nombre: string): boolean
export function esDeSistema(ruta: string): boolean
export const MAX_ZIP_BYTES: number
export const MENSAJE_SIN_ZIP: string
export const MENSAJE_ZIP_GRANDE: string
export function hayDescompresor(): boolean
export function esRutaPeligrosa(ruta: string): boolean
export function puedeQuitar(it: { estado?: string; res?: { estado?: string } } | undefined | null): boolean
export function quitar<T extends { id: number; estado?: string; res?: { estado?: string } }>(lista: T[], id: number): T[]
export function reiniciar(): { items: never[]; avisos: string[]; limite: string; errorGuardar: string; progreso: string }
export function pagina<T>(lista: T[], n?: number, tam?: number): { items: T[]; pagina: number; paginas: number; total: number }
export function avisosDeZip(nombre: string, z: { cifradas?: number; grandes?: number; noLegibles?: number; ignoradas?: number }, maxMb?: number): string[]

// NOVEDAD:contratos-actas-inicio — tipos del acta de inicio (SIRCC II, Formato No. 1088)
export interface ActaSupervisor { identificacion: string; nombre: string; fechaDesignacion: string }
export interface ActaPresupuesto { numero: string; valor: number | null; fecha: string }
export interface ActaImpuesto { nombre: string; valorBase: number | null; tarifa: number | null; valor: number | null; numeroLiquidacion: string; fechaPago: string | null }
/** valorAsegurado va en CENTAVOS. */
export interface ActaGarantia { aseguradora: string; numeroPoliza: string; amparo: string; valorAsegurado: number | null; vigenciaDesde: string; vigenciaHasta: string; numeroDocumentoSoporte: string; aprobacion: string; fechaAprobacion: string }
export interface ActaPago { item: number; fecha: string; descripcion: string; desde: string; hasta: string; valor: number }
export interface CamposActa {
  numeroActa: string; formato: string; modalidad: string; tipoContratacion: string; justificacion: string; numeroProceso: string; numeroContrato: string; numeroContratoSecop: string; fechaSuscripcion: string
  objeto: string; contratista: string; identificacionContratista: string; representanteLegal: string; valorContrato: number | null; anticipo: number | null; formaPago: string
  plazoMeses: number; plazoDias: number; interventor: string; supervisores: ActaSupervisor[]
  cdp: ActaPresupuesto; rp: ActaPresupuesto; rubro: string; concepto: string; impuestos: ActaImpuesto[]; garantias: ActaGarantia[]
  fechaInicio: string; fechaFin: string; supervisorFirma: string; numeroFirmaContratista: string; numeroFirmaSupervisor: string
  cronograma: ActaPago[]; totalCronograma: number | null
}
export interface ResultadoActa { ok: boolean; ilegible?: boolean; fragmentado?: boolean; motivo?: string; campos: CamposActa; advertencias: Advertencia[] }
export interface ContratoParaActa { numeroContrato: string; numeroDocumento: string; valorTotal?: number | null; mensualidad?: number | null; cdpNumero?: string; plazoMeses?: number; plazoDias?: number }
export function analizarActa(texto: unknown): ResultadoActa
export function verificarActa(acta: CamposActa, contrato: ContratoParaActa | null, opc?: { tieneActa?: boolean; yaCargada?: boolean }): Advertencia[]
export function camposActaVacios(): CamposActa
export function legibilidadActa(texto: unknown): 'ilegible' | 'fragmentado' | null
export function validarActa(fila: unknown): { ok: boolean; errores: Array<{ campo: string; mensaje: string }>; acta: CamposActa }
export function calcularFin(inicio: string, meses: number, dias: number): string
export function diasDePeriodo(desde: string, hasta: string): number | null
export function dineroCentavos(texto: unknown): number | null
export function fechaDMA(d: unknown, m: unknown, a: unknown): string
export function sumarDias(fecha: string, n: number): string
export function diasEntre(a: string, b: string): number
export const MENSAJE_NO_ES_ACTA: string
export const MAX_CRONOGRAMA: number
export const MAX_IMPUESTOS: number
export const MAX_GARANTIAS: number
export const MAX_SUPERVISORES: number
export const MAX_FILAS_ACTAS: number
// NOVEDAD:contratos-ficha-unica
export interface DatoVigente { valor: string | number; origen: 'acta' | 'contrato' }
export interface Diferencia { campo: string; etiqueta: string; contrato: string | number; acta: string | number }
export function mezclarContratoActa(o?: { ficha?: Record<string, unknown>; acta?: Record<string, unknown> | null; montos?: boolean }): { origen: 'acta' | 'contrato'; campos: Record<string, DatoVigente>; diferencias: Diferencia[] }
export function separarActa(acta: Record<string, unknown>, ficha: Record<string, unknown>): Record<string, unknown> & { diferencias: { campo: string; contrato: unknown; acta: unknown }[]; sinDato: string[] }
export function reconstruirActa(datos: Record<string, unknown>, ficha: Record<string, unknown>): Record<string, unknown>
export function compararComunes(ficha: Record<string, unknown>, acta: Record<string, unknown>): { comunes: { campo: string; etiqueta: string; estado: 'coincide' | 'difiere' | 'sin-dato'; contrato: string; acta: string; monto: boolean }[]; relleno: Record<string, string | number> }
export function rellenarActa(fila: Record<string, unknown>, relleno: Record<string, unknown>): Record<string, unknown>
export function contieneFrase(x: unknown, y: unknown): boolean
// NOVEDAD:contratos-adiciones
export interface CamposAdicion {
  numeroAdicion: string; numeroContrato: string; numeroProceso: string; contratista: string; identificacion: string; objeto: string
  valorInicial: number | null; valorAdicion: number | null; valorTotal: number | null; mensualidad: number | null
  plazoInicialMeses: number; plazoInicialDias: number; plazoMeses: number; plazoDias: number; plazoTotalMeses: number; plazoTotalDias: number
  cdp: { numero: string; valor: number | null; fecha: string }; rp2: { numero: string; valor: number | null }; rubro: string; fechaSuscripcion: string; supervisor: string
  cdpModo?: 'cubre-todo' | 'dividir'; cdpExistente?: { numero: string; parte: number | null } // NOVEDAD:contratos-cronograma-saldos: solo si vienen
}
export interface ResultadoAdicion { ok: boolean; ilegible?: boolean; fragmentado?: boolean; motivo?: string; campos: CamposAdicion; advertencias: Advertencia[] }
export interface RepartoRp { rp: string; valor: number; dias: number; adicion?: boolean; pagado?: boolean; tramo?: number }
export interface PagoAdicion { item: number; fecha: string; desde: string; hasta: string; dias: number; valor: number; descripcion: string; reparto: RepartoRp[]; origen: string; rp?: string; pago?: { item: number; desde: string; hasta: string; fecha: string; descripcion: string; valor: number } } // NOVEDAD:contratos-adiciones-pago-unico: rp y pago solo con pagoUnico
export interface CalculoAdicion { ok: boolean; finNuevo: string; totalDias: number; filas: PagoAdicion[]; suma: number; diferencia: number; formula: number | null }
export function analizarAdicion(texto: unknown, opciones?: { fechasNumericas?: boolean; rp2Valor?: boolean }): ResultadoAdicion // NOVEDAD:contratos-adiciones-fechas, contratos-adiciones-rp2-valor
export function verificarAdicion(ad: CamposAdicion, contrato: Record<string, unknown> | null, calc: CalculoAdicion | null, opc?: { yaCargada?: boolean; hoy?: string; rp2Exigido?: boolean }): Advertencia[]
export function calcularAdicion(o: { finOriginal: string; meses: number; dias: number; valorAdicion: number; mensualidad?: number | null; rp1?: string; rp2?: string; numeroAdicion?: string | number; diaFin?: number; pagoUnico?: boolean; saldos?: boolean; ultimoPago?: { item: number; desde: string; hasta: string; fecha?: string; descripcion?: string; valor: number } | null }): CalculoAdicion
export interface PagoCronograma { item: number; fecha: string; desde: string; hasta: string; valor: number | null; descripcion: string; origen?: string; reparto?: RepartoRp[]; rp?: string; id?: number; pagadoEn?: string; pagadoPor?: number | null; fechaPagoReal?: string; ids?: number[]; pagado?: boolean; unido?: boolean; pagadoParcial?: boolean } // NOVEDAD:contratos-cronograma-saldos: id, pagadoEn (de lo guardado) e ids, pagado, unido, pagadoParcial (solo con saldos)
export function unirPagosAdiciones<T extends PagoCronograma>(pagos: T[], opc?: { rpActa?: string; saldos?: boolean }): (T & { rp: string })[] // NOVEDAD:contratos-adiciones-pago-unico
export function pagoMezclaDosAdiciones(ultimoPago: { item: number; reparto?: RepartoRp[] } | null | undefined, filas: PagoAdicion[] | undefined): { item: number } | null // NOVEDAD:contratos-cronograma-saldos
export const MENSAJE_DOS_ADICIONES: (item: number) => string
export function rpTexto(reparto: RepartoRp[] | undefined, opc?: { sinNumero?: boolean }): string
export function proponerValorRp2(campos: CamposAdicion): CamposAdicion // NOVEDAD:contratos-adiciones-rp2-valor
export function avisoRp2Valor(o: { rp2On?: boolean; valorAdicion: number | null; valorRp2: number | null }): Advertencia | null
export function acompanaRp2(item: { rp2Auto?: boolean; tocados?: string[] }, campo: string): boolean
export function avisosServidorVigentes(adv: Advertencia[], o?: { tocados?: string[]; rp2On?: boolean }): Advertencia[]
export function camposAdicionVacios(): CamposAdicion
export function legibilidadAdicion(texto: unknown): 'ilegible' | 'fragmentado' | null
export function sumarPlazo30(finOriginal: string, meses: number, dias: number, diaLogico?: number): string
export function finLogico360(finVigente: string, finOriginal: string, diasPrevios: number): number | null
export function dias360(desde: string, hasta: string): number | null
export function validarAdicion(fila: unknown): { ok: boolean; errores: Array<{ campo: string; mensaje: string }>; adicion: CamposAdicion }
export const MENSAJE_NO_ES_ADICION: string
export const MAX_FILAS_ADICIONES: number
export const MAX_PAGOS_ADICION: number
export function aplicarAdiciones(vigente: { campos: Record<string, { valor: string | number; origen: string }> }, o: { adiciones: Array<{ plazoMeses?: number; plazoDias?: number; valor?: number }>; plazo?: { meses: number; dias: number }; valorOriginal?: number | null; finVigente?: string | null; finOriginal?: string | null; montos?: boolean }): unknown
// NOVEDAD:contratos-cronograma-saldos — saldos por RP y por CDP a partir del cronograma; «¿el CDP alcanza?» para la vista previa de una adición
export interface SaldoRp { clave: string; numero: string; valor: number | null; cdp: string; partes?: { numero: string; parte: number | null }[]; asignado: number; pagado: number; pendientePorPagar: number; sinAsignar: number | null; estado: 'ok' | 'revisar' | 'sin-valor' }
export interface SaldoCdp { numero: string; valor: number | null; rps: string[]; comprometido: number; completo: boolean; asignado: number; pagado: number; porPagar: number; disponible: number | null; identificado: true }
export interface SaldosContrato { rps: SaldoRp[]; cdps: SaldoCdp[]; periodos: { item: number; suma: number; valor: number | null; cuadra: boolean }[]; avisos: Advertencia[]; verificacionRp1: { diasPorValor: number; diasPorFecha: number; valorEsperado: number; cuadra: boolean } | null; cdpVigente: string }
export interface RepartoCdp { numero: string; parte: number; nuevo: boolean; valorCdp?: number; fecha?: string }
export function calcularSaldos(e: { pagos: PagoCronograma[]; rp1?: { numero?: string; valor?: number | null }; cdp?: { numero?: string; valor?: number | null }; adiciones?: { numeroAdicion: number; finAnterior: string; rp2?: { numero?: string; valor?: number | null }; cdp?: { numero?: string; valor?: number | null }; repartoCdp?: RepartoCdp[] }[]; mensualidad?: number | null; plazoOriginalDias?: number }): SaldosContrato
export function saldosDeContrato(e: { ficha: Record<string, unknown>; datosActa: Record<string, unknown>; lista: PagoCronograma[]; adiciones: { numeroAdicion: number; finAnterior: string; rp2?: { numero?: string; valor?: number | null }; cdp?: { numero?: string; valor?: number | null }; datos?: { repartoCdp?: RepartoCdp[] } }[] }): SaldosContrato
export function cdpInicial(ficha: Record<string, unknown> | undefined, datosActa: Record<string, unknown> | undefined): { numero: string; valor: number | null; aviso: string | null }
export function mensualidadDeFicha(ficha: Record<string, unknown> | undefined): number | null
export function valorDelContrato(e: { valorOriginal?: number | null; valoresPrevios?: number[]; valorAdicion?: number | null }): { inicial: number; adicionesPrevias: number; antes: number; adicion: number | null; despues: number | null } | null
export const TOLERANCIA_PESOS_RP1: number
export function evaluarCdpAdicion(e: { cdps: SaldoCdp[]; cdp: { numero?: string; valor?: number | null }; valorAdicion: number | null }): (Advertencia & { alcanza: boolean | null }) | null
export interface ResolucionCdp { pregunta: boolean; ok: boolean; errores: { campo: string; mensaje: string }[]; avisos: Advertencia[]; reparto: RepartoCdp[] | null; modo: '' | 'cubre-todo' | 'dividir'; existente: { numero: string; disponible: number | null } | null; restoSugerido: number | null; mensaje: string }
export function resolverCdpAdicion(e: { cdps: SaldoCdp[]; cdpVigente?: string; cdp?: { numero?: string; valor?: number | null; fecha?: string }; valorRp: number | null; modo?: string; existente?: { numero?: string; parte?: number | string | null } }): ResolucionCdp
// NOVEDAD:contratos-pagos-marcados — la ventana de marcado de un pago (días 1 a 10 del mes siguiente, hora de Colombia)
export const VENTANA_MARCADO: { desde: number; hasta: number }
export const ZONA_VENTANA: string
export function hoyEnBogota(ahora?: Date): string
export function ventanaDePago(e: { hasta: string; hoy: string }): { abierta: boolean; abre: string; cierra: string; fechaSugerida: string; mensaje: string }
export function plazoOriginalDias(meses: number, dias: number): number
// NOVEDAD:cdp-rp-tablas / cdp-carga / rp-carga
export interface CamposCdp { numero: string; fecha: string; valor: number | null; vigencia: string; rubro: string; bpin: string; mga: string; cuipo: string; proyecto: string; concepto: string }
export interface MesProgramado { mes: string; anio: number | null; valor: number }
export interface CamposRp { numero: string; valor: number | null; fecha: string; cdpNumero: string; cdpFecha?: string; tipo: '' | 'inicial' | 'adicional'; vigencia?: string; contratoNumero?: string; adicionNumero?: string; nit?: string; beneficiario?: string; rubro?: string; bpin?: string; mga?: string; cuipo?: string; programacion: MesProgramado[] }
export function analizarCdp(texto: unknown): { sinTexto: boolean; util: boolean; parece: boolean; campos: CamposCdp; advertencias: Advertencia[] }
export function analizarRp(texto: unknown): { sinTexto: boolean; util: boolean; parece: boolean; campos: CamposRp; advertencias: Advertencia[] }
export function validarCdp(o: unknown): { ok: boolean; datos: CamposCdp & { valor: number }; errores: { campo: string; mensaje: string }[] }
export function validarRp(o: unknown): { ok: boolean; datos: CamposRp & { valor: number }; errores: { campo: string; mensaje: string }[] }
export function normNumero(v: unknown): string
export function parsearDinero(texto: unknown): number | null
export function parsearFecha(texto: unknown): string
export interface RefCdpRp { tipo: 'cdp' | 'rp'; numero: string; origen: string; valor: number | null; fecha: string; rubro: string; concepto: string; cdpNumero?: string; reparto?: { numero: string; parte?: number | null }[]; contratoId?: number }
export function referenciasDeContrato(d: { ficha?: Record<string, unknown>; acta?: Record<string, unknown> | null; adiciones?: { numeroAdicion: number; cdp?: unknown; rp2?: unknown; datos?: Record<string, unknown> }[] }): RefCdpRp[]
export interface ConocidoCdpRp { campos: Record<string, { valor: unknown; origen: string }>; contratos: number[] }
export function conocidoDeRefs(tipo: 'cdp' | 'rp', numero: string, refs: RefCdpRp[]): ConocidoCdpRp
export function combinarConConocido(tipo: 'cdp' | 'rp', fila: Record<string, unknown>, conocido: ConocidoCdpRp | null): { efectivo: Record<string, unknown>; origenes: Record<string, string>; avisos: { campo: string; documento: unknown; conocido: unknown; origen: string }[]; faltantes: string[] }
export function rotuloOrigen(o: string): string
export function avisoDeDiferencia(doc: { valor?: number | null; fecha?: string }, ref: { valor: number | null; fecha: string; origen: string }): string
export function mensajeDeAviso(a: { campo: string; documento: unknown; conocido: unknown; origen: string }, montos: boolean): string
export const MENSAJE_SIN_TEXTO: string
export const MENSAJE_NO_ES_CDP: string
export const MENSAJE_NO_ES_RP: string
export const TIPOS_RP: string[]
export const MAX_FILAS_CDP_RP: number
export const MENSAJE_SIN_TEXTO_A_MANO: string
export function corregirDigitos(s: unknown): string
export function normalizarOcr(t: unknown): string
export function crucesRpCdp(rp: Record<string, unknown> | null, cdp: Record<string, unknown> | null): Advertencia[]
// NOVEDAD:cdp-rp-ocr
export interface PalabraOcr { texto: string; conf: number; x0: number; y0: number; x1: number; y1: number }
export interface CajaOcr { x0: number; y0: number; x1: number; y1: number; conf: number }
export type CatalogoConocido = Partial<Record<'bpin' | 'mga' | 'cuipo' | 'rubro' | 'vigencia', string[]>>
export const CAMPOS_DE_CATALOGO: string[]
export function distanciaEdicion(a: unknown, b: unknown): number
export function aplicarCatalogo<T extends Record<string, unknown>>(campos: T, catalogo: CatalogoConocido | null | undefined): { campos: T; corregidos: { campo: string; leido: string; conocido: string; distancia: number }[] }
export function ordenarPalabras(p: PalabraOcr[]): PalabraOcr[]
export function zonaTrasEtiqueta(p: PalabraOcr[], etiqueta: string[], anchoImagen?: number): { x0: number; y0: number; x1: number; y1: number } | null
export function textoEnZona(p: PalabraOcr[], r: { x0: number; y0: number; x1: number; y1: number } | null): string
export const ZONAS: Record<'cdp' | 'rp', { campo: string; etiquetas: string[][]; tipo: 'digitos' | 'fecha' | 'dinero' }[]>
export function valorDeZona(tipo: string, texto: string): string | number | null
export function reconciliarZonas<T extends Record<string, unknown>>(campos: T, zonas: Record<string, unknown>): { campos: T; dudosos: { campo: string; texto: unknown; zona: unknown }[] }
export function ubicarValor(p: PalabraOcr[], valor: unknown): CajaOcr | null
export function evidenciaPorCampo(p: PalabraOcr[], campos: Record<string, unknown>, nombres?: string[]): Record<string, CajaOcr>
export function esDudoso(ev: CajaOcr | undefined, advertido?: boolean, umbral?: number): boolean
export function dudososPorCatalogo(campos: Record<string, unknown>, catalogo: CatalogoConocido | null | undefined): string[]
