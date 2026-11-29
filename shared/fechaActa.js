// La fecha principal del acta (campo «fecha»). NOVEDAD:acta-fecha-del-dia (y NOVEDAD:sin-senal-actas para lo hecho en el celular):
// es el día en que se creó el acta, en hora de Colombia. Los demás campos de fecha de cada formato no se tocan.

export const ID_FECHA = 'acta-fecha-del-dia'

/** «AAAA-MM-DD» de ese instante en Colombia. */
export const diaCO = (cuando = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(cuando))

/** ¿El formato tiene el campo principal «fecha»? (los de inspección lo llevan arriba) */
export const tieneFecha = (def) => Boolean(def && (def.familia === 'inspeccion' || def.secciones?.some((s) => s.campos.some((c) => c.id === 'fecha'))))
