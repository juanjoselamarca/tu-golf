// «Hoy juegas» del Inicio (`/`): quien entra con sesión y juega hoy un torneo encuentra arriba la entrada directa
// (LB Open 12-dic: la portada nueva era solo marketing y el jugador no tenía cómo llegar a su torneo desde ahí).
//  - Torneo de un evento de dos formatos → la portada del evento (la misma que llega por WhatsApp: al anotador lo
//    lleva solo a su tarjeta). Los dos torneos del evento son UNA entrada.
//  - Torneo suelto en juego → su en vivo; todavía sin empezar → su ficha.
// Regla pura; los datos los trae `fetchTorneosDeHoy` (src/lib/data/hoy-juegas.ts).

import { diasHastaFecha, estadoDelTorneo, torneoEnVivo } from '../tournament-live-status'
import { ETIQUETA_VER_EN_VIVO, rutaDeLaFichaDelTorneo, rutaDelEvento, rutaEnVivoDelTorneo } from './entrada-del-evento'

/** Un torneo en que quien mira está inscrito y aprobado, con lo que la entrada necesita. */
export interface TorneoDeHoy {
  id: string
  slug: string
  name: string
  status: string | null
  date_start: string | null
  date_end: string | null
  /** El evento de dos formatos en que está; null = torneo suelto. */
  evento: { slug: string; nombre: string } | null
  /** ISO de la primera salida del torneo (`tee_time` más temprano); null si sus grupos no tienen hora. */
  primeraSalida: string | null
  /** ISO de la salida del grupo de quien mira; null si no tiene grupo con hora. */
  tuSalida: string | null
}

/** La hora que muestra la entrada: la del jugador (`propia`) o, si no la tiene, la primera del torneo. */
export interface SalidaDeHoy {
  hora: string
  propia: boolean
}

export interface EntradaDeHoy {
  /** Única por entrada: `evento:<slug>` o `torneo:<slug>`. */
  clave: string
  /** El nombre del evento, o el del torneo suelto. */
  nombre: string
  href: string
  etiqueta: string
  /** Algún torneo de la entrada ya se sigue en vivo. */
  enJuego: boolean
  /** La salida del jugador (la más temprana si juega dos torneos del evento) o la primera del torneo; null sin horas. */
  salida: SalidaDeHoy | null
}

export const ETIQUETA_VER_EL_EVENTO = 'Ver el evento'
export const ETIQUETA_VER_EL_TORNEO = 'Ver el torneo'
/** Más de esto en un día no ocurre en la práctica; el tope evita que el Inicio se vuelva una lista. */
export const MAX_ENTRADAS_DE_HOY = 3

/**
 * ¿El torneo se juega hoy (día de Chile)? Hoy entre su inicio y su fin (`date_end ?? date_start`), y que la pantalla lo
 * muestre por jugar o en curso (`estadoDelTorneo`): un borrador, un finalizado o un vencido no son «hoy juegas».
 */
export function seJuegaHoy(t: Pick<TorneoDeHoy, 'status' | 'date_start' | 'date_end'>, ahora: Date): boolean {
  const estado = estadoDelTorneo(t, ahora)
  if (estado !== 'por_jugar' && estado !== 'en_curso') return false
  const desde = diasHastaFecha(t.date_start, ahora)
  const hasta = diasHastaFecha(t.date_end ?? t.date_start, ahora)
  if (desde === null || hasta === null) return false
  // Fechas invertidas (fin antes del inicio) son basura: el fin es el inicio, como en `estadoDelTorneo`.
  return desde <= 0 && Math.max(desde, hasta) >= 0
}

const enVivo = (t: TorneoDeHoy, ahora: Date) => torneoEnVivo(t.status, t.date_start, t.date_end, ahora)

/**
 * La hora de la entrada: por torneo, la del jugador si ya tiene grupo (si no, la primera del torneo), y de esas la más
 * temprana. Es «propia» solo si la que gana es la del jugador: con el Padre-Hijo armado (13:00) y el Ryder sin grupo
 * aún (primera 08:00), dice «Primera salida 08:00», no «Tu salida 13:00» (se leería «no salgo antes de las 13»).
 */
function salidaDe(torneos: readonly TorneoDeHoy[]): SalidaDeHoy | null {
  const valida = (h: string | null): h is string => !!h && !Number.isNaN(Date.parse(h))
  const porTorneo = torneos
    .map(t => (valida(t.tuSalida) ? { hora: t.tuSalida, propia: true } : valida(t.primeraSalida) ? { hora: t.primeraSalida, propia: false } : null))
    .filter((s): s is SalidaDeHoy => s != null)
  if (porTorneo.length === 0) return null
  return porTorneo.reduce((a, b) => (Date.parse(b.hora) < Date.parse(a.hora) ? b : a))
}

/**
 * Las entradas «Hoy juegas», de la salida más temprana a la más tardía (sin hora al final), con tope
 * `MAX_ENTRADAS_DE_HOY`. Sin torneos hoy → lista vacía (el Inicio no muestra nada).
 */
export function entradasDeHoy(torneos: readonly TorneoDeHoy[], ahora: Date): EntradaDeHoy[] {
  const deHoy = torneos.filter(t => seJuegaHoy(t, ahora))
  const porClave = new Map<string, TorneoDeHoy[]>()
  for (const t of deHoy) {
    const clave = t.evento ? `evento:${t.evento.slug}` : `torneo:${t.slug}`
    const grupo = porClave.get(clave)
    if (grupo) {
      if (!grupo.some(x => x.id === t.id)) grupo.push(t)
    } else {
      porClave.set(clave, [t])
    }
  }

  const entradas: EntradaDeHoy[] = []
  for (const [clave, grupo] of porClave) {
    const primero = grupo[0]
    const enJuego = grupo.some(t => enVivo(t, ahora))
    const salida = salidaDe(grupo)
    if (primero.evento) {
      entradas.push({
        clave, nombre: primero.evento.nombre, href: rutaDelEvento(primero.evento.slug),
        etiqueta: ETIQUETA_VER_EL_EVENTO, enJuego, salida,
      })
    } else {
      entradas.push({
        clave, nombre: primero.name,
        href: enJuego ? rutaEnVivoDelTorneo(primero.slug) : rutaDeLaFichaDelTorneo(primero.slug),
        etiqueta: enJuego ? ETIQUETA_VER_EN_VIVO : ETIQUETA_VER_EL_TORNEO, enJuego, salida,
      })
    }
  }

  entradas.sort((a, b) => {
    if (a.salida && b.salida) {
      const d = Date.parse(a.salida.hora) - Date.parse(b.salida.hora)
      if (d !== 0) return d
    } else if (a.salida || b.salida) {
      return a.salida ? -1 : 1
    }
    return a.nombre.localeCompare(b.nombre, 'es')
  })
  return entradas.slice(0, MAX_ENTRADAS_DE_HOY)
}
