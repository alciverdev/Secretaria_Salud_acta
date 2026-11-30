// NOVEDAD:sin-senal-formatos — una sola tarea en camino POR CUENTA: la de otra cuenta (o de antes de borrar las copias) no se comparte.
export function unaPorCuenta() {
  let actual = null // { de, p }
  return (de, tarea) => {
    if (actual?.de === de) return actual.p
    const mia = { de }
    mia.p = tarea().finally(() => {
      if (actual === mia) actual = null
    })
    actual = mia
    return mia.p
  }
}
