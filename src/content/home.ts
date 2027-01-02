/**
 * Copy del HOME de marketing (Golfers+).
 *
 * Fuente única de verdad para todo el texto visible del landing. Los componentes
 * consumen de acá — NO se hardcodea copy en JSX.
 *
 * Tres bloques (decisión de Juanjo, 9-dic-2026: el home anterior tenía 7 secciones y
 * "no se entendía a qué se dedica la empresa"): qué es + widget PGA, torneos en vivo,
 * y tu golf + cierre. Ver memoria `project_home_rediseno_3_bloques`.
 *
 * Reglas duras (test `home.test.ts`):
 * - Español de Chile con tú. Voseo PROHIBIDO.
 * - Solo se promete lo que un usuario recién registrado puede usar HOY. Lo que existe pero no está
 *   abierto a todos (juegos del grupo, análisis con IA) va con su etiqueta `pronto`. El plan Pro (sin
 *   pagos) y la marca del coach NO se venden acá; tampoco pruebas gratis ni "cancela cuando quieras".
 * - Importación = pantallazo de la tarjeta de Garmin Golf: es lo único que lee el importador
 *   (api/import/screenshot). Se nombra Garmin porque decir "tu app de golf" promete de más.
 * - Con el paywall encendido en prod, lo prometido sigue siendo gratis: stroke play
 *   neto, formatos en gross y rondas guardadas (Pro = neto de otros formatos y
 *   estadísticas avanzadas). El test lo amarra a featureDelModo.
 * - "+180 canchas" = piso honesto (191 en el catálogo, 9-dic-2026).
 * - Sin marcas con riesgo legal: no nombrar a la Federación ni otras apps. Garmin, solo en la importación.
 */

