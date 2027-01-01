// La imagen del resultado de una ronda libre, a partir de la MISMA tabla que se ve en pantalla (`buildLeaderboard`,
// `rankTeams`, `buildMatchResult`, `armarTablaDelSkins`): nunca recalcula posiciones ni golpes (#1277, #1294).
import { formatLabel, formatOverUnder } from '@/golf/core/rules'
import { etiquetaDeMitad, hoyosDeLaRonda, hoyosPorNumero } from '@/golf/core/hoyos-jugados'
import { esPrimerLugar, etiquetasDePosicion } from '@/golf/core/posiciones'
import { formatearHandicap } from '@/golf/handicap-index-range'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import { ganadorDelHoyo, inicialesDelDuelo, type MatchResult } from '@/golf/formats/match-play'
import { juegaContraElPar, posicionesDeEquiposRondaLibre, sinGanadorNeto } from '@/golf/ronda-libre/resultado-de-equipos'
import { cifraDeSkins, type TablaDelSkins } from '@/golf/ronda-libre/tabla-del-skins'
import { nombresCortos } from '@/golf/ronda-libre/tabla-del-juego'
import {
  conMenos, marcaDelHoyo, SIN_DATO, subtituloDeLaImagen, TITULO_FINAL,
  type FilaDeLaImagen, type HoyoDeLaImagen, type ImagenDelResultado, type LadoDelDuelo, type MitadDeLaImagen,
} from '@/golf/share/imagen-del-resultado'
import type { HcpAMostrar } from '@/lib/data/ronda-libre-live-api'
import { golpesDeLaTarjeta, posicionesDelLeaderboard, type LeaderboardEntry } from '@/lib/ronda/leaderboard'
import type { TeamShareRow } from '@/lib/ronda/team-ranking'
import type { ModoJuego, RondaLibre } from '@/types/ronda'

type RondaDeLaImagen = Pick<RondaLibre, 'course_name' | 'formato_juego' | 'modo_juego' | 'holes' | 'hoyo_inicio'>

interface Base {
  ronda: RondaDeLaImagen
  fecha: string
  hcpAMostrar: HcpAMostrar
}

const vsPar = (n: number): string => conMenos(formatOverUnder(n))

function hcpDe(hcpAMostrar: HcpAMostrar, id: string): string {
  const hcp = hcpAMostrar(id)
  return typeof hcp === 'number' ? formatearHandicap(hcp) : SIN_DATO
}

/** El rótulo del vs par: «−2 sobre par» no se dice. */
const rotuloVsPar = (valores: readonly number[]): string => (valores.some(v => v < 0) ? 'Vs par' : 'Sobre par')

/** Los hoyos que jugaron todos, o null si llevan distinta cantidad (entonces cada fila dice los suyos). */
function hoyosEnComun(filas: readonly { holesPlayed: number }[]): number | null {
  return filas.every(f => f.holesPlayed === filas[0].holesPlayed) ? filas[0].holesPlayed : null
}

/** La tarjeta por mitades, en orden de número de hoyo, como la de papel. */
export function tarjetaDeLaImagen(
  scores: Readonly<Record<string, number | null | undefined>>, hoyos: readonly number[], parMap: Readonly<Record<number, number>>,
): MitadDeLaImagen[] {
  const numeros = hoyosPorNumero(hoyos)
  const mitades = [numeros.slice(0, 9), numeros.slice(9, 18)].filter(m => m.length > 0)
  return mitades.map((mitad): MitadDeLaImagen => {
    const celdas = mitad.map((numero): HoyoDeLaImagen => {
      const par = parMap[numero] ?? null
      const score = scores[String(numero)] || null
      return { numero, par, score, marca: marcaDelHoyo(score, par) }
    })
    return {
      rotulo: etiquetaDeMitad(mitad),
      hoyos: celdas,
      par: celdas.every(c => c.par != null) ? celdas.reduce((t, c) => t + (c.par ?? 0), 0) : null,
      score: celdas.reduce((t, c) => t + (c.score ?? 0), 0),
    }
  })
}

