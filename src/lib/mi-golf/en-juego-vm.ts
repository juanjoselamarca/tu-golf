/**
 * La franja «en juego · Ir» de Mi Golf (Resumen y Rondas): qué está en juego para el usuario y adónde lo lleva.
 * Pura: sin I/O, sin React; `ahora` entra por parámetro. Quién gana lo decide `elegirEnJuego` (la fuente única).
 */
import type { DatosMiGolf, RondaEnJuegoFila } from '@/lib/data/mi-golf'
import { elegirEnJuego, type CandidatoEnJuego } from '@/golf/ronda-libre/en-juego'
import { tarjetaQueLeToca, tarjetasAnotablesDelEvento } from '@/golf/torneo/tarjetas-anotables-del-evento'
import { enrichPlaying } from './dashboard-derive'
import { ERROR, aprobados, clubVM, type ClubVM } from './vm-comun'

export type EnJuegoVM =
  | { estado: 'error' }
  | { estado: 'nada' }
  | {
      estado: 'ok'; tipo: 'ronda'; id: string; codigo: string; club: ClubVM; formatoJuego: string | null; holes: number | null
      /** Anota la tarjeta en el scorer de grupo (`anotaLaRonda`). */
      anoto: boolean
      /** Anota su fila desde `/score` (`anotaSuFilaDesdeScore`). */
      anotaSuFila: boolean
    }
  | {
      /** `id`: el del torneo, o el de su tarjeta de grupo cuando la elegida fue la tarjeta (solo sirve de clave). */
      estado: 'ok'; tipo: 'torneo'; id: string; slug: string; nombre: string
      /**
       * Código de la tarjeta de grupo de este torneo que el usuario anota (una ronda en juego con `anoto` y ese torneo);
       * null = no anota ninguna (o no se pudo leer: entonces va a la vista en vivo, que nunca falla y desde la que también
       * se llega a anotar).
       */
      tarjetaQueAnoto: string | null
      /**
       * Código de la tarjeta de grupo SIN anotador único (`admin_mode` false) en la que el usuario anota su propia fila
       * desde `/score` (`anotaSuFilaDesdeScore`); null = no hay. Pesa menos que `tarjetaQueAnoto`.
       */
      tarjetaDeSuFila: string | null
    }
  | {
      /**
       * Anota tarjetas vivas en dos torneos del mismo evento (Ryder 1-9 y Padre-Hijo 10-18) y no se puede saber cuál le
       * toca (`tarjetaQueLeToca` → elegir): «Ir» lleva a la portada del evento, que muestra un botón por tarjeta.
       */
      estado: 'ok'; tipo: 'evento'; id: string; slug: string; nombre: string
    }

const candidatoDeRonda = (r: RondaEnJuegoFila): CandidatoEnJuego =>
  ({ tipo: 'ronda', id: r.id, codigo: r.codigo, courseName: r.courseName, estado: r.estado, fecha: r.fecha, anoto: r.anoto })

/** Sigue en juego (`elegirEnJuego`: el mismo umbral de vigencia de la franja). */
const vigente = (r: RondaEnJuegoFila, ahora: Date) => elegirEnJuego([candidatoDeRonda(r)], ahora) != null

/**
 * Solo las de la fecha más reciente: una tarjeta de un día anterior que nadie cerró nunca manda si ya hay una de un día
 * posterior. Las sin fecha cuentan por su estado (se quedan).
 */
function delUltimoDia(filas: readonly RondaEnJuegoFila[]): RondaEnJuegoFila[] {
  const ultima = filas.reduce<string | null>((max, r) => (r.fecha && (!max || r.fecha > max) ? r.fecha : max), null)
  return ultima ? filas.filter((r) => !r.fecha || r.fecha === ultima) : [...filas]
}

/** La más reciente de esas (`elegirEnJuego`), o null. */
function masReciente(filas: readonly RondaEnJuegoFila[], ahora: Date): RondaEnJuegoFila | null {
  const elegida = elegirEnJuego(filas.map(candidatoDeRonda), ahora)
  return elegida ? filas.find((r) => r.id === elegida.id) ?? null : null
}

/**
 * Las tarjetas en juego de ese torneo donde el usuario anota (una sola regla para las dos ramas de la franja). Cada
 * una sale de `elegirEnJuego` (mismo umbral de vigencia y misma preferencia por la más reciente): una tarjeta vieja que
 * nadie cerró nunca le gana a la de hoy.
 * - `tarjetaQueAnoto`: la vigente más reciente que el usuario anota entera.
 * - `tarjetaDeSuFila`: la vigente más reciente donde JUEGA sin anotarla (un jugador juega una sola tarjeta por ronda del
 *   torneo); si en esa se anota la propia fila desde `/score`, esa. Si no, null (aunque una tarjeta anterior lo permita).
 */
function tarjetasDelTorneo(rondas: readonly RondaEnJuegoFila[], slug: string, ahora: Date): { tarjetaQueAnoto: string | null; tarjetaDeSuFila: string | null } {
  const delTorneo = delUltimoDia(rondas.filter((r) => r.torneo?.slug === slug && vigente(r, ahora)))
  const queAnota = masReciente(delTorneo.filter((r) => r.anoto), ahora)
  const dondeJuega = masReciente(delTorneo.filter((r) => !r.anoto), ahora)
  return {
    tarjetaQueAnoto: queAnota?.codigo ?? null,
    tarjetaDeSuFila: dondeJuega?.anotaSuFila ? dondeJuega.codigo : null,
  }
}

