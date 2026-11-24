// Guía de uso por módulo (novedad «guia-por-modulo») y aviso corto «Novedades». Solo funciones puras, sin dependencias.
// Cada módulo explica cómo se usa, una sola vez: pasos cortos (título ≤4 palabras, texto ≤14) que señalan un data-guia de la pantalla.
//   novedad  el paso solo sale si esa función está aprobada
//   perm     el paso solo sale a quien tiene ese permiso (o alguno, si es una lista)
//   objetivo un data-guia, o una lista de alternativas (se señala el primero que exista); sin objetivo, el paso es solo un texto
//   ejemplo  { etiqueta?, filas:[{ principal, secundario?, marca? }] }: datos inventados que la guía muestra (novedad «guia-con-ejemplos») si lo que explica aún no existe
//   objetivoConEjemplos  objetivo que solo se usa con la novedad «guia-con-ejemplos» (sin ella, el paso sigue siendo solo texto)
//   ejemploPasos  ejemplo ilustrativo que solo se usa con la novedad «guia-pasos-completos»: para pasos cuya pantalla solo existe dentro de un acta abierta (siempre se muestra, sin esperar a que falte el objetivo)
//   llevaA / objetivoActa  solo con la novedad «guia-lleva-al-acta»: el paso lleva al acta REAL más reciente (borrador o finalizada) y señala ahí objetivoActa; si no hay ninguna, muestra su ejemplo
//   conNovedad / sinNovedad / objetivoRecorre / nivelEvid  solo con la novedad «guia-recorre-carpetas»: el paso solo sale con ella (conNovedad) o solo sin ella (sinNovedad); objetivoRecorre señala algo propio del paso; nivelEvid entra de verdad a ese nivel de las carpetas de Evidencias
//   objetivoExacto / preparar / ejemploExacto  solo con la novedad «guia-senala-lo-exacto»: el elemento preciso que nombra el paso (no su contenedor), lo que hay que abrir o elegir para verlo («preparar») y, si no existe, el ejemplo rotulado
//   fijo     el objetivo es un control que siempre existe (no es de una lista de datos)
//   ruta     opcional en el paso: otra pantalla del mismo módulo

