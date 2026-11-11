// NOVEDAD:acceso-bloqueo-justo — política de contraseña FUERTE, solo para claves NUEVAS (crear persona, cambiar contraseña, contraseña nueva
// por el administrador). No afecta a quien ya tiene clave ni al ingreso. Se activa con la novedad aprobada: store.js avisa aquí cada vez que lee
// lo aprobado (mismo patrón que «Permisos del administrador de componente»).
let fuerte = false
export const fijarClaveFuerte = (v) => {
  fuerte = Boolean(v)
}
export const claveFuerteActiva = () => fuerte

const sinTildes = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const alfanum = (s) => sinTildes(s).replace(/[^a-z0-9]/g, '')
const letras = (s) => sinTildes(s).replace(/[^a-z]/g, '')

const PALABRAS = ['password', 'contrasena', 'clave', 'admin', 'administrador', 'secretaria', 'salud', 'usuario', 'bienvenido', 'bienvenida', 'colombia', 'qwerty', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'abcdefghij', 'letmein', 'welcome', 'iloveyou', 'abc']
const COMUNES = new Set([
  '123456', '1234567', '12345678', '123456789', '1234567890', '0123456789', '987654321', '9876543210', '111111', '000000', '121212', '123123', '654321', '112233', '1q2w3e4r', '1q2w3e4r5t', '1qaz2wsx', 'qwerty', 'qwerty123', 'qwertyuiop', 'qwertyui', 'asdfghjkl', 'asdf1234', 'zxcvbnm', 'abc123', 'abc12345', 'abcdefgh', 'abcdefghij',
  'password', 'password1', 'password12', 'password123', 'passw0rd', 'p4ssw0rd', 'contrasena', 'contrasena1', 'contrasena123', 'clave123', 'clave1234', 'admin123', 'admin1234', 'admin12345', 'administrador', 'secretaria', 'secretaria123', 'bienvenido1', 'welcome1', 'welcome123', 'iloveyou', 'iloveyou1', 'letmein123', 'monkey123', 'dragon123', 'football1', 'colombia123', 'colombia2020',
])

/** ¿Es una secuencia seguida (123456789, 987654321, abcdefghij, zyxwvu…)? */
function esSecuencia(c) {
  if (c.length < 4) return false
  let sube = true
  let baja = true
  for (let i = 1; i < c.length; i++) {
    const d = c.charCodeAt(i) - c.charCodeAt(i - 1)
    if (d !== 1) sube = false
    if (d !== -1) baja = false
  }
  return sube || baja
}

/** Motivo (en español) por el que una contraseña NUEVA no vale, o null si vale. contexto: { usuario?, nombre? }. */
export function motivoClaveDebil(clave, contexto = {}) {
  const c = String(clave ?? '')
  if (c.length < 10) return 'La contraseña debe tener al menos 10 caracteres.'
  const a = alfanum(c)
  const l = letras(c)
  if (/^(.)\1*$/.test(c) || (a.length && /^(.)\1*$/.test(a))) return 'La contraseña no puede repetir siempre el mismo carácter. Usa una frase larga que solo tú conozcas.'
  if (esSecuencia(a)) return 'La contraseña no puede ser una secuencia como 123456789 o abcdefghij. Usa una frase larga que solo tú conozcas.'
  if (COMUNES.has(a) || PALABRAS.includes(l) || PALABRAS.includes(a)) return 'Esa contraseña es de las más usadas y se adivina enseguida. Usa una frase larga que solo tú conozcas.'
  // palabra obvia + números/signos ("Admin12345", "Password2024!")
  if (l.length >= 4 && PALABRAS.some((p) => p.length >= 4 && l === p)) return 'La contraseña no puede ser solo una palabra obvia con números. Usa una frase larga que solo tú conozcas.'
  const usuario = alfanum(contexto.usuario ?? '')
  if (usuario.length >= 3 && a.includes(usuario)) return 'La contraseña no puede contener tu nombre de usuario.'
  for (const p of sinTildes(contexto.nombre ?? '').split(/[^a-z]+/)) if (p.length >= 4 && l.includes(p)) return 'La contraseña no puede contener tu nombre.'
  return null
}
