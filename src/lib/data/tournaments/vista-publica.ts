// ─── Qué ve del board de torneo un espectador SIN sesión ─────────────────────
//
// Decisiones de producto (Juanjo, 08-oct-2026), sólo para el camino de ronda libre
// de /torneo/[slug] (los torneos legacy quedan como están, decisión 2):
//
//  1. "Solo bruto": sin sesión, en un torneo NETO se ve SOLO el resultado bruto.
//     Ni el neto, ni la posición neta, ni los puntos Stableford netos: de
//     cualquiera de ellos más el bruto se deduce el handicap (y de ahí el índice).
//  2. El handicap de un jugador con cuenta no se le muestra a un visor sin sesión.
//     Los invitados (índice tipeado en la tarjeta) sí, salvo en la vista bruta de
//     un torneo neto, donde su handicap más el bruto también daría el neto.
//
//  3. LB-5 (29-nov / CTO 1-dic): un torneo que publica su neto completo
//     (`torneoPublicaNetoCompleto`) le muestra el neto al visor sin sesión, pero el
//     hándicap personal de nadie (`ocultaHandicap`).
//
// Motivo (Juanjo, 27-oct-2026): ocultar el neto es para que la gente se registre,
// no por privacidad. El handicap es información pública, así que la base no lo
// oculta: anon sigue leyendo `ronda_libre_jugadores.handicap`.
//
// Todo se decide en el SERVIDOR: el dato que no corresponde ni siquiera viaja al
// cliente (las props de un componente cliente se leen en el HTML). El puntaje que
// sí viaja ya está calculado con el handicap real.

import type { Player } from '@/lib/golf-data'
import type { HcpConSesion } from '@/lib/data/ronda-libre-live-api'
import { formatLabel, modoDeJuego, type FormatoJuego, type ModoJuego } from '@/golf/core/rules'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import { isMatchPlayFormat, isSharedBallFormat } from '@/golf/formats'
import { esTarjetaDeInscripcionDeTorneo, handicapOcultoSinSesion, type FilaIndice } from '@/golf/ronda-libre/permisos'
import { esRondaDeEquiposDeClub, type HandicapOrigen } from '@/golf/ronda-libre/equipos-de-club'
import { COPY_CLASIFICACION_BRUTA } from '@/lib/vista-publica-copy'
import {
  construirRespuestaGWI, hoyosJugadosGWI, narrativaNeutraGWI, SIN_FILAS_DEL_VISOR,
  type GWIResponse, type JugadorGWIInput,
} from '@/golf/stats/gwi'
import type { TournamentLeaderboardContext } from '@/golf/leaderboard/types'
import type { DBRondaLibreJugador } from '@/app/torneo/[slug]/types'
import { buildLeaderboardFromRondaLibre } from '@/golf/leaderboard/build-from-ronda-libre'

export interface VistaPublica {
  /** Sin sesión, camino de ronda libre: no viaja nada neto. */
  sinNeto: boolean
  /** Además el torneo es neto: la clasificación pasa a ser la bruta. */
  soloBruto: boolean
  /**
   * Sin sesión, camino de ronda libre: el hándicap personal no viaja aunque el neto sí
   * (`publicaNetoCompleto`, decisión CTO 1-dic: el anónimo ve el neto del match, no el índice de nadie).
   */
  ocultaHandicap: boolean
  /**
   * Las filas INDIVIDUALES viajan solo en bruto: la vista bruta (`soloBruto`) y, sin sesión, un torneo neto que
   * publica su neto completo (LB-5, decisión CTO 1-dic, vuelta 3): ahí lo público es el neto DEL MATCH o del
   * equipo (copa, equipos), no el de cada jugador. Bruto y neto del mismo jugador juntos despejan su hándicap.
   * En match play neto por tarjetas de grupo, también con sesión (3-dic): el neto que vale es el del match.
   */
  filasSoloBruto: boolean
  /** Modo y formato con los que se ARMA lo que viaja (gross/stroke play en la vista bruta). Equipos y copa. */
  modo: ModoJuego
  formato: FormatoJuego
  /** Modo y formato de las filas individuales (`filasSoloBruto` → gross / stroke play). */
  modoFilas: ModoJuego
  formatoFilas: FormatoJuego
}

