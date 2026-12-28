// ─── GWI de una ronda libre (servidor) ──────────────────────────────────────
// Extraído de `/api/gwi/ronda-libre/[codigo]` (handler delgado). Arma los inputs
// del GWI — incluidos los privados (historial, patrones) cuando quien pregunta
// participa — calcula el GWI aquí y devuelve SOLO la respuesta pública.

import { leerConColumnaOpcional } from '@/lib/data/pg-errors'
import { tablaStablefordDeLaRonda } from '@/golf/formats/tabla-stableford'
import { handicapOcultoSinSesion } from '@/golf/ronda-libre/permisos'
import type { SupabaseClient } from '@supabase/supabase-js'
import { publicarGWIParaVisor, vistaPublica } from './tournaments/vista-publica'
import { normalizedStrokeIndexByHole } from '@/golf/core/stroke-index'
import { parTotalEstandar } from '@/golf/core/round-score'
import { hoyosDeLaVuelta } from '@/golf/courses/vueltas'
import { hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { handicapQueJuega, type FormatoJuego, type ModoJuego } from '@/golf/core/rules'
import {
  construirRespuestaGWI,
  formatoTieneGWI,
  filasDelVisorGWI,
  marcadorEnCursoGWI,
  participaEnGwi,
  redactarGWIParaPublico,
  SIN_FILAS_DEL_VISOR,
  type GWIResponse,
  type JugadorGWIInput,
} from '@/golf/stats/gwi'
import { historialGWI, patronesGWI, SIN_HISTORIAL } from '@/golf/stats/gwi-historial'
import { fetchHoyosDeLaRondaLibre } from './course-holes'
import { courseHandicapsDeRonda } from './ronda-libre'
import { fetchDatosPrivadosGWI } from './gwi'
import type { LeerIndicesDePerfil } from './indices-de-perfil-lectura'

interface DBHole { numero: number; par: number; stroke_index: number }
interface DBJugador {
  id: string; nombre: string; user_id: string | null
  scores: Record<string, number>
  handicap: number | null
  handicap_de_inscripcion: boolean | null
}

/** Ventana del historial que mira el GWI de la ronda libre (más reciente primero). */
const VENTANA_HISTORIAL = { revisadas: 60, usadas: 30 } as const

/**
 * GWI de la ronda `codigo` para quien pregunta. `null` = la ronda no existe.
 * Historial y patrones de cada jugador sólo entran al cálculo si quien pregunta
 * participa (creador, admin o jugador con cuenta); igual nunca salen del servidor,
 * y de cada fila que no es suya `viewerUserId` ve la versión enmascarada.
 *
 * `leerIndices`: el índice de perfil de los jugadores con cuenta sin índice en la
 * tarjeta. La ruta atiende también a anónimos, para quienes `profiles` devuelve 0
 * filas sin error: el caller de servidor inyecta `indicesDePerfil` (servicio), así
 * el GWI modela a todos con su índice real y da LO MISMO a cualquier visor (#511).
 * El índice sólo entra al cálculo; a un anónimo no le viaja (`publicarGWIParaVisor`).
 */
export async function gwiDeRondaLibre(
  supabase: SupabaseClient,
  codigo: string,
  viewerUserId: string | null,
  leerIndices: LeerIndicesDePerfil,
): Promise<GWIResponse | null> {
  // `stableford_points` (la tabla que la tarjeta copió de su torneo) es de una migración que la base puede no tener
  // aún: se lee tolerante (ausente = la oficial).
  const { data: ronda } = await leerConColumnaOpcional(
    (columnas) => supabase.from('rondas_libres').select(columnas).eq('codigo', codigo).single<Record<string, unknown>>(),
    'id, course_name, course_id, tees, holes, hoyo_inicio, modo_juego, formato_juego, creador_id, admin_user_id, recorridos, hcp_pct, ronda_libre_jugadores(id, nombre, user_id, scores, handicap, handicap_de_inscripcion, tees)',
    'stableford_points',
  )

  if (!ronda) return null

  const modo = ((ronda.modo_juego as ModoJuego | null) || 'gross')
  const formato = ((ronda.formato_juego as FormatoJuego | null) || 'stroke_play')
  const totalHoyos = (ronda.holes as number | null) ?? 18
  const tabla = tablaStablefordDeLaRonda(ronda as { formato_juego?: string | null; stableford_points?: unknown })

  // Regla canónica (`vistaPublica`, la misma de /torneo y de la vista en vivo): sin
  // sesión, en una ronda NETO sólo se ve el bruto, y el GWI modela el neto — no se
  // publica (inputs vacíos, como `boardPublicoRondaLibre`). La página lo oculta con
  // `hayGWIParaMostrar`.
  const vista = vistaPublica({ visorConSesion: !!viewerUserId, caminoRondaLibre: true, modoJuego: modo, formatoJuego: formato })
  // Timba libre (formato `personalizado`): no hay ranking por golpes ni neto genérico (gana quien suma puntos,
  // que se leen solo de GET /juego). El GWI modela golpes/neto: no se calcula ni se publica.
  if (vista.soloBruto || !formatoTieneGWI(ronda.formato_juego as string | null)) {
    return construirRespuestaGWI([], { totalHoyos, modoJuego: modo, formatoJuego: formato }, SIN_FILAS_DEL_VISOR)
  }
  const parTotal = parTotalEstandar(totalHoyos)

  // Misma fuente que la vista en vivo (`cargarRondaLibreEnVivo`): resuelve también los
  // complejos de 27 hoyos, donde los hoyos cuelgan de los recorridos hijos.
  const catalogo = (await fetchHoyosDeLaRondaLibre(
    supabase,
    {
      id: ronda.id as string,
      course_id: ronda.course_id as string | null,
      recorridos: (ronda.recorridos as string[] | null) ?? null,
      formato_juego: ronda.formato_juego as string | null,
      modo_juego: ronda.modo_juego as string | null,
    },
    'numero, par, stroke_index',
  )) as unknown as DBHole[]
  // Los hoyos de la RONDA (fuente única `@/golf/courses/vueltas`): cubre la
  // cancha sin catálogo y la de 9 hoyos jugada a 18 (dos vueltas). Sólo los
  // hoyos DE ESTA RONDA (una de 9 desde el 10 juega 10..18).
  const hoyosJugados = hoyosDeLaRonda(ronda.hoyo_inicio as number | null, totalHoyos)
  const jugados = new Set(hoyosJugados)
  const hoyosDeLaCancha = hoyosDeLaVuelta(catalogo, totalHoyos)
  // Par de la CANCHA (no de la ronda): escala del rating para el course handicap.
  const parDeLaCancha = hoyosDeLaCancha.reduce((s, h) => s + h.par, 0)
  const holes = hoyosDeLaCancha.filter(h => jugados.has(h.numero))
  const siAlloc = normalizedStrokeIndexByHole(holes, totalHoyos, hoyosJugados)

  const jugadores = ronda.ronda_libre_jugadores as DBJugador[]

  const participa = !!viewerUserId && (
    ronda.creador_id === viewerUserId ||
    ronda.admin_user_id === viewerUserId ||
    jugadores.some(j => j.user_id === viewerUserId)
  )

  // Índice y course handicap: la MISMA fuente que la vista en vivo. Los golpes se
  // reparten con el course handicap (slope, CR, mitad en 9 hoyos), no con el índice.
  const userIds = jugadores.map(j => j.user_id).filter(Boolean) as string[]
  const [privados, { courseHcpMap, indexByJugador, sinIndice }] = await Promise.all([
    // Al espectador ni siquiera se le consulta: su GWI se calcula "sin historia".
    fetchDatosPrivadosGWI(supabase, participa ? userIds : [], VENTANA_HISTORIAL.revisadas),
    courseHandicapsDeRonda(
      supabase,
      ronda as unknown as Parameters<typeof courseHandicapsDeRonda>[1],
      parDeLaCancha || parTotalEstandar(totalHoyos),
      leerIndices,
    ),
  ])

  const indiceDe = (id: string) => (sinIndice.has(id) ? null : indexByJugador[id])
  // En neto, quien no tiene hándicap no participa.
  const inputs: JugadorGWIInput[] = jugadores.filter((j) => participaEnGwi(indiceDe(j.id), modo)).map((j) => {
    const { overUnderGross, overUnderNeto, totalStableford, hoyosCompletados } = marcadorEnCursoGWI({
      scores: j.scores ?? {},
      hoyos: holes,
      siAlloc,
      // Gross: el handicap no entra en juego (`handicapQueJuega`) — el panel rankea igual que la tabla.
      courseHcp: handicapQueJuega(modo, courseHcpMap[j.id]),
      totalHoyos,
      // El GWI es la probabilidad de ganar ESTA ronda: cuenta con su tabla, la misma de su leaderboard.
      tabla,
    })
    const currentScore = formato === 'stableford' ? totalStableford
      : modo === 'neto' ? overUnderNeto
      : overUnderGross

    const historial = j.user_id
      ? historialGWI(privados.historialPorUsuario.get(j.user_id) ?? [], {
          totalHoyos, parTotal, ventana: VENTANA_HISTORIAL, cancha: { nombre: ronda.course_name as string | null },
        })
      : SIN_HISTORIAL

    return {
      id: j.id,
      nombre: j.nombre,
      handicapIndex: indiceDe(j.id),
      currentScore,
      hoyosCompletados,
      modoJuego: modo,
      formatoJuego: formato,
      ...historial,
      patterns: j.user_id ? patronesGWI(privados.patronesPorUsuario.get(j.user_id) ?? []) : null,
    }
  })

  const respuesta = construirRespuestaGWI(participa ? inputs : redactarGWIParaPublico(inputs), {
    totalHoyos, modoJuego: modo, formatoJuego: formato,
  }, filasDelVisorGWI(jugadores, viewerUserId))
  // Sin sesión, el handicap de un jugador con cuenta (índice del perfil o de su
  // inscripción en el torneo) no viaja: de ahí se deduce su índice (decisión de
  // producto 08-oct). Se compone DESPUÉS de la máscara por visor (#506), que no toca `handicapInfo`.
  const ocultos = viewerUserId
    ? new Set<string>()
    : new Set(jugadores.filter(handicapOcultoSinSesion).map(j => j.id))
  return publicarGWIParaVisor(respuesta, ocultos)
}
