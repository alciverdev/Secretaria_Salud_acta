// Lo que comparten la app (pantalla) y el servidor sobre el Centro de control de proyectos. Solo funciones puras, sin dependencias.
//
// El desarrollador decide, por encima de lo que el usuario ve, qué existe en la app. Todo vive en el «contenido» de la app (dev*), que el usuario no puede editar:
//   devModules   { clave: false }   módulo apagado
//   devSettings  { id: false }      opción de Ajustes escondida
//   devNovedades { id: 'fecha' }    novedades aprobadas
//   devPermisos  { id: 'fecha' }    permiso de USO de una novedad funcional
//   devBase / devPendientes / devUsadas   ver más abajo
//   devService   { paused, message } app en pausa
//   devLimits    { clave: n }       topes del plan

/** Módulos de la app: coinciden con el menú (src/components/Layout.tsx). `fixed` = no se puede apagar. */
export const MODULES = [
  { key: 'inicio', label: 'Inicio', desc: 'Pantalla de entrada de la app.', basic: true },
  { key: 'actas', label: 'Actas', desc: 'Lista y consulta de actas.', basic: true },
  { key: 'nueva', label: 'Nueva acta', desc: 'Crear una acta nueva.', basic: true },
  { key: 'visitas', label: 'Visitas', desc: 'Mapa con las visitas registradas en terreno (necesita la novedad «Visitas en el mapa»).', basic: true },
  { key: 'evidencias', label: 'Evidencias', desc: 'Fotos de las visitas con su georreferencia, por municipio y establecimiento (necesita la novedad «Evidencias de las visitas»).', basic: true },
  { key: 'componentes', label: 'Componentes', desc: 'El administrador crea los componentes (nombre y sigla del número del acta) y asigna cada persona a uno (necesita la novedad «Componentes»).', basic: true },
  { key: 'historial', label: 'Historial', desc: 'Todos los movimientos de la app (quién, cuándo, qué y sobre quién), en una lista con filtros (necesita la novedad «Historial»).', basic: true },
  { key: 'permisos', label: 'Permisos', desc: 'Qué puede hacer cada persona, en su propia pantalla (necesita la novedad «Usuarios y Permisos por separado»).', basic: true },
  { key: 'usuarios', label: 'Usuarios', desc: 'Panel del administrador para crear usuarios y darles permisos (necesita la novedad «Usuarios y contraseñas»).', basic: true },
  { key: 'apk', label: 'Descargar app móvil', desc: 'Botón para bajar la app de Android desde la web (solo sale si hay una app publicada).', basic: false },
  { key: 'ajustes', label: 'Ajustes', desc: 'Opciones de la app.', basic: true, fixed: true },
]

/** Opciones que el usuario ve dentro de Ajustes. */
export const SETTINGS = [
  { id: 'entidad', label: 'Datos de la entidad', desc: 'Nombre, NIT y logo de la Secretaría.', basic: true },
  { id: 'firmas', label: 'Firmas', desc: 'Firmantes y firma de cada acta.', basic: true },
  { id: 'plantillas', label: 'Plantillas de acta', desc: 'Formatos de acta predefinidos.', basic: false },
  { id: 'notificaciones', label: 'Notificaciones', desc: 'Avisos de actas pendientes.', basic: false },
  { id: 'copias', label: 'Copia de seguridad', desc: 'Descargar todos los datos.', basic: false },
  { id: 'cuenta', label: 'Mi cuenta de acceso', desc: 'Contraseña y correos de acceso.', basic: true, fixed: true },
]

/**
 * Novedades: cambios nuevos que llegan a TODAS las entidades pero que cada una solo ve cuando el desarrollador la aprueba en el Centro de control.
 * Cómo se agrega una (siempre las dos cosas, juntas):
 *   1. Registrarla aquí con su guía (`pasos`). Sin guía no arranca el servidor (salvo `interna`).
 *   2. Condicionar la función a que esté aprobada: novedadAprobada(content, 'mi-novedad') en la pantalla y en el servidor.
 * Campos: id (minúsculas y guiones, estable) · modulo · titulo · desc · requiere? [ids] · funcional? (además de aprobar, hay "permiso de uso")
 *         · retro? (ya existía: todas la tienen salvo las «pendientes») · interna? (solo del proveedor, sin guía) · perm? · pasos [{ ruta, titulo, texto }]
 */
