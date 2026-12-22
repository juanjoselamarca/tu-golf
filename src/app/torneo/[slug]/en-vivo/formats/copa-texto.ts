// Textos y forma de la copa Ryder en vivo (LB-4, lienzo 10/10b/10c). Puros: los prueba copa-texto.test.ts.
import type { HoleResult } from '@/golf/formats/match-play'
import { partesDelNombre } from '@/lib/iniciales'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import type { CopaEnVivo, LadoDeLaCopa, MatchEnVivo, MotivoSinMarcador } from '@/lib/data/tournaments/copa'
import type { HoyoDelMatchEnVivo } from '@/lib/data/tournaments/match-en-vivo'
import {
  copaConPuntajePersonalizado, MATCH_IGUALADO, matchDeCopaTerminado, puntosParaGanarLaCopa, puntosPorEmpate, VALOR_DE_MATCH_POR_DEFECTO, valorDeMatch, type LadoDeCopa,
} from '@/golf/formats/copa-match-play'
import type { HoyoDelDuelo } from '@/app/ronda-libre/[codigo]/components/matchplay/MatchStrip'

/** 3.5 → "3½", 0.5 → "½", 2 → "2". */
export function puntosDeCopa(n: number): string {
  const entero = Math.floor(n)
  const medio = n - entero >= 0.5
  if (!medio) return String(entero)
  return entero === 0 ? '½' : `${entero}½`
}

/**
 * «7 puntos en juego · gana con 4»: el mismo texto para el espectador y el panel del organizador. «Copa a 8» no se
 * entendía (revisión del espectador, LB Open 10-dic). Los puntos para ganar salen del motor (`puntosParaGanarLaCopa`).
 */
export function textoDePuntosDeLaCopa(puntosEnJuego: number): string {
  return `${puntosDeCopa(puntosEnJuego)} puntos en juego · gana con ${puntosDeCopa(puntosParaGanarLaCopa(puntosEnJuego))}`
}

/**
 * Lo que vale la copa, solo con puntaje personalizado (`copaConPuntajePersonalizado`); null con todo a 1 y sin marca
 * (la copa se ve como siempre).
 */
export function lineaDePuntosDeLaCopa(copa: Pick<CopaEnVivo, 'marcador' | 'matches'>): string | null {
  if (!copa.marcador || !copaConPuntajePersonalizado(copa.matches)) return null
  return textoDePuntosDeLaCopa(copa.marcador.puntosEnJuego)
}

/** Lo que vale el match, en palabras: «vale 2», «vale 3»; null si vale 1. */
export function valorDelMatchEnFila(m: Pick<MatchEnVivo, 'valor'>): string | null {
  const valor = valorDeMatch(m.valor)
  return valor !== VALOR_DE_MATCH_POR_DEFECTO ? `vale ${valor}` : null
}

/** «×2», «×3»: lo que vale el match en su fila, discreto junto al estado (inbox 09-dic); null si vale 1. */
export function multiplicadorDelMatch(m: Pick<MatchEnVivo, 'valor'>): string | null {
  const valor = valorDeMatch(m.valor)
  return valor !== VALOR_DE_MATCH_POR_DEFECTO ? `×${valor}` : null
}

/** Lo que el organizador tiene que corregir para que la copa tenga marcador. */
export function textoSinMarcador(m: MotivoSinMarcador, lados: Record<LadoDeCopa, LadoDeLaCopa> | null): string {
  if (m.motivo === 'sin_dos_categorias') return `La copa necesita exactamente 2 categorías y el torneo tiene ${m.categorias}.`
  if (m.motivo === 'match_sin_tarjeta') return `${m.grupo} no tiene tarjeta: su match no se puede leer.`
  if (m.motivo === 'mismo_lado') return `${m.grupo}: los dos jugadores son ${m.lado}.`
  if (m.motivo === 'match_incompleto') return `${m.grupo} tiene ${m.jugadores} ${m.jugadores === 1 ? 'jugador' : 'jugadores'}; un match es de 2.`
  if (m.motivo === 'jugador_sin_enlace') return `${m.jugador} (${m.grupo}) está en la tarjeta pero no enlazado a su inscripción.`
  const lado = lados ? `${lados.A.nombre} o ${lados.B.nombre}` : 'una categoría'
  return `Falta asignar ${lado} a ${m.jugador} (${m.grupo}).`
}

