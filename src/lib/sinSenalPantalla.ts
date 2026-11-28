import { useEffect, useState, useSyncExternalStore } from 'react'
import { ID_NOVEDAD } from '../../shared/sinSenal.js'
import { useNovedad } from './novedad.ts'
import { esAndroid, motor } from './sinSenal.ts'

// NOVEDAD:sin-senal-lectura — lo que las pantallas necesitan saber de la señal.

/** ¿Está aprobada y esto es la app para Android? */
export const useSinSenalActivo = () => useNovedad(ID_NOVEDAD) && esAndroid()

export const useEstadoSenal = () => useSyncExternalStore(motor.suscribir, motor.estado)

/** Sube cuando vuelve la señal: se pone en las dependencias de la carga para refrescar sola. Sin la novedad nunca cambia. */
export function useVueltaDeSenal(activo = true) {
  const [n, setN] = useState(0)
  useEffect(() => (activo ? motor.alVolver(() => setN((x) => x + 1)) : undefined), [activo])
  return n
}
