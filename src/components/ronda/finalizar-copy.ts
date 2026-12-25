import { rangoDeHoyos } from '@/golf/ronda-libre/resultado-de-la-timba'

/** "A", "A y B", "A, B y C": la enumeración de los avisos de Finalizar. */
function enumerar(items: readonly string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`
}

/**
 * Aviso cuando Finalizar no llega al servidor — el mismo en los dos scorers. Los
 * golpes ya están en el teléfono; la ronda no se cierra a medias y se reintenta.
 */
export const AVISO_FINALIZAR_SIN_SERVIDOR = {
  title: 'No se pudo finalizar todavía',
  message: 'Sin conexión con el servidor. Tus golpes están guardados en este teléfono; vuelve a tocar Finalizar en un momento.',
} as const

/** Timba libre: quedan puntos especiales sin enviar. No se cierra: cerrada, la RPC ya no los acepta. */
export const AVISO_MARCAS_SIN_ENVIAR = {
  title: 'Hay puntos especiales sin enviar',
  message: 'Sin ellos el juego no queda completo. Los golpes ya están guardados; vuelve a tocar Finalizar en un momento.',
} as const

/**
 * La ronda ya no existe (quien la creó la descartó): el mismo aviso en los dos scorers,
 * al guardar un golpe o al finalizar. Las copias locales se borran y el jugador sale.
 */
export const AVISO_RONDA_NO_EXISTE = {
  title: 'Esta ronda ya no existe',
  message: 'Quien la creó la descartó.',
} as const

/**
 * P0001 al guardar la tarjeta del marcador con la ronda en curso: a él lo sacaron de la ronda (borrado del torneo
 * o retiro), pero sigue a cargo del scorer de grupo (creó la ronda o la administra). Al recargar su fila ya no
 * está, su tarjeta no se guarda y el cierre sale.
 */
export const AVISO_GRUPO_CAMBIO = {
  title: 'Este grupo cambió',
  message: 'Recarga la ronda y vuelve a tocar Finalizar.',
} as const

/**
 * P0001 al guardar la tarjeta con la ronda todavía en pie y sin nada que hacer desde este teléfono: lo sacaron
 * de la ronda (borrado del torneo o retiro). Reintentar falla siempre: no se invita a finalizar ni a reintentar,
 * y nada local se borra.
 */
export const AVISO_YA_NO_ESTAS_EN_LA_RONDA = {
  title: 'Ya no estás en esta ronda',
  message: 'Habla con quien organiza. Tus golpes siguen en este teléfono.',
} as const

/**
 * Lo mismo desde la ronda terminada («Guardar en mi historial»): ahí la tarjeta viene del servidor, no de este
 * teléfono, y su fila ya no está en esta tarjeta: se borró (sin golpes; borrar con golpes está bloqueado) o se
 * movió a otro grupo. No se puede prometer que los golpes siguen acá; quien organiza sabe dónde quedó.
 */
export const AVISO_YA_NO_ESTAS_EN_LA_RONDA_TERMINADA = {
  title: 'Ya no estás en esta ronda',
  message: 'Habla con quien organiza para recuperar tu tarjeta.',
} as const

/**
 * Finalizar encontró la ronda ya cerrada (por otro dispositivo, el organizador o el ganador del match): el
 * mismo aviso en los dos scorers, al leerla cerrada o cuando el envío de Finalizar responde que ya cerró.
 */
/**
 * Finalizar (o «Terminar mi equipo») en una tarjeta de torneo que mientras tanto cambió de anotador: lo enviado quedó
 * como tardío (lo revisa el organizador) y no se cierra con la pantalla de antes.
 */
export const AVISO_FINALIZAR_OTRO_ANOTADOR = {
  title: 'No se finalizó',
  message: 'Esta tarjeta cambió de anotador.',
} as const

/**
 * Finalizar (o «Terminar mi equipo») cuando el organizador acaba de usar hoyos que llegaron tarde y esta pantalla aún
 * no los muestra: se repinta y se vuelve a finalizar con la tarjeta al día.
 */
export const AVISO_FINALIZAR_TARDIOS_USADOS = {
  title: 'No se finalizó',
  message: 'El organizador sumó hoyos que llegaron tarde. Revisa la tarjeta y vuelve a finalizar.',
} as const

export const AVISO_RONDA_YA_FINALIZADA = {
  title: 'Esta ronda ya fue finalizada',
} as const

/**
 * El servidor rechazó en firme la tarjeta (golpe fuera de rango, parámetro inválido): reintentar
 * no cambia nada. Aprobado por Juanjo (09-nov-2026).
 */
export const AVISO_TARJETA_RECHAZADA = {
  title: 'No pudimos guardar tu tarjeta',
  message: 'Revisa los golpes anotados; tus scores siguen en tu teléfono.',
} as const

/** Título común: la tarjeta de torneo la anota ahora otro teléfono (el organizador la tomó o se la pasó a otro). */
const LA_ANOTA_OTRO_TELEFONO = 'Esta tarjeta la anota otro teléfono'

/** `/score`: los golpes llegaron como tardíos (centinela `anotador_desactivado`); el organizador los revisa. */
export const AVISO_GOLPES_LLEGARON_TARDE = {
  title: LA_ANOTA_OTRO_TELEFONO,
  message: 'Lo que anotaste lo revisa el organizador.',
} as const

/**
 * `/score`: la tarjeta la tomó el organizador (o se la pasó a otro) mientras el jugador anotaba (P0003
 * `tarjeta_de_otro_anotador` con sesión). Lo que no subió no lo ve nadie más: que se lo diga a quien anota.
 */
export const AVISO_TARJETA_TOMADA = {
  title: LA_ANOTA_OTRO_TELEFONO,
  message: 'Revisa tu tarjeta y dile a quien anota lo que falte.',
} as const

/**
 * Finalizar del scorer de grupo con tarjetas que el servidor rechazó en firme (golpe u hoyo inválido): la
 * ronda NO se cierra y los golpes siguen en el teléfono. Nombra a cada jugador
 * (o equipo) para que el marcador revise. Copy de Juanjo (10-nov-2026): "No pudimos guardar la tarjeta de
 * {nombre}. Revisa sus golpes y vuelve a finalizar." / "…las tarjetas de {A} y {B}…".
 * Sólo para rechazos: si lo que faltó fue señal, el aviso es `AVISO_FINALIZAR_SIN_SERVIDOR` (no sube ninguna).
 */
export function avisoTarjetasNoGuardadas(nombres: readonly string[]): { title: string; message: string } {
  const lista = enumerar(nombres)
  const tarjetas = nombres.length > 1 ? `las tarjetas de ${lista}` : `la tarjeta de ${lista}`
  return { title: `No pudimos guardar ${tarjetas}.`, message: 'Revisa sus golpes y vuelve a finalizar.' }
}

/** El servidor no vio sesión al cerrar una tarjeta de torneo: la ronda sigue en curso y los golpes, anotados. */
export const AVISO_FINALIZAR_SIN_SESION = {
  title: 'Inicia sesión para finalizar',
  message: 'Tu sesión venció. Tus golpes siguen anotados.',
} as const

/**
 * Match play NETO sin sesión con un jugador cuyo índice está en su perfil (#511):
 * sin ese índice el match (y qué hoyos quedaron sin jugar) saldría como gross. No
 * se cierra a su nombre; los golpes siguen anotados.
 */
export const AVISO_FINALIZAR_MATCH_SIN_SESION = {
  title: 'Inicia sesión para finalizar',
  message: 'Si no tienes cuenta, el jugador con cuenta lo finaliza desde su teléfono. Tus golpes siguen anotados.',
} as const

/**
 * La pregunta de la hoja de confirmación de "Finalizar ronda", la misma en los dos
 * scorers: avisa cuántos hoyos se marcarán como par. `hoyosPorMarcar` sale de
 * `hoyosPorMarcarAlFinalizar`; en 0 ya no falta nada.
 */
export function textoConfirmarFinalizar(hoyosPorMarcar: number, matchDecidido = false): string {
  // Match play decidido (4&3): el botón dice «Finalizar match» y la hoja pregunta lo mismo.
  if (hoyosPorMarcar === 0) return matchDecidido ? '¿Finalizar el match?' : '¿Finalizar ronda?'
  return `¿Marcar ${hoyosPorMarcar} hoyo${hoyosPorMarcar > 1 ? 's' : ''} como par y finalizar?`
}

/**
 * Timba libre: las líneas bajo la pregunta de Finalizar cuando quedan hoyos sin anotar (fuera del que está en
 * pantalla). Al cerrar cuentan como "no jugó" (regla de Juanjo, 26-oct), pero no es lo mismo para todos
 * (decisión de Juanjo, 17-nov): un hoyo que nadie jugó no reparte puntos; uno que algunos anotaron lo pierde
 * quien no anotó. `hoyosSinJugar` sale de `hoyosQueQuedanSinJugarEnLaTimba` y `hoyosQueNadieJugo` de
 * `hoyosQueNadieJugoEnLaTimba` (subconjunto, en orden de juego). Sin hoyos, sin líneas.
 */
export function detalleHoyosSinAnotarTimba(hoyosSinJugar: readonly number[], hoyosQueNadieJugo: readonly number[]): string[] {
  const nadie = hoyosSinJugar.filter(h => hoyosQueNadieJugo.includes(h))
  const algunos = hoyosSinJugar.filter(h => !hoyosQueNadieJugo.includes(h))
  const lineas: string[] = []
  if (nadie.length === 1) lineas.push(`Hoyo ${nadie[0]} sin jugar: no reparte puntos.`)
  if (nadie.length > 1) lineas.push(`Hoyos ${rangoDeHoyos(nadie)} sin jugar: no reparten puntos.`)
  if (algunos.length === 1) lineas.push(`Quien no anotó el hoyo ${algunos[0]} lo pierde.`)
  if (algunos.length > 1) lineas.push(`Quien no anotó los hoyos ${rangoDeHoyos(algunos)} los pierde.`)
  return lineas
}

/**
 * Timba libre: la hoja de Finalizar completa. No pregunta por "marcar como par" (casi todo lo vacío queda como
 * no jugado): pregunta por la Timba, avisa los no jugados y, solo si aplica, quién queda con par en el hoyo en
 * pantalla (el que alguien ya anotó, `hoyoEnPantallaQueSeRellenaEnLaTimba`). Copy decidido (16-nov-2026).
 */
export function hojaFinalizarTimba(input: {
  hoyosSinJugar: readonly number[]
  hoyosQueNadieJugo: readonly number[]
  parEnPantalla: { hoyo: number; nombres: readonly string[] } | null
}): { titulo: string; detalle: string | undefined } {
  const { hoyosSinJugar, hoyosQueNadieJugo, parEnPantalla } = input
  const lineas = detalleHoyosSinAnotarTimba(hoyosSinJugar, hoyosQueNadieJugo)
  if (parEnPantalla && parEnPantalla.nombres.length > 0) {
    const verbo = parEnPantalla.nombres.length > 1 ? 'quedan' : 'queda'
    lineas.push(`En el hoyo ${parEnPantalla.hoyo}, ${enumerar(parEnPantalla.nombres)} ${verbo} con par.`)
  }
  return { titulo: '¿Finalizar la Timba?', detalle: lineas.length > 0 ? lineas.join(' ') : undefined }
}

/**
 * Skins: la hoja de Finalizar. Como en la Timba, cerrar no inventa pares (un par decidiría un hoyo con plata): los
 * hoyos sin anotar quedan sin resolver y el skins no se liquida solo (spec «Pozo y liquidación»). Lo dice antes de
 * cerrar, con los hoyos, para que el grupo los anote o marque X si quiere cerrarlo completo.
 */
export function hojaFinalizarSkins(input: {
  hoyosSinAnotar: readonly number[]
  parEnPantalla: { hoyo: number; nombres: readonly string[] } | null
}): { titulo: string; detalle: string | undefined } {
  const { hoyosSinAnotar, parEnPantalla } = input
  const lineas: string[] = []
  if (hoyosSinAnotar.length === 1) lineas.push(`El hoyo ${hoyosSinAnotar[0]} no está anotado: queda sin resolver y el skins no se liquida.`)
  if (hoyosSinAnotar.length > 1) lineas.push(`Los hoyos ${rangoDeHoyos(hoyosSinAnotar)} no están anotados: quedan sin resolver y el skins no se liquida.`)
  if (parEnPantalla && parEnPantalla.nombres.length > 0) {
    const verbo = parEnPantalla.nombres.length > 1 ? 'quedan' : 'queda'
    lineas.push(`En el hoyo ${parEnPantalla.hoyo}, ${enumerar(parEnPantalla.nombres)} ${verbo} con par.`)
  }
  return { titulo: '¿Finalizar el skins?', detalle: lineas.length > 0 ? lineas.join(' ') : undefined }
}

/** Aviso al pie de la tarjeta completa de quien cierra la ronda. */
export const TEXTO_TARJETA_COMPLETA = 'Tarjeta completa · Finalizar ronda'

/** Un celular por equipo: el aviso al pie de la tarjeta completa invita a terminar el equipo (nadie «finaliza»). */
export const TEXTO_TARJETA_COMPLETA_EQUIPO = 'Tarjeta completa · Terminar mi equipo'

/**
 * Hoja de «Terminar mi equipo» (un celular por equipo; decisión de Juanjo 27-nov): cada celular cierra su tarjeta y la
 * ronda se cierra sola cuando termina el último equipo.
 */
export function hojaTerminarEquipo(hoyosPorMarcar: number): { titulo: string; detalle: string; textoConfirmar: string } {
  // Los hoyos vacíos del equipo reclamado se completan con par al terminar (como al finalizar): la hoja lo dice.
  const par = hoyosPorMarcar === 0 ? ''
    : hoyosPorMarcar === 1 ? 'El hoyo sin anotar queda con par. '
    : `Los ${hoyosPorMarcar} hoyos sin anotar quedan con par. `
  return {
    titulo: '¿Terminar tu equipo?',
    detalle: `${par}Tu tarjeta queda cerrada y pasas al leaderboard. La ronda se cierra sola cuando termine el último equipo.`,
    textoConfirmar: 'Terminar mi equipo',
  }
}

/** «Terminar mi equipo» no llegó al servidor: los golpes siguen en el teléfono y reintentar es seguro. */
/**
 * Finalizar rebotó porque a un equipo de club le falta su hándicap (P0003 `falta_handicap_equipo`) y este teléfono no
 * sabe cuál (lo que veía estaba atrasado). Lo normal es que el pre-chequeo abra la hoja del equipo antes de llegar acá.
 */
export const AVISO_FALTA_HANDICAP_DE_UN_EQUIPO = {
  title: 'Falta el hándicap de un equipo',
  message: 'Sin él no se cierra la ronda. Revisa la tarjeta de cada equipo.',
} as const

export const AVISO_TERMINAR_SIN_SERVIDOR = {
  title: 'No se pudo terminar todavía',
  message: 'Sin conexión con el servidor. Tus golpes están guardados en este teléfono; vuelve a tocar Terminar mi equipo en un momento.',
} as const

/**
 * El servidor rechazó un golpe porque el equipo ya terminó su tarjeta (pasa si «Terminar mi equipo» se aplicó pero la
 * respuesta no llegó y la tarjeta se siguió editando). El golpe queda guardado en el teléfono y «Corregir mi tarjeta»
 * (vista en vivo) reabre el equipo y lo devuelve.
 */
export const AVISO_EQUIPO_YA_TERMINADO = {
  title: 'Tu equipo ya está terminado.',
  message: 'Toca «Corregir mi tarjeta» para cambiar un golpe.',
} as const

/**
 * Vista en vivo de un celular por equipo, cuando esta cuenta ya terminó lo suyo (ve «Corregir mi tarjeta»): qué equipos
 * faltan para que la ronda se cierre sola (`equiposSinTerminar`). Vacío: nada que decir.
 */
export function textoFaltaQueTerminen(nombres: readonly string[]): string | null {
  if (nombres.length === 0) return null
  const lista = nombres.map(n => `«${n}»`).join(', ')
  return nombres.length === 1 ? `Falta que termine: ${lista}` : `Falta que terminen: ${lista}`
}

/** Debajo de «Falta que termine», solo al creador: él puede liberar el equipo de un celular que no termina. */
export const AYUDA_CREADOR_FALTA_QUE_TERMINEN = '¿No puede terminar? Corrige tu tarjeta y libera su equipo.'

/**
 * Un equipo que anota este celular tiene un hoyo sin golpes: «Terminar» no lo rellena con par (solo el equipo que este
 * celular reclamó recibe par automático). Lo anota a mano y vuelve a terminar. También cubre al creador que tomó el
 * equipo de un celular que se apagó (Liberar o «Anotarlo yo»): el aviso dice qué hoyo falta.
 */
export function avisoEquipoIncompletoAlTerminar(nombreEquipo: string, hoyo: number | null): string {
  if (hoyo == null) return `A ${nombreEquipo} le faltan hoyos. Anótalos y vuelve a tocar Terminar mi equipo.`
  return `${nombreEquipo} no tiene golpes en el hoyo ${hoyo}. Anótalo y vuelve a tocar Terminar mi equipo.`
}

/**
 * Cruce de una llave con el match sin terminar (copy decidido 24-dic): al cerrar no se marca nada como par y el comité
 * decide el cruce. Regla 5.7a: con lluvia u oscuridad el match no se cierra, se retoma; por eso la advertencia.
 */
/**
 * El botón Finalizar de las barras de los scorers (individual y grupo): su texto y su nombre accesible. En match play dice
 * «match», como su hoja (Fable v2 P2-6); con tres botones en 390 px solo «Finalizar» (con «ronda ✓» se salía del borde).
 */
export function botonFinalizarDeLaBarra(o: { cierreMatch: boolean; tresBotones: boolean; esMatch?: boolean }): { texto: string; nombre: string } {
  const nombre = o.cierreMatch || o.esMatch ? 'Finalizar match' : 'Finalizar ronda'
  if (o.cierreMatch) return { texto: 'Finalizar match', nombre }
  if (o.tresBotones) return { texto: 'Finalizar', nombre }
  return { texto: o.esMatch ? 'Finalizar match' : 'Finalizar ronda ✓', nombre }
}

/** Cierre frenado (tarjeta de torneo, o un hoyo saltado de un cruce de llave): el hoyo al que lleva el scorer. */
export function avisoFaltaElHoyo(hoyo: number): string {
  return `Falta anotar el hoyo ${hoyo}`
}

/**
 * Scorer individual de un cruce, en el último hoyo: la tarjeta propia ya está entera (su par gris quedó guardado) y al
 * rival le falta ese hoyo en la base. El cierre lo hace el que anota último (Fable v3 P1).
 */
export function avisoFaltaElHoyoDelRival(hoyo: number, nombres: readonly string[]): { title: string; message: string } {
  const de = nombres.length > 0 ? ` de ${nombres.join(' y ')}` : ''
  return { title: `Falta el hoyo ${hoyo}${de}`, message: 'Tu tarjeta quedó guardada.' }
}

/**
 * Scorer individual (/score, torneo sin anotador: cada uno anota lo suyo) con un cruce de llave sin terminar: no se
 * cierra desde ahí (un anotador por match; cerrar una sola tarjeta dejaba la ronda abierta y al comité sin poder
 * decidir, Fable v2 P1-A). Lo cierra el organizador, que toma la tarjeta y la cierra desde el scorer de grupo.
 */
export const AVISO_CRUCE_LO_CIERRA_EL_ORGANIZADOR = {
  title: 'Match sin terminar',
  message: 'Lo cierra el organizador.',
} as const

export const TITULO_CRUCE_SIN_TERMINAR = '¿Cerrar el match sin terminar?'
export const TEXTO_CERRAR_SIN_TERMINAR = 'Cerrar sin terminar'
/** El botón principal de esa hoja (cerrar es irreversible y raro: lo seguro va arriba, Fable v2 P2-6). */
export const TEXTO_VOLVER_AL_MATCH = 'Volver al match'
export function detalleCruceSinTerminar(quedoEnElHoyo: number | null | undefined): string {
  const resto = 'Lo decide el comité. Si se retoma, no lo cierres.'
  return quedoEnElHoyo == null ? resto : `Quedó en el hoyo ${quedoEnElHoyo}. ${resto}`
}

/** La hoja de un cruce sin terminar. Con varias tarjetas en pantalla nombra cuál («¿Cerrar Cuartos 1 sin terminar?»). */
function hojaCruceSinTerminar(quedoEnElHoyo: number | null | undefined, finalizarCual?: string | null): HojaDeFinalizar {
  const cual = finalizarCual?.replace(/^Finalizar\s+/, '').trim()
  const titulo = cual && cual.toLowerCase() !== 'match' ? `¿Cerrar ${cual} sin terminar?` : TITULO_CRUCE_SIN_TERMINAR
  return { titulo, detalle: detalleCruceSinTerminar(quedoEnElHoyo), textoConfirmar: TEXTO_CERRAR_SIN_TERMINAR, textoCancelar: TEXTO_VOLVER_AL_MATCH, conCuidado: true }
}

/**
 * Lo que recibe `ConfirmarFinalizarHoja`. `textoConfirmar` solo cuando el botón no dice «Finalizar»; `conCuidado` cuando
 * confirmar es irreversible y raro (volver queda como principal).
 */
export interface HojaDeFinalizar { titulo: string; detalle: string | undefined; textoConfirmar?: string; textoCancelar?: string; conCuidado?: boolean }

/**
 * Hoja de Finalizar del scorer individual: cuántos hoyos se marcan como par (`textoConfirmarFinalizar`) y, debajo, el
 * resultado del match decidido. Un cruce de llave sin terminar no tiene hoja: desde /score no se cierra
 * (`AVISO_CRUCE_LO_CIERRA_EL_ORGANIZADOR`).
 */
export function hojaFinalizarIndividual(input: { hoyosPorMarcar: number; resultadoMatch: string | null }): HojaDeFinalizar {
  return { titulo: textoConfirmarFinalizar(input.hoyosPorMarcar, input.resultadoMatch != null), detalle: input.resultadoMatch ?? undefined }
}

/**
 * Hoja de Finalizar del scorer de grupo: Timba y Skins dicen qué hoyos quedan sin jugar; el resto, cuántos hoyos se
 * marcan como par (o, con el match play decidido, «¿Finalizar el match?» y el resultado debajo: es el último punto
 * para ver un marcador mal anotado antes de cerrar un punto de la copa).
 */
export function hojaFinalizarGrupo(input: {
  esTimba: boolean
  esSkins: boolean
  hoyosSinJugarTimba: readonly number[]
  hoyosNadieJugoTimba: readonly number[]
  parEnPantallaTimba: { hoyo: number; nombres: readonly string[] } | null
  hoyosPorMarcar: number
  /** `resultadoDelMatchDecidido` («Anita gana 4&3»); null mientras el match se juega. */
  resultadoMatch: string | null
  /**
   * Varias tarjetas en una pantalla (la salida de un torneo): el botón que se tocó («Finalizar Lamarca», «Finalizar
   * match 3»). La hoja pregunta por ESA tarjeta y los hoyos que se marcan como par bajan al detalle.
   */
  finalizarCual?: string | null
  /** Cruce de una llave sin terminar (`cruceDeLlaveSinTerminar`): no se marca nada como par; lo decide el comité. */
  cruceSinTerminar?: boolean
  /** Cruce sin terminar: el hoyo en que quedó (`CierreDelCruce.quedoEnElHoyo`). */
  quedoEnElHoyo?: number | null
}): HojaDeFinalizar {
  const { esTimba, esSkins, hoyosSinJugarTimba, hoyosNadieJugoTimba, parEnPantallaTimba, hoyosPorMarcar, resultadoMatch } = input
  if (esTimba) return hojaFinalizarTimba({ hoyosSinJugar: hoyosSinJugarTimba, hoyosQueNadieJugo: hoyosNadieJugoTimba, parEnPantalla: parEnPantallaTimba })
  if (esSkins) return hojaFinalizarSkins({ hoyosSinAnotar: hoyosSinJugarTimba, parEnPantalla: parEnPantallaTimba })
  if (input.cruceSinTerminar) return hojaCruceSinTerminar(input.quedoEnElHoyo, input.finalizarCual)
  if (input.finalizarCual) {
    const marca = hoyosPorMarcar > 0
      ? `Se marcará${hoyosPorMarcar > 1 ? 'n' : ''} ${hoyosPorMarcar} hoyo${hoyosPorMarcar > 1 ? 's' : ''} como par.`
      : null
    const detalle = resultadoMatch && marca ? `${resultadoMatch}. ${marca}` : resultadoMatch ?? marca ?? undefined
    return { titulo: `¿${input.finalizarCual}?`, detalle }
  }
  return { titulo: textoConfirmarFinalizar(hoyosPorMarcar, resultadoMatch != null), detalle: resultadoMatch ?? undefined }
}