/** Los textos del aviso al organizador, sin repetir uno (dos motivos pueden decir lo mismo: dos «—» de un grupo). */
export function textosSinMarcador(copa: Pick<CopaEnVivo, 'sinMarcador' | 'lados'>): string[] {
  return [...new Set(copa.sinMarcador.map((m) => textoSinMarcador(m, copa.lados)))]
}

/** La copa tiene ganador (o terminó empatada) con puntos oficiales: recién ahí es un resultado final. */
export function copaDefinida(copa: Pick<CopaEnVivo, 'lados' | 'marcador'>): boolean {
  return !!copa.lados && copa.marcador?.decidida != null
}

/**
 * El aviso que ve solo el organizador sobre la copa, o null. Sin marcador (copa mal armada): qué corregir; en vivo
 * «todavía no suma», cerrada «no tiene marcador» (cerrada ya no va a sumar sola). Cerrada con marcador pero sin
 * definir (matches cortados): nada fija un resultado a mano, así que el único camino es reabrir y anotar los hoyos.
 */
export function avisoDeLaCopaAlOrganizador(
  copa: Pick<CopaEnVivo, 'lados' | 'marcador' | 'sinMarcador'>,
  cerrada: boolean,
): { titulo: string; textos: string[]; alPanel: boolean } | null {
  if (copa.sinMarcador.length > 0) {
    return { titulo: cerrada ? 'La copa no tiene marcador' : 'La copa no suma puntos todavía', textos: textosSinMarcador(copa), alPanel: false }
  }
  if (!cerrada || !copa.marcador || copaDefinida(copa)) return null
  const { porCerrar, enJuego, sinEmpezar, sinTerminar } = copa.marcador
  const faltan = porCerrar + enJuego + sinEmpezar + sinTerminar
  return {
    titulo: 'La copa no está definida',
    textos: [
      `${faltan === 1 ? 'Falta 1 match' : `Faltan ${faltan} matches`} por terminar. Para definirla, reabre el torneo y anota los hoyos que faltan.`,
    ],
    alPanel: true,
  }
}

/** Ya no se juega nada y quedan matches cortados (tarjeta cerrada a medio match): los resuelve el comité. */
function faltaQueResuelvaElComite(m: NonNullable<CopaEnVivo['marcador']>): boolean {
  return m.enJuego === 0 && m.sinEmpezar === 0 && m.sinTerminar > 0
}

/** Rótulo de la proyección bajo el marcador fuera del en vivo: cómo quedaría la copa si cada match terminara como va. */
export const ROTULO_CIERRE_PROYECTADO = 'Cierre proyectado'

/**
 * Titular de la copa: decidida, virtual o matches por resolver. Mientras se juega no dice nada: «Gana el primero en
 * llegar a 4» y «7 puntos en juego · gana con 4» eran texto que no aportaba (Juanjo 10-dic).
 */
export function titularDeLaCopa(copa: CopaEnVivo): string | null {
  const { lados, marcador } = copa
  if (!lados || !marcador) return null
  if (marcador.decidida === 'empate') return 'Copa empatada'
  if (marcador.decidida) return `${lados[marcador.decidida].nombre} gana la copa`
  if (marcador.virtual === 'empate') return 'Copa empatada · falta cerrar tarjetas'
  if (marcador.virtual) return `${lados[marcador.virtual].nombre} gana · falta cerrar tarjetas`
  if (faltaQueResuelvaElComite(marcador)) {
    return `Falta resolver ${marcador.sinTerminar} ${marcador.sinTerminar === 1 ? 'match' : 'matches'}`
  }
  return null
}