type TorneoDeLaFila = NonNullable<RondaEnJuegoFila['torneo']>

/**
 * Quien anota tarjetas vivas en más de un torneo (Ryder 1-9 y Padre-Hijo 10-18 el mismo día): `elegirEnJuego` no
 * puede desempatar (mismo rango, misma fecha: quedaría al azar por id). Decide la regla canónica del evento
 * (`tarjetasAnotablesDelEvento` + `tarjetaQueLeToca`, la misma de la portada y del en vivo): solo cuentan los torneos
 * que todavía aceptan golpes; con una, esa; con varias del mismo evento, a elegir en su portada.
 * null = una sola tarjeta (o ninguna, o torneos de eventos distintos): manda `elegirEnJuego`.
 */
function queLeTocaAnotar(rondas: readonly RondaEnJuegoFila[], ahora: Date):
  { tipo: 'una'; torneo: TorneoDeLaFila } | { tipo: 'elegir'; evento: NonNullable<TorneoDeLaFila['evento']> } | null {
  const vivas = delUltimoDia(rondas.filter((r) => r.anoto && r.torneo && vigente(r, ahora)))
  const torneos = [...new Map(vivas.map((r) => [r.torneo!.slug, r.torneo!])).values()]
  if (torneos.length < 2) return null
  // Una pantalla por torneo: dentro de un torneo, la tarjeta la elige `tarjetasDelTorneo` (la más reciente).
  const anotables = tarjetasAnotablesDelEvento(torneos.map((t) => ({ torneoSlug: t.slug, torneo: t })), torneos)
  const toca = tarjetaQueLeToca(anotables, null)
  if (toca.tipo === 'una') return { tipo: 'una', torneo: toca.tarjeta.torneo }
  if (toca.tipo === 'ninguna') return null
  const evento = anotables[0].torneo.evento
  return evento && anotables.every((a) => a.torneo.evento?.slug === evento.slug) ? { tipo: 'elegir', evento } : null
}

/** La franja de un torneo: su nombre y adónde lleva «Ir» según el rol (`tarjetasDelTorneo`). */
function franjaDelTorneo(id: string, slug: string, nombre: string, rondas: readonly RondaEnJuegoFila[], ahora: Date): EnJuegoVM {
  return { estado: 'ok', tipo: 'torneo', id, slug, nombre, ...tarjetasDelTorneo(rondas, slug, ahora) }
}

/**
 * La franja «en juego · Ir» (Resumen y Rondas). Lo que sí se leyó se ofrece; si no hay
 * nada en juego pero alguna fuente falló, no se sabe: error, no "nada".
 */
export function enJuegoVM(datos: DatosMiGolf, ahora: Date): EnJuegoVM {
  const rondas = datos.rondasEnJuego.ok ? datos.rondasEnJuego.data : []
  const candidatos: CandidatoEnJuego[] = [
    ...rondas.map(candidatoDeRonda),
    ...(datos.torneosQueJuego.ok ? enrichPlaying(aprobados(datos.torneosQueJuego.data), ahora.getTime()) : []).map(
      (t): CandidatoEnJuego => ({ tipo: 'torneo', id: t.id, slug: t.slug, nombre: t.name, estado: t.estado })),
  ]
  const elegido = elegirEnJuego(candidatos, ahora)
  if (!elegido) return datos.rondasEnJuego.ok && datos.torneosQueJuego.ok ? { estado: 'nada' } : ERROR
  const fila = elegido.tipo === 'ronda' ? rondas.find((r) => r.id === elegido.id) : undefined
  // Ganó una tarjeta de torneo que anota (la de la fecha más reciente: lo de un día anterior ya perdió en
  // `elegirEnJuego`): si ese día anota en más de un torneo, decide la regla del evento.
  if (fila?.anoto && fila.torneo) {
    const toca = queLeTocaAnotar(rondas, ahora)
    if (toca?.tipo === 'elegir') return { estado: 'ok', tipo: 'evento', id: toca.evento.slug, slug: toca.evento.slug, nombre: toca.evento.nombre }
    if (toca?.tipo === 'una') return franjaDelTorneo(elegido.id, toca.torneo.slug, toca.torneo.nombre, rondas, ahora)
  }
  if (elegido.tipo === 'torneo') return franjaDelTorneo(elegido.id, elegido.slug, elegido.nombre, rondas, ahora)
  // La tarjeta de un grupo de torneo (`materializeGroupScorecard` pone a cada inscrito en ella) es el torneo: su nombre
  // en la franja y, si no la anota, el en vivo del torneo — nunca la tarjeta del grupo como si fuera una ronda libre.
  if (fila?.torneo) return franjaDelTorneo(elegido.id, fila.torneo.slug, fila.torneo.nombre, rondas, ahora)
  return {
    estado: 'ok', tipo: 'ronda', id: elegido.id, codigo: elegido.codigo, club: clubVM(elegido.courseName, fila?.clubIdFedegolf),
    formatoJuego: fila?.formatoJuego ?? null, holes: fila?.holes ?? null, anoto: elegido.anoto, anotaSuFila: fila?.anotaSuFila ?? false,
  }
}