/**
 * Decisión D1 del LB Open (LB-5): el TORNEO cuyo neto se publica completo también al visor sin sesión.
 *  - Match play: el resultado ES el neto (un match neto publicado en bruto puede mostrar otro ganador).
 *  - Bola compartida (scramble, foursome): el hándicap es del equipo, no el índice de nadie, sea calculado o del
 *    comité (Juanjo, 02-dic: «Neto, igual que el Ryder»; antes solo si todos eran del comité). Las filas
 *    individuales igual viajan en bruto (`filasSoloBruto`).
 * Mejor bola no: cada jugador juega con su propio hándicap, y su neto lo despeja.
 */
export function torneoPublicaNetoCompleto(args: { formatoJuego: FormatoJuego | string | null | undefined }): boolean {
  return isMatchPlayFormat(args.formatoJuego) || isSharedBallFormat(args.formatoJuego)
}

/**
 * LB-5 en la TARJETA de un torneo (`/ronda-libre/[codigo]` y su ruta pública `/live`). Decisión de Juanjo 8-dic, «Neto
 * en copas»: quien abre la tarjeta de un match o de una pareja sin cuenta ve el resultado real en neto (estado del
 * match, ganador, golpes por hoyo), como en la ficha del torneo, pero no el índice de nadie.
 * Mismo predicado que la ficha (`torneoPublicaNetoCompleto`) sobre el formato de la tarjeta, que es el del torneo
 * (`formatoDeLaTarjetaDelGrupo`: un grupo de match play que no es un par anota stroke play y no entra). Solo tarjetas
 * armadas desde la inscripción (`esTarjetaDeInscripcionDeTorneo`): una ronda libre suelta sigue con la regla del 08-oct
 * (sin sesión, solo bruto). Si una tarjeta del torneo no llevara la marca, queda en bruto: el error es hacia el lado seguro.
 */
export function tarjetaPublicaNetoCompleto(ronda: {
  formato_juego?: string | null
  ronda_libre_jugadores: ReadonlyArray<Pick<FilaIndice, 'handicap_de_inscripcion'>>
}): boolean {
  return esTarjetaDeInscripcionDeTorneo(ronda.ronda_libre_jugadores) && torneoPublicaNetoCompleto({ formatoJuego: ronda.formato_juego })
}

export function vistaPublica(args: {
  visorConSesion: boolean
  caminoRondaLibre: boolean
  modoJuego: ModoJuego
  formatoJuego: FormatoJuego
  /** `torneoPublicaNetoCompleto` del torneo: el visor sin sesión ve lo mismo que uno con sesión. */
  publicaNetoCompleto?: boolean
}): VistaPublica {
  const ocultaHandicap = !args.visorConSesion && args.caminoRondaLibre
  const sinNeto = ocultaHandicap && !args.publicaNetoCompleto
  const soloBruto = sinNeto && args.modoJuego === 'neto'
  // Match play: en bruto para TODO visor. El match reparte la diferencia de hándicaps; un neto individual con el
  // hándicap completo mostraría otros golpes que los del match.
  const matchPorTarjetas = args.caminoRondaLibre && isMatchPlayFormat(args.formatoJuego)
  const filasSoloBruto = (ocultaHandicap || matchPorTarjetas) && args.modoJuego === 'neto'
  // Stableford neto sin neto = golpes brutos (los puntos netos delatan el handicap).
  const enBruto = (solo: boolean): FormatoJuego => (solo && args.formatoJuego === 'stableford' ? 'stroke_play' : args.formatoJuego)
  return {
    sinNeto,
    soloBruto,
    ocultaHandicap,
    filasSoloBruto,
    modo: soloBruto ? 'gross' : args.modoJuego,
    formato: enBruto(soloBruto),
    modoFilas: filasSoloBruto ? 'gross' : args.modoJuego,
    formatoFilas: enBruto(filasSoloBruto),
  }
}

