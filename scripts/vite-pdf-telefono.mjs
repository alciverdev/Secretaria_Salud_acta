// NOVEDAD:sin-senal-pdf — al compilar la app, el código del PDF del servidor (server/src) se arma para el navegador sin tocarlo: lo que
// pide a Node se cambia por src/lib/pdfTelefono (nodo.js y pdfkit.js). El servidor sigue usando Node, igual que siempre.
import path from 'node:path'

const raiz = path.resolve(import.meta.dirname, '..')
const nodo = path.join(raiz, 'src/lib/pdfTelefono/nodo.js').replaceAll('\\', '/')
const pdfkit = path.join(raiz, 'src/lib/pdfTelefono/pdfkit.js').replaceAll('\\', '/')
const PREFIJO = '\0pdf-telefono:'
const REEMPLAZOS = {
  'node:fs': `export { fs as default } from '${nodo}'`,
  'node:path': `export { path as default } from '${nodo}'`,
  'node:url': `export { fileURLToPath } from '${nodo}'`,
  'node:zlib': `export { zlib as default } from '${nodo}'`,
  './store.js': `export { readContent } from '${nodo}'`,
  './security.js': `export { hasDevKey } from '${nodo}'`,
  './novedadCache.js': `export { contenidoCorto } from '${nodo}'`,
}
const delServidor = (archivo) => Boolean(archivo) && archivo.replaceAll('\\', '/').includes('/server/src/')

export function pdfTelefono() {
  return {
    name: 'pdf-telefono',
    enforce: 'pre',
    resolveId(pedido, desde) {
      if (!delServidor(desde)) return null
      if (pedido === 'pdfkit') return pdfkit
      return Object.hasOwn(REEMPLAZOS, pedido) ? PREFIJO + pedido : null
    },
    load(id) {
      return id.startsWith(PREFIJO) ? REEMPLAZOS[id.slice(PREFIJO.length)] : null
    },
    // en Node «Buffer» existe solo; en el navegador se importa donde se usa
    transform(codigo, id) {
      if (!delServidor(id) || !/\bBuffer\./.test(codigo)) return null
      return { code: `import { Buffer } from 'buffer/';${codigo}`, map: null }
    },
  }
}