export const NOVEDADES = [
  {
    id: 'usuarios-acceso',
    modulo: 'Usuarios',
    titulo: 'Usuarios y contraseñas',
    corto: 'Usuarios y contraseñas',
    desc: 'La app pide usuario y contraseña. El administrador (ADMIN_USER y ADMIN_PASSWORD en las variables) entra a un panel donde crea usuarios, les da permisos y los desactiva. Cada quien puede cambiar su contraseña.',
    perm: 'usuarios.admin',
    pasos: [
      { ruta: '/usuarios', objetivo: 'usuarios-nuevo', titulo: 'Crea a tu equipo', texto: 'Aquí creas a cada persona con su nombre, su usuario y una contraseña inicial. Esa persona entra con esos datos y luego puede cambiar su contraseña.' },
      { ruta: '/usuarios', objetivo: 'usuarios-lista', titulo: 'Permisos de cada persona', texto: 'En la lista marcas qué puede hacer cada quien. Si alguien deja de trabajar contigo, desactívalo: ya no podrá entrar, pero sus registros se conservan.' },
      { ruta: '/ajustes', objetivo: 'cuenta-clave', titulo: 'Tu contraseña', texto: 'En Ajustes → «Mi cuenta» cambias tu propia contraseña cuando quieras.' },
    ],
  },
  {
    id: 'visitas-mapa',
    modulo: 'Visitas',
    titulo: 'Visitas en el mapa',
    corto: 'Visitas en el mapa',
    desc: 'En terreno, la persona ve su ubicación en tiempo real en el mapa, marca el punto donde está y elige el tipo de visita. Queda registrado su nombre, la fecha y la hora (las pone el servidor, no el celular). Cada persona ve sus propias visitas.',
    requiere: ['usuarios-acceso'],
    funcional: true,
    perm: 'visitas.registrar',
    pasos: [
      { ruta: '/visitas', objetivo: 'visitas-mapa', titulo: 'Tu ubicación en el mapa', texto: 'Al permitir la ubicación, el punto azul te sigue en tiempo real. Toca «Usar mi ubicación» o toca el mapa para marcar el punto exacto de la visita.' },
      { ruta: '/visitas', objetivo: 'visitas-tipo', titulo: 'Tipo de visita', texto: 'Elige qué hiciste (inspección, medida sanitaria, capacitación…) y el tipo de establecimiento. Puedes agregar una nota corta.' },
      { ruta: '/visitas', objetivo: 'visitas-lista', titulo: 'Queda registrado', texto: 'Al guardar, la visita queda con tu nombre, la fecha y la hora. Aquí ves tus visitas y en el mapa sus puntos.' },
    ],
  },
  {
    id: 'diseno-escudo',
    modulo: 'Apariencia',
    titulo: 'Nuevo diseño con el escudo',
    corto: 'Nuevo diseño con el escudo',
    desc: 'Toda la app con el escudo y sus colores (verde, amarillo, crema, rojo y naranja del sol). Menú reorganizado por tareas (Trabajo de campo, Documentos, Administración), inicio con accesos rápidos y resumen de visitas, entrada con el escudo, y el botón «Cerrar sesión» siempre a la vista.',
    pasos: [
      { ruta: '/inicio', objetivo: 'inicio-acciones', titulo: 'Todo a la mano', texto: 'Desde el inicio llegas en un toque a lo que más usas: registrar una visita, ver las actas o administrar tu equipo.' },
      { ruta: '/inicio', objetivo: 'menu-cuenta', titulo: 'Tu cuenta y cerrar sesión', texto: 'Aquí ves con qué usuario estás. Desde aquí entras a tu cuenta y cierras la sesión cuando termines, sobre todo en un equipo compartido.' },
    ],
  },
  {
    id: 'diseno-ajustes',
    modulo: 'Apariencia',
    titulo: 'Ajustes al diseño con el escudo',
    corto: 'Botón de guía y menú de cuenta',
    desc: 'Íconos de línea en el menú y en el inicio; la guía se abre con un botón «?» arriba (como en las tiendas) y sale de Ajustes; «Cerrar sesión» ya no se repite dentro de Mi cuenta; los textos dejan de decir «de Colombia» (la fecha y la hora siguen en formato colombiano); el escudo en la pestaña del navegador; en el celular, el botón para descargar la app en el inicio; la barra de arriba con su margen en los celulares más angostos; y en la entrada del celular, la tarjeta «Bienvenido» ya no queda tapada por la franja del escudo.',
    requiere: ['diseno-escudo'],
    pasos: [
      { ruta: '/inicio', objetivo: 'boton-guia', titulo: 'La guía, cuando la necesites', texto: 'Este botón «?» te vuelve a mostrar, paso a paso, todo lo que tienes disponible.' },
      { ruta: '/inicio', objetivo: 'menu-cuenta', titulo: 'Cerrar sesión en un solo lugar', texto: 'Cierras la sesión desde aquí, siempre a la vista. Dentro de Mi cuenta ya no se repite.' },
    ],
  },
  {
    id: 'entrada-celular-limpia',
    modulo: 'Apariencia',
    titulo: 'Entrada más limpia en el celular',
    corto: 'Entrada más limpia en el celular',
    desc: 'En la pantalla de entrada del celular ya no cruza la franja de colores por detrás de la tarjeta «Bienvenido»: el verde del escudo termina en curva y la tarjeta se monta encima, sin líneas.',
    requiere: ['diseno-escudo'],
    pasos: [{ ruta: '/inicio', titulo: 'Entrada más limpia', texto: 'En el celular, la pantalla para entrar ahora se ve más limpia: la tarjeta queda sobre el escudo sin líneas que la crucen.' }],
  },
  {
    id: 'admin-entrada-propia',
    modulo: 'Usuarios',
    titulo: 'Entrada propia del administrador',
    corto: 'Entrada propia del administrador',
    desc: 'La dirección de la app terminada en /admin es solo para el administrador: lo lleva directo al panel de Usuarios. Si una persona normal intenta entrar por ahí, el servidor la rechaza y le indica la dirección normal.',
    requiere: ['usuarios-acceso'],
    perm: 'usuarios.admin',
    pasos: [{ ruta: '/usuarios', objetivo: 'usuarios-nuevo', titulo: 'Tu entrada propia', texto: 'Entra por la dirección de la app terminada en /admin y llegas directo aquí. Solo el administrador puede entrar por ahí.' }],
  },
  {
    id: 'admin-desde-variables',
    modulo: 'Usuarios',
    titulo: 'Administrador desde las variables',
    desc: 'Si cambias ADMIN_USER o ADMIN_PASSWORD en Centro → Variables, al volver a desplegar el administrador queda con ese usuario y esa contraseña. Si él cambia la suya en Mi cuenta y las variables no cambian, se respeta la suya.',
    requiere: ['usuarios-acceso'],
    interna: true,
  },
  {
    id: 'apk-con-la-web',
    modulo: 'App móvil',
    titulo: 'App publicada junto con la web',
    desc: 'El APK se publica dentro de la web (carpeta app/), así no se pierde en los despliegues automáticos y cualquier servidor lo entrega como un archivo normal, sin límite de tamaño.',
    interna: true,
  },
  {
    id: 'permisos-modulo',
    modulo: 'Permisos',
    titulo: 'Usuarios y Permisos por separado',
    corto: 'Permisos separados de Usuarios',
    desc: 'Usuarios queda solo para las personas (crear, desactivar, contraseña nueva) y Permisos pasa a ser un módulo propio con una tabla de quién puede hacer qué. Cada uno se puede encender o apagar desde el Centro.',
    requiere: ['usuarios-acceso'],
    perm: 'usuarios.admin',
    pasos: [
      { ruta: '/usuarios', objetivo: 'usuarios-nuevo', titulo: 'Usuarios: solo las personas', texto: 'Aquí creas a cada persona, la desactivas o le pones una contraseña nueva. Lo que puede hacer se decide en Permisos.' },
      { ruta: '/permisos', objetivo: 'permisos-tabla', titulo: 'Permisos de cada persona', texto: 'En esta tabla marcas qué puede hacer cada quien. El cambio se guarda al instante.' },
    ],
  },
  {
    id: 'identidad-verificacion',
    modulo: 'Usuarios',
    titulo: 'Validación de identidad',
    corto: 'Validación de identidad',
    desc: 'Al entrar por primera vez, cada persona (no el administrador) escribe su cédula dos veces —y desde ahí su usuario es la cédula—, una contraseña segura dos veces (mayúscula, minúscula, número, carácter especial, mínimo 8) y su correo dos veces; confirma el correo con un enlace; carga su cédula en PDF (se revisa que el número coincida y se toma la cara) y su foto con fondo blanco (tomada: el fondo se pone blanco solo; cargada: debe tenerlo). La foto se compara con la cara de la cédula con tolerancia y luego sale en su perfil; lo dudoso pasa a revisión del administrador. El análisis corre en el propio dispositivo con modelos abiertos, sin servicios externos. Los archivos se guardan cifrados. Necesita el correo configurado (modo desarrollador).',
    requiere: ['usuarios-acceso'],
    perm: 'usuarios.admin',
    pasos: [
      { ruta: '/usuarios', objetivo: 'usuarios-lista', titulo: 'La identidad de cada persona', texto: 'Junto a cada persona ves en qué va su validación. Las que dicen «En revisión» esperan que tú mires su cédula y su foto.' },
      { ruta: '/usuarios', objetivo: 'usuarios-lista', titulo: 'Aprobar o rechazar', texto: 'Con «Revisar» ves la cara de la cédula y la foto lado a lado. Apruebas, o rechazas con el motivo para que la persona sepa qué corregir.' },
    ],
  },
  {
    id: 'identidad-mejoras',
    modulo: 'Usuarios',
    titulo: 'Mejoras a la validación de identidad',
    corto: 'Mejoras a la validación de identidad',
    desc: 'La foto tomada queda completa al ponerle el fondo blanco (ya no se recortan el pelo, las orejas ni los hombros: se usa un modelo que distingue pelo, cara, cuerpo y ropa, y el borde queda suave). En el celular, la lista de notificaciones se abre completa dentro de la pantalla. Y la página de «Correo confirmado» lleva el escudo, los colores de la app y un botón para volver.',
    requiere: ['identidad-verificacion'],
    pasos: [{ ruta: '/inicio', objetivo: 'campana', titulo: 'Notificaciones completas', texto: 'En el celular, la lista de notificaciones ahora se abre de lado a lado, sin cortarse.' }],
  },
  {
    id: 'componentes',
    modulo: 'Componentes',
    titulo: 'Componentes',
    corto: 'Componentes',
    desc: 'El administrador crea los componentes (por ejemplo «Salud Ambiental» con la sigla «SA») y asigna a qué componente pertenece cada persona. La sigla es la que sale en el número de las actas: SSD-SA-2026-01. Cada componente lleva su propio consecutivo por año.',
    requiere: ['usuarios-acceso'],
    perm: 'usuarios.admin',
    pasos: [
      { ruta: '/componentes', objetivo: 'componentes-nuevo', titulo: 'Crea los componentes', texto: 'Escribe el nombre (Salud Ambiental) y la sigla que quieres que salga en el número del acta (SA).' },
      { ruta: '/componentes', objetivo: 'componentes-personas', titulo: 'Asigna a cada persona', texto: 'Elige a qué componente pertenece cada funcionario. Sus actas toman el siguiente número de ese componente: si María hizo la SSD-SA-2026-01, a Antonio le sale la SSD-SA-2026-02.' },
    ],
  },
  {
    id: 'firma-usuario',
    modulo: 'Usuarios',
    titulo: 'Mi firma',
    corto: 'Tu firma en Mi cuenta',
    desc: 'Cada funcionario guarda en Ajustes su firma —dibujada en pantalla o cargada como imagen— y los datos con que firma (documento, cargo, institución). La firma se pone sola en las actas que finaliza.',
    requiere: ['usuarios-acceso'],
    pasos: [{ ruta: '/ajustes', objetivo: 'mi-firma', titulo: 'Tu firma', texto: 'Dibuja tu firma con el dedo o carga una foto de ella, y escribe tu documento y tu cargo. Se pone sola en las actas que finalices.' }],
  },
  {
    id: 'actas-digitales',
    modulo: 'Actas',
    titulo: 'Actas digitales',
    corto: 'Actas digitales',
    desc: 'Llenar en la app los formatos de la Secretaría —por ahora el Acta de Diligencia IVC y el Acta de Inspección para Preparación de Alimentos— con calificación automática (% de cumplimiento y concepto sanitario), firmas, número automático SSD-SIGLA-AÑO-# del componente al finalizar, PDF igual al formato oficial y envío al correo del establecimiento desde el correo institucional.',
    requiere: ['componentes', 'firma-usuario'],
    pasos: [
      { ruta: '/actas', objetivo: 'actas-nueva', titulo: 'Una acta nueva', texto: 'Elige el formato y llénalo en la visita. Se guarda solo mientras escribes: puedes cerrar y seguir después.' },
      { ruta: '/actas', objetivo: 'actas-lista', titulo: 'Tus actas', texto: 'Aquí ves tus borradores y tus actas finalizadas con su número. Al finalizar una, se descarga el PDF igual al formato oficial y se envía al correo del establecimiento.' },
    ],
  },
  {
    id: 'actas-formatos-completos',
    modulo: 'Actas',
    titulo: 'Todos los formatos de actas',
    corto: 'Todos los formatos de actas',
    desc: 'Los 20 formatos que faltaban, cada uno igual a su original de documents/: 11 actas de inspección sanitaria con enfoque de riesgo más (expendio, grandes superficies, plazas de mercado, ensamble, almacenamiento, expendios de carne, bebidas alcohólicas, vía pública, almacenamiento temporal y vehículos de carne y de alimentos, cada una con su identificación, conceptos y rangos), la aplicación y el levantamiento de medida sanitaria, el anexo de congelamiento, el acta de capacitación y las fichas de inscripción (establecimientos, vehículos de alimentos y de carne, leche cruda y expendio de carne). Además corrige las dos primeras para que queden igual al original: logos del INVIMA y de la Gobernación en su lado, el tipo de establecimiento antes de la entidad territorial, «No aplica» solo en los aspectos que lo traen y letras y medidas tomadas del original. Buscador de formatos, tablas, casillas y las firmas propias de cada formato.',
    requiere: ['actas-digitales'],
    pasos: [
      { ruta: '/actas', objetivo: 'actas-nueva', titulo: 'Todos los formatos', texto: 'Ahora están los 22 formatos de la Secretaría, por grupos y con buscador: actas de inspección, diligencias y medidas sanitarias, capacitación y fichas de inscripción. Cada uno sale en PDF igual a su original.' },
    ],
  },
  {
    id: 'notificaciones',
    modulo: 'Notificaciones',
    titulo: 'Campana de notificaciones',
    corto: 'Campana de avisos',
    desc: 'Una campana arriba a la derecha con los avisos de cada persona: al administrador, cuando hay una identidad por revisar; a la persona, cuando su identidad queda verificada o rechazada. El número rojo dice cuántos no ha leído.',
    pasos: [{ ruta: '/inicio', objetivo: 'campana', titulo: 'Tus avisos', texto: 'Aquí te llegan los avisos. El número rojo dice cuántos no has leído; al tocar uno, te lleva a donde tienes que ir.' }],
  },
  {
    id: 'modo-desarrollador',
    modulo: 'Proveedor',
    titulo: 'Modo desarrollador',
    desc: 'Tocando 4 veces el título de Ajustes se abre el modo desarrollador (pide la clave del desarrollador, DEV_KEY). Ahí se configura la cuenta de correo de la app y se envía un correo de prueba.',
    interna: true,
  },
  {
    id: 'visitas-ver-equipo',
    modulo: 'Visitas',
    titulo: 'Ver las visitas del equipo',
    corto: 'Ver las visitas del equipo',
    desc: 'El administrador da a ciertas personas el permiso «Ver visitas de todos»: ven en el mapa y en la lista las visitas de todo el equipo, con quién, qué tipo, fecha y hora. Se actualiza solo cada pocos segundos.',
    requiere: ['visitas-mapa'],
    perm: 'visitas.ver',
    pasos: [
      { ruta: '/usuarios', objetivo: 'usuarios-lista', titulo: 'Quién puede ver', texto: 'Marca «Ver visitas de todos» solo a quien deba supervisar. Los demás siguen viendo únicamente sus propias visitas.' },
      { ruta: '/visitas', objetivo: 'visitas-filtro', titulo: 'Todo el equipo en el mapa', texto: 'Con ese permiso ves los puntos de todos y puedes filtrar por persona y tipo de visita. La lista se actualiza sola.' },
    ],
  },
  {
    id: 'actas-ajustes',
    modulo: 'Actas',
    titulo: 'Ajustes a las actas: municipios, hallazgos y rayas',
    corto: 'Municipios y hallazgos en actas',
    desc: 'La ciudad y los municipios se eligen de la lista de los 25 municipios del Cesar (y en las fichas se llena solo el código DIVIPOLA). En las actas de inspección los hallazgos son opcionales cuando el aspecto es Aceptable y obligatorios cuando es Inaceptable o Aceptable con requerimiento. En el PDF final, los hallazgos vacíos y el «Cuál» vacío de la medida sanitaria quedan anulados con una raya. El «Cuál» de la medida sanitaria es un espacio opcional que siempre se ve. Los firmantes del establecimiento se llaman «Quien atiende la visita 1» y «2», y el aviso de la firma dice «se colocará tu firma guardada».',
    requiere: ['actas-formatos-completos'],
    pasos: [
      { ruta: '/actas', objetivo: 'actas-lista', titulo: 'Municipios y hallazgos', texto: 'En cada acta, la ciudad y los municipios se eligen de la lista del Cesar. Cuando un aspecto queda Inaceptable o Aceptable con requerimiento, el hallazgo es obligatorio; si es Aceptable, es opcional y en el PDF final se anula con una raya.' },
    ],
  },
  {
    id: 'visitas-mejoras',
    modulo: 'Visitas',
    titulo: 'Mapa de visitas: alfileres, municipio y ubicar cada visita',
    corto: 'Mapa de visitas con alfileres',
    desc: 'Las visitas se ven en el mapa como alfileres (del color de cada persona). Al registrar una visita se elige el municipio de la lista del Cesar. Al tocar una visita de la lista, el mapa va a ese punto y abre sus datos.',
    requiere: ['visitas-mapa'],
    pasos: [
      { ruta: '/visitas', objetivo: 'visitas-tipo', titulo: 'El municipio de la visita', texto: 'Al registrar una visita, elige también el municipio del Cesar donde la hiciste.' },
      { ruta: '/visitas', objetivo: 'visitas-lista', titulo: 'Ubica cada visita', texto: 'Toca una visita de la lista y el mapa va a su alfiler y te muestra sus datos.' },
    ],
  },
  {
    id: 'listas-paginadas',
    modulo: 'Apariencia',
    titulo: 'Listas paginadas en una sola columna',
    corto: 'Listas por páginas',
    desc: 'Toda lista de más de 10 elementos (actas, formatos, visitas, usuarios, permisos, componentes y notificaciones) se muestra de 10 en 10, en una sola columna, con «Anterior» y «Siguiente». Se ve mejor en el celular y la pantalla carga más rápido.',
    pasos: [{ ruta: '/actas', objetivo: 'actas-lista', titulo: 'De 10 en 10', texto: 'Las listas largas se ven de 10 en 10 y en una sola columna. Al final de cada lista están «Anterior» y «Siguiente».' }],
  },
  {
    id: 'evidencias',
    modulo: 'Evidencias',
    titulo: 'Evidencias de las visitas',
    corto: 'Evidencias de las visitas',
    desc: 'Al crear un acta se marca la visita en el mapa (municipio y ubicación) o se elige una visita del día. Al finalizar el acta queda pendiente cargar las evidencias (aviso en la campana): las fotos llevan sola una marca de agua con la georreferencia (coordenadas, municipio, fecha y hora, número del acta y establecimiento). En Componentes, el administrador crea subcomponentes dentro de cada componente (por ejemplo «Alimentos» dentro de Salud Ambiental) y asigna a cada persona; solo ordenan las evidencias, no cambian el número del acta. Nuevo módulo «Evidencias»: componente › subcomponente › persona › municipio › tipo de acta › actas con sus fotos, con buscador por número de acta, nombre del establecimiento o NIT/CC. Cada quien ve las de sus actas; con el permiso «Ver evidencias de todos», las de todo el equipo. En Visitas, el botón «Info» de cada visita muestra sus actas y evidencias.',
    requiere: ['actas-formatos-completos', 'visitas-mapa'],
    pasos: [
      { ruta: '/actas', objetivo: 'actas-nueva', titulo: 'La visita del acta', texto: 'Al crear un acta, marca la visita: tu ubicación y el municipio. Si ya marcaste la visita hoy, elígela de la lista.' },
      { ruta: '/componentes', objetivo: 'subcomponentes', titulo: 'Subcomponentes', texto: 'Dentro de cada componente crea sus subcomponentes (por ejemplo «Alimentos») y elige el de cada persona. Solo sirven para ordenar las evidencias.' },
      { ruta: '/evidencias', objetivo: 'evidencias-filtro', titulo: 'Evidencias', texto: 'Entra por componente, subcomponente, persona, municipio y tipo de acta hasta las actas y sus fotos. O busca directo por número de acta, nombre del establecimiento o NIT/CC. Las actas sin fotos dicen «Faltan evidencias».' },
    ],
  },
  {
    id: 'actas-borrar-borradores',
    modulo: 'Actas',
    titulo: 'Eliminar borradores',
    corto: 'Eliminar borradores',
    desc: 'Quien tenga el permiso «Eliminar borradores» (lo da el administrador en Permisos) puede borrar sus propios borradores de actas, desde la lista o desde el acta. Pide confirmar dos veces y avisa que no se puede deshacer. Las actas finalizadas nunca se borran.',
    requiere: ['actas-digitales', 'permisos-modulo'],
    perm: 'actas.borrar',
    pasos: [
      { ruta: '/actas', objetivo: 'actas-lista', titulo: 'Eliminar un borrador', texto: 'Cada borrador tiene «Eliminar». Pide confirmar dos veces porque se borra para siempre. Las actas finalizadas no se pueden borrar. El permiso lo da el administrador en Permisos.' },
    ],
  },
  {
    id: 'permisos-por-modulo',
    modulo: 'Permisos',
    titulo: 'Permiso para usar cada módulo',
    corto: 'Permiso para usar cada módulo',
    desc: 'Cada persona usa solo los módulos que el administrador le marca en Permisos: «Actas» (crear, llenar y finalizar sus actas y cargar sus evidencias) y «Evidencias» (entrar al módulo). Visitas ya pedía su permiso; Usuarios, Componentes y Permisos siguen siendo del administrador; Inicio y Ajustes son de todos. Al aprobarla, quien no tenga el permiso deja de ver ese módulo hasta que se lo den.',
    requiere: ['permisos-modulo'],
    perm: 'usuarios.admin',
    pasos: [
      { ruta: '/permisos', objetivo: 'permisos-tabla', titulo: 'Permiso para cada módulo', texto: 'Marca a cada persona los módulos que puede usar (Actas, Evidencias, Visitas). Quien no tenga el permiso no ve ese módulo. El cambio se guarda al instante.' },
    ],
  },
  // ---------- cumplimiento legal (Ley 1581 de 2012 y accesibilidad) ----------
  {
    id: 'legal-privacidad',
    modulo: 'Legal',
    titulo: 'Política de tratamiento de datos personales',
    corto: 'Política de privacidad',
    desc: 'Página pública /privacidad (se ve sin entrar) con la política de tratamiento de datos de la app según la Ley 1581 de 2012: quién es el responsable, qué datos se tratan (de los funcionarios y de los establecimientos y personas visitadas), para qué, los derechos y cómo ejercerlos (consultas en 10 días hábiles, reclamos en 15), los proveedores que ayudan a prestar el servicio, la seguridad, cuánto se conservan y los menores de edad. El enlace sale en la entrada, en Ajustes, en la autorización de la validación de identidad (que además declara la mayoría de edad), en el acta antes de las firmas de quien atiende la visita (aviso de privacidad) y al pie del correo con el acta.',
    pasos: [{ ruta: '/ajustes', objetivo: 'legal-enlaces', titulo: 'Tus datos personales', texto: 'Aquí está la política de tratamiento de datos: qué datos guarda la app, para qué y cómo pedir conocerlos, corregirlos o borrarlos. También sale en la pantalla de entrada.' }],
  },
  {
    id: 'legal-terminos',
    modulo: 'Legal',
    titulo: 'Términos y condiciones de uso',
    corto: 'Términos y condiciones',
    desc: 'Página pública /terminos: quién puede usar la app (servidores públicos y contratistas autorizados, mayores de edad), la cuenta es personal, uso permitido, firmas y actas finalizadas, que la app no vende ni cobra (por eso no hay pagos, reembolsos ni cargos), disponibilidad del servicio, los formatos oficiales y la ley aplicable. El enlace sale en la entrada y en Ajustes.',
    pasos: [{ ruta: '/ajustes', objetivo: 'legal-enlaces', titulo: 'Términos de uso', texto: 'Aquí están las reglas de uso de la app: la cuenta es personal, las actas finalizadas no se cambian y la app no cobra nada.' }],
  },
  {
    id: 'legal-cookies',
    modulo: 'Legal',
    titulo: 'Cookies y aviso de almacenamiento',
    corto: 'Aviso de cookies',
    desc: 'Página pública /cookies: la app no usa cookies de publicidad ni de analítica; solo guarda en el dispositivo lo necesario para funcionar (la sesión, la configuración de la app y las guías vistas) y el mapa se carga de OpenStreetMap. Un aviso sale una sola vez para contarlo, con enlace a la página. No pide aceptar o rechazar porque no hay nada opcional; si algún día se agrega analítica, deberá pedir permiso con «Aceptar» y «Rechazar» del mismo tamaño.',
    pasos: [{ ruta: '/ajustes', objetivo: 'legal-enlaces', titulo: 'Qué guarda la app en tu equipo', texto: 'La app no usa cookies de publicidad ni de analítica: solo guarda tu sesión y la configuración. El detalle está en «Cookies».' }],
  },
  {
    id: 'legal-datos-entidad',
    modulo: 'Ajustes',
    titulo: 'Datos de la entidad',
    corto: 'Datos de la entidad',
    desc: 'En Ajustes → Datos de la entidad, el administrador escribe el NIT, la dirección, el teléfono, el correo para consultas y reclamos sobre datos personales, el horario y la página web de la Secretaría. Salen en las páginas legales (responsable del tratamiento y canales de atención). Mientras no se llenen, solo sale el nombre de la Secretaría.',
    requiere: ['usuarios-acceso'],
    perm: 'usuarios.admin',
    pasos: [{ ruta: '/ajustes', objetivo: 'datos-entidad', titulo: 'Los datos de la Secretaría', texto: 'Escribe el NIT, la dirección, el teléfono y el correo donde se atienden las consultas sobre datos personales. Salen en la política de datos y en los términos.' }],
  },
  {
    id: 'correo-acepta-baja',
    modulo: 'Actas',
    titulo: 'Correo del acta: aceptación y baja con un clic',
    corto: 'Correo del acta con baja en un clic',
    desc: 'Antes de enviar el acta al correo del establecimiento se marca que quien atiende la visita aceptó recibirla por ese medio (queda en el registro del envío). Cada correo lleva al pie un enlace para no recibir más correos (un clic, sin entrar a la app; también sirve el botón «Cancelar suscripción» de Gmail y Outlook). A un correo dado de baja ya no se envía nada: la app avisa que se entregue el acta impresa.',
    requiere: ['actas-digitales'],
    pasos: [{ ruta: '/actas', objetivo: 'actas-lista', titulo: 'Enviar el acta por correo', texto: 'Al enviar un acta finalizada, marca que quien atiende la visita aceptó recibirla en ese correo. Si esa persona se da de baja, la app te avisa para entregarla impresa.' }],
  },
  {
    id: 'borrar-mis-datos',
    modulo: 'Usuarios',
    titulo: 'Eliminación de datos personales',
    corto: 'Pedir borrar mis datos',
    desc: 'Cada persona puede pedir en Ajustes → Mis datos personales que borren sus datos; al administrador le llega el aviso y los borra en Usuarios, confirmando dos veces: se borran la cédula, la foto, la firma, el correo, los datos con que firmaba y sus avisos, y la cuenta queda desactivada. El nombre y las actas y visitas que hizo se conservan, porque son documentos públicos que la Secretaría debe guardar.',
    requiere: ['usuarios-acceso'],
    pasos: [{ ruta: '/ajustes', objetivo: 'mis-datos', titulo: 'Pedir que borren tus datos', texto: 'Desde aquí pides que borren tus datos personales. El administrador recibe el aviso y los borra; las actas que firmaste se conservan porque son documentos públicos.' }],
  },
  {
    id: 'app-accesible',
    modulo: 'Apariencia',
    titulo: 'App accesible: teclado, foco y contraste',
    corto: 'App más accesible',
    desc: 'Toda la app se puede usar con el teclado: botón «Saltar al contenido», un borde de foco bien visible en todo lo que se puede tocar y las ventanas se cierran con Esc. Se corrigen los textos con poco contraste (títulos del menú lateral y el botón de entrada) para cumplir WCAG 2.1 AA, y si el equipo pide menos movimiento, la app no hace animaciones. El mapa, las fotos y las firmas llevan su texto alternativo.',
    pasos: [{ ruta: '/inicio', objetivo: 'inicio-acciones', titulo: 'También con el teclado', texto: 'Con la tecla Tab recorres la app; lo que tiene el foco se marca con un borde amarillo y verde. La primera parada es «Saltar al contenido». Las ventanas se cierran con Esc.' }],
  },
  {
    id: 'legal-licencias',
    modulo: 'Legal',
    titulo: 'Créditos y licencias',
    corto: 'Créditos y licencias',
    desc: 'Página pública /licencias con el origen y la licencia de lo que usa la app: el mapa (© colaboradores de OpenStreetMap, licencia ODbL) y su biblioteca (Leaflet), los íconos (Lucide), la letra (Plus Jakarta Sans), los modelos que leen la cédula y la cara (face-api, MediaPipe y Tesseract), y los escudos y logos institucionales de los formatos (de uso institucional). En el mapa, el crédito de OpenStreetMap queda completo y con su enlace.',
    pasos: [{ ruta: '/ajustes', objetivo: 'legal-enlaces', titulo: 'Créditos y licencias', texto: 'Aquí ves de dónde sale el mapa, los íconos, la letra y los logos que usa la app, con su licencia.' }],
  },
  {
    id: 'visita-obligatoria',
    modulo: 'Evidencias',
    titulo: 'La visita del acta es obligatoria',
    corto: 'La visita del acta es obligatoria',
    desc: 'Al crear un acta ya no sale «Ahora no (la marco después)»: hay que marcar la visita (la ubicación y el municipio, o una visita de hoy) para poder crearla, y el servidor también lo exige. Las actas que ya existen sin visita la pueden marcar desde el acta.',
    requiere: ['evidencias'],
    pasos: [{ ruta: '/actas', objetivo: 'actas-nueva', titulo: 'Siempre con su visita', texto: 'Para crear un acta marca su visita: tu ubicación y el municipio, o una visita que ya marcaste hoy.' }],
  },
  {
    id: 'actas-ver-todas',
    modulo: 'Actas',
    titulo: 'Ver las actas de todo el equipo',
    corto: 'Ver las actas de todo el equipo',
    desc: 'Nuevo permiso «Ver actas de todos»: quien lo tenga ve en Actas las de todas las personas (las abre, baja el PDF y ve sus fotos) sin poder cambiarlas ni enviarlas; con solo el permiso «Actas», cada quien ve únicamente las suyas. Quien ve las de todos puede filtrar la lista por persona. El administrador lo tiene todo.',
    requiere: ['actas-digitales', 'permisos-modulo'],
    perm: 'actas.todas',
    pasos: [{ ruta: '/actas', objetivo: 'actas-lista', titulo: 'Las actas de todos', texto: 'Con el permiso «Ver actas de todos» aquí ves las actas de todo el equipo y las filtras por persona. Solo quien hizo cada acta la puede cambiar o enviar.' }],
  },
  {
    id: 'actas-pdf-continuo',
    modulo: 'Actas',
    titulo: 'PDF sin espacios vacíos',
    corto: 'PDF sin espacios vacíos',
    desc: 'En el PDF de todos los formatos, cada sección sigue en la misma hoja en vez de saltar a una nueva (antes, por ejemplo, la inspección de preparación dejaba media hoja en blanco antes de «IV. Requerimientos sanitarios»). Solo se pasa de hoja cuando lo que sigue no cabe, sin partir una firma ni el título de su contenido, y los renglones vacíos se reducen a los que hacen falta. El PDF queda con menos hojas.',
    requiere: ['actas-formatos-completos'],
    pasos: [{ ruta: '/actas', objetivo: 'actas-lista', titulo: 'PDF sin espacios en blanco', texto: 'Al descargar el PDF de un acta, las secciones siguen una tras otra sin dejar hojas a medio llenar.' }],
  },
  {
    id: 'app-actualizar',
    modulo: 'App móvil',
    titulo: 'Botón «Actualizar» en la app del celular',
    corto: 'Botón Actualizar en el celular',
    desc: 'La app del celular (APK) no se actualiza sola. Ahora, al abrirla, al volver a ella y cada media hora revisa si hay una versión más nueva publicada y muestra «Hay una versión nueva de la app» con el botón «Actualizar»: la baja con el navegador del celular y Android pregunta si la instala encima de la que hay (se conservan la sesión y los datos). Sirve desde la versión 1.5 en adelante: esa hay que instalarla una vez a mano.',
    pasos: [{ ruta: '/inicio', objetivo: 'inicio-acciones', titulo: 'La app del celular al día', texto: 'En el celular, cuando haya una versión nueva de la app te sale «Actualizar». Tócalo y, cuando Android lo pida, instálala encima: no pierdes nada.' }],
  },
  {
    id: 'permisos-nombres-claros',
    modulo: 'Permisos',
    titulo: 'Permisos con nombres claros: solo las suyas o de todos',
    corto: 'Permisos con nombres claros',
    desc: 'En Permisos cada módulo dice claro qué deja ver: «Visitas: solo las suyas» y «Visitas: de todos», «Actas: solo las suyas» y «Actas: de todos», «Evidencias: solo las suyas» y «Evidencias: de todos». Los permisos son los mismos; solo cambia cómo se llaman.',
    requiere: ['permisos-modulo'],
    perm: 'usuarios.admin',
    pasos: [{ ruta: '/permisos', objetivo: 'permisos-tabla', titulo: 'Solo las suyas o de todos', texto: 'Para cada módulo marca «solo las suyas» (lo que hace cada persona) o «de todos» (lo de todo el equipo).' }],
  },
  {
    id: 'permisos-por-niveles',
    modulo: 'Permisos',
    titulo: 'Permisos por módulo: sin acceso, solo las suyas o de todos',
    corto: 'Permisos por niveles',
    desc: 'La pantalla de Permisos cambia: en vez de una casilla por permiso, cada persona tiene una tarjeta y en cada módulo (Visitas, Actas, Evidencias) elige entre «Sin acceso», «Solo las suyas» y «De todos», con una frase de lo que puede hacer. En Actas está además «Puede eliminar sus borradores». Lo que cada persona tiene hoy se conserva.',
    requiere: ['permisos-modulo'],
    perm: 'usuarios.admin',
    pasos: [{ ruta: '/permisos', objetivo: 'permisos-tabla', titulo: 'Un nivel por módulo', texto: 'Para cada persona elige en Visitas, Actas y Evidencias: sin acceso, solo lo suyo o lo de todo el equipo. Se guarda al instante.' }],
  },
  {
    id: 'equipo-subcomponentes',
    modulo: 'Permisos',
    titulo: 'Equipo por subcomponente: principal, de apoyo y líder',
    corto: 'Equipo por subcomponente',
    desc: 'Cada persona tiene un subcomponente principal y puede apoyar otros. Cada subcomponente tiene su líder: ve todas las actas, evidencias y visitas de su subcomponente; los demás ven lo suyo (o lo de sus subcomponentes si tienen el permiso «de todos»). Las actas son del subcomponente: al crear una se elige el subcomponente (si apoya varios) y solo salen sus formatos, que el administrador elige en Componentes (Alimentos usa los 22 de hoy). Permisos se ve por subcomponente: a la izquierda los subcomponentes, arriba la persona en una lista, si es líder o no, y abajo sus permisos por módulo.',
    requiere: ['evidencias', 'permisos-modulo'],
    perm: 'usuarios.admin',
    pasos: [
      { ruta: '/componentes', objetivo: 'componentes-personas', titulo: 'Principal y de apoyo', texto: 'A cada persona le eliges su subcomponente principal y los que apoya.' },
      { ruta: '/permisos', objetivo: 'permisos-tabla', titulo: 'Permisos por subcomponente', texto: 'Elige el subcomponente, luego la persona: marca si es la líder y qué puede hacer en cada módulo.' },
    ],
  },
  {
    id: 'componentes-ajustes',
    modulo: 'Componentes',
    titulo: 'Componentes más cómodos',
    corto: 'Componentes más cómodos',
    desc: 'La sigla y el nombre de los subcomponentes se cambian ahí mismo (sin ventanas del navegador), los subcomponentes de cada componente se abren y se cierran con una viñeta, y hay un buscador de personas.',
    requiere: ['componentes'],
    perm: 'usuarios.admin',
    pasos: [{ ruta: '/componentes', objetivo: 'componentes-personas', titulo: 'Todo en su sitio', texto: 'Cambia la sigla o el nombre ahí mismo, abre o cierra los subcomponentes con la viñeta y busca a las personas por nombre o cédula.' }],
  },
  {
    id: 'visitas-solo-consulta',
    modulo: 'Visitas',
    titulo: 'Visitas solo para consultar',
    corto: 'Visitas solo para consultar',
    desc: 'Como la visita se marca al crear el acta, el módulo Visitas queda para consultar: el mapa y la lista de las visitas que cada quien puede ver según sus permisos (las suyas o las de su subcomponente). Ya no se registran visitas sueltas.',
    requiere: ['visitas-mapa', 'evidencias'],
    pasos: [{ ruta: '/visitas', objetivo: 'visitas-lista', titulo: 'Consulta de visitas', texto: 'Aquí consultas las visitas en el mapa y en la lista. Las visitas se marcan al crear cada acta.' }],
  },
  {
    id: 'buscadores-usuarios',
    modulo: 'Usuarios',
    titulo: 'Buscadores y nueva pantalla de Usuarios',
    corto: 'Buscadores en Usuarios',
    desc: 'Buscador en Actas (por número, establecimiento, formato o persona) y en Usuarios (por nombre o cédula). La pantalla de Usuarios se rediseña: crear persona en un panel aparte, cada persona en una tarjeta con su estado, su identidad y sus acciones, y filtros por activas, desactivadas o en revisión.',
    requiere: ['usuarios-acceso'],
    pasos: [{ ruta: '/actas', objetivo: 'actas-lista', titulo: 'Busca lo que necesitas', texto: 'Escribe un número de acta, un establecimiento o una persona y la lista se filtra al instante.' }],
  },
  {
    id: 'centro-estado-app',
    modulo: 'Proveedor',
    titulo: 'Estado de la app en el Centro y pausa en la web y el celular',
    desc: 'El Centro ve el estado propio de esta app (actas finalizadas en el mes, borradores, visitas del mes, personas activas, última acta y si el correo está listo) en vez de cifras de tienda, y cuenta las actas reales para el tope del plan. Al pausar el servicio desde el Centro, la web y la app del celular muestran «503 · Servicio no disponible» aunque ya estuvieran abiertas: lo revisan al volver a la pantalla, cada pocos minutos y en cuanto el servidor contesta que está en pausa; al reactivarlo, vuelven solas.',
    interna: true,
  },
  {
    id: 'actas-salud-ambiental',
    modulo: 'Actas',
    titulo: 'Actas nuevas de Salud Ambiental: general y vivienda transitoria',
    corto: 'Actas de Salud Ambiental',
    desc: 'Dos formatos nuevos, iguales a los originales de documents/Componente Salud Ambiental: el «Acta general de inspección, vigilancia y control sanitario» (para todos los subcomponentes) y el «Acta de IVC para establecimientos de vivienda transitoria» (hoteles, hostales, moteles…; del subcomponente Respel). Se califican con C / CP / NC / NA y crítico (CR), con los conceptos Favorable (95-100 %), Favorable con requerimientos (50-94 %) y Desfavorable; traen revisión documental, número de radicado de la PQR, número del acta de la última visita, tipos de medida sanitaria de seguridad, plazo para cumplir los hallazgos y su PDF en hoja oficio larga. En Componentes, el acta general queda en todos los subcomponentes y la de vivienda transitoria se puede dar a cualquiera.',
    requiere: ['actas-formatos-completos'],
    pasos: [{ ruta: '/actas', objetivo: 'actas-nueva', titulo: 'Formatos de Salud Ambiental', texto: 'Al crear un acta aparece el grupo «Salud ambiental» con el acta general y, si eres de Respel, la de vivienda transitoria.' }],
  },
  {
    id: 'app-abrir-archivos',
    modulo: 'App móvil',
    titulo: 'Ver y descargar archivos en la app del celular',
    corto: 'Abrir archivos en el celular',
    desc: 'En la app del celular, «Ver PDF» / «Descargar PDF» de las actas y «Ver cédula» en la revisión de identidad no hacían nada (el celular no abre los archivos como el navegador). Ahora el archivo se guarda en el celular y se abre con su lector de PDF; desde ahí se puede guardar o compartir. En la web sigue igual. Necesita la app del celular 2.0 o más nueva (el botón «Actualizar» la ofrece).',
    pasos: [{ ruta: '/actas', objetivo: 'actas-lista', titulo: 'Abre el PDF desde el celular', texto: 'Entra a un acta y toca «Ver PDF»: se abre en el lector de PDF de tu celular, donde puedes guardarlo o compartirlo.' }],
  },
  {
    id: 'admin-componente',
    modulo: 'Usuarios',
    titulo: 'Administradores de componente',
    corto: 'Administradores de componente',
    desc: 'El administrador general crea «administradores de componente» y les asigna uno o varios componentes. Cada uno valida su identidad igual que cualquier persona y luego, solo dentro de sus componentes: crea personas, les da permisos, revisa y aprueba o rechaza su identidad, les pone contraseña nueva o las desactiva, y ve todas sus actas, evidencias y visitas. No ve ni toca a personas de otros componentes ni a otros administradores. Los avisos de identidad por revisar de su gente también le llegan a él.',
    requiere: ['usuarios-acceso', 'componentes', 'buscadores-usuarios'],
    pasos: [
      { ruta: '/usuarios', objetivo: 'usuarios-crear', titulo: 'Administradores de componente', texto: 'Al crear una persona elige «Administrador de componente» y marca los componentes que va a manejar.' },
      { ruta: '/usuarios', objetivo: 'usuarios-lista', titulo: 'Solo su gente', texto: 'Cada administrador de componente ve aquí solo a las personas de sus componentes.' },
    ],
  },
  {
    id: 'componentes-cambiar-nombre',
    modulo: 'Componentes',
    titulo: 'Cambiar el nombre de un componente',
    corto: 'Cambiar nombre de un componente',
    desc: 'En Componentes, cada componente trae «Cambiar nombre» junto a «Cambiar sigla»: se escribe ahí mismo y se guarda, sin ventanas del navegador. Cambiar el nombre no toca la sigla ni los números de las actas ya emitidas.',
    requiere: ['componentes', 'componentes-ajustes'],
    perm: 'usuarios.admin',
    pasos: [{ ruta: '/componentes', objetivo: 'componente-nombre', titulo: 'Cambia el nombre', texto: 'Toca «Cambiar nombre», escribe el nuevo y guarda. La sigla y los números de las actas siguen igual.' }],
  },
  {
    id: 'borrado-logico',
    modulo: 'Proveedor',
    titulo: 'Todo lo que se borra queda guardado (borrado lógico)',
    desc: 'Lo que se borra en la app (borradores de actas, fotos de evidencias, la firma) ya no se elimina de la base de datos: se marca como borrado con la fecha y quién lo borró, deja de verse en la app y se puede recuperar si hace falta. La única excepción es «Eliminación de datos personales»: la Ley 1581 obliga a suprimir de verdad la cédula, la foto y la firma de quien lo pide. Va activo desde que se sube (no cambia nada de lo que se ve; solo protege los datos).',
    interna: true,
  },
  {
    id: 'papelera',
    modulo: 'Ajustes',
    titulo: 'Papelera: recuperar lo que se borró',
    corto: 'Papelera para recuperar',
    desc: 'En Ajustes, el administrador tiene la «Papelera»: los borradores de actas y las fotos de evidencias que alguien borró, con la fecha y quién lo borró, y el botón «Recuperar» para devolverlos a su lugar si fue un error. El administrador de componente ve y recupera solo lo de sus componentes. Lo borrado ya no se pierde: queda guardado (borrado lógico).',
    requiere: ['usuarios-acceso'],
    perm: ['usuarios.admin', 'usuarios.componente'],
    pasos: [{ ruta: '/ajustes', objetivo: 'papelera', titulo: 'Papelera', texto: 'Aquí está lo que se borró. Si fue un error, toca «Recuperar» y vuelve a su lugar.' }],
  },
  {
    id: 'actas-sin-nota-raya',
    modulo: 'Actas',
    titulo: 'Sin la nota de la raya en el acta',
    corto: 'Acta sin nota de la raya',
    desc: 'En el acta ya no sale la frase «Si se llena, sale en el PDF; si queda vacío, en el PDF final se anula con una raya.» debajo de «Cuál» de la medida sanitaria, ni «Opcional. Si queda vacío, en el PDF final se anula con una raya.» dentro de los hallazgos. El PDF sigue igual: lo que queda vacío se anula con una raya.',
    requiere: ['actas-ajustes'],
    pasos: [{ ruta: '/actas', objetivo: 'actas-lista', titulo: 'Acta más limpia', texto: 'Al llenar un acta ya no salen las notas sobre la raya del PDF.' }],
  },
  {
    id: 'historial',
    modulo: 'Historial',
    titulo: 'Historial de todos los movimientos',
    corto: 'Historial de movimientos',
    desc: 'Un módulo nuevo, «Historial», con todo lo que se hace en la app: entradas (y los intentos fallidos), personas creadas, contraseñas, activar y desactivar, permisos, revisión de identidad (y quién vio la cédula), componentes y subcomponentes, actas creadas, llenadas, finalizadas, enviadas, borradas y su PDF descargado, fotos de evidencias, visitas, la papelera, la firma, los datos de la entidad y los pedidos de borrar datos. Cada movimiento dice quién, cuándo, qué, sobre quién o qué acta, y desde qué dirección IP. Se ve en una sola columna, por páginas de 50, con filtros por persona, módulo, fechas y texto. El administrador general ve los de todos; el administrador de componente, solo los de sus componentes. Se empieza a registrar desde que se sube; nunca se guardan contraseñas, fotos, firmas, cédulas ni el contenido de las actas.',
    requiere: ['usuarios-acceso'],
    perm: ['usuarios.admin', 'usuarios.componente'],
    pasos: [
      { ruta: '/historial', objetivo: 'historial-filtros', titulo: 'Busca un movimiento', texto: 'Filtra por persona, módulo, fechas o escribe lo que buscas.' },
      { ruta: '/historial', objetivo: 'historial-lista', titulo: 'Todo lo que pasó', texto: 'Cada movimiento con quién, cuándo, qué y sobre quién. Los más recientes arriba.' },
    ],
  },
  {
    id: 'formatos-por-componente',
    modulo: 'Componentes',
    titulo: 'Formatos por componente: cada componente con los suyos',
    corto: 'Formatos por componente',
    desc: 'Los componentes ya no comparten formatos de actas. Dentro de un componente, sus subcomponentes siguen como hoy; pero un componente nuevo no trae ningún formato hasta que el administrador toca «Migrar formatos» en ese componente y marca los que tendrá. Desde ahí, todos sus subcomponentes (también los nuevos) eligen entre esos formatos. Salud Ambiental conserva los que ya tenía. Además, los administradores de componente ya no salen en la lista de personas de Componentes (se manejan en Usuarios).',
    requiere: ['equipo-subcomponentes'],
    perm: 'usuarios.admin',
    pasos: [{ ruta: '/componentes', objetivo: 'componente-formatos', titulo: 'Migrar formatos', texto: 'Toca «Migrar formatos», marca los que tendrá este componente y guarda. Sus subcomponentes eligen entre ellos.' }],
  },
  {
    id: 'evidencias-foto-completa',
    modulo: 'Evidencias',
    titulo: 'Fotos completas con su marca de agua',
    corto: 'Fotos completas con marca de agua',
    desc: 'Las fotos de evidencias se ven siempre completas, con la franja de la marca de agua (número del acta, establecimiento, coordenadas, municipio, fecha y quién la tomó) a la vista: el visor ajusta la foto al tamaño de la pantalla y las miniaturas ya no la recortan. La marca va quemada en la foto desde que se carga.',
    requiere: ['evidencias'],
    pasos: [{ ruta: '/evidencias', objetivo: 'evidencias-filtro', titulo: 'Fotos completas', texto: 'Toca «Ver fotos»: cada foto sale entera, con su marca de agua abajo.' }],
  },
  {
    id: 'visita-rapida',
    modulo: 'Actas',
    titulo: 'La visita del acta siempre nueva y con el municipio puesto',
    corto: 'Visita nueva con municipio puesto',
    desc: 'Al crear un acta, la visita siempre se marca nueva (ya no se ofrece usar una visita de hoy) y el municipio se llena solo según la ubicación; si quedó mal, se cambia ahí mismo en la lista.',
    requiere: ['evidencias', 'actas-digitales'],
    pasos: [{ ruta: '/actas', objetivo: 'actas-nueva', titulo: 'Municipio automático', texto: 'Al crear un acta, el municipio sale puesto según tu ubicación. Si no es, cámbialo en la lista.' }],
  },
  {
    id: 'visitas-establecimiento',
    modulo: 'Visitas',
    titulo: 'Las visitas con el nombre del establecimiento',
    corto: 'Visitas con nombre del establecimiento',
    desc: 'En la lista de visitas, cada visita muestra el nombre del establecimiento visitado (el de las actas hechas en esa visita).',
    requiere: ['visitas-mapa', 'evidencias'],
    pasos: [{ ruta: '/visitas', objetivo: 'visitas-lista', titulo: 'El establecimiento', texto: 'Cada visita muestra el nombre del establecimiento visitado.' }],
  },
  {
    id: 'evidencias-descargar',
    modulo: 'Evidencias',
    titulo: 'Descargar las fotos de evidencias',
    corto: 'Descargar fotos de evidencias',
    desc: 'Al abrir una foto de evidencia en grande sale «Descargar»: baja la foto tal como quedó guardada, con su marca de agua (número del acta, establecimiento, coordenadas, municipio, fecha y quién la tomó). En la app del celular se abre con el visor del teléfono, desde donde se guarda o se comparte.',
    requiere: ['evidencias'],
    pasos: [{ ruta: '/evidencias', objetivo: 'evidencias-filtro', titulo: 'Descarga las fotos', texto: 'Toca «Ver fotos», abre una foto y toca «Descargar».' }],
  },
  {
    id: 'inicio-nueva-acta',
    modulo: 'Inicio',
    titulo: 'El acceso grande del inicio lleva a crear una acta',
    corto: 'Nueva acta desde el inicio',
    desc: 'Como Visitas ya es solo de consulta (la visita se marca al crear el acta), el acceso amarillo del inicio deja de decir «Registrar visita · Ir al mapa» y pasa a «Nueva acta · Crear acta»: lleva directo a elegir el formato. Visitas sigue en los demás accesos para consultarlas.',
    requiere: ['diseno-escudo', 'visitas-solo-consulta'],
    pasos: [{ ruta: '/inicio', objetivo: 'inicio-acciones', titulo: 'Crea el acta desde aquí', texto: 'Toca «Nueva acta» para elegir el formato y marcar la visita.' }],
  },
  {
    id: 'perfil-completo',
    modulo: 'Mi cuenta',
    titulo: '«Mi firma» obligatoria para crear actas y foto de perfil',
    corto: 'Firma obligatoria y foto de perfil',
    desc: 'Para crear actas hay que tener completo «Mi firma»: la firma, el documento de identidad, el cargo y la institución (en Ajustes salen con asterisco). Si falta algo, al tocar «Nueva acta» se dice qué falta y hay un botón para ir a llenarlo. Además, en Ajustes cada persona puede cambiar su foto de perfil (la que se ve en la app); la foto de la validación de identidad se guarda aparte, tal cual, como prueba.',
    requiere: ['firma-usuario', 'actas-digitales'],
    pasos: [
      { ruta: '/ajustes', objetivo: 'mi-firma', titulo: 'Completa Mi firma', texto: 'Firma, documento, cargo e institución son obligatorios para crear actas.' },
      { ruta: '/ajustes', objetivo: 'foto-perfil', titulo: 'Tu foto de perfil', texto: 'Toca «Cambiar foto» para poner la foto que se ve en la app.' },
    ],
  },
  {
    id: 'visor-borde-celular',
    modulo: 'Evidencias',
    titulo: 'El visor de fotos no se tapa con la barra del celular',
    corto: 'Visor de fotos sin barra encima',
    desc: 'Al abrir una foto de evidencia en el celular, «Descargar» y «Cerrar» ya no quedan pegados arriba debajo de la hora y la batería: el visor deja el espacio de la barra del celular arriba y abajo, y la foto se ajusta a lo que queda.',
    requiere: ['evidencias-foto-completa'],
    pasos: [{ ruta: '/evidencias', objetivo: 'evidencias-filtro', titulo: 'Visor más cómodo', texto: 'Abre una foto: «Descargar» y «Cerrar» quedan a la vista, sin taparse con la barra del celular.' }],
  },
  {
    id: 'seguridad-noviembre',
    modulo: 'Proveedor',
    titulo: 'Revisión de seguridad: más protección de los datos y de las actas',
    desc: 'Se revisó la seguridad de toda la app y se reforzó, sin cambiar cómo se usa: cada quien ve las visitas solo de su componente o subcomponente; la validación de identidad siempre la aprueba un administrador (lo que revisa el celular queda como referencia); el acta finalizada lleva siempre el nombre, los datos y la firma de quien la finaliza; las imágenes de las firmas y fotos se revisan antes de guardarlas; hay un tope diario de actas enviadas por correo por persona; los intentos de entrada se cuentan aunque el servidor se reinicie y el usuario se bloquea 15 minutos tras varios intentos fallidos; la web lleva cabeceras de seguridad del navegador; la app del celular ya no guarda copias de respaldo con la sesión; y se actualizó el envío de correos. Va activo desde que se sube.',
    interna: true,
  },
  {
    id: 'celular-comodo',
    modulo: 'Diseño',
    titulo: 'Cómoda en cualquier celular',
    corto: 'Más cómoda en el celular',
    desc: 'Revisada en celulares de todos los tamaños (desde 320 px, como los más pequeños, hasta 430 px, y con el celular acostado): nada se sale por los lados. Además, en el celular todo lo que se toca mide al menos 44 px (botones Sí/No, filtros, casillas, el botón «?» de la guía), el mapa trae los botones + y − más grandes, los enlaces dentro de un texto son más fáciles de tocar, y el panel de la firma no queda debajo de la barra del celular cuando está acostado.',
    requiere: ['diseno-escudo'],
    pasos: [{ ruta: '/inicio', objetivo: 'inicio-acciones', titulo: 'Más fácil de tocar', texto: 'En el celular los botones, filtros y casillas son más grandes para el dedo.' }],
  },
  {
    id: 'lideres-admin-componente',
    modulo: 'Usuarios',
    titulo: 'La administradora de componente marca líderes si el administrador general se lo permite',
    corto: 'Líderes desde el administrador de componente',
    desc: 'En Usuarios, la tarjeta de cada administrador de componente trae la casilla «Puede marcar líderes en sus componentes» (solo la ve y la cambia el administrador general). Con ella marcada, en Permisos puede poner o quitar el líder de un subcomponente, solo entre la gente de sus componentes. Sin ella, el control de líder sale desactivado con una nota en vez de dar el error «No tienes permiso».',
    requiere: ['admin-componente', 'equipo-subcomponentes'],
    perm: 'usuarios.admin',
    pasos: [{ ruta: '/usuarios', objetivo: 'puede-lideres', titulo: 'Permiso de líderes', texto: 'En la tarjeta de una administradora de componente, marca «Puede marcar líderes» para que ella lo haga entre su gente.' }],
  },
  {
    id: 'evidencias-por-anio',
    modulo: 'Evidencias',
    titulo: 'Evidencias por año',
    corto: 'Evidencias por año',
    desc: 'En Evidencias, entre el componente y el subcomponente aparece la carpeta del año (el de la fecha en que se finalizó el acta, con el más reciente primero). La búsqueda de arriba solo mira dentro de la carpeta donde estás: desde «Todas» busca en todos los componentes; dentro de un componente, en todos sus años; dentro de un año, en todo ese año; y dentro de un subcomponente, solo en él.',
    requiere: ['evidencias'],
    pasos: [{ ruta: '/evidencias', objetivo: 'evidencias-filtro', titulo: 'Entra por año', texto: 'Después del componente eliges el año. La búsqueda mira solo dentro de la carpeta donde estás.' }],
  },
  {
    id: 'menu-lateral-fijo',
    modulo: 'Diseño',
    titulo: 'El menú lateral no se corta en ventanas bajas',
    corto: 'Menú lateral sin cortes',
    desc: 'En el computador, cuando la ventana es poco alta, el encabezado del menú lateral (el escudo y «Secretaría de Salud») se achicaba y quedaba cortado. Ahora el encabezado y el pie (Descargar app y tu cuenta) quedan fijos y solo se desplaza la lista de opciones.',
    requiere: ['diseno-escudo'],
    pasos: [{ ruta: '/inicio', objetivo: 'inicio-acciones', titulo: 'Menú sin cortes', texto: 'El menú lateral muestra siempre el escudo arriba y tu cuenta abajo; solo se desplaza la lista.' }],
  },
  {
    id: 'pdf-firmas-acompanadas',
    modulo: 'Actas',
    titulo: 'Las firmas nunca quedan solas en una hoja',
    corto: 'Firmas nunca solas en el PDF',
    desc: 'En el PDF de los formatos, el bloque de firmas (y cualquier sección corta del final) ya no queda solo en una hoja casi vacía, como pasaba en la diligencia de inspección, vigilancia y control con «Responsable del establecimiento». Si las firmas no caben en lo que queda de la hoja, pasan a la hoja siguiente junto con el último tramo de la sección anterior (las observaciones, los últimos renglones o la constancia), de modo que siempre van acompañadas de contenido.',
    requiere: ['actas-formatos-completos'],
    pasos: [{ ruta: '/actas', objetivo: 'actas-lista', titulo: 'Firmas acompañadas en el PDF', texto: 'Al descargar el PDF de un acta, las firmas ya no quedan solas en una hoja: van siempre con el final de la sección anterior.' }],
  },
  {
    id: 'inicio-dashboard',
    modulo: 'Inicio',
    titulo: 'El inicio muestra «Nueva acta» y un resumen de lo tuyo',
    corto: 'Inicio con resumen',
    desc: 'El inicio queda limpio: la tarjeta amarilla «Nueva acta» y debajo «Tu resumen» con las cifras de lo que tienes: tus actas finalizadas del mes, tus borradores, las finalizadas sin fotos de evidencia (si tienes Evidencias), tus visitas de hoy y las últimas 5 actas, cada una con su enlace. A quien ve las de todos (administradores) las cifras le salen de todo su alcance. Las demás tarjetas de acceso (Visitas, Actas, Evidencias, Usuarios, Componentes, Permisos, Historial, Ajustes) se quitan del inicio: esas secciones se entran por el menú.',
    requiere: ['diseno-escudo'],
    pasos: [
      { ruta: '/inicio', objetivo: 'inicio-acciones', titulo: 'Crea el acta desde aquí', texto: 'Toca «Nueva acta» para elegir el formato y marcar la visita.' },
      { ruta: '/inicio', objetivo: 'inicio-resumen', titulo: 'Tu resumen', texto: 'Aquí ves tus actas del mes, tus borradores, lo que no tiene fotos, tus visitas de hoy y tus últimas actas.' },
    ],
  },
  {
    id: 'ajustes-secciones',
    modulo: 'Mi cuenta',
    titulo: 'Ajustes en pestañas',
    corto: 'Ajustes en pestañas',
    desc: 'Ajustes deja de ser una columna larga: ahora se divide en pestañas, «Mi cuenta» (nombre, contraseña y cerrar sesión), «Firma y foto», «Entidad» (solo el administrador), «Papelera», «Legal y datos» (política, términos y mis datos) y «Guía». Cada persona ve solo las pestañas que tiene. En el celular las pestañas se deslizan hacia los lados.',
    requiere: ['diseno-ajustes'],
    pasos: [{ ruta: '/ajustes', objetivo: 'ajustes-pestanas', titulo: 'Elige la sección', texto: 'Toca una pestaña para ir a esa parte de Ajustes. En el celular, desliza para ver las demás.' }],
  },
  {
    id: 'componentes-pestanas',
    modulo: 'Componentes',
    titulo: 'Componentes en pestañas',
    corto: 'Componentes en pestañas',
    desc: 'La pantalla de Componentes se separa en tres pestañas: «Componentes» (crear, cambiar nombre y sigla, activar y «Migrar formatos»), «Subcomponentes y formatos» (por componente, sus subcomponentes plegables con sus formatos) y «Personas» (asignar componente, subcomponente principal y de apoyo, con buscador). Todo funciona igual que antes.',
    requiere: ['componentes-ajustes', 'equipo-subcomponentes'],
    perm: 'usuarios.admin',
    pasos: [{ ruta: '/componentes', objetivo: 'componentes-pestanas', titulo: 'Tres pestañas', texto: 'Componentes, Subcomponentes y formatos, y Personas: toca la que necesites.' }],
  },
  {
    id: 'permisos-plantillas',
    modulo: 'Permisos',
    titulo: 'Plantillas de permisos, resumen en chips y grupos plegables',
    corto: 'Plantillas de permisos',
    desc: 'En Permisos, arriba de las casillas de cada persona hay plantillas que se aplican con un toque y luego se ajustan: «Funcionario» (sus actas, evidencias, visitas y borrar sus borradores), «Funcionario con vista del equipo» (lo anterior y ver lo de todo el subcomponente) y «Solo consulta» (solo ver lo del equipo). Cada persona muestra un resumen corto en chips («Actas · todas», «Evidencias · suyas»…) y las casillas se agrupan por módulo en secciones plegables (abierta solo la primera). Solo salen los permisos que ofrece esta entidad; se guarda al instante y la líder se comporta igual.',
    requiere: ['permisos-modulo', 'equipo-subcomponentes'],
    perm: ['usuarios.admin', 'permisos.componente'],
    pasos: [{ ruta: '/permisos', objetivo: 'permisos-tabla', titulo: 'Plantillas y resumen', texto: 'Elige una persona, toca una plantilla para darle sus permisos de partida y ajusta las casillas en cada módulo.' }],
  },
  {
    id: 'menu-crece',
    modulo: 'Diseño',
    titulo: 'Un menú que admite muchas secciones',
    corto: 'Menú con más secciones',
    desc: 'El menú se prepara para crecer: en el computador, los grupos (Trabajo de campo, Documentos, Administración y «Configuraciones», que solo sale cuando tiene secciones) se pliegan y el de la página en que estás queda abierto; el título del menú pasa de «Actas y visitas» a «Servicios de salud». En el celular, la barra de abajo muestra solo lo principal y un botón «Más» abre el resto de las secciones.',
    requiere: ['diseno-escudo'],
    pasos: [{ ruta: '/inicio', objetivo: 'menu-secciones', titulo: 'Menú por grupos', texto: 'Toca el título de un grupo para abrirlo o cerrarlo. En el celular, «Más» abre el resto de las secciones.' }],
  },
  {
    id: 'acta-toma-muestras-alimentos',
    modulo: 'Actas',
    titulo: 'Acta nueva: toma de muestras de alimentos',
    corto: 'Acta de toma de muestras',
    desc: 'Formato nuevo, igual al original del Laboratorio de Salud Pública (LSPC-DDS-EJE-FOR-003, versión 02): «Acta de toma de muestras de alimentos para consumo humano y ETA». Lleva la fecha, la hora y el objeto (control de calidad, renovación de registro sanitario u otro), los datos del establecimiento y del representante legal, la tabla de siete muestras (número de orden, unidades por muestra, contenido neto, producto y marca, temperatura, tipo de envase, lote o fecha de vencimiento y registro sanitario), si se deja contramuestra oficial y en poder del interesado, el análisis solicitado, las observaciones, las firmas de la entidad de salud y del propietario o representante legal, y lo que recibe el laboratorio (nombre, firma, fecha, hora y temperatura). Sale en el grupo «Toma de muestras» y, por defecto, en el subcomponente de Alimentos; en Componentes se puede dar a otros subcomponentes. Su PDF es de hoja carta horizontal, con los logos y el encabezado del formato.',
    requiere: ['actas-formatos-completos', 'equipo-subcomponentes'],
    pasos: [{ ruta: '/actas', objetivo: 'actas-nueva', titulo: 'Toma de muestras de alimentos', texto: 'Al crear un acta aparece el grupo «Toma de muestras» con el acta del Laboratorio de Salud Pública, en el subcomponente de Alimentos.' }],
  },
  {
    id: 'admin-permisos-en-permisos',
    modulo: 'Permisos',
    titulo: 'Los permisos del administrador de componente se dan en Permisos',
    corto: 'Permisos del administrador de componente',
    desc: 'El panel «Qué puede hacer» del administrador de componente deja de estar en su tarjeta de Usuarios y pasa al módulo Permisos, donde se dan todos los permisos. En Permisos, el administrador general ve arriba de los subcomponentes la entrada «Administradores de componente»: elige a la persona y marca lo que puede hacer (administrar a su gente, su propio trabajo y ver todo lo de sus componentes), con guardado al instante. En Usuarios, la tarjeta conserva los componentes que administra y un enlace «Permisos de esta persona» que lleva a Permisos con esa persona elegida. El administrador de componente no ve esa entrada ni puede cambiar los permisos de otros administradores. Si Permisos se ve por niveles o en su forma clásica, el panel se queda en Usuarios.',
    requiere: ['admin-componente-permisos', 'permisos-modulo', 'equipo-subcomponentes'],
    perm: 'usuarios.admin',
    pasos: [{ ruta: '/permisos', objetivo: 'admin-permisos', titulo: 'Permisos de los administradores de componente', texto: 'Elige «Administradores de componente», escoge a la persona y marca lo que puede hacer. Se guarda al instante.' }],
  },
  {
    id: 'guia-por-modulo',
    modulo: 'Guía',
    titulo: 'Guía por módulo y aviso de novedades corto',
    corto: 'Guía por módulo',
    desc: 'La guía explica cómo se usa cada módulo, sin repetir. Quien entra por primera vez solo ve la guía; quien ya usaba la app ve un aviso corto con lo nuevo desde su última visita.',
    requiere: ['diseno-ajustes'],
    pasos: [{ ruta: '/inicio', objetivo: 'boton-guia', titulo: 'Guía por módulo', texto: 'Aquí abres la guía: te explica cada módulo, uno por uno.' }],
  },
  {
    id: 'guia-con-ejemplos',
    modulo: 'Guía',
    titulo: 'La guía muestra un ejemplo cuando aún no tienes datos',
    corto: 'Guía con ejemplos',
    desc: 'Si lo que explica un paso todavía no existe (actas, visitas, personas…), la guía muestra un ejemplo para que veas cómo funciona, en vez de saltarse el paso.',
    requiere: ['guia-por-modulo'],
    pasos: [{ ruta: '/inicio', objetivo: 'boton-guia', titulo: 'Guía con ejemplos', texto: 'Si aún no tienes datos, la guía te muestra un ejemplo.' }],
  },
  {
    id: 'primera-apertura',
    modulo: 'App móvil',
    titulo: 'La primera vez que se abre la app ya no sale la pantalla de antes',
    corto: 'Primera apertura sin pantalla vieja',
    desc: 'La primera vez que se abría la app del celular (o la web en un equipo nuevo) salía un momento la pantalla «de fábrica» (barra azul, «Inicio · Usa el menú…») porque todavía no había llegado lo aprobado en el Centro. Ahora espera con «Cargando…» y entra directo con el diseño de siempre; sin internet esa primera vez, dice «No hay conexión» con «Reintentar». Esta corrección funciona desde que se sube (no puede esperar la aprobación, porque en ese momento la app aún no sabe qué está aprobado). En la app del celular, desde la versión 2.1.',
    pasos: [{ ruta: '/inicio', objetivo: 'inicio-acciones', titulo: 'Entra directo', texto: 'Desde la primera vez, la app abre con este diseño, sin la pantalla de antes.' }],
  },
  {
    id: 'guia-segun-acceso',
    modulo: 'Guía',
    titulo: 'La guía y «Hay algo nuevo» solo muestran lo que cada quien tiene',
    corto: 'Guía según lo que tienes',
    desc: 'Cuando se aprueba algo nuevo, el aviso «Hay algo nuevo» y la guía de pasos le salen a cada persona solo con lo que puede usar: si no tiene acceso a la pantalla (por ejemplo Componentes o Permisos, que son del administrador, o Actas sin su permiso), ese paso no sale; y si no tiene acceso a nada de lo nuevo, no le aparece el aviso. Si dentro de una pantalla falta lo que señala el paso (un botón que esa persona no tiene), el paso se salta y la pantalla nunca queda resaltada en azul sobre nada. Lo mismo con el botón «?» de la guía completa.',
    requiere: ['diseno-ajustes'],
    pasos: [{ ruta: '/inicio', objetivo: 'boton-guia', titulo: 'Tu guía, a tu medida', texto: 'Aquí está la guía completa: ahora solo te muestra lo que tú puedes usar.' }],
  },
  {
    id: 'historial-quien-a-quien',
    modulo: 'Historial',
    titulo: 'Historial: quién lo hizo y a quién',
    corto: 'Historial: quién y a quién',
    desc: 'En el Historial, cada movimiento se lee en dos líneas claras: «Lo hizo: nombre (rol)» y, si el movimiento fue sobre alguien (sus permisos, su contraseña, su identidad…), «A quién: nombre», además de la IP y la hora. También se corrige que los movimientos sobre una persona (por ejemplo «Cambió sus permisos») se quedaban sin decir a quién: desde que se aprueba, los nuevos movimientos guardan a quién fue.',
    requiere: ['historial'],
    perm: ['usuarios.admin', 'usuarios.componente', 'historial.componente'],
    pasos: [{ ruta: '/historial', objetivo: 'historial-lista', titulo: 'Quién y a quién', texto: 'Cada movimiento dice «Lo hizo» y «A quién», con la IP y la hora.' }],
  },
  {
    id: 'componentes-sin-admin',
    modulo: 'Componentes',
    titulo: 'Sin administradores en la lista de personas de Componentes',
    corto: 'Componentes sin administradores en la lista',
    desc: 'En Componentes, la sección del subcomponente principal y de apoyo de cada persona ya no lista al administrador general ni a los administradores de componente: solo a las personas que trabajan en un componente. Los administradores se manejan en Usuarios.',
    requiere: ['componentes'],
    perm: 'usuarios.admin',
    pasos: [{ ruta: '/componentes', objetivo: 'componentes-personas', titulo: 'Solo las personas del equipo', texto: 'Aquí ya no salen los administradores: solo la gente a la que le asignas componente y subcomponente.' }],
  },
  {
    id: 'lider-opciones-editables',
    modulo: 'Permisos',
    titulo: 'Las opciones de la líder se pueden quitar o poner una por una',
    corto: 'Opciones de la líder una por una',
    desc: 'En Permisos, cuando una persona es líder, las casillas «Ver las actas / evidencias / visitas de su subcomponente» ya no salen marcadas y bloqueadas: se pueden desmarcar y marcar una por una. Al marcar «Sí» como líder siguen quedando marcadas por defecto. Ser líder suma su subcomponente principal solo en el módulo cuya casilla tenga marcada.',
    requiere: ['equipo-subcomponentes'],
    perm: ['usuarios.admin', 'permisos.componente'],
    pasos: [{ ruta: '/permisos', objetivo: 'permisos-tabla', titulo: 'La líder, a tu medida', texto: 'Aunque sea líder, puedes quitarle o ponerle una por una las casillas de ver actas, evidencias y visitas de su subcomponente.' }],
  },
  {
    id: 'admin-componente-permisos',
    modulo: 'Usuarios',
    titulo: 'Permisos de cada administrador de componente',
    corto: 'Permisos de cada administrador de componente',
    desc: 'Hasta ahora el administrador de componente tenía todos los permisos. Con esta novedad, el administrador general se los da uno por uno desde la tarjeta de cada administrador de componente en Usuarios («Qué puede hacer»): administrar a su gente (usuarios, identidad, permisos, líderes, historial y papelera de sus componentes), su propio trabajo (actas, evidencias, visitas) y ver todo lo de sus componentes (actas, evidencias y visitas). Un administrador de componente al que el general aún no le guardó sus permisos sigue con todos, como hoy; en cuanto el general guarda los suyos, solo tiene los marcados. Nadie se puede dar permisos a sí mismo.',
    requiere: ['admin-componente', 'buscadores-usuarios'],
    perm: 'usuarios.admin',
    pasos: [{ ruta: '/usuarios', objetivo: 'admin-permisos', titulo: 'Qué puede hacer cada administrador de componente', texto: 'En su tarjeta marca lo que puede hacer: administrar a su gente, su propio trabajo y ver todo lo de sus componentes. Se guarda al instante.' }],
  },
]