/** Ids de jugador (`Player.id`) cuyo handicap no se le muestra a este visor. */
export function idsConHandicapOculto(
  jugadores: ReadonlyArray<{ id: string; handicap_oculto_sin_sesion?: boolean }>,
  visorConSesion: boolean,
): Set<string> {
  if (visorConSesion) return new Set()
  return new Set(jugadores.filter((j) => j.handicap_oculto_sin_sesion).map((j) => j.id))
}

/**
 * La respuesta del GWI tal como VIAJA a este visor: para los ids ocultos,
 * `breakdown.handicapInfo` y `volatilidad` en null y una narrativa neutra. Lleva el índice crudo (y la sigma, que sale de
 * él): sin esto, el panel "probabilidad de ganar" pintaba "HCP 18" de un jugador
 * con cuenta a un espectador sin sesión. El cálculo ya se hizo con el índice real.
 */
export function publicarGWIParaVisor(gwi: GWIResponse, ocultos: ReadonlySet<string>): GWIResponse {
  if (ocultos.size === 0) return gwi
  const hoyosRestantes = Math.max(gwi.totalHoyos - hoyosJugadosGWI(gwi.jugadores), 0)
  return {
    ...gwi,
    results: gwi.results.map((r) =>
      ocultos.has(r.id)
        ? {
            ...r,
            // Todo lo que sale del índice: el handicap y su sigma, el tramo de
            // volatilidad y las ramas de la narrativa por índice/sigma.
            // `winProbability` se queda (decisión de Juanjo, 09-oct).
            volatilidad: null,
            narrativa: narrativaNeutraGWI(hoyosRestantes),
            breakdown: { ...r.breakdown, handicapInfo: null },
          }
        : r,
    ),
  }
}

/**
 * Lo que viaja de cada jugador cuando el visor no tiene sesión: nunca el neto. En
 * la vista bruta de un torneo neto, tampoco los puntos ni el handicap de nadie.
 * Se ARMA con campos explícitos (no con `...p` menos algunos) para que un campo
 * nuevo del motor no se cuele por defecto.
 */
export function filaPublica(p: Player, vista: VistaPublica, ocultos: ReadonlySet<string>): Player {
  const hcpOculto = vista.filasSoloBruto || (p.id != null && ocultos.has(p.id))
  return {
    pos: p.pos,
    id: p.id,
    name: p.name,
    country: p.country,
    cat: p.cat,
    hcp: hcpOculto ? null : p.hcp,
    hcpDisplay: hcpOculto ? null : p.hcpDisplay,
    today: p.today,
    total: p.total,
    holes: p.holes,
    grossTotal: p.grossTotal,
    // Stableford GROSS: los puntos no dependen del handicap y se muestran.
    ...(vista.filasSoloBruto ? {} : { stablefordTotal: p.stablefordTotal }),
    status: p.status,
    scores: p.scores,
    latestRound: p.latestRound,
    claveEmpate: p.claveEmpate,
  }
}

export interface BoardPublicoRondaLibre {
  players: Player[]
  playersByGross: Player[]
  playersByNeto: Player[]
  gwiInputs: JugadorGWIInput[]
  /** Ids cuyo handicap no viaja a este visor (para `publicarGWIParaVisor`). */
  handicapOculto: ReadonlySet<string>
}

/**
 * El board de /torneo/[slug] (camino de ronda libre) tal como VIAJA al cliente
 * para este visor. Es lo que llama la página: los tests ejercitan esta misma
 * función, no una copia de su composición.
 *
 * En la vista bruta el ranking se ARMA en gross (orden y countback por golpes
 * brutos): es el mismo motor con otro modo, no un reordenamiento posterior.
 */