/**
 * Titular del marcador de la copa (diseño cerrado 10-dic, SPEC §6): con el marcador oficial, como el mockup.
 * «Senior gana la copa 4 a 3» · «Copa empatada 3½ a 3½». La copa virtual y los matches que resuelve el comité dicen el
 * texto de prod (`titularDeLaCopa`). Mientras se juega no hay titular: «Junior lidera 3 a 0» repetía las tiras
 * (Juanjo 10-dic).
 */
export function titularDelMarcadorDeLaCopa(copa: CopaEnVivo): string | null {
  const { lados, marcador } = copa
  if (!lados || !marcador) return null
  const ventaja = (lado: LadoDeCopa) => {
    const otro = lado === 'A' ? 'B' : 'A'
    return `${puntosDeCopa(marcador.oficial[lado])} a ${puntosDeCopa(marcador.oficial[otro])}`
  }
  if (marcador.decidida === 'empate') return `Copa empatada ${ventaja('A')}`
  if (marcador.decidida) return `${lados[marcador.decidida].nombre} gana la copa ${ventaja(marcador.decidida)}`
  if (marcador.virtual || faltaQueResuelvaElComite(marcador)) return titularDeLaCopa(copa)
  return null
}

const ESPEJO: Record<HoleResult, HoleResult> = {
  won_a: 'won_b', won_b: 'won_a', conceded_a: 'conceded_b', conceded_b: 'conceded_a', halved: 'halved', not_played: 'not_played',
}

/** Los hoyos del match vistos desde el otro lado (b pasa a ser a): golpes, ventaja, resultado y signo del estado. */
export function hoyosEnEspejo(hoyos: readonly HoyoDelMatchEnVivo[]): HoyoDelMatchEnVivo[] {
  return hoyos.map((h) => ({
    ...h,
    golpesA: h.golpesB, golpesB: h.golpesA, recibeA: h.recibeB, recibeB: h.recibeA,
    resultado: ESPEJO[h.resultado], estado: h.estado === 0 ? 0 : -h.estado,
  }))
}

/** El lado de la copa de cada jugador del match; sin equipos, por su posición (a = primer equipo). */
export function ladoDelJugador(m: Pick<MatchEnVivo, 'a' | 'b'>, jugador: 'a' | 'b'): LadoDeCopa {
  return m[jugador].lado ?? (jugador === 'a' ? 'A' : 'B')
}

/**
 * El match con el jugador del primer equipo (Junior) a la izquierda, como la tabla JUNIOR | SENIOR. El motor
 * arma el match en el orden de la tarjeta, que puede venir al revés: acá se da vuelta todo (jugadores, líder,
 * golpes, resultado y signo del estado). Sin equipos o con los dos del mismo lado queda como viene.
 */
export function orientarMatch(m: MatchEnVivo): MatchEnVivo {
  if (!(m.a.lado === 'B' && m.b.lado === 'A')) return m
  return {
    ...m,
    a: m.b,
    b: m.a,
    lider: m.lider === 'a' ? 'b' : m.lider === 'b' ? 'a' : null,
    hoyos: hoyosEnEspejo(m.hoyos),
  }
}

/**
 * Quién va arriba (o ganó) en la fila del match, con el nombre corto del match (`apellidosDelMatch`): «Ross» sobre
 * «3 UP». Sin él la fila solo lo decía con color. `null` si van iguales, no ha salido o quedó sin terminar (sin
 * ganador: la fila no tiñe a nadie).
 */
export function quienVaArribaEnLaFila(m: MatchEnVivo): string | null {
  if (!m.lider || m.estado === 'sin_empezar' || m.estado === 'sin_terminar') return null
  return apellidosDelMatch(m.a.nombre, m.b.nombre)[m.lider]
}

/**
 * Nombre corto de cada jugador para el titular y la tabla: el apellido ("Pérez"); si los dos comparten apellido
 * (padre e hijo), el nombre de pila; si también, el nombre completo. No confundir con `nombresCortos` de
 * tabla-del-juego.ts (la Timba: primer nombre de N jugadores).
 */