export const esBase = (content, id) => Array.isArray(content?.devBase) && content.devBase.includes(id)
export const pendiente = (content, id) => Array.isArray(content?.devPendientes) && content.devPendientes.includes(id)

/** ¿Está cargada para esta app (aprobada, con sus requisitos)? Lo que no está registrado se considera de siempre. */
export function entregada(content, id, lista = NOVEDADES, vistos = new Set()) {
  const n = lista.find((x) => x.id === id)
  if (!n) return true
  if (!content?.devNovedades?.[id] && !esBase(content, id) && !(n.retro && !pendiente(content, id))) return false
  if (vistos.has(id)) return true
  vistos.add(id)
  return (n.requiere ?? []).every((r) => entregada(content, r, lista, vistos))
}

/** ¿Se puede USAR? Está cargada y, si es funcional, el desarrollador dio el permiso de uso. */
export function novedadAprobada(content, id, lista = NOVEDADES) {
  const n = lista.find((x) => x.id === id)
  if (!n) return true
  if (!entregada(content, id, lista)) return false
  return !n.funcional || Boolean(content?.devPermisos?.[id])
}

/** ¿Se aplica lo ya configurado con esa función? Sigue activo tras quitar el permiso si alguna vez estuvo activa (devUsadas). */
export function efectoActivo(content, id, lista = NOVEDADES) {
  if (novedadAprobada(content, id, lista)) return true
  return Boolean(content?.devUsadas?.[id]) && entregada(content, id, lista)
}

/** Las novedades aprobadas y visibles para el usuario (las internas no salen). */
export function novedadesAprobadas(content, lista = NOVEDADES) {
  const ok = content?.devNovedades ?? {}
  return lista.filter((n) => !n.interna && ok[n.id] && novedadAprobada(content, n.id, lista)).map((n) => ({ ...n, aprobada: String(ok[n.id]) }))
}

export const moduloEncendido = (content, key) => content?.devModules?.[key] !== false
export const opcionVisible = (content, id) => content?.devSettings?.[id] !== false
export const enPausa = (content) => Boolean(content?.devService?.paused)

/** Solo lo que la app necesita saber del contenido (nunca el resto). */
export const PUBLIC_KEYS = ['devModules', 'devSettings', 'devNovedades', 'devPermisos', 'devBase', 'devPendientes', 'devUsadas', 'devService']
export function publicContent(content) {
  const out = {}
  for (const k of PUBLIC_KEYS) if (content?.[k] !== undefined) out[k] = content[k]
  if (out.devService) out.devService = { paused: Boolean(out.devService.paused), message: String(out.devService.message || '') }
  return out
}
