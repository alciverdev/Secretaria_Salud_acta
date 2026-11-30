import { useEffect, useRef, useState } from 'react'
import { recargarSeguro } from '../../shared/guardadoSeguro.js'
import { guardadoActa } from './guardadoActa.ts'

// NOVEDAD:guardado-sin-pisar — el estado del aviso «esta acta cambió». Desde «Sí, recargar» y hasta que llegue la lectura nueva no se edita,
// ni se finaliza, ni se autoguarda; si la lectura falla sigue así y lo escrito no se toca. Sin la novedad nunca pasa nada de esto.
export type Recarga = 'no' | 'leyendo' | 'fallo'

export function useConflictoActa<T extends { acta: { datos?: unknown } }>(o: {
  id: number
  activo: boolean
  leer: () => Promise<T>
  vale?: (d: T) => boolean
  aplicar: (d: T) => void
}) {
  const [conflicto, setConflicto] = useState(false)
  const [recarga, setRecarga] = useState<Recarga>('no')
  const hay = useRef(false) // hay conflicto sin resolver: ninguna otra lectura puede cambiar la pantalla ni la base
  hay.current = conflicto
  const quieto = useRef(false) // se está recargando (o falló): nada se edita ni se envía
  const turno = useRef(0)
  const raiz = useRef<HTMLDivElement>(null)
  const soltar = () => {
    turno.current++
    quieto.current = false
    hay.current = false
    setRecarga('no')
    setConflicto(false)
  }

  // todo lo del acta queda quieto, menos la primera fila (volver a «Actas») y el aviso
  useEffect(() => {
    if (recarga === 'no') return
    const quietos = Array.from(raiz.current?.children ?? []).filter((h, i) => i > 0 && !h.hasAttribute('data-conflicto'))
    quietos.forEach((h) => h.setAttribute('inert', ''))
    return () => quietos.forEach((h) => h.removeAttribute('inert'))
  }, [recarga])

  // al salir de la pantalla, una lectura que venga en camino ya no cambia nada
  useEffect(() => () => void turno.current++, [])

  const recargar = async () => {
    const mio = ++turno.current
    quieto.current = true
    setRecarga('leyendo')
    try {
      const d = await recargarSeguro({ guardado: guardadoActa, id: o.id, leer: o.leer, vale: o.vale, sigue: () => turno.current === mio })
      if (!d || turno.current !== mio) return
      o.aplicar(d)
      soltar()
    } catch {
      if (turno.current === mio) setRecarga('fallo')
    }
  }
  /** Tras un fallo: volver a ver el aviso como estaba (sigue sin guardarse ni finalizarse). */
  const seguir = () => {
    turno.current++
    quieto.current = false
    setRecarga('no')
  }

  // Apagar la novedad con el aviso en pantalla no envía nada: se lee lo guardado, sin escribir. Hasta que llegue (o si falla) sigue el aviso,
  // así que solo se guarda una edición posterior a esa lectura.
  useEffect(() => {
    if (!o.activo && conflicto) void recargar()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al apagarse o al llegar un conflicto tardío
  }, [o.activo, conflicto])

  return { conflicto, setConflicto, recarga, hay, quieto, raiz, recargar, seguir }
}