export function apellidosDelMatch(a: string, b: string): { a: string; b: string } {
  // El apellido paterno de `partesDelNombre` (el mismo de la fila «J. Pérez»): nunca el materno ni el «Sr.».
  const pa = partesDelNombre(a)
  const pb = partesDelNombre(b)
  const distintos = (x: string, y: string) => x.toLowerCase() !== y.toLowerCase()
  const apellidoA = pa.apellido ?? pa.completo
  const apellidoB = pb.apellido ?? pb.completo
  if (distintos(apellidoA, apellidoB)) return { a: apellidoA, b: apellidoB }
  // Mismo apellido: padre e hijo con sufijo («Chadwick Sr.» / «Chadwick Jr.»); si no, el nombre de pila.
  const conSufijoA = pa.sufijo ? `${apellidoA} ${pa.sufijo}` : apellidoA
  const conSufijoB = pb.sufijo ? `${apellidoB} ${pb.sufijo}` : apellidoB
  if (distintos(conSufijoA, conSufijoB)) return { a: conSufijoA, b: conSufijoB }
  if (distintos(pa.pila, pb.pila)) return { a: pa.pila, b: pb.pila }
  return { a, b }
}

/**
 * Una letra por jugador para la tira del match sin equipos: la del apellido paterno, sin partícula ni sufijo. Si las
 * dos coinciden (padre e hijo, dos Ruiz), «A» y «B».
 */
export function inicialesDelMatch(a: string, b: string): { a: string; b: string } {
  // Del apellido paterno sin partícula ni sufijo («Chadwick Sr.» → C, no «S»; «de la Maza» → M, no «D»).
  const letra = (nombre: string) => ((partesDelNombre(nombre).apellido ?? nombre).trim().split(/\s+/).filter(Boolean).pop()?.[0] ?? '').toUpperCase()
  const la = letra(a)
  const lb = letra(b)
  return la && lb && la !== lb ? { a: la, b: lb } : { a: 'A', b: 'B' }
}

const terminado = (m: Pick<MatchEnVivo, 'estado'>) => matchDeCopaTerminado(m.estado)

/**
 * Columna central de la fila: el estado grande y, si hace falta, una línea debajo. En juego va solo el estado («1 UP»,
 * «AS»): sin «quedan N» (inbox 10-dic, Juanjo: sobraba; el avance está en el match abierto, «6 de 9 hoyos»).
 */
export function columnaDelMatch(m: MatchEnVivo): { principal: string; secundaria: string | null } {
  switch (m.estado) {
    // Debajo, la hora de salida del match («08:10»): lo primero que busca el jugador antes de partir (LB Open 10-dic).
    case 'sin_empezar': return { principal: 'Por salir', secundaria: horaDeSalidaEnChile(m.salida) }
    // Tarjeta cerrada a medio match: ya no queda nada por jugar; lo resuelve el comité.
    case 'sin_terminar': return { principal: 'Sin terminar', secundaria: `${m.jugados} de ${m.hoyos.length}` }
    case 'en_juego': return { principal: m.lider ? m.marcador : MATCH_IGUALADO, secundaria: null }
    case 'cerrado':
    case 'por_cerrar': {
      const principal = m.lider ? `Ganó ${m.marcador}` : 'Empate'
      if (m.estado === 'por_cerrar') return { principal, secundaria: 'Falta cerrar la tarjeta' }
      return { principal, secundaria: m.lider ? 'Final' : repartoDelEmpate(m) }
    }
  }
}

/** El empate reparte la mitad del valor del match a cada lado: «½ y ½», «1 y 1», «1½ y 1½». */
function repartoDelEmpate(m: Pick<MatchEnVivo, 'valor'>): string {
  const p = puntosDeCopa(puntosPorEmpate(m.valor))
  return `${p} y ${p}`
}