export function boardPublicoRondaLibre(
  jugadores: DBRondaLibreJugador[],
  ctx: TournamentLeaderboardContext,
  vista: VistaPublica,
): BoardPublicoRondaLibre {
  const out = buildLeaderboardFromRondaLibre(jugadores, { ...ctx, modoJuego: vista.modoFilas, formatoJuego: vista.formatoFilas })
  // Con sesión solo el match play neto llega con las filas en bruto: ni ranking neto ni GWI individual.
  if (!vista.ocultaHandicap) {
    return vista.filasSoloBruto
      ? { ...out, playersByNeto: [], gwiInputs: [], handicapOculto: new Set() }
      : { ...out, handicapOculto: new Set() }
  }
  // Sin sesión. Con el neto publicado completo (LB-5) el hándicap de NADIE viaja (tampoco de invitados): lo
  // público es el neto del match o del equipo (copa, equipos), no el de cada jugador.
  const ocultos: ReadonlySet<string> = vista.sinNeto ? idsConHandicapOculto(jugadores, false) : new Set(jugadores.map((j) => j.id))
  return {
    handicapOculto: ocultos,
    // Filas por `filaPublica` (campos explícitos): nunca el neto del jugador; en `filasSoloBruto`, en bruto.
    players: out.players.map((p) => filaPublica(p, vista, ocultos)),
    playersByGross: out.playersByGross.map((p) => filaPublica(p, vista, ocultos)),
    // Sin ranking neto: el toggle Gross/Neto no aparece.
    playersByNeto: [],
    // El GWI de un torneo neto modela el neto con el hándicap: no se publica con las filas en bruto.
    gwiInputs: vista.filasSoloBruto ? [] : out.gwiInputs,
  }
}

/**
 * El GWI del board público, listo para viajar: calculado con los inputs del board
 * (vacíos en la vista bruta) y con el handicap anulado en las filas ocultas. Es
 * lo que llama la página; los tests ejercitan esta misma función.
 */
export function gwiDelBoardPublico(
  board: Pick<BoardPublicoRondaLibre, 'gwiInputs' | 'handicapOculto'>,
  meta: { totalHoyos: number; modoJuego: ModoJuego; formatoJuego: FormatoJuego },
): GWIResponse {
  return publicarGWIParaVisor(construirRespuestaGWI(board.gwiInputs, meta, SIN_FILAS_DEL_VISOR), board.handicapOculto)
}

/**
 * Label del formato de las FILAS individuales para este visor: el REAL del torneo. Con las filas en bruto
 * (`filasSoloBruto`: la vista bruta y el match play neto, que publica solo el neto del match),
 * "<Formato> · Clasificación bruta" (no "Stroke Play Gross" sobre un Stableford, ni "Match Play Neto" sobre filas brutas).
 */
export function etiquetaDelFormato(vista: VistaPublica, formatoJuego: FormatoJuego, modoJuego: ModoJuego): string {
  // La Timba nunca muestra una clasificación bruta: sus puntos, también los de la vista sin sesión
  // (/juego/publico), ya vienen en su modalidad real (QA 18-nov).
  if (esJuegoConPlata(formatoJuego)) return formatLabel(formatoJuego, modoJuego)
  // Bola compartida (scramble, foursome): lo que se muestra es la tabla del EQUIPO, no filas individuales. Con el
  // neto publicado (copa Padre-Hijo sin sesión) esa tabla es neta: decir «Clasificación bruta» encima la contradice.
  const enBruto = isSharedBallFormat(formatoJuego) ? vista.soloBruto : vista.filasSoloBruto
  return enBruto ? `${formatLabel(formatoJuego)} · ${COPY_CLASIFICACION_BRUTA}` : formatLabel(formatoJuego, modoJuego)
}

/**
 * La vista pública de UNA ronda libre a partir de su fila: lo que ve un visor SIN
 * sesión. La usan las respuestas cacheadas (`/api/ronda-libre/[codigo]/live`,
 * `/api/en-vivo`) y el scorer cuando no puede leer el neto (`netoNoDisponible`).
 * Una fila sin `modo_juego` es gross (`modoDeJuego`), y sin `formato_juego`, stroke play.
 * Única fuente de cómo se lee la FILA (sin sus equipos). EXCEPCIÓN: una ronda de equipos de club
 * (`esRondaDeEquiposDeClub`, decisión de Juanjo 25-nov) se publica completa con el HCP del club, y eso solo lo
 * sabe quien lee los equipos: `datosRondaLibrePublicos` (vista en vivo). El feed `/api/en-vivo` no los lee y
 * todavía la publica solo bruto (follow-up).
 */
