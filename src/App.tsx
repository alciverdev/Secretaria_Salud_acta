import { moduloEncendido } from '../shared/control.js'
import Layout from './components/Layout'
import { useControl } from './lib/control.tsx'

function App() {
  const { content } = useControl()
  // Módulo «Actas» apagado desde el Centro de control: la lista no existe para esta entidad.
  if (!moduloEncendido(content, 'actas')) return <Layout><p className="text-slate-600">Esta sección no está disponible.</p></Layout>
  return (
    <Layout>
      <h2 className="mb-4 text-xl font-bold sm:text-2xl">Actas</h2>
      {/* Cuadrícula fluida: 1 columna en móvil, 2 en tablet, 3 en escritorio */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <article
            key={n}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <h3 className="font-semibold">Acta #{n}</h3>
            <p className="mt-1 text-sm text-slate-600">Descripción del acta.</p>
          </article>
        ))}
      </div>
    </Layout>
  )
}

export default App