/** «½ punto», «1 punto», «1½ puntos». */
function puntosDelEmpateConPalabra(m: Pick<MatchEnVivo, 'valor'>): string {
  const n = puntosPorEmpate(m.valor)
  return `${puntosDeCopa(n)} ${n > 1 ? 'puntos' : 'punto'}`
}

/** Titular del match abierto: "1 UP Pérez" y debajo "6 de 9 hoyos" (sin «con 3 por jugar», inbox 10-dic). */
export function titularDelMatch(m: MatchEnVivo): { titular: string; detalle: string | null } {
  const cortos = apellidosDelMatch(m.a.nombre, m.b.nombre)
  const lider = m.lider ? cortos[m.lider] : null
  const avance = `${m.jugados} de ${m.hoyos.length} hoyos`
  if (m.estado === 'sin_empezar') {
    const hora = horaDeSalidaEnChile(m.salida)
    return { titular: 'Por salir', detalle: hora ? `Sale a las ${hora}` : null }
  }
  if (m.estado === 'sin_terminar') {
    return { titular: 'Sin terminar', detalle: `${lider ? `${m.marcador} ${lider}` : MATCH_IGUALADO} tras ${avance}` }
  }
  if (m.estado === 'en_juego') return { titular: lider ? `${m.marcador} ${lider}` : MATCH_IGUALADO, detalle: avance }
  const titular = lider ? `Ganó ${lider} ${m.marcador}` : `Empate, ${puntosDelEmpateConPalabra(m)} cada uno`
  return { titular, detalle: m.estado === 'por_cerrar' ? 'Falta cerrar la tarjeta' : 'Final' }
}

/** Texto del marcador con nombre, para el lector de pantalla: "Ana 2 UP", "Ana gana 3&2", "AS", "Empate". */
export function marcadorConNombre(m: MatchEnVivo): string {
  if (!m.marcador) return ''
  if (!m.lider) return terminado(m) ? 'Empate' : MATCH_IGUALADO
  const nombre = m.lider === 'a' ? m.a.nombre : m.b.nombre
  return terminado(m) ? `${nombre} gana ${m.marcador}` : `${nombre} ${m.marcador}`
}

/**
 * Lo que lee el lector de pantalla en la fila del match: los dos nombres, el estado con el nombre del líder y lo que
 * dice debajo. Un match sin terminar (tarjeta cerrada a medio match) dice «Sin terminar», nunca un marcador en juego.
 */
export function etiquetaDelMatch(m: MatchEnVivo): string {
  const valor = valorDelMatchEnFila(m)
  const conCapitan = (j: MatchEnVivo['a']) => (j.capitan ? `${j.nombre}, capitán` : j.nombre)
  const nombres = `${valor ? `${valor}. ` : ''}${conCapitan(m.a)} contra ${conCapitan(m.b)}.`
  if (m.estado === 'sin_terminar') {
    return `${nombres} Sin terminar tras ${m.jugados} de ${m.hoyos.length} hoyos, ${m.lider ? marcadorConNombre(m) : MATCH_IGUALADO}`
  }
  const { principal, secundaria } = columnaDelMatch(m)
  if (m.estado === 'sin_empezar') return `${nombres} ${principal}${secundaria ? `, sale a las ${secundaria}` : ''}`
  return `${nombres} ${marcadorConNombre(m) || principal}${secundaria ? `, ${secundaria}` : ''}`
}

/** Los hoyos del match en la forma de la vista de espectador de match play (MatchStrip / MatchDetailTable). */
export function hoyosDelDuelo(hoyos: readonly HoyoDelMatchEnVivo[]): HoyoDelDuelo[] {
  return hoyos.map((h) => ({
    numero: h.numero, par: h.par, grossA: h.golpesA, grossB: h.golpesB, strokesA: h.recibeA, strokesB: h.recibeB,
    netoA: null, netoB: null, result: h.resultado, matchState: h.estado, afterMatchEnd: h.trasElCierre,
  }))
}