export const GUIA = [
  {
    modulo: 'inicio',
    ruta: '/inicio',
    titulo: 'Inicio',
    pasos: [
      { fijo: true, objetivo: 'inicio-acciones', titulo: 'Accesos rápidos', texto: 'Desde aquí vas directo a lo que más usas.' },
      { conNovedad: 'guia-cubre-todo', fijo: true, novedad: 'notificaciones', objetivo: 'campana', titulo: 'Tus avisos', texto: 'La campana te avisa de lo pendiente; toca un aviso para ir a él.' },
      { conNovedad: 'guia-cubre-todo', fijo: true, soloVisible: true, objetivo: 'descargar-app', titulo: 'Descargar la app', texto: 'Instala la app en tu celular Android.' },
      { objetivoExacto: ['inicio-cifras'], objetivo: 'inicio-resumen', novedad: 'inicio-dashboard', titulo: 'Tu resumen', texto: 'Tus actas y visitas de un vistazo.', ejemplo: { filas: [{ principal: 'Actas este mes: 12', secundario: 'Finalizadas 9 · Borradores 3' }, { principal: 'Visitas este mes: 7', secundario: 'Última: Valledupar, 05/11/2026' }] } },
      { fijo: true, objetivo: 'menu-cuenta', titulo: 'Tu cuenta', texto: 'Aquí ves con qué usuario estás y cierras la sesión.' },
    ],
  },
  {
    modulo: 'actas',
    ruta: '/actas',
    titulo: 'Actas',
    pasos: [
      { ruta: '/nueva', fijo: true, objetivo: 'elegir-formato', titulo: 'Elige el formato', texto: 'Escoge qué documento vas a llenar.' },
      { fijo: true, objetivo: 'actas-nueva', titulo: 'Nueva acta', texto: 'Toca aquí, elige el formato y marca la visita y el municipio.' },
      { llevaA: 'borrador', objetivoActa: ['acta-firmas', 'acta-finalizar'], titulo: 'Llena y firma', texto: 'Completa los datos, haz que firmen y toca «Finalizar».', ejemploPasos: { etiqueta: 'Dentro de un acta abierta', filas: [{ principal: 'Datos del establecimiento', secundario: 'Restaurante El Fogón · Valledupar', marca: 'Lleno' }, { principal: 'Firma de quien atiende', secundario: 'Marta Peña · 05/11/2026', marca: 'Firmado' }, { principal: 'Finalizar', secundario: 'El acta recibe su número SSD-SA-2026-014', marca: 'Listo' }] } },
      { llevaA: 'finalizada', objetivoActa: 'acta-ver-pdf', titulo: 'PDF y envío', texto: 'Con el acta finalizada, descarga el PDF o envíala por correo.', ejemploPasos: { etiqueta: 'Con el acta finalizada', filas: [{ principal: 'Descargar PDF', secundario: 'SSD-SA-2026-014 · igual al formato oficial' }, { principal: 'Enviar al correo', secundario: 'persona@ejemplo.com · Enviar con el PDF' }] } },
      { conNovedad: 'acta-correo-varios', llevaA: 'finalizada', objetivoActa: 'acta-enviar', titulo: 'Varios correos', texto: 'Escribe o pega hasta 5 correos; cada uno recibe el suyo.', ejemploPasos: { etiqueta: 'Con el acta finalizada (ejemplo)', filas: [{ principal: 'Enviar al correo (2 de 5)', secundario: 'a@ejemplo.com × · b@ejemplo.com ×' }, { principal: 'Enviar con el PDF', secundario: 'Enviado a a@ejemplo.com, b@ejemplo.com' }] } },
      { conNovedad: 'guia-cubre-todo', fijo: true, objetivo: 'actas-filtro', titulo: 'Filtra tus actas', texto: 'Mira solo borradores o solo finalizadas.' },
      { objetivoExacto: ['actas-fila'], objetivo: 'actas-lista', titulo: 'Tus actas', texto: 'Toca una acta para abrirla. Los borradores se siguen llenando.', ejemplo: { filas: [{ principal: 'SSD-SA-2026-014 · Restaurante El Fogón', secundario: 'Valledupar, 05/11/2026', marca: 'Finalizada' }, { principal: 'SSD-SA-2026-015 · Tienda La Esperanza', secundario: 'Aguachica, 06/11/2026', marca: 'Borrador' }] } },
      // NOVEDAD:autoguardado-reintento
      { novedad: 'autoguardado-reintento', llevaA: 'borrador', objetivoActa: 'acta-autoguardado', titulo: 'Se guarda solo', texto: 'Sin internet se reintenta solo; si el servidor la rechaza, dice por qué.', ejemploPasos: { etiqueta: 'Dentro de un acta abierta', filas: [{ principal: 'Sin conexión, se guardará solo cuando vuelva', secundario: 'Lo escrito no se pierde', marca: 'Ejemplo' }] } },
    ],
  },
  {
    modulo: 'visitas',
    ruta: '/visitas',
    titulo: 'Visitas',
    pasos: [
      { fijo: true, objetivo: 'visitas-mapa', titulo: 'El mapa', texto: 'Tu ubicación se ve en tiempo real. Toca el mapa para marcar un punto.' },
      { fijo: true, objetivo: 'visitas-tipo', titulo: 'Registra la visita', texto: 'Elige el tipo y guarda: queda tu nombre, fecha y hora.' },
      { objetivoExacto: ['visitas-fila'], objetivo: 'visitas-lista', titulo: 'Consulta', texto: 'Aquí ves las visitas registradas, también en el mapa.', ejemplo: { filas: [{ principal: 'Inspección sanitaria', secundario: 'Luis Gutiérrez · Valledupar, 05/11/2026 9:30 a. m.' }, { principal: 'Seguimiento', secundario: 'Marta Peña · Pueblo Bello, 04/11/2026 2:10 p. m.' }] } },
      { fijo: true, objetivo: 'visitas-filtro', novedad: 'visitas-ver-equipo', perm: 'visitas.ver', titulo: 'Visitas del equipo', texto: 'Filtra para ver las visitas de tu equipo.' },
    ],
  },
  {
    modulo: 'evidencias',
    ruta: '/evidencias',
    titulo: 'Evidencias',
    pasos: [
      { sinNovedad: 'guia-recorre-carpetas', objetivo: 'evidencias-filtro', titulo: 'Carpetas', texto: 'Entra por componente y tipo de acta hasta llegar a las fotos.', ejemplo: { filas: [{ principal: 'Salud Ambiental (SA)', secundario: 'Acta de inspección · 2026 · 14 fotos' }, { principal: 'SSD-SA-2026-014 · Restaurante El Fogón', secundario: 'Valledupar · NIT 900.000.000-0' }] } },
      { sinNovedad: 'guia-recorre-carpetas', objetivo: 'evidencias-filtro', novedad: 'evidencias-por-anio', titulo: 'Por año', texto: 'Dentro de cada componente, las actas se ordenan por año.', ejemplo: { filas: [{ principal: '2026', secundario: '38 actas' }, { principal: '2025', secundario: '121 actas' }] } },
      { sinNovedad: 'guia-recorre-carpetas', objetivo: 'evidencias-filtro', titulo: 'Buscar', texto: 'Busca por número de acta, establecimiento o NIT.', ejemplo: { etiqueta: 'Buscas «Fogón»', filas: [{ principal: 'SSD-SA-2026-014 · Restaurante El Fogón', secundario: 'Valledupar · NIT 900.000.000-0' }] } },
      { sinNovedad: 'guia-recorre-carpetas', objetivoConEjemplos: 'evidencias-filtro', novedad: 'evidencias-descargar', titulo: 'Fotos', texto: 'Abre una foto para verla completa y descargarla.', ejemplo: { filas: [{ principal: 'Foto 1 · Cocina y nevera', secundario: 'Tomada el 05/11/2026 · Descargar' }, { principal: 'Foto 2 · Área de lavado', secundario: 'Tomada el 05/11/2026 · Descargar' }] } },
      { conNovedad: 'guia-recorre-carpetas', nivelEvid: 'Componente', objetivo: 'evid-carpetas', titulo: 'Carpetas', texto: 'Toca una carpeta para entrar a cada componente.', ejemplo: { filas: [{ principal: 'Salud Ambiental (SA)', secundario: '3 actas · 14 fotos' }] } },
      { conNovedad: 'guia-recorre-carpetas', nivelEvid: 'Año', novedad: 'evidencias-por-anio', objetivo: 'evid-carpetas', titulo: 'Por año', texto: 'Dentro del componente, entra a la carpeta del año.', ejemplo: { filas: [{ principal: '2026', secundario: '3 actas · 14 fotos' }] } },
      { conNovedad: 'guia-recorre-carpetas', nivelEvid: 'Subcomponente', objetivo: 'evid-carpetas', titulo: 'Por subcomponente', texto: 'Después, entra a la carpeta del subcomponente.', ejemplo: { filas: [{ principal: 'Alimentos', secundario: '3 actas · 14 fotos' }] } },
      { conNovedad: 'guia-recorre-carpetas', nivelEvid: 'Persona', objetivo: 'evid-carpetas', titulo: 'Por persona', texto: 'Luego, entra a la carpeta de quien hizo las actas.', ejemplo: { filas: [{ principal: 'Luis Gutiérrez', secundario: '3 actas · 14 fotos' }] } },
      { conNovedad: 'guia-recorre-carpetas', nivelEvid: 'inicio', objetivo: 'evid-buscar', titulo: 'Buscar', texto: 'Aquí buscas por número de acta, establecimiento o NIT.', ejemplo: { etiqueta: 'Buscas «Fogón»', filas: [{ principal: 'SSD-SA-2026-014 · Restaurante El Fogón', secundario: 'Valledupar' }] } },
      { conNovedad: 'guia-recorre-carpetas', nivelEvid: 'fotos', novedad: 'evidencias-descargar', objetivo: 'evid-fotos', titulo: 'Fotos', texto: 'Toca una foto para verla completa y descargarla.', ejemplo: { filas: [{ principal: 'Foto 1 · Cocina y nevera', secundario: 'Tomada el 05/11/2026' }] } },
    ],
  },
  {
    modulo: 'usuarios',
    ruta: '/usuarios',
    titulo: 'Usuarios',
    pasos: [
      { fijo: true, objetivo: ['usuarios-crear', 'usuarios-nuevo'], titulo: 'Crear una persona', texto: 'Escribe su nombre y usuario, y una contraseña para empezar.' },
      { objetivoExacto: ['usuarios-persona'], objetivo: 'usuarios-lista', titulo: 'Cada persona', texto: 'En su tarjeta: contraseña nueva, activar o desactivar.', ejemplo: { filas: [{ principal: 'Luis Gutiérrez — Líder de Alimentos', secundario: 'luis.gutierrez · Activo', marca: 'Contraseña nueva' }, { principal: 'Marta Peña — Inspectora', secundario: 'marta.pena · Desactivada' }] } },
      { objetivoExacto: ['usuarios-revisar', 'usuarios-filtro-identidad'], objetivoRecorre: ['usuarios-revisar', 'usuarios-lista'], objetivo: 'usuarios-lista', novedad: 'identidad-verificacion', titulo: 'Revisar identidad', texto: 'Cuando alguien envía su cédula y foto, la revisas aquí.', ejemplo: { filas: [{ principal: 'Marta Peña — Inspectora', secundario: 'Cédula y foto enviadas el 05/11/2026', marca: 'Por revisar' }] } },
    ],
  },
  {
    modulo: 'componentes',
    ruta: '/componentes',
    titulo: 'Componentes',
    pasos: [
      { fijo: true, objetivo: 'componentes-nuevo', titulo: 'Crear componente', texto: 'Ponle nombre y sigla: la sigla va en el número del acta.' },
      { objetivoExacto: ['subcomponentes-primero'], objetivo: 'subcomponentes', novedad: 'equipo-subcomponentes', titulo: 'Subcomponentes', texto: 'Cada componente se divide en subcomponentes.', ejemplo: { filas: [{ principal: 'Salud Ambiental (SA) — 3 subcomponentes', secundario: 'Alimentos, Agua, Residuos' }, { principal: 'Salud Pública (SP) — 2 subcomponentes', secundario: 'Vacunación, Vigilancia' }] } },
      { objetivoExacto: ['formatos-elegir'], objetivo: 'componente-formatos', novedad: 'formatos-por-componente', titulo: 'Formatos', texto: 'Elige qué formatos de acta usa cada uno.', ejemplo: { filas: [{ principal: 'Alimentos', secundario: 'Acta de inspección · Acta de toma de muestras' }] } },
      { objetivoExacto: ['componentes-persona'], objetivo: 'componentes-personas', titulo: 'Personas', texto: 'Asigna cada persona a su componente.', ejemplo: { filas: [{ principal: 'Luis Gutiérrez — Líder de Alimentos', secundario: 'Salud Ambiental (SA)' }, { principal: 'Marta Peña — Inspectora', secundario: 'Salud Ambiental (SA)' }] } },
    ],
  },
  {
    modulo: 'permisos',
    ruta: '/permisos',
    titulo: 'Permisos',
    pasos: [
      { objetivoExacto: ['permisos-casillas'], preparar: 'permisos', objetivo: 'permisos-tabla', titulo: 'Permisos de cada quien', texto: 'Marca las casillas; se guarda al instante.', ejemplo: { filas: [{ principal: 'Luis Gutiérrez — Líder de Alimentos', secundario: 'Ver actas ✓ · Crear actas ✓ · Usuarios ✗' }] } },
      { objetivoExacto: ['permisos-plantillas'], preparar: 'permisos', ejemploExacto: { etiqueta: 'Ejemplo', filas: [{ principal: 'Plantillas', secundario: 'Aplica una y ajusta casilla por casilla' }] }, objetivoRecorre: ['permisos-plantillas', 'permisos-tabla'], objetivo: 'permisos-tabla', novedad: 'permisos-plantillas', fijo: true, perm: ['usuarios.admin', 'permisos.componente'], titulo: 'Plantillas', texto: 'Aplica una plantilla para dar varios permisos de una vez.' },
      { objetivoExacto: ['permisos-lider'], preparar: 'permisos', ejemploExacto: { etiqueta: 'Ejemplo', filas: [{ principal: '¿Es la líder de Alimentos? Sí / No', secundario: 'Marca a quien lidera el subcomponente' }] }, objetivo: 'permisos-tabla', novedad: 'equipo-subcomponentes', fijo: true, perm: ['usuarios.admin', 'permisos.componente'], titulo: 'Líder', texto: 'Una líder ve las actas de su subcomponente.' },
      { objetivoExacto: ['admin-permisos'], preparar: 'admins', objetivo: 'admin-permisos', novedad: 'admin-permisos-en-permisos', perm: 'usuarios.admin', titulo: 'Administradores de componente', texto: 'Elige a la persona y marca lo que puede hacer.', ejemplo: { filas: [{ principal: 'Luis Gutiérrez — Administrador de Salud Ambiental', secundario: 'Crear personas ✓ · Ver historial ✗' }] } },
    ],
  },
  {
    modulo: 'historial',
    ruta: '/historial',
    titulo: 'Historial',
    pasos: [
      { fijo: true, objetivo: 'historial-filtros', titulo: 'Filtros', texto: 'Filtra por persona, movimiento o fecha.' },
      { objetivoExacto: ['historial-fila'], objetivo: 'historial-lista', titulo: 'Cada movimiento', texto: 'Qué se hizo, cuándo y desde qué IP.', ejemplo: { filas: [{ principal: 'Acta finalizada · 05/11/2026 9:42 a. m.', secundario: 'IP 203.0.113.24' }, { principal: 'Ingreso al sistema · 05/11/2026 8:01 a. m.', secundario: 'IP 203.0.113.24' }] } },
      { objetivoExacto: ['historial-quien'], objetivo: 'historial-lista', novedad: 'historial-quien-a-quien', titulo: 'Quién y a quién', texto: 'Dice quién lo hizo y sobre quién.', ejemplo: { filas: [{ principal: 'Luis Gutiérrez desactivó a Marta Peña', secundario: '04/11/2026 3:15 p. m.' }] } },
      // NOVEDAD:historial-detalle-completo
      { objetivoExacto: ['historial-detalle'], objetivo: 'historial-lista', novedad: 'historial-detalle-completo', titulo: 'Todo el detalle', texto: 'Dice qué cambió, de qué a qué, el resultado y desde dónde.', ejemplo: { filas: [{ principal: 'Quitó el permiso «Ver visitas de todos» y agregó «Evidencias»', secundario: 'Resultado: Hecho · Chrome 120 · Windows' }] } },
      { objetivo: 'historial-paginas', novedad: 'historial-paginado', titulo: 'Pasa de página', texto: 'Usa «Anterior» y «Siguiente» para ver los movimientos de 10 en 10.', fijo: true },
    ],
  },
  // NOVEDAD:guia-contratos — el módulo «Contratos» solo existe con sus novedades (cada paso lleva su novedad y su permiso; la ruta ya exige contratos-carga): sin ellas la guía queda como antes
  {
    modulo: 'contratos',
    ruta: '/contratos',
    titulo: 'Contratos',
    pasos: [
      { fijo: true, novedad: 'contratos-carga', objetivo: 'contratos-lista', titulo: 'Contratos cargados', texto: 'Cada fila es un contrato: tócala para abrir su ficha.' },
      { fijo: true, novedad: 'contratos-carga', perm: ['usuarios.admin', 'contratos.cargar'], objetivo: 'contratos-cargar', titulo: 'Cargar contratos', texto: 'Toca aquí para subir los PDF de los contratos iniciales.' },
      { ruta: '/contratos/cargar', fijo: true, novedad: 'contratos-carga', perm: ['usuarios.admin', 'contratos.cargar'], objetivo: 'contratos-origen', titulo: 'Carpeta, ZIP o PDF', texto: 'Elige hasta 30 PDF por tanda; si son más, cárgalos en tandas.' },
      { fijo: true, novedad: 'contratos-actas-inicio', perm: ['usuarios.admin', 'contratos.actas'], objetivo: 'cargar-actas', titulo: 'Cargar actas', texto: 'Toca aquí para subir las actas de inicio de contratos ya cargados.' },
      { ruta: '/contratos/actas', fijo: true, novedad: 'contratos-actas-inicio', perm: ['usuarios.admin', 'contratos.actas'], objetivo: 'actas-origen', titulo: 'Carpeta con las actas', texto: 'Toca «Carpeta» para elegir hasta 30 actas; también hay ZIP y PDF sueltos.' },
      { ruta: '/contratos/actas', novedad: 'contratos-actas-inicio', perm: ['usuarios.admin', 'contratos.actas'], objetivo: 'actas-vista-previa', titulo: 'Vista previa', texto: 'Cada acta sale con sus datos y advertencias: corrige lo marcado «Error».', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: 'Acta SSD-0000 · contrato 000123', secundario: '2 por revisar · cronograma de 6 pagos', marca: 'Revisar' }] } },
      { fijo: true, novedad: 'primer-ingreso-cedula', perm: ['usuarios.admin', 'contratos.activar'], objetivo: 'activar-lote', titulo: 'Enviar a varias personas', texto: 'Manda el enlace a quienes ya tienen contrato y acta (hasta 30).' },
      { llevaA: 'contrato-activable', objetivoActa: 'activar-correo', novedad: 'primer-ingreso-cedula', perm: ['usuarios.admin', 'contratos.activar'], objetivo: 'activar-correo', titulo: 'Correo de la persona', texto: 'En la ficha del contrato confirma o escribe el correo de la persona.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'Correo de la persona: persona@ejemplo.com', secundario: 'Se confirma o se corrige antes de enviar' }] } },
      { llevaA: 'contrato-activable', objetivoActa: 'activar-enviar', novedad: 'primer-ingreso-cedula', perm: ['usuarios.admin', 'contratos.activar'], objetivo: 'activar-enviar', titulo: 'Enviar el enlace', texto: 'Toca «Enviar enlace de primer ingreso»: sirve una vez y vence en 7 días.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una cuenta real', filas: [{ principal: 'Contrato 000123 · Persona de Ejemplo', secundario: 'Cuenta: Enlace enviado · vence en 7 días', marca: 'Enviado' }] } },
      // NOVEDAD:contratos-adiciones — solo a quien carga adiciones
      { fijo: true, novedad: 'contratos-adiciones', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'cargar-adiciones', titulo: 'Cargar adiciones', texto: 'Toca aquí para subir adiciones de contratos con acta.' },
      { ruta: '/contratos/adiciones', fijo: true, novedad: 'contratos-adiciones', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'adiciones-origen', titulo: 'Carpeta con las adiciones', texto: 'Toca «Carpeta» para elegir hasta 30 adiciones; también hay ZIP y PDF.' },
      { ruta: '/contratos/adiciones', novedad: 'contratos-adiciones', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'adiciones-vista-previa', titulo: 'Vista previa', texto: 'Cada adición muestra su nuevo fin, sus pagos y advertencias: corrige los «Error».', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una adición real', filas: [{ principal: 'Adición 1 · contrato 000123', secundario: 'Nuevo fin: 22/12/2026 · 3 pagos nuevos', marca: 'Revisar' }] } },
      // NOVEDAD:contratos-adiciones-fechas — solo a quien carga adiciones; señala la vista previa real
      { ruta: '/contratos/adiciones', novedad: 'contratos-adiciones-fechas', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'adiciones-cdp', titulo: 'CDP y fecha leídos', texto: 'El CDP se lee también con fecha en números; si falta, sale «Revisar».', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una adición real', filas: [{ principal: 'CDP 0000 · fecha 05/11/2026', secundario: 'Suscripción de la adición: 06/11/2026', marca: 'Revisar' }] } },
      // NOVEDAD:contratos-adiciones-rp2-valor — solo a quien carga adiciones; señala el bloque «RP 2 de la adición» de la vista previa real
      { ruta: '/contratos/adiciones', novedad: 'contratos-adiciones-rp2-valor', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'adiciones-rp2', titulo: 'Valor del RP 2', texto: 'Su valor sale lleno con el de la adición; el número lo escribes tú.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una adición real', filas: [{ principal: 'RP 2 número 0000 · valor $ 1.000.000', secundario: 'Igual al valor de la adición', marca: 'Revisar' }] } },
      // NOVEDAD:contratos-adiciones-pago-unico — solo a quien carga adiciones; primero la vista previa real y luego el cronograma de la ficha real
      { ruta: '/contratos/adiciones', novedad: 'contratos-adiciones-pago-unico', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'adiciones-pagos', titulo: 'Pagos y su RP', texto: 'Cada pago dice su RP; el mes donde cambia el RP es un pago.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una adición real', filas: [{ principal: 'Pago 9 · $ 1.000.000 · un solo pago', secundario: 'Sale del RP 1 y RP 2: 3 días del RP 1 y 27 días del RP 2', marca: 'Revisar' }] } },
      { llevaA: 'contrato', objetivoActa: 'ficha-cronograma', novedad: 'contratos-adiciones-pago-unico', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'ficha-cronograma', titulo: 'Cronograma de pagos', texto: 'Cada pago dice su RP; el mes del cambio sale como un solo pago.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'Pago 9 · Periodo 01/10 al 31/10 · Sale del RP 1 y RP 2', secundario: 'Se paga todo junto; el reparto solo informa', marca: 'Ejemplo' }] } },
      // NOVEDAD:contratos-cronograma-saldos — los saldos de la ficha solo a quien ve montos; «¿Alcanza el CDP?» solo a quien carga adiciones
      { llevaA: 'contrato', objetivoActa: 'ficha-saldos', novedad: 'contratos-cronograma-saldos', perm: ['usuarios.admin', 'contratos.ver', 'contratos.actas', 'contratos.adiciones', 'contratos.pagos'], objetivo: 'ficha-saldos', titulo: 'Saldos RP y CDP', texto: 'Lo asignado, pagado y disponible de cada RP y de su CDP.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'CDP 0000 · valor $ 3.000.000 · disponible $ 1.000.000', secundario: 'Según los RP cargados: RP 1 + RP 2', marca: 'Ejemplo' }] } },
      { ruta: '/contratos/adiciones', novedad: 'contratos-cronograma-saldos', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'adiciones-cdp-alcanza', titulo: '¿Alcanza el CDP?', texto: 'Muestra el saldo del CDP y pregunta cómo se cubre si no cabe.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una adición real', filas: [{ principal: 'El CDP no alcanza: ¿cubre todo el CDP nuevo o se dividen?', secundario: 'Escribe el CDP nuevo (número, valor y fecha)', marca: 'Revisar' }] } },
      { ruta: '/contratos/adiciones', novedad: 'contratos-cronograma-saldos', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: 'adiciones-valor-contrato', titulo: 'Valor del contrato', texto: 'Lo que cambia con la adición es el valor del contrato: antes y después.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una adición real', filas: [{ principal: 'Valor del contrato: antes $ 3.000.000 → después $ 4.000.000', secundario: 'El valor del RP 2 va aparte', marca: 'Ejemplo' }] } },
      // NOVEDAD:contratos-pagos-marcados — solo a quien tiene el permiso de marcar pagos; lleva a la ficha real y señala el botón del pago
      { llevaA: 'contrato', objetivoActa: 'ficha-pagar', novedad: 'contratos-pagos-marcados', perm: ['usuarios.admin', 'contratos.pagos'], objetivo: 'ficha-pagar', titulo: 'Marcar pagos', texto: 'Del día 1 al 10 del mes siguiente; marcarlo es el registro del pago.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'Pago 1 · Periodo 01/01 al 31/01', secundario: 'Marcar como pagado · fecha de pago real (opcional)', marca: 'Ejemplo' }] } },
      // NOVEDAD:pdf-guardado-cargas — solo a quien carga ese tipo de documento; señala la casilla de la vista previa real (o el título de la vista previa y un ejemplo rotulado si aún no hay nada cargado)
      { ruta: '/contratos/cargar', novedad: 'pdf-guardado-cargas', perm: ['usuarios.admin', 'contratos.cargar'], objetivo: ['guardar-pdf', 'contratos-vista-previa'], titulo: '¿Guardar el PDF?', texto: 'Viene «No guardar» marcado: desmárcalo solo para conservar el PDF.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un contrato real', filas: [{ principal: '¿Guardar el PDF cargado? No guardar', secundario: 'Si la desmarcas se guarda el archivo (máximo 4,5 MB)', marca: 'Ejemplo' }] } },
      { ruta: '/contratos/actas', novedad: 'pdf-guardado-cargas', perm: ['usuarios.admin', 'contratos.actas'], objetivo: ['guardar-pdf', 'actas-vista-previa'], titulo: '¿Guardar el PDF?', texto: 'Viene «No guardar» marcado: desmárcalo solo para conservar el PDF.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un acta real', filas: [{ principal: '¿Guardar el PDF cargado? No guardar', secundario: 'Si la desmarcas se guarda el archivo (máximo 4,5 MB)', marca: 'Ejemplo' }] } },
      { ruta: '/contratos/adiciones', novedad: 'pdf-guardado-cargas', perm: ['usuarios.admin', 'contratos.adiciones'], objetivo: ['guardar-pdf', 'adiciones-vista-previa'], titulo: '¿Guardar el PDF?', texto: 'Viene «No guardar» marcado: desmárcalo solo para conservar el PDF.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una adición real', filas: [{ principal: '¿Guardar el PDF cargado? No guardar', secundario: 'Si la desmarcas se guarda el archivo (máximo 4,5 MB)', marca: 'Ejemplo' }] } },
      // NOVEDAD:cdp-rp-permiso-carga — solo a quien tiene el permiso de cargar CDP y RP
      { ruta: '/contratos', novedad: 'cdp-rp-permiso-carga', fijo: true, perm: ['contratos.cdp-rp'], objetivo: ['cargar-cdp', 'contratos-lista'], titulo: 'Cargar CDP y RP', texto: 'Tienes el permiso: sus botones salen en Contratos al activarse.' },
      // NOVEDAD:cdp-carga — solo a quien tiene el permiso; el botón, el origen de los archivos y la vista previa real
      { ruta: '/contratos', novedad: 'cdp-carga', fijo: true, perm: ['contratos.cdp-rp'], objetivo: 'cargar-cdp', titulo: 'Cargar CDP', texto: 'Toca aquí para subir certificados de disponibilidad (CDP) en PDF.' },
      { ruta: '/contratos/cdp', fijo: true, novedad: 'cdp-carga', perm: ['contratos.cdp-rp'], objetivo: 'cdp-origen', titulo: 'Carpeta, ZIP o PDF', texto: 'Elige hasta 30 CDP por tanda, o uno solo.' },
      { ruta: '/contratos/cdp', novedad: 'cdp-carga', perm: ['contratos.cdp-rp'], objetivo: 'cdp-vista-previa', titulo: 'Vista previa', texto: 'Lo ya cargado sale de solo lectura; llenas solo lo que falta.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un CDP real', filas: [{ principal: 'CDP 0000 · valor del acta · falta BPIN y vigencia', secundario: 'Lo que ya se cargó no se pide otra vez', marca: 'Ejemplo' }] } },
      // NOVEDAD:rp-carga — solo a quien tiene el permiso; el botón, el origen de los archivos y la vista previa real
      { ruta: '/contratos', novedad: 'rp-carga', fijo: true, perm: ['contratos.cdp-rp'], objetivo: 'cargar-rp', titulo: 'Cargar RP', texto: 'Toca aquí para subir registros presupuestales (RP) en PDF.' },
      { ruta: '/contratos/rp', fijo: true, novedad: 'rp-carga', perm: ['contratos.cdp-rp'], objetivo: 'rp-origen', titulo: 'Carpeta, ZIP o PDF', texto: 'Elige hasta 30 RP por tanda, o uno solo.' },
      { ruta: '/contratos/rp', novedad: 'rp-carga', perm: ['contratos.cdp-rp'], objetivo: 'rp-vista-previa', titulo: 'Vista previa', texto: 'Lo ya cargado sale de solo lectura; llenas solo lo que falta.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un RP real', filas: [{ principal: 'RP 0000 · tipo inicial (del acta) · falta la programación', secundario: 'El CDP que lo respalda se escribe si no está', marca: 'Ejemplo' }] } },
      // NOVEDAD:cdp-rp-ocr — solo a quien tiene el permiso de cargar CDP y RP; señala el selector de lectura de la vista previa
      { ruta: '/contratos/cdp', novedad: 'cdp-rp-ocr', perm: ['contratos.cdp-rp'], objetivo: ['ocr-modo', 'cdp-vista-previa'], titulo: 'Leer como escaneado', texto: 'Si el PDF es una imagen se lee como escaneado; tú confirmas cada dato.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un CDP real', filas: [{ principal: 'CDP 0000 · leído como escaneado · confianza 82 %', secundario: 'Compara el recorte de la imagen con el dato y marca «Revisé los datos»', marca: 'Ejemplo' }] } },
      // NOVEDAD:cdp-rp-sin-asignar — solo a quien tiene el permiso de cargar CDP y RP; señala la sección (existe siempre, aunque esté vacía)
      { ruta: '/contratos/cdp', novedad: 'cdp-rp-sin-asignar', perm: ['contratos.cdp-rp'], objetivo: 'sin-asignar', fijo: true, titulo: 'CDP sin asignar', texto: 'CDP cargados que ningún contrato cita todavía; se asignan solos.' },
      { ruta: '/contratos/rp', novedad: 'cdp-rp-ocr', perm: ['contratos.cdp-rp'], objetivo: ['ocr-modo', 'rp-vista-previa'], titulo: 'Leer como escaneado', texto: 'Si el PDF es una imagen se lee como escaneado; tú confirmas cada dato.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un RP real', filas: [{ principal: 'RP 0000 · leído como escaneado · confianza 82 %', secundario: 'La programación debe sumar el valor del RP', marca: 'Ejemplo' }] } },
      { ruta: '/contratos/rp', novedad: 'cdp-rp-sin-asignar', perm: ['contratos.cdp-rp'], objetivo: 'sin-asignar', fijo: true, titulo: 'RP sin asignar', texto: 'RP cargados que ningún contrato cita todavía; se asignan solos.' },
      // NOVEDAD:contratos-ficha-unica — solo a quien ve fichas; lleva a la ficha real
      { llevaA: 'contrato', objetivoActa: 'ficha-cdp', novedad: 'contratos-ficha-unica', perm: ['usuarios.admin', 'contratos.ver', 'contratos.cargar', 'contratos.actas'], objetivo: 'ficha-cdp', titulo: 'CDP y rubro', texto: 'El CDP con su valor, el RP y el rubro salen del acta.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'CDP 0000 · valor $ 8.000.000 · según el acta', secundario: 'El contrato dice otra forma de pago: vale la del acta', marca: 'Revisar' }] } },
      // NOVEDAD:contratos-elegir-dato — solo a quien puede elegir; lleva a la ficha real
      { llevaA: 'contrato', objetivoActa: 'ficha-elegir', novedad: 'contratos-elegir-dato', perm: ['usuarios.admin', 'contratos.actas', 'contratos.cargar'], objetivo: 'ficha-elegir', titulo: 'Elegir el dato', texto: 'Si no coinciden, toca el botón del que vale.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una ficha real', filas: [{ principal: 'Forma de pago: contrato «Mensual», acta «Pago único»', secundario: 'Vale el del acta (automático)', marca: 'Elegir' }] } },
    ],
  },
  // NOVEDAD:eliminar-logico — el módulo «Eliminados» solo existe con su novedad y para el administrador general (la ruta ya lo exige)
  {
    modulo: 'eliminados',
    ruta: '/eliminados',
    titulo: 'Eliminados',
    pasos: [
      { ruta: '/usuarios', objetivoExacto: ['usuarios-eliminar'], objetivo: 'usuarios-lista', novedad: 'eliminar-logico', perm: 'usuarios.admin', titulo: 'Eliminar a una persona', texto: 'Escribe su cédula para confirmar; se puede restaurar.', ejemplo: { etiqueta: 'Ejemplo ilustrativo', filas: [{ principal: 'Eliminar a Persona de Ejemplo', secundario: 'Caen con ella: 1 contrato, 1 acta, 3 evidencias', marca: 'Eliminar' }] } },
      // el botón vive en la ficha de cada contrato: el paso lleva a un contrato real o muestra su ejemplo rotulado
      { ruta: '/contratos', llevaA: 'contrato', objetivoActa: 'contrato-eliminar', novedad: 'eliminar-logico', perm: 'usuarios.admin', objetivo: 'contrato-eliminar', titulo: 'Eliminar un contrato', texto: 'Cae con su acta, sus pagos y su supervisor; se puede restaurar.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es un contrato real', filas: [{ principal: 'Eliminar contrato 000123', secundario: 'Caen con él: su acta, 6 pagos y su supervisor', marca: 'Eliminar' }] } },
      { fijo: true, novedad: 'eliminar-logico', perm: 'usuarios.admin', objetivo: 'eliminados-lista', titulo: 'Restaurar', texto: 'Toca «Restaurar»: vuelve con todo lo que cayó junto.', ejemplo: { etiqueta: 'Ejemplo ilustrativo, no es una persona real', filas: [{ principal: 'Persona de Ejemplo · eliminada el 12/11/2026', secundario: 'Cayeron con ella: 1 contrato, 6 pagos', marca: 'Restaurar' }] } },
    ],
  },
  {
    modulo: 'ajustes',
    ruta: '/ajustes',
    titulo: 'Ajustes',
    pasos: [
      { fijo: true, objetivo: 'cuenta-clave', titulo: 'Mi cuenta', texto: 'Aquí cambias tu contraseña.' },
      { fijo: true, objetivo: 'mi-firma', novedad: 'firma-usuario', titulo: 'Tu firma', texto: 'Dibuja tu firma una vez; se usa en tus actas.' },
      { fijo: true, objetivo: 'foto-perfil', novedad: 'perfil-completo', titulo: 'Tu foto', texto: 'Sube tu foto de perfil.' },
      { conNovedad: 'guia-cubre-todo', fijo: true, novedad: 'ajustes-secciones', objetivo: 'ajustes-pestanas', titulo: 'Secciones de Ajustes', texto: 'Cada pestaña es una parte de Ajustes; en el celular, desliza.' },
      { conNovedad: 'guia-cubre-todo', fijo: true, objetivo: 'datos-entidad', novedad: 'legal-datos-entidad', perm: 'usuarios.admin', titulo: 'Datos de la entidad', texto: 'Aquí escribes los datos de la entidad que salen en la privacidad.' },
      { conNovedad: 'guia-cubre-todo', fijo: true, objetivo: 'papelera', novedad: 'papelera', perm: ['usuarios.admin', 'papelera.componente'], titulo: 'Papelera', texto: 'Aquí recuperas lo que se borró.' },
      { conNovedad: 'guia-cubre-todo', fijo: true, objetivo: 'mis-datos', novedad: 'borrar-mis-datos', titulo: 'Tus datos', texto: 'Aquí pides descargar o borrar tus datos personales.' },
      { conNovedad: 'guia-cubre-todo', fijo: true, objetivo: 'legal-enlaces', titulo: 'Legal', texto: 'Aquí lees la privacidad, las cookies y los términos.' },
    ],
  },
]