/** Stroke play y stableford. null: nadie clasificado, no hay resultado que mostrar. */
export function imagenIndividual({ ronda, fecha, hcpAMostrar, leaderboard, parMap }: Base & {
  leaderboard: readonly LeaderboardEntry[]
  parMap: Readonly<Record<number, number>>
}): ImagenDelResultado | null {
  // Timba libre y Skins no se ordenan por golpes: serían un ganador falso.
  if (esJuegoConPlata(ronda.formato_juego)) return null
  // El match se gana por hoyos (`imagenDelMatch`): sin el par de la cancha no hay resultado, y los golpes dirían otro.
  if (ronda.formato_juego === 'match_play') return null
  const posiciones = posicionesDelLeaderboard(leaderboard, ronda.formato_juego)
  const jugaron = leaderboard.map((j, i) => ({ j, posicion: posiciones[i] })).filter(({ j }) => j.holesPlayed > 0)
  if (!jugaron.some(({ posicion }) => posicion != null)) return null

  const neto = ronda.modo_juego === 'neto'
  const stableford = ronda.formato_juego === 'stableford'
  const hayCancha = Object.keys(parMap).length > 0
  const hoyos = hoyosDeLaRonda(ronda.hoyo_inicio, ronda.holes)
  const comunes = hoyosEnComun(jugaron.map(({ j }) => j))
  const solo = leaderboard.length === 1
  const cortos = nombresCortos(jugaron.map(({ j }) => j.nombre))
  const gross = (j: LeaderboardEntry) => golpesDeLaTarjeta(j.scores, hoyos)
  // Con distinta cantidad de hoyos los golpes no se comparan: manda el vs par, que es lo que ordena la tabla.
  const porVsPar = comunes == null && !stableford && hayCancha
  const conSobrePar = !neto && !stableford && hayCancha && !porVsPar

  const columnas = [
    ...(neto ? ['HCP'] : []),
    ...(comunes == null ? ['Hoyos'] : []),
    ...(conSobrePar ? [rotuloVsPar(jugaron.map(({ j }) => j.vsParGross))] : []),
    ...((neto || stableford) && comunes != null ? ['Gross'] : []),
    stableford ? 'Puntos' : neto ? 'Neto' : porVsPar ? 'Vs par' : 'Gross',
  ]
  const principal = (j: LeaderboardEntry): string => {
    if (j.sinIndice) return SIN_DATO
    if (stableford) return String(j.stablefordPts)
    if (porVsPar) return vsPar(j.vsPar)
    // Neto: los golpes anotados menos los que recibió en esos hoyos.
    return String(gross(j) + j.vsPar - j.vsParGross)
  }
  const filas = jugaron.map(({ j, posicion }, i): FilaDeLaImagen => ({
    id: j.id,
    posicion: solo ? null : posicion,
    nombres: [j.nombre],
    detalle: null,
    corto: cortos[i],
    valores: [
      ...(neto ? [hcpDe(hcpAMostrar, j.id)] : []),
      ...(comunes == null ? [String(j.holesPlayed)] : []),
      ...(conSobrePar ? [vsPar(j.vsParGross)] : []),
      ...((neto || stableford) && comunes != null ? [String(gross(j))] : []),
      principal(j),
    ],
    gana: esPrimerLugar(posicion),
  }))
  return {
    club: ronda.course_name, fecha, titulo: TITULO_FINAL,
    subtitulo: subtituloDeLaImagen(stableford ? formatLabel(ronda.formato_juego, ronda.modo_juego) : null, comunes ?? ronda.holes),
    columnas, filas,
    tarjeta: solo && ronda.holes <= 18 ? tarjetaDeLaImagen(jugaron[0].j.scores, hoyos, parMap) : null,
  }
}