/**
 * Marcador de la copa con nombres, el que va arriba primero: "Senior 4 – Junior 2". Null sin marcador. `proyectado`
 * suma también cómo va cada match en juego.
 */
export function marcadorDeLaCopaConNombres(
  copa: Pick<CopaEnVivo, 'lados' | 'marcador'>, cuenta: 'oficial' | 'proyectado' = 'oficial',
): string | null {
  const { lados, marcador } = copa
  if (!lados || !marcador) return null
  const puntos = marcador[cuenta]
  const orden: LadoDeCopa[] = puntos.B > puntos.A ? ['B', 'A'] : ['A', 'B']
  return orden.map((l) => `${lados[l].nombre} ${puntosDeCopa(puntos[l])}`).join(' – ')
}

/** "Pérez le ganó 3&2 a Ross", "Pérez y Ross, empate", con los nombres que se le pasan (completos o cortos). */
function resultadoConNombres(m: Pick<MatchEnVivo, 'lider' | 'marcador'>, nombres: { a: string; b: string }): string {
  if (!m.lider) return `${nombres.a} y ${nombres.b}, empate`
  return `${nombres[m.lider]} le ganó ${m.marcador} a ${nombres[m.lider === 'a' ? 'b' : 'a']}`
}

/**
 * Lo que dice de un match el aviso a quien sigue la copa: en juego, cómo va ("Pérez 2 UP", "Pérez vs Ross · AS"); al
 * decidirse, el resultado con nombres cortos; cerrada la tarjeta a medio match, "Pérez vs Ross · Sin terminar". Null
 * sin empezar: todavía no hay nada que contar.
 */
export function avisoDelMatch(original: MatchEnVivo): { texto: string; terminado: boolean } | null {
  const m = orientarMatch(original)
  if (m.estado === 'sin_empezar') return null
  const cortos = apellidosDelMatch(m.a.nombre, m.b.nombre)
  if (terminado(m)) return { texto: resultadoConNombres(m, cortos), terminado: true }
  if (m.estado === 'en_juego' && m.lider) return { texto: `${cortos[m.lider]} ${m.marcador}`, terminado: false }
  return { texto: `${cortos.a} vs ${cortos.b} · ${columnaDelMatch(m).principal}`, terminado: false }
}

/** Resultado de un match en una línea, Junior a la izquierda: "Pérez le ganó 3&2 a Ross", "Lamarca y Lamarca, empate". */
export function resultadoDelMatchEnLinea(original: MatchEnVivo): string {
  const m = orientarMatch(original)
  const valor = valorDelMatchEnFila(m)
  const grupo = valor ? `${m.grupo} (${valor})` : m.grupo
  const vs = `${m.a.nombre} vs ${m.b.nombre}`
  if (!terminado(m)) {
    const { principal } = columnaDelMatch(m)
    return `${grupo}: ${vs} · ${principal}`
  }
  const cierre = m.estado === 'por_cerrar' ? ' (falta cerrar la tarjeta)' : ''
  return `${grupo}: ${resultadoConNombres(m, { a: m.a.nombre, b: m.b.nombre })}${cierre}`
}

/**
 * Las líneas del resultado de la copa para compartir por WhatsApp (en vez del podio individual): el titular, el
 * marcador con nombres y cada match. Sin marcador (copa mal armada), solo los matches.
 */
export function lineasDeLaCopaParaCompartir(copa: CopaEnVivo): string[] {
  const titular = titularDeLaCopa(copa)
  const marcador = marcadorDeLaCopaConNombres(copa)
  // Con puntaje personalizado, cuánto vale la copa (si el titular no lo dice ya).
  const puntos = lineaDePuntosDeLaCopa(copa)
  const cabeza = [titular, marcador, puntos === titular ? null : puntos].filter((l): l is string => !!l)
  return [...cabeza, ...(cabeza.length > 0 ? [''] : []), ...copa.matches.map(resultadoDelMatchEnLinea)]
}