/** Novedad «guia-pasos-completos»: el ejemplo ilustrativo de un paso sin pantalla propia; sin la novedad no hay ninguno. */
export function ejemploDePaso(paso, activa) {
  return activa && paso?.ejemploPasos ? paso.ejemploPasos : null
}

/** Novedad «guia-pasos-completos»: de varios elementos con el mismo data-guia (p. ej. el del menú de escritorio, oculto en el celular), el primero que se ve; si ninguno se ve, el primero. */
export function primeroVisible(elementos, visible) {
  const todos = Array.from(elementos ?? [])
  return todos.find(visible) ?? todos[0] ?? null
}

const lista = (x) => (Array.isArray(x) ? x : x ? [x] : [])

/**
 * Los pasos de un módulo que esta persona sí ve: cada uno con su ruta.
 * ctx = { aprobada(id), permitido(perm), ruta(ruta) }: lo aprobado en el Centro, los permisos de la persona y las pantallas a las que entra.
 */
export function pasosDeModulo(m, ctx) {
  return m.pasos
    .map((p) => ({ ...p, ruta: p.ruta ?? m.ruta }))
    .filter((p) => (!p.novedad || ctx.aprobada(p.novedad)) && (!p.conNovedad || ctx.aprobada(p.conNovedad)) && (!p.sinNovedad || !ctx.aprobada(p.sinNovedad)) && (!p.perm || lista(p.perm).some((x) => ctx.permitido(x))) && ctx.ruta(p.ruta))
}