export function vistaPublicaDeRondaLibre(ronda: { modo_juego?: string | null; formato_juego?: string | null }): VistaPublica {
  return vistaPublica({
    visorConSesion: false,
    caminoRondaLibre: true,
    modoJuego: modoDeJuego(ronda.modo_juego),
    formatoJuego: (ronda.formato_juego ?? 'stroke_play') as FormatoJuego,
  })
}

/**
 * La vista en vivo de una RONDA LIBRE (`/ronda-libre/[codigo]`, ruta pública
 * cacheada `/api/ronda-libre/[codigo]/live`) viaja como datos CRUDOS (golpes +
 * handicap de tarjeta) y el navegador arma el ranking. Misma regla que el board de
 * torneo (`vistaPublica`): la respuesta pública es la de un visor SIN sesión.
 *  - Siempre: no se leen perfiles y no viaja el handicap de quien lo tiene oculto sin
 *    sesión (`handicapOcultoSinSesion`: cuenta con índice del perfil o inscrito de torneo):
 *    queda en `sinIndice` y su `handicap` va en null.
 *  - Ronda NETO (`soloBruto`): no viaja el handicap de NADIE (ni de invitados), ni
 *    course handicap, ni el handicap de equipo: con cualquiera de ellos más el bruto
 *    se deduce el neto.
 *  - Ronda de equipos de club (`esRondaDeEquiposDeClub`; decisión de Juanjo 25-nov, «ambos bien mostrados»): el
 *    espectador sin sesión ve gross Y neto con el HCP del club, y el ganador según la modalidad. Ese número lo da
 *    el club al equipo (vive en `ronda_equipos`), no es el índice de nadie: viaja. Los jugadores de la ronda (solo
 *    el creador, por estructura) no juegan con su índice, y su hándicap personal NO viaja.
 *  - Tarjeta de una copa (`tarjetaPublicaNetoCompleto`, Juanjo 8-dic «Neto en copas»): el neto completo, como la ficha
 *    del torneo. Viaja lo que puntúa (`courseHcpMap`) y el hándicap de la pareja; el índice y el HCP de la columna, no.
 *  - Timba libre (`personalizado`): no viaja el índice ni el hándicap de nadie, ni en gross; el
 *    propio llega por `/hcp` (la regla y su porqué están en `handicapsVisiblesParaElVisor`). El juego lo entrega
 *    ya calculado `/api/ronda-libre/[codigo]/juego` (puntos y golpes recibidos por hoyo).
 * `vista` le dice al navegador qué puede mostrar (sin neto; clasificación bruta en
 * `vista.modo`/`vista.formato`). El visor con sesión completa con su ruta privada.
 */
