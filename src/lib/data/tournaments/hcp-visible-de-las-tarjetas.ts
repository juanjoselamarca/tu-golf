/**
 * src/lib/data/tournaments/hcp-visible-de-las-tarjetas.ts
 *
 * En qué escala se MUESTRA el HCP individual de cada tarjeta (`rondas_libres`): 18 (la regla general) o los 9 hoyos
 * que se juegan, en una tarjeta de una copa de 9 hoyos (`hcpVisibleEnLosHoyosQueSeJuegan`, Juanjo 8-dic). FUENTE ÚNICA
 * de las tres cargas que arman el HCP visible de una tarjeta: el scorer (`resolverHandicapsDelScorer`), la vista en
 * vivo de la ronda (`cargarRondaLibreEnVivo`) y el board del torneo (`fetchRondaLibreJugadoresConCourseHcp`). Las tres
 * pasan lo que devuelve a `resolverHandicapDisplayDeRonda`.
 *
 * Una tarjeta es de torneo si un grupo la apunta (`tournament_groups.ronda_libre_id`); la escala la decide el torneo,
 * nunca la tarjeta (una ronda libre de 9 hoyos sigue a 18). Los hoyos que decide son los del TORNEO
 * (`tournaments.hole_count`, la misma fuente que Inscritos con `hcpVisibleDelInscrito`). `rondas_libres.holes` solo
 * filtra a quién se le pregunta: al iniciar, la tarjeta copia el `hole_count` del torneo, y una tarjeta de 18 puntúa a
 * 18 (mostrarle el de 9 separaría lo visible de lo que reparte el motor). Así una ronda libre de 18 no paga la lectura.
 * Ese es el ÚNICO filtro, el mismo en las tres cargas: ninguna filtra además por la marca de inscripción
 * (`handicap_de_inscripcion`), que no garantiza que una tarjeta del torneo la lleve (Fable #1031, 3ª vuelta). Lo mismo
 * rige para el neto en vivo de la copa (`fetchTorneoParaNetoDeLaRonda`); solo PUBLICAR el neto sin sesión usa la marca
 * (`tarjetaPublicaNetoCompleto`, regla en `@/golf/ronda-libre/permisos`).
 *
 * Si la LECTURA falla, por defecto la tarjeta queda en 18 y se reporta. Con `lanzarSiFalla` (patrón de
 * `OpcionesCourseData`) lanza `LecturaFallidaError`: «no pude leer» nunca se publica como «es de 18». Quién lo usa:
 *  - Vista en vivo (`cargarRondaLibreEnVivo`): falla de señal → 503 no-store (el cliente conserva lo que tenía); falla
 *    permanente → sigue en 18 con `escalaDelHcpSinLeer` (no-store, un aviso por tarjeta). `/live` y `/hcp` la
 *    devuelven y el visor relee con backoff mientras venga marcada.
 *  - Board del torneo (`fetchRondaLibreJugadoresConCourseHcp`, `escalaObligatoria`): lanza fuera de las copas; en una
 *    copa la ficha no se cae por el HCP visible (queda en 18 y se reporta).
 *  - Scorer (`resolverHandicapsDelScorer`): lo atrapa, sigue en 18 y relee con espera solo si falló por señal
 *    (`escalaReintentable`).
 * Un torneo que la sesión no puede leer (RLS: solo los publicados) no es una falla de lectura: queda en 18 y se
 * reporta. Lo que puntúa no pasa por acá.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { LecturaFallidaError, lanzarSiLecturaFallo } from '@/lib/red/lectura-fallida'
import { escalaDelHcpVisible, type TorneoParaEscalaDelHcp } from '@/golf/torneo/hcp-visible-del-torneo'

/** Hoyos de la escala del HCP visible (`EscalaDelHcpVisible['hoyos']`). */
export type HoyosDelHcpVisible = 9 | 18

/** Columnas del torneo que pide el predicado (`TorneoParaEscalaDelHcp`). */
const COLUMNAS_DEL_TORNEO = 'hole_count, formato_juego, format, hoyo_inicio'

/** Opciones de `fetchHoyosDelHcpVisiblePorTarjeta` (patrón de `OpcionesCourseData`). */
export interface OpcionesHcpVisibleDeLasTarjetas {
  /** Si la lectura falla, lanza `LecturaFallidaError` en vez de dejar las tarjetas en 18. */
  lanzarSiFalla?: boolean
}

type FilaDelGrupo = { ronda_libre_id: string | null; tournaments: TorneoParaEscalaDelHcp | TorneoParaEscalaDelHcp[] | null }

/**
 * Escala del HCP visible de cada tarjeta, por id de ronda. Las que no están en el mapa (o no son de 9 hoyos) van a 18:
 * leer con `hoyosDelHcpVisibleDe`.
 */
export async function fetchHoyosDelHcpVisiblePorTarjeta(
  supabase: SupabaseClient,
  rondas: ReadonlyArray<{ id: string; holes: number | null }>,
  opciones: OpcionesHcpVisibleDeLasTarjetas = {},
): Promise<ReadonlyMap<string, HoyosDelHcpVisible>> {
  const deNueve = rondas.filter(r => r.holes === 9).map(r => r.id)
  const out = new Map<string, HoyosDelHcpVisible>()
  if (deNueve.length === 0) return out
  let data: unknown[] | null
  try {
    const res = await supabase
      .from('tournament_groups')
      .select(`ronda_libre_id, tournaments(${COLUMNAS_DEL_TORNEO})`)
      .in('ronda_libre_id', deNueve)
    if (res.error) {
      if (opciones.lanzarSiFalla) lanzarSiLecturaFallo(res.error, 'el torneo de las tarjetas')
      throw res.error
    }
    data = res.data
  } catch (e) {
    if (e instanceof LecturaFallidaError) throw e
    if (opciones.lanzarSiFalla) {
      throw new LecturaFallidaError(`No se pudo leer el torneo de las tarjetas: ${e instanceof Error ? e.message : String(e)}`, null)
    }
    void captureError(e, { context: 'data.hcpVisibleDeLasTarjetas', level: 'warning', meta: { rondas: deNueve.length } })
    return out
  }
  for (const g of (data ?? []) as FilaDelGrupo[]) {
    if (!g.ronda_libre_id) continue
    const torneo = Array.isArray(g.tournaments) ? g.tournaments[0] : g.tournaments
    if (!torneo) {
      void captureError(new Error('tarjeta de grupo sin torneo legible'), {
        context: 'data.hcpVisibleDeLasTarjetas', level: 'warning', meta: { rondaId: g.ronda_libre_id },
      })
      continue
    }
    out.set(g.ronda_libre_id, escalaDelHcpVisible(torneo).hoyos)
  }
  return out
}

/** La escala de una tarjeta en el mapa de `fetchHoyosDelHcpVisiblePorTarjeta`: 18 si no está. */
export function hoyosDelHcpVisibleDe(mapa: ReadonlyMap<string, HoyosDelHcpVisible>, rondaId: string): HoyosDelHcpVisible {
  return mapa.get(rondaId) ?? 18
}