/** La guía completa (o la de un módulo) en el orden del menú: solo los módulos a los que la persona entra y sin pasos vacíos. */
export function guiaCompleta(ctx, solo) {
  return GUIA.filter((m) => (!solo || m.modulo === solo) && ctx.ruta(m.ruta)).flatMap((m) => pasosDeModulo(m, ctx))
}

/**
 * «Novedades»: solo para quien ya había entrado antes (anterior = su sesión previa; null = es nueva y no ve nada).
 * Son las novedades no internas, que esa persona puede usar, aprobadas DESPUÉS de su sesión anterior y que no descartó.
 */
export function novedadesParaAviso({ novedades, content, anterior, descartadas = [], permitida, rutaOk, aprobada }) {
  const desde = anterior ? Date.parse(anterior) : NaN
  if (!Number.isFinite(desde)) return []
  return novedades.filter((n) => {
    if (n.interna || !n.corto || descartadas.includes(n.id) || !aprobada(n.id)) return false
    const cuando = Date.parse(String(content?.devNovedades?.[n.id] ?? ''))
    if (!Number.isFinite(cuando) || cuando <= desde) return false
    return permitida(n) && (n.pasos ?? []).some((p) => rutaOk(p.ruta))
  })
}

/** Un paso corto por novedad: la ruta y el objetivo de su primer paso visible, y su frase corta como texto. */
export function pasosDeAviso(nuevas, rutaOk) {
  return nuevas.flatMap((n) => {
    const p = (n.pasos ?? []).find((x) => rutaOk(x.ruta))
    // NOVEDAD:contratos-ficha-unica: si el paso vive en una ficha o detalle (llevaA/objetivoActa), el aviso lo copia con su ejemplo para poder llevar a la ficha real
    return p ? [{ ruta: p.ruta, objetivo: p.objetivo, titulo: 'Novedad', texto: n.corto, ...(p.llevaA ? { llevaA: p.llevaA, objetivoActa: p.objetivoActa, ...(p.ejemplo ? { ejemplo: p.ejemplo } : {}) } : {}) }] : []
  })
}
