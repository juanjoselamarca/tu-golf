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
 * - Solo se promete lo que un usuario recién registrado puede usar HOY. El coach
 *   tAIger+ (beta cerrada) y el plan Pro (sin pagos) NO se venden acá; tampoco
 *   pruebas gratis ni "cancela cuando quieras".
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
      'La app para jugar y organizar golf con tus amigos o en tu club. Cada grupo anota en el celular y todos ven el ranking al instante, con hándicap incluido. Gratis.',
  },

  hero: {
    title: 'Anota tu ronda. Sigue el torneo en vivo.',
    subtitle:
      'Golfers+ es la app para jugar y organizar golf con tus amigos o en tu club. Cada grupo anota en el celular y todos ven el ranking al instante, con hándicap incluido.',
    ctaPrimary: 'Crear cuenta gratis',
    ctaSecondary: 'Ver un torneo de ejemplo',
    trust: 'Gratis y sin tarjeta. Más de 180 canchas de Chile y Latinoamérica.',
    shotAlt: 'Ranking en vivo de una ronda en Golfers+, visto desde el celular',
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
        title: 'Todos siguen el ranking',
        desc: 'Compartes un link y el leaderboard se actualiza solo, hoyo a hoyo.',
        shot: 'podio',
        alt: 'Podio y leaderboard de un torneo en Golfers+',
      },
    ],
    formats: 'Stroke Play, Stableford, Match Play, Best Ball, Scramble y Foursome.',
    /** Caso real (permiso para usar nombres y logos, 9-dic). Club con su nombre FedeGolf. Sin número de
     *  edición ni tiempo verbal (no caduca tras el evento) y sin prometer lo que no está verificado. */
    caso: {
      title: 'LB Open 2026, en el C.G. Los Leones',
      desc: 'La Copa LB Ryder y la Copa Padre e Hijo, en Golfers+: grupos, tarjetas y marcador en vivo desde el celular.',
      cta: 'Ver la Copa LB Ryder',
      logosAlt: 'Logos de LB Golf y del C.G. Los Leones',
    },
  },

  tuGolf: {
    title: 'Y entre torneos, tu golf en un solo lugar.',
    items: [
      { title: 'Tu hándicap al día', desc: 'Tu índice oficial y tu nivel real de juego, lado a lado.' },
      { title: 'Todas tus rondas', desc: 'Cada tarjeta queda guardada, con sus números a mano.' },
      { title: 'Trae tus rondas de Garmin Golf', desc: 'Subes un pantallazo de la tarjeta y la ronda queda en tu historial.' },
    ],
    closeTitle: 'Tu próxima ronda, en Golfers+.',
    cta: 'Crear cuenta gratis',
    closeNote: 'Gratis y sin tarjeta. Hecho en Chile.',
  },
} as const

export type HomeContent = typeof HOME