/** Match play, cara a cara como la vista del espectador: cada uno en su lado y el resultado al medio. */
export function imagenDelMatch({ ronda, fecha, hcpAMostrar, jugadores, match }: Base & {
  jugadores: readonly { id: string; nombre: string }[]
  match: MatchResult
}): ImagenDelResultado | null {
  if (jugadores.length !== 2 || match.holesPlayed === 0) return null
  const iniciales = inicialesDelDuelo(jugadores[0].nombre, jugadores[1].nombre)
  const lado = (i: 0 | 1): LadoDelDuelo => {
    const { id, nombre } = jugadores[i]
    const hcp = ronda.modo_juego === 'neto' ? hcpAMostrar(id) : null
    return {
      nombre,
      inicial: iniciales[i],
      detalle: typeof hcp === 'number' ? `HCP ${formatearHandicap(hcp)}` : null,
      ganados: i === 0 ? match.holesWonA : match.holesWonB,
      adelante: i === 0 ? match.state > 0 : match.state < 0,
    }
  }
  return {
    club: ronda.course_name, fecha,
    titulo: match.isFinished ? TITULO_FINAL : 'Sin definir',
    subtitulo: subtituloDeLaImagen(formatLabel(ronda.formato_juego, ronda.modo_juego), ronda.holes),
    columnas: [], filas: [], tarjeta: null,
    duelo: {
      lados: [lado(0), lado(1)],
      // Cerrada a la fuerza antes de definirse: se dice cómo iba, sin ganador.
      marcador: match.state === 0 ? 'AS' : match.isFinished ? match.display : `${Math.abs(match.state)} UP`,
      empates: match.holesHalved,
      hoyos: match.holes.filter(h => !h.afterMatchEnd && h.result !== 'not_played').map(h => ({ numero: h.numero, gana: ganadorDelHoyo(h) })),
    },
  }
}

/** Best ball, scramble y foursome, desde el ranking de equipos. null: ningún equipo anotó. */
export function imagenDeEquipos({ ronda, fecha, equipos }: Omit<Base, 'hcpAMostrar'> & {
  equipos: readonly TeamShareRow[]
}): ImagenDelResultado | null {
  const posiciones = posicionesDeEquiposRondaLibre(equipos)
  const jugaron = equipos.map((e, i) => ({ e, posicion: posiciones[i] })).filter(({ e }) => e.holesPlayed > 0)
  if (jugaron.length === 0) return null

  const neto = ronda.modo_juego === 'neto'
  // Falta el hándicap de un equipo: podía dar vuelta el resultado, así que no hay puestos ni ganador.
  const sinGanador = neto && sinGanadorNeto(equipos)
  const unoSolo = juegaContraElPar(equipos.length)
  const comunes = hoyosEnComun(jugaron.map(({ e }) => e))
  const columnas = [
    ...(comunes == null ? ['Hoyos'] : neto ? ['Gross'] : [rotuloVsPar(jugaron.map(({ e }) => e.diffGross))]),
    neto ? 'Neto' : comunes == null ? 'Vs par' : 'Gross',
  ]
  const filas = jugaron.map(({ e, posicion }): FilaDeLaImagen => {
    const nombrados = e.jugadores.length === 1 || e.jugadores.length === 2
    return {
      id: e.id,
      posicion: unoSolo || sinGanador ? null : posicion,
      nombres: nombrados ? e.jugadores : [e.nombre],
      // También el de club, que llega sin integrantes.
      esEquipo: !nombrados,
      detalle: e.jugadores.length > 2 ? nombresCortos(e.jugadores).join(', ') : null,
      corto: nombrados ? nombresCortos(e.jugadores).join(' y ') : e.nombre,
      valores: [
        comunes == null ? String(e.holesPlayed) : neto ? String(e.gross) : vsPar(e.diffGross),
        neto && e.sinHandicap ? SIN_DATO : comunes == null ? vsPar(e.diff) : String(e.score),
      ],
      gana: !sinGanador && esPrimerLugar(posicion),
    }
  })
  return {
    club: ronda.course_name, fecha, titulo: sinGanador ? 'Sin ganador neto' : TITULO_FINAL,
    subtitulo: sinGanador
      ? 'Falta un hándicap'
      : subtituloDeLaImagen(formatLabel(ronda.formato_juego, ronda.modo_juego), comunes ?? ronda.holes),
    columnas, filas, tarjeta: null,
  }
}

