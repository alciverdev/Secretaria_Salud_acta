import { useEffect, useId, useRef, useState, type ClipboardEvent, type KeyboardEvent, type MutableRefObject } from 'react'
import { MAX_DESTINATARIOS, motivoInvalido, quitarParaEditar, resolverEnvio, separarDirecciones } from '../../shared/destinatarios.js'

// NOVEDAD:acta-correo-varios — campo de destinatarios como el «Para» de Gmail: cada dirección es una etiqueta con su ×.
// El valor es una cadena separada por comas (el mismo formato que el campo de un solo correo).

interface Props {
  valor: string
  cambiar: (valor: string) => void
  etiqueta?: string
  /** El botón Enviar lo usa para tomar el texto a medio escribir en el mismo clic: lo vuelve etiqueta y devuelve la lista final. */
  confirmarRef?: MutableRefObject<(() => { valor: string; error: string }) | null>
}

export default function CampoDestinatarios({ valor, cambiar, etiqueta = 'Enviar al correo', confirmarRef }: Props) {
  const id = useId()
  const entrada = useRef<HTMLInputElement>(null)
  const [texto, setTexto] = useState('')
  const [aviso, setAviso] = useState('') // lo que se ve (repetida, tope)
  const [anuncio, setAnuncio] = useState('') // lo que lee el lector de pantalla (altas y bajas)
  const lista = separarDirecciones(valor)

  const agregar = (crudo: string) => {
    const nuevas = separarDirecciones(crudo, { espacios: true })
    if (!nuevas.length) return
    const actuales = [...lista]
    const altas: string[] = []
    const repetidas: string[] = []
    let sobran = 0
    for (const n of nuevas) {
      if (actuales.some((x) => x.toLowerCase() === n.toLowerCase())) repetidas.push(n)
      else if (actuales.length >= MAX_DESTINATARIOS) sobran += 1
      else {
        actuales.push(n)
        altas.push(n)
      }
    }
    if (altas.length) cambiar(actuales.join(', '))
    const avisos: string[] = []
    if (repetidas.length) avisos.push(repetidas.length === 1 ? `${repetidas[0]} ya está en la lista.` : `${repetidas.length} direcciones ya estaban en la lista.`)
    if (sobran) avisos.push(`Máximo ${MAX_DESTINATARIOS} destinatarios: ${sobran === 1 ? 'una dirección no se agregó' : `${sobran} direcciones no se agregaron`}.`)
    setAviso(avisos.join(' '))
    const dichas = altas.length ? (altas.length === 1 ? `Se agregó ${altas[0]}. ` : `Se agregaron ${altas.length} destinatarios. `) : ''
    setAnuncio(`${dichas}${avisos.join(' ')} ${actuales.length} de ${MAX_DESTINATARIOS}.`.trim())
  }

  useEffect(() => {
    if (!confirmarRef) return
    confirmarRef.current = () => {
      const r = resolverEnvio(lista, texto)
      if (texto.trim()) {
        agregar(texto)
        setTexto('')
      }
      if (r.error) setAviso(r.error)
      return { valor: r.lista.join(', '), error: r.error }
    }
  })

  const quitar = (i: number) => {
    const quitada = lista[i]
    const resto = lista.filter((_, j) => j !== i)
    cambiar(resto.join(', '))
    setAviso('')
    setAnuncio(`Se quitó ${quitada}. ${resto.length} de ${MAX_DESTINATARIOS}.`)
    entrada.current?.focus()
  }

  // Como en Gmail: la etiqueta vuelve a ser texto en el campo (cursor al final) y se quita de la lista; al terminar vuelve a ser etiqueta.
  const editar = (i: number) => {
    const { resto, texto: t } = quitarParaEditar(lista, i)
    if (!t) return
    cambiar(resto.join(', '))
    setTexto(t)
    setAviso('')
    setAnuncio(`Editando ${t}. ${resto.length} de ${MAX_DESTINATARIOS}.`)
    requestAnimationFrame(() => {
      const el = entrada.current
      if (!el) return
      el.focus()
      el.setSelectionRange(t.length, t.length)
    })
  }

  const alEscribir = (v: string) => {
    if (!/[\s,;]/.test(v)) return setTexto(v)
    // coma, punto y coma o espacio: lo completo pasa a etiqueta y lo que sigue queda escribiéndose
    const trozos = v.split(/[\s,;]+/)
    const resto = /[\s,;]$/.test(v) ? '' : (trozos.pop() ?? '')
    agregar(trozos.join(' '))
    setTexto(resto)
  }

  const alTeclear = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (texto.trim()) {
        agregar(texto)
        setTexto('')
      }
    } else if (e.key === 'Tab' && !e.shiftKey && texto.trim()) {
      agregar(texto) // el foco sigue su camino; el blur ya no encuentra nada
      setTexto('')
    } else if (e.key === 'Backspace' && !texto && lista.length) {
      e.preventDefault()
      editar(lista.length - 1) // no la borra de golpe: la pasa al campo; otro Backspace borra letras
    }
  }

  const alPegar = (e: ClipboardEvent<HTMLInputElement>) => {
    const pegado = e.clipboardData.getData('text')
    if (!pegado) return
    e.preventDefault()
    agregar(texto + pegado)
    setTexto('')
  }

  const alSalir = (v: string) => {
    if (v.trim()) {
      agregar(v)
      setTexto('')
    }
  }

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {etiqueta} <span className="font-normal text-slate-600">({lista.length} de {MAX_DESTINATARIOS})</span>
      </label>
      <div
        onClick={() => entrada.current?.focus()}
        className="flex min-h-11 w-full cursor-text flex-wrap items-center gap-1.5 rounded-lg border border-slate-300 bg-white p-1.5 focus-within:ring-2 focus-within:ring-sky-600"
      >
        {lista.length > 0 && (
          <ul aria-label="Destinatarios" className="contents">
            {lista.map((d, i) => {
              const motivo = motivoInvalido(d)
              return (
                <li
                  key={`${i}-${d}`}
                  className={`flex max-w-full min-w-0 flex-wrap items-center rounded-2xl border pl-3 text-sm ${motivo ? 'border-red-700 bg-red-50 text-red-900' : 'border-slate-300 bg-slate-100 text-slate-900'}`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      editar(i)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'F2') {
                        e.preventDefault()
                        editar(i)
                      }
                    }}
                    aria-label={`Editar a ${d}`}
                    className="min-h-[44px] min-w-0 break-all py-2 text-left"
                  >
                    {d}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      quitar(i)
                    }}
                    aria-label={`Quitar a ${d}`}
                    className="grid min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-full text-lg leading-none"
                  >
                    <span aria-hidden="true">×</span>
                  </button>
                  {motivo && <span className="basis-full px-3 pb-2 text-xs font-medium">Corrígela o quítala: {motivo} Toca la etiqueta para editarla.</span>}
                </li>
              )
            })}
          </ul>
        )}
        <input
          ref={entrada}
          id={id}
          type="text"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={texto}
          placeholder={lista.length ? '' : 'nombre@correo.com'}
          onChange={(e) => alEscribir(e.target.value)}
          onKeyDown={alTeclear}
          onPaste={alPegar}
          onBlur={(e) => alSalir(e.currentTarget.value)}
          aria-describedby={`${id}-ayuda`}
          className="min-h-11 min-w-[9rem] flex-1 bg-transparent px-2 outline-none"
        />
      </div>
      <p id={`${id}-ayuda`} className="text-xs text-slate-600">Separa con coma, espacio o Enter, o pega una lista. Hasta {MAX_DESTINATARIOS} correos; cada uno recibe el suyo.</p>
      {aviso && <p className="text-xs font-medium text-red-800">{aviso}</p>}
      <p role="status" aria-live="polite" className="sr-only">{anuncio}</p>
    </div>
  )
}
