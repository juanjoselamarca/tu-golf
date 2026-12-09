/**
 * La franja «en juego · Ir» de Mi Golf (Resumen y Rondas): qué está en juego para el usuario y adónde lo lleva.
 * Pura: sin I/O, sin React; `ahora` entra por parámetro. Quién gana lo decide `elegirEnJuego` (la fuente única).
 */
import type { DatosMiGolf, RondaEnJuegoFila } from '@/lib/data/mi-golf'
import { elegirEnJuego, type CandidatoEnJuego } from '@/golf/ronda-libre/en-juego'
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

/**
 * Las tarjetas en juego de ese torneo donde el usuario anota (una sola regla para las dos ramas de la franja). Cada
 * una sale de `elegirEnJuego` (mismo umbral de vigencia y misma preferencia por la más reciente): una tarjeta vieja que
 * nadie cerró nunca le gana a la de hoy.
 * - `tarjetaQueAnoto`: la vigente más reciente que el usuario anota entera.
 * - `tarjetaDeSuFila`: la vigente más reciente donde JUEGA sin anotarla (un jugador juega una sola tarjeta por ronda del
 *   torneo); si en esa se anota la propia fila desde `/score`, esa. Si no, null (aunque una tarjeta anterior lo permita).
 */
function tarjetasDelTorneo(rondas: readonly RondaEnJuegoFila[], slug: string, ahora: Date): { tarjetaQueAnoto: string | null; tarjetaDeSuFila: string | null } {
  const vigentes = rondas.filter((r) => r.torneo?.slug === slug && elegirEnJuego([candidatoDeRonda(r)], ahora))
  // Solo cuenta la fecha más reciente del torneo: una tarjeta de una ronda anterior que nadie cerró (la anotara entera
  // o solo su fila) nunca manda al scorer si ya hay una de un día posterior.
  const ultimaFecha = vigentes.reduce<string | null>((max, r) => (r.fecha && (!max || r.fecha > max) ? r.fecha : max), null)
  const delTorneo = ultimaFecha ? vigentes.filter((r) => !r.fecha || r.fecha === ultimaFecha) : vigentes
  const masReciente = (filas: readonly RondaEnJuegoFila[]) => {
    const elegida = elegirEnJuego(filas.map(candidatoDeRonda), ahora)
    return elegida ? filas.find((r) => r.id === elegida.id) ?? null : null
  }
  const queAnota = masReciente(delTorneo.filter((r) => r.anoto))
  const dondeJuega = masReciente(delTorneo.filter((r) => !r.anoto))
  return {
    tarjetaQueAnoto: queAnota?.codigo ?? null,
    tarjetaDeSuFila: dondeJuega?.anotaSuFila ? dondeJuega.codigo : null,
  }
}

const candidatoDeRonda = (r: RondaEnJuegoFila): CandidatoEnJuego =>
  ({ tipo: 'ronda', id: r.id, codigo: r.codigo, courseName: r.courseName, estado: r.estado, fecha: r.fecha, anoto: r.anoto })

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
  if (elegido.tipo === 'torneo') {
    return { estado: 'ok', tipo: 'torneo', id: elegido.id, slug: elegido.slug, nombre: elegido.nombre, ...tarjetasDelTorneo(rondas, elegido.slug, ahora) }
  }
  const fila = rondas.find((r) => r.id === elegido.id)
  // La tarjeta de un grupo de torneo (`materializeGroupScorecard` pone a cada inscrito en ella) es el torneo: su nombre
  // en la franja y, si no la anota, el en vivo del torneo — nunca la tarjeta del grupo como si fuera una ronda libre.
  if (fila?.torneo) {
    return {
      estado: 'ok', tipo: 'torneo', id: elegido.id, slug: fila.torneo.slug, nombre: fila.torneo.nombre,
      ...tarjetasDelTorneo(rondas, fila.torneo.slug, ahora),
    }
  }
  return {
    estado: 'ok', tipo: 'ronda', id: elegido.id, codigo: elegido.codigo, club: clubVM(elegido.courseName, fila?.clubIdFedegolf),
    formatoJuego: fila?.formatoJuego ?? null, holes: fila?.holes ?? null, anoto: elegido.anoto, anotaSuFila: fila?.anotaSuFila ?? false,
  }
}