export const HOME = {
  meta: {
    title: 'Golfers+ — Anota tu ronda y sigue el torneo en vivo',
    description:
      'La app para jugar y organizar golf con tus amigos o en tu club. Cada grupo anota en el celular y todos ven el leaderboard al instante, con hándicap incluido. Gratis.',
  },

  hero: {
    title: 'Anota tu ronda. Sigue el torneo en vivo.',
    subtitle:
      'La app para jugar y organizar golf con tus amigos o en tu club. Pruébala: te queda el 18 para ganar el torneo.',
    /** Parte la demo del teléfono (`demo`). */
    ctaJugar: 'Jugar el 18',
    ctaPrimary: 'Crear cuenta gratis',
    /** Con sesión, en lugar de crear cuenta (y sin la línea `trust`, que habla del registro). */
    ctaConSesion: 'Ir a Mi Golf',
    trust: 'Gratis y sin tarjeta. Más de 180 canchas de Chile y Latinoamérica.',
  },

  /** La demo del hero: a quien entra le queda el 18 de un torneo inventado (`src/components/home/demo/partida.ts`). */
  demo: {
    region: 'Juega el hoyo 18',
    torneo: 'Copa de Verano',
    club: 'C.G. Los Leones',
    fecha: '23 ene 2027',
    tu: 'Tú',
    /** El renglón sobre el teléfono. «Birdie en el 18: ganas el torneo.» */
    voz: {
      vasPrimero: 'Vas primero, con un hoyo por jugar.',
      teAlcanzo: 'Tiger hizo birdie en el 18 y te alcanzó.',
      conBirdieGanas: 'Con birdie ganas.',
      faltaEl18: 'Te falta el 18.',
      enEl18: 'en el 18',
      ganas: 'ganas el torneo.',
      empatasPrimero: 'empatas el primer lugar.',
      empatasEl: 'empatas el',
      quedasEn: 'quedas en el',
      anotado: 'Ya anotaste el 18.',
      ganaste: 'Ganaste.',
      empataste: 'Empataste el primer lugar.',
      quedaste: 'Quedaste',
      abreTarjetas: 'Abre cualquier tarjeta.',
      imagenGana: 'Ganaste la Copa de Verano.',
      imagenEmpate: 'Empataste el primer lugar.',
      imagenPierde: 'Esta vez ganó Tiger.',
    },
    anotar: 'Anotar el 18',
    volverATarjeta: 'Volver a tu tarjeta',
    verImagen: 'Ver la imagen del resultado',
    imagenAlt: 'Imagen del resultado, lista para compartir',
    armandoImagen: 'Armando la imagen…',
    demoraImagen: 'La imagen se está demorando.',
    sinImagen: 'No se pudo armar la imagen.',
    otraVez: 'Jugar de nuevo',
    crear: 'Crear cuenta',
  },

  /** «Hoy juegas»: solo con sesión y un torneo hoy (src/golf/torneo/hoy-juegas.ts decide cuál y adónde lleva). */
  hoyJuegas: {
    titulo: 'Hoy juegas',
    enJuego: 'En juego',
    tuSalida: 'Tu salida', // «Tu salida 10:40» (la hora del grupo de quien mira)
    primeraSalida: 'Primera salida', // «Primera salida 08:30» (sin grupo asignado: la primera del torneo)
  },

  /** Widget broadcast del PGA Tour. La data viene del API en vivo; acá solo el copy. */
  pga: {
    liveLabel: 'En vivo · PGA Tour',
    nextLabel: 'Próximo · PGA Tour',
    finalLabel: 'Final · PGA Tour',
    movingDay: 'Moving Day',
    finalRound: 'Ronda Final',
    cutProjected: 'Corte proyectado',
    cut: 'Corte',
    passedSuffix: 'pasaron', // "Corte · −1 · pasaron 66"
    colToday: 'Hoy',
    colTotal: 'Total',
    nextEventLabel: 'Próximo evento',
    defendingChampLabel: 'Campeón defensor',
    championLabel: 'Campeón',
    footer: 'El golf en vivo, también en Golfers+',
  },

  /** Franja del tour (Juanjo, 9-dic): logos de los grandes del golf y foto de un torneo profesional. Juanjo
   *  decidió usar los logos asumiendo el riesgo de marca (aviso dado: ningún permiso nuestro los cubre). Por eso
   *  va el descargo `aviso`: no insinuar auspicio. Foto: Unsplash (licencia libre de uso comercial). */
  tour: {
    title: 'Juega en vivo como los pro del tour, con tus amigos.',
    desc: 'El leaderboard hoyo a hoyo de los grandes del golf, ahora en tu salida del sábado y en el campeonato de tu club.',
    photoAlt: 'Green y bunkers de una cancha de torneo profesional, rodeados de azaleas',
    logos: [
      { src: '/home/tour/masters.webp', alt: 'Masters Tournament', w: 500, h: 141 },
      { src: '/home/tour/ryder-cup.svg', alt: 'Ryder Cup', w: 150, h: 150 },
      { src: '/home/tour/presidents-cup.webp', alt: 'Presidents Cup', w: 800, h: 590 },
      { src: '/home/tour/the-open.webp', alt: 'The Open', w: 800, h: 380 },
    ],
    aviso: 'Golfers+ no está afiliado a estos torneos. Las marcas son de sus dueños.',
  },

  /** Los tres pasos avanzan con el scroll junto a un teléfono (`src/components/home/organiza/Organiza.tsx`). */
  torneos: {
    title: 'Organiza el próximo torneo de tu club.',
    subtitle: 'Sin planillas: desde la inscripción hasta la premiación, todo pasa en el celular.',
    steps: [
      {
        title: 'Lo creas en tres pasos',
        desc: 'Fecha, cancha y formato. Stroke play, scramble o una copa por equipos.',
      },
      {
        title: 'Invitas por WhatsApp',
        desc: 'Mandas un link y cada uno se inscribe solo, con su hándicap.',
      },
      /** Guiño a la Ryder Cup (Juanjo, 9-dic), solo como comparación en la bajada: la marca no va en el título (es de
       *  la PGA of America y Ryder Cup Europe; ver test). La copa por equipos en match play gross es gratis hoy para
       *  cualquier organizador; el neto del match play es Pro, por eso la de muestra se juega en gross. */
      {
        title: 'Todo el club lo sigue en vivo',
        desc: 'Cada match suma para su equipo, al estilo de la Ryder Cup.',
      },
    ],
    formatoAlt: 'Pantalla para elegir el formato de un torneo',
    panelAlt: 'Panel del torneo con la inscripción llenándose',
    equipos: ['Team Jr.', 'Team Sr.'],
    /** La Timba libre y el Skins, con otro nombre. Hoy solo los usan admins y probadores (el resto ve
     *  "Próximamente" en Nueva Ronda): por eso llevan `pronto`. Al abrirlos a todos, se saca. */
    juegos: {
      pronto: 'Muy pronto',
      title: 'Los juegos del grupo, sin calculadora.',
      desc: 'La Colombiana, el 2-0-2 y los Skins, con los puntos de cada hoyo a la vista de todos.',
    },
  },

  tuGolf: {
    title: 'Y entre torneos, tu golf en un solo lugar.',
    items: [
      { title: 'Tu hándicap al día', desc: 'Tu índice oficial y tu nivel real de juego, lado a lado.' },
      { title: 'Todas tus rondas', desc: 'Cada tarjeta queda guardada, con sus números a mano.' },
      { title: 'Trae tus rondas de Garmin Golf', desc: 'Subes un pantallazo de la tarjeta y la ronda queda en tu historial.' },
    ],
    /** Análisis con IA (Juanjo, 9-dic). Es el coach, en beta cerrada (quien se registra no lo ve): va con `pronto`, sin su marca ni plan. */
    ia: {
      pronto: 'Muy pronto',
      title: 'Análisis de tu juego con IA',
      desc: 'Lee tus rondas y te muestra dónde se te van los golpes y qué conviene practicar primero.',
    },
    closeTitle: 'Tu próxima ronda, en Golfers+.',
    cta: 'Crear cuenta gratis',
    /** Con sesión, en lugar de crear cuenta (y sin `closeNote`, que habla del registro). */
    ctaConSesion: 'Ir a Mi Golf',
    closeNote: 'Gratis y sin tarjeta. Hecho en Chile.',
  },
} as const

export type HomeContent = typeof HOME