export function datosRondaLibrePublicos<B extends {
  ronda: { modo_juego?: string | null; formato_juego?: string | null; ronda_libre_jugadores: Array<FilaIndice> }
  courseHcpMap: Record<string, number>
  courseHcpCompletoMap?: Record<string, number>
  displayHcpMap: Record<string, number>
  sinIndice: string[]
  equipos: Array<{ handicap_equipo: number | null; handicap_equipo_juego?: number | null; handicap_origen?: HandicapOrigen | null }>
}>(b: B): B & { vista: VistaPublica } {
  if (esRondaDeEquiposDeClub(b.ronda.formato_juego, b.equipos)) {
    return {
      ...b,
      ronda: { ...b.ronda, ronda_libre_jugadores: b.ronda.ronda_libre_jugadores.map((j) => ({ ...j, handicap: null })) },
      courseHcpMap: {},
      courseHcpCompletoMap: {},
      displayHcpMap: {},
      sinIndice: [],
      // Todo a la vista: el neto sale del HCP del club, que viaja. El hándicap personal, no.
      vista: {
        ...vistaPublica({
          visorConSesion: true,
          caminoRondaLibre: true,
          modoJuego: modoDeJuego(b.ronda.modo_juego),
          formatoJuego: (b.ronda.formato_juego ?? 'stroke_play') as FormatoJuego,
        }),
        ocultaHandicap: true,
      },
    }
  }
  if (tarjetaPublicaNetoCompleto(b.ronda)) {
    // Copa (match o bola compartida de un torneo): viaja lo que PUNTÚA (`courseHcpMap`: los golpes del match o de la
    // pareja) y el hándicap de la pareja, que no es el índice de nadie. No viajan el índice de la fila, ni el HCP de la
    // columna (`displayHcpMap`), ni el course handicap completo (solo sirve al historial de quien anota).
    // `cargarRondaLibreEnVivo` ya calculó lo que puntúa con el índice de la inscripción (`indiceDeInscripcionPublico`).
    return {
      ...b,
      ronda: { ...b.ronda, ronda_libre_jugadores: b.ronda.ronda_libre_jugadores.map((j) => ({ ...j, handicap: null })) },
      courseHcpCompletoMap: {},
      displayHcpMap: {},
      vista: vistaPublica({
        visorConSesion: false,
        caminoRondaLibre: true,
        modoJuego: modoDeJuego(b.ronda.modo_juego),
        formatoJuego: (b.ronda.formato_juego ?? 'stroke_play') as FormatoJuego,
        publicaNetoCompleto: true,
      }),
    }
  }
  const vista = vistaPublicaDeRondaLibre(b.ronda)
  if (!vista.soloBruto && !esJuegoConPlata(b.ronda.formato_juego)) {
    // El hándicap de la fila de quien tiene oculto el suyo (inscrito de torneo con cuenta)
    // no viaja; su course handicap ya salió en `sinIndice` (`courseHandicapsDeRonda` con `null`).
    return {
      ...b,
      ronda: {
        ...b.ronda,
        ronda_libre_jugadores: b.ronda.ronda_libre_jugadores.map((j) => (handicapOcultoSinSesion(j) ? { ...j, handicap: null } : j)),
      },
      vista,
    }
  }
  return {
    ...b,
    ronda: { ...b.ronda, ronda_libre_jugadores: b.ronda.ronda_libre_jugadores.map((j) => ({ ...j, handicap: null })) },
    courseHcpMap: {},
    courseHcpCompletoMap: {},
    displayHcpMap: {},
    sinIndice: [],
    equipos: b.equipos.map((e) => ({ ...e, handicap_equipo: null, handicap_equipo_juego: null })),
    vista,
  }
}

/**
 * Timba libre (decisión de Juanjo, 27-oct-2026): `/hcp` y `/live` no le entregan a un visor con sesión el índice ni
 * el hándicap de juego de OTRO jugador. No es por privacidad (el hándicap no es dato privado) sino por espacio y
 * diseño: la Timba entrega su juego ya calculado por `GET /juego`; si el PR C muestra el HCP, se agrega a
 * `VistaDelJuego` (los golpes recibidos por hoyo ya viajan), sin reabrir `/hcp` ni `/live`. En una ronda `personalizado` quedan solo las entradas de los jugadores de la ronda que
 * son el propio visor (`user_id`); los rivales sin cuenta (`user_id` null, #581) nunca son el visor. En el resto
 * de los formatos, todo igual.
 */
export function handicapsVisiblesParaElVisor(
  h: Required<HcpConSesion>,
  ronda: { formato_juego?: string | null; ronda_libre_jugadores: ReadonlyArray<{ id: string; user_id?: string | null }> },
  visorId: string,
): Required<HcpConSesion> {
  if (!esJuegoConPlata(ronda.formato_juego)) return h
  const propios = new Set(ronda.ronda_libre_jugadores.filter(j => !!j.user_id && j.user_id === visorId).map(j => j.id))
  const solo = <T,>(m: Record<string, T>) => Object.fromEntries(Object.entries(m).filter(([id]) => propios.has(id)))
  return {
    courseHcpMap: solo(h.courseHcpMap),
    courseHcpCompletoMap: solo(h.courseHcpCompletoMap),
    displayHcpMap: solo(h.displayHcpMap),
    sinIndice: h.sinIndice.filter(id => propios.has(id)),
    handicapPorJugador: solo(h.handicapPorJugador),
    handicapPorEquipo: {},
    handicapJuegoPorEquipo: {},
    escalaDelHcpSinLeer: h.escalaDelHcpSinLeer,
  }
}
