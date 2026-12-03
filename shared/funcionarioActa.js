// Lo de quien hace el acta (primer funcionario) tal como lo completa el servidor. Sin dependencias: lo usan el servidor
// (routes/actas.js) y, para que su PDF sin señal diga lo mismo, el celular (NOVEDAD:sin-senal-pdf, shared/sinSenalPdf.js).

/** Acta nacida en el celular: lo de «Mi firma» que falte se completa; lo que la persona vació, así queda. `persona` = { nombre, documento, cargo, institucion }. */
export function completarConPersona(datos, persona) {
  const yo = Array.isArray(datos.firmas?.funcionarios) ? datos.firmas.funcionarios[0] : null
  if (!yo || typeof yo !== 'object') return datos
  const lleno = { ...yo }
  for (const [k, valor] of [['nombre', persona.nombre], ['documento', persona.documento], ['cargo', persona.cargo], ['institucion', persona.institucion], ['calidad', persona.cargo]]) if (lleno[k] === undefined && valor) lleno[k] = valor
  return { ...datos, firmas: { ...datos.firmas, funcionarios: [lleno, ...datos.firmas.funcionarios.slice(1)] } }
}

/** Al finalizar: quien hace el acta va como primer funcionario con sus datos reales y la firma ya resuelta. */
export function comoPrimerFuncionario(datos, { nombre, email, documento, cargo, institucion, firma }) {
  const yo = datos.firmas?.funcionarios?.[0] ?? {}
  const real = { ...yo, nombre, documento: documento || yo.documento || '', cargo: cargo || yo.cargo || '', institucion: institucion || yo.institucion || '', firma }
  if ('correo' in yo) real.correo = email || yo.correo || ''
  return { ...datos, firmas: { ...datos.firmas, funcionarios: [real, ...(datos.firmas?.funcionarios ?? []).slice(1)] } }
}
