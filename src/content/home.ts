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
      'Golfers+ es la app para jugar y organizar golf con tus amigos o en tu club. Cada grupo anota en el celular y todos ven el leaderboard al instante, con hándicap incluido.',
    ctaPrimary: 'Crear cuenta gratis',
    /** Con sesión, en lugar de crear cuenta (y sin la línea `trust`, que habla del registro). */
    ctaConSesion: 'Ir a Mi Golf',
    ctaSecondary: 'Ver un torneo de ejemplo',
    trust: 'Gratis y sin tarjeta. Más de 180 canchas de Chile y Latinoamérica.',
    shotAlt: 'Leaderboard en vivo de una ronda en Golfers+, visto desde el celular',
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

  torneos: {
    title: 'Un torneo completo, sin planillas.',
    subtitle: 'Desde el primer tee hasta la premiación, todo pasa en el celular.',
    steps: [
      {
        title: 'Creas el torneo',
        desc: 'Eliges la cancha, el formato y los jugadores, y armas los grupos en minutos.',
        shot: 'crear',
        alt: 'Pantalla para crear un torneo en Golfers+',
      },
      {
        title: 'Cada grupo anota',
        desc: 'Un jugador por grupo marca los golpes hoyo a hoyo. Si se corta la señal, sigue anotando.',
        shot: 'anotar',
        alt: 'Tarjeta de un grupo anotando golpes hoyo a hoyo',
      },
      {
        title: 'Todos siguen el leaderboard',
        desc: 'Compartes un link y se actualiza solo, hoyo a hoyo.',
        shot: 'copa',
        alt: 'Marcador en vivo de una copa por equipos en match play, Juniors contra Seniors',
      },
    ],
    /** Fotos de ambiente de un major (Unsplash, licencia libre de uso comercial). Sin logos a la vista. */
    fotos: [
      { src: '/home/tour/salidas.webp', alt: 'Caja verde con los horarios de salida y los grupos de un torneo' },
      { src: '/home/tour/carteles.webp', alt: 'Carteles de madera hacia el tee del 18 en una cancha de torneo' },
      { src: '/home/tour/tee-1.webp', alt: 'Cartel del hoyo 1 junto a un quitasol verde y blanco' },
    ],
    formats: 'Stroke Play, Stableford, Match Play, Best Ball, Scramble y Foursome.',
    /** Guiño a la Ryder Cup (Juanjo, 9-dic), solo como comparación en la bajada: la marca no va en el título
     *  (es de la PGA of America y Ryder Cup Europe; ver test). Lo que se nombra es gratis hoy para cualquier
     *  organizador: copa por equipos en match play con su marcador (`golf/formats/copa-match-play`, en gross; el
     *  neto del match play es Pro) y dos torneos con una sola portada (`EventoNuevo`). */
    campeonatos: {
      title: 'Arma la copa por equipos de tu club.',
      desc: 'Al estilo de la Ryder Cup: equipos que se enfrentan en match play, con el marcador de puntos en vivo. Y si el día trae dos torneos, los dos van en una sola portada.',
    },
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