/** Skins: solo los skins, sin plata (Juanjo, 31-dic-2026). La liquidación queda en la ronda. */
export function imagenDelSkins({ cancha, fecha, holes, nombres, hcpAMostrar, tabla }: {
  cancha: string
  fecha: string
  holes: number
  nombres: Readonly<Record<string, string>>
  hcpAMostrar: HcpAMostrar
  tabla: TablaDelSkins
}): ImagenDelResultado | null {
  if (tabla.bloqueada || tabla.filas.length === 0) return null
  const neto = tabla.modo === 'neto'
  // Con hoyos sin resolver, o si nadie ganó un skin, no hay ganador que destacar.
  const hayGanador = tabla.definitivo && tabla.skinsCobrados > 0
  const posiciones = etiquetasDePosicion(tabla.filas, (a, b) => a.puesto === b.puesto)
  const cortos = nombresCortos(tabla.filas.map(f => nombres[f.jugadorId] ?? ''))
  return {
    club: cancha, fecha,
    titulo: tabla.definitivo ? TITULO_FINAL : 'Hoyos sin resolver',
    subtitulo: subtituloDeLaImagen(null, holes),
    columnas: [...(neto ? ['HCP'] : []), 'Skins'],
    filas: tabla.filas.map((f, i): FilaDeLaImagen => ({
      id: f.jugadorId,
      posicion: hayGanador ? posiciones[i] : null,
      nombres: [nombres[f.jugadorId] ?? ''],
      detalle: null,
      corto: cortos[i],
      valores: [...(neto ? [hcpDe(hcpAMostrar, f.jugadorId)] : []), cifraDeSkins(f.skins)],
      gana: hayGanador && f.puesto === 1,
    })),
    tarjeta: null,
  }
}

/** La tarjeta de un jugador al cerrar su ronda en el scorer: la imagen de «jugué solo», también si jugó con otros. */
export function imagenDeMiTarjeta({ ronda, fecha, nombre, resultado, parMap, puntos, modo }: {
  ronda: RondaDeLaImagen
  fecha: string
  nombre: string
  /** El mismo de la pantalla: la tarjeta guardada, con sus hoyos estimados. */
  resultado: { gross: number; totalPar: number; golpes: Readonly<Record<number, number>> }
  parMap: Readonly<Record<number, number>>
  /** Puntos stableford; null fuera de stableford. */
  puntos: number | null
  modo: ModoJuego
}): ImagenDelResultado {
  const hoyos = hoyosDeLaRonda(ronda.hoyo_inicio, ronda.holes)
  const { gross, totalPar, golpes } = resultado
  const jugados = hoyos.filter(h => (golpes[h] ?? 0) > 0)
  // Con un par supuesto no hay «sobre par» que mostrar.
  const hayPar = jugados.length > 0 && jugados.every(h => parMap[h] != null)
  const diff = gross - totalPar
  return {
    club: ronda.course_name, fecha,
    titulo: jugados.length < hoyos.length ? 'Mi tarjeta' : TITULO_FINAL,
    subtitulo: subtituloDeLaImagen(puntos != null ? formatLabel(ronda.formato_juego, modo) : null, jugados.length),
    columnas: puntos != null ? ['Gross', 'Puntos'] : hayPar ? [rotuloVsPar([diff]), 'Gross'] : ['Gross'],
    filas: [{
      id: 'mi-tarjeta', posicion: null, nombres: [nombre], detalle: null, corto: nombresCortos([nombre])[0],
      valores: puntos != null ? [String(gross), String(puntos)] : hayPar ? [vsPar(diff), String(gross)] : [String(gross)],
      gana: true,
    }],
    tarjeta: ronda.holes <= 18 ? tarjetaDeLaImagen(golpes, hoyos, parMap) : null,
  }
}
