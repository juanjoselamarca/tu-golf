/**
 * Game actions — guardado de un golpe (upsert_score), extraído de /api/game/route.ts.
 *
 * Las demás acciones de /api/game viven en módulos hermanos:
 *   · round-actions.ts                 finalizar tarjeta y abrir la ronda siguiente
 *   · tournament-lifecycle-actions.ts  inscripciones, cierre, reapertura y cancelación del torneo
 *   · player-status-actions.ts         retiro (WD) y descalificación (DQ)
 * Cada acción recibe el contexto (user, body, clientes de Supabase) y devuelve un NextResponse.
 */

import { isUuid } from '@/lib/uuid'
import { NextResponse } from 'next/server'
import { normalizedStrokeIndexByHole } from '@/golf/core/stroke-index'
import { puntajeDeHoyo, courseHandicapDeScoring } from '@/golf/core/hole-scoring'
import { handicapInscrito } from '@/golf/core/compute-player-course-hcp'
import { hoyosDeLaVuelta, PAR_FALLBACK } from '@/golf/courses/vueltas'
import {
  fetchLegacyHcpContext,
  type Client as LeaderboardClient,
} from '@/lib/data/tournaments/leaderboard'
import { fetchRoundPlayConfig } from '@/lib/data/tournaments/rounds'
import { hoyoDeSalidaEfectivo, hoyosDeLaRondaDelTorneo } from '@/golf/torneo/tarjeta-del-grupo'
import { resolveFormatoJuego } from '@/golf/formats'
import { esTarjetaCerrada } from '@/golf/tournament-rounds'
import { captureGameError, type Svc } from './game-errors'
import { guardarHoleScore, ordenDelBody } from '@/lib/data/tournaments/guardar-hole-score'
import { CAMPO_STATS_NULL_BORRA } from '@/lib/api/codigos-game'
import { recalcularTotalesDeRonda } from '@/lib/data/tournaments/totales-ronda'

// ═══════════════════════════════════════════════════════════
// UPSERT SCORE
// ═══════════════════════════════════════════════════════════

/**
 * Tope de putts por hoyo. No es una regla de golf (no hay máximo), es el tope
 * del dato: `gross_score` ya no puede pasar de 19, así que 19 putts es el techo
 * aritmético de un hoyo. Existe porque `putts` entraba a la tabla sin mirar y
 * alimenta las estadísticas de Mi Golf y del coach: un `99999` o un `2.5`
 * tipeados por un cliente roto (o a mano) corrompían el promedio de putts del
 * jugador para siempre, sin error visible en ninguna pantalla.
 */
const MAX_PUTTS_POR_HOYO = 19

function validateScoreInputs(body: Record<string, unknown>): string | null {
  const { round_id, hole_number, gross_score, par, putts, fairway_hit, gir } = body
  if (!isUuid(round_id))
    return 'round_id inválido'
  if (!Number.isInteger(hole_number) || (hole_number as number) < 1 || (hole_number as number) > 18)
    return 'hole_number debe ser entero entre 1 y 18'
  if (gross_score !== null && gross_score !== undefined) {
    if (!Number.isInteger(gross_score) || (gross_score as number) < 1 || (gross_score as number) > 19)
      return 'El score debe ser entre 1 y 19'
  }
  if (par !== undefined && (!Number.isInteger(par) || (par as number) < 3 || (par as number) > 5))
    return 'El par debe ser 3, 4 o 5'
  if (putts !== null && putts !== undefined) {
    if (!Number.isInteger(putts) || (putts as number) < 0 || (putts as number) > MAX_PUTTS_POR_HOYO)
      return `Los putts deben ser un entero entre 0 y ${MAX_PUTTS_POR_HOYO}`
  }
  // `fairway_hit` y `gir` son booleanos en la tabla: un string los hacía reventar
  // con un 500 de Postgres en vez de un 400 que el scorer sabe mostrar.
  if (fairway_hit !== null && fairway_hit !== undefined && typeof fairway_hit !== 'boolean')
    return 'fairway_hit debe ser booleano'
  if (gir !== null && gir !== undefined && typeof gir !== 'boolean')
    return 'gir debe ser booleano'
  return null
}

export async function upsertScore(
  svc: Svc, userId: string | null, body: Record<string, unknown>
): Promise<NextResponse> {
  const validationError = validateScoreInputs(body)
  if (validationError) return NextResponse.json({ error: validationError }, { status: 400 })
  const { round_id, hole_number, par, gross_score, putts, fairway_hit, gir } = body

  const { data: roundCheck } = await svc.from('rounds').select('status').eq('id', round_id).single()
  if (esTarjetaCerrada(roundCheck?.status)) {
    // `code` es lo que lee el scorer del jugador: un 409 por ronda cerrada se
    // trata distinto de un 409 por torneo inactivo (route.ts).
    return NextResponse.json(
      { error: 'La ronda ya está finalizada. No se pueden registrar scores.', code: 'round_closed' },
      { status: 409 },
    )
  }

  // El neto y los puntos NO se leen del body: los deriva el servidor.
  //
  // Los dos scorers (organizador y jugador) los calculan en el navegador y los
  // mandaban en el POST, y este endpoint los persistía tal cual. Eso dejaba
  // `hole_scores.net_score`/`points` y los totales de `rounds` a merced del
  // cliente: con la anon key, su propio JWT y un `fetch` a mano, el jugador de
  // un torneo escribía el neto que quisiera sobre su propia tarjeta (la
  // autorización de más arriba la pasa: es SU ronda). El leaderboard se salvaba
  // sólo porque desde el 03-sep deriva todo del bruto (`build-from-legacy`), no
  // porque el dato guardado fuera confiable: las pantallas que SÍ leen la
  // columna (admin, GWI del torneo, resumen del scorer) y las estadísticas se
  // comían el número inventado.
  //
  // La derivación ya existía como fallback para los callers que mandan sólo el
  // bruto (el "deshacer" y el guardado de putts/fairway/GIR) y usa la MISMA
  // función canónica que los dos scorers (`puntajeDeHoyo` sobre
  // `courseHandicapDeScoring`), así que el número no cambia: lo único que
  // cambia es quién lo firma. "Un concepto, una fuente": el bruto es lo único
  // que el cliente aporta.
  let net_score: number | null = null
  let points: number | null = null
  // El par también sale del catálogo de la cancha, nunca del body: con un par
  // inflado los puntos stableford derivados subían solos. Si el catálogo no
  // tiene el hoyo, se usa `PAR_FALLBACK` — el mismo `?? 4` de los dos scorers
  // (`hole?.par ?? 4`), no el número del cliente. El del body sólo sobrevive en
  // los caminos donde no se deriva nada (borrado o derivación caída), para no
  // cambiarle el comportamiento a un upsert que inserta la fila por primera vez:
  // `hole_scores.par` es NOT NULL sin default.
  let parDelCatalogo: number | undefined

  // Si la derivación falla, el BRUTO se guarda igual con neto y puntos en NULL:
  // en un torneo real no se pierde un golpe por un fallo transitorio de la base,
  // y el leaderboard deriva el neto del bruto. Antes esto devolvía 503, pero
  // entonces la derivación sólo corría en el camino de las estadísticas; ahora
  // corre en CADA save del scorer y un 503 ahí sería perder la tarjeta.
  let derivado = false
  try {
    if (gross_score != null) {
      // El `error` se mira: sin esto un fallo transitorio dejaba `rd` en null,
      // salteaba la derivación sin pasar por el catch y nadie se enteraba.
      const { data: roundData, error: roundErr } = await svc
        .from('rounds')
        .select('player_id, round_number, players(handicap_at_registration, tee_id, tournament_id, genero, categories(default_tee_color, gender))')
        .eq('id', round_id)
        .single()
      if (roundErr) throw roundErr
      const rd = roundData as unknown as {
        player_id: string
        round_number: number | null
        players: {
          handicap_at_registration: number | null
          tee_id: string | null
          tournament_id: string
          genero: string | null
          categories: { default_tee_color: string | null; gender: string | null } | null
        } | null
      } | null

      if (rd?.players) {
        // `handicapInscrito` es la fuente única de este `?? 0` y es la que usan
        // los dos scorers. El `?? 18` que vivía acá no se puede conservar ahora
        // que el servidor FIRMA el número: con un inscrito sin índice
        // (invitado, carga manual) el cliente mandaba CH 0 —neto = bruto— y un
        // 18 le regalaría un golpe por hoyo y ~18 puntos stableford en la vuelta.
        const hcp = handicapInscrito(rd.players)
        const tournId = rd.players.tournament_id
        const roundNumber = rd.round_number ?? 1
        // Esto corre en el camino caliente de escritura de CADA hoyo. La
        // cancha de LA RONDA se resuelve UNA vez (fuente única
        // `@/golf/tournament-rounds`) y se le pasa ya resuelta al contexto de
        // handicap: en un torneo multi-ronda la ronda 2 puede jugarse en otra
        // cancha, con otro slope/CR/par.
        // supabase-js no rechaza la promesa: un timeout o un fallo de red vuelven
        // en `error` con `data` null, y sin mirarlo el servidor firmaba puntos con
        // un formato y una cantidad de hoyos inventados.
        const { data: chData, error: chErr } = await svc
          .from('tournaments')
          .select('id, hole_count, hoyo_inicio, formato_juego, format, modo_juego, course_id, date_start, total_rounds')
          .eq('id', tournId)
          .single()
        if (chErr) throw chErr
        const tournInfo = chData as unknown as {
          id: string
          hole_count: number | null
          hoyo_inicio: number | null
          formato_juego: string | null
          format: string | null
          modo_juego: string | null
          course_id: string | null
          date_start: string | null
          total_rounds: number | null
        } | null
        const ronda = tournInfo ? await fetchRoundPlayConfig(svc, tournInfo, roundNumber) : null
        const courseId = ronda?.courseId ?? undefined
        const roundHoles = ronda?.holeCount ?? 18
        // Los hoyos de la vuelta (fuente única con el board): un 9 por el 10 juega 10..18.
        // Efectivo: un 10 en un torneo que no puede salir por el 10 sale por el 1 (mismo predicado que el inicio).
        const formatoDelTorneo = tournInfo ? resolveFormatoJuego(tournInfo) : null
        const hoyoInicio = hoyoDeSalidaEfectivo(tournInfo?.hoyo_inicio, roundHoles, formatoDelTorneo)
        const hoyos = hoyosDeLaRondaDelTorneo(tournInfo?.hoyo_inicio, roundHoles, formatoDelTorneo)
        const ultimoHoyo = Math.max(...hoyos)
        // Ahora que el servidor firma el puntaje, un hoyo 14 en una vuelta de 9
        // se firmaría con SI 14 y par 4: no es un hoyo de esta vuelta. Antes de
        // leer el handicap, para que una falla de esa lectura no lo deje pasar.
        if (!hoyos.includes(hole_number as number)) {
          return NextResponse.json({ error: `hole_number debe ser entero entre ${Math.min(...hoyos)} y ${ultimoHoyo}` }, { status: 400 })
        }
        const hcpCtx = await fetchLegacyHcpContext(svc as unknown as LeaderboardClient, tournId, ronda)

        // SI normalizado (permutación 1..N) para ALOCAR golpes: se traen TODOS los
        // hoyos del recorrido (1..roundHoles) y se normaliza, en vez de leer el SI
        // crudo de un solo hoyo. Garantiza que el neto persistido reparta EXACTAMENTE
        // el course handicap aunque el SI de catálogo sea 18h-impar en una ronda de 9h
        // (bug "net +12"). Fallback al SI crudo si no hay data → nunca peor que antes.
        let strokeIndex = hole_number as number
        let courseHoles: Array<{ numero: number; par: number; stroke_index: number }> = []
        if (courseId) {
          const { data: holeRows, error: holesErr } = await svc
            .from('course_holes')
            .select('numero, par, stroke_index')
            .eq('course_id', courseId)
            .lte('numero', ultimoHoyo)
          if (holesErr) throw holesErr
          const rows =
            (holeRows as Array<{ numero: number; par: number; stroke_index: number }> | null) ?? []
          if (rows.length > 0) {
            courseHoles = hoyosDeLaVuelta(rows, ultimoHoyo)
            // Sobre los hoyos de la VUELTA (ya expandidos), no sobre `rows`: una
            // cancha de 9 jugada a 18 (o un loop de 27) trae 9 filas, así que el
            // SI de los hoyos 10..18 no existía y caía a `hole_number`. Los dos
            // scorers alocan siempre sobre el expandido: con el crudo, el neto y
            // los puntos por hoyo salían distintos a los suyos.
            const siAlloc = normalizedStrokeIndexByHole(
              courseHoles.map((h) => ({ numero: h.numero, stroke_index: h.stroke_index })),
              roundHoles,
              hoyos,
            )
            strokeIndex = siAlloc[hole_number as number] ?? strokeIndex
            parDelCatalogo = courseHoles.find((h) => h.numero === hole_number)?.par ?? undefined
          }
        }

        // El MISMO gate que usan los dos scorers y el board: por eso derivar
        // siempre no cambia el número, sólo quién lo firma. Con el índice crudo,
        // marcar una estadística REESCRIBÍA el neto correcto que el scorer
        // acababa de persistir: en un torneo WHS el dato bueno se corrompía solo.
        const courseHcp = courseHandicapDeScoring({
          mode: hcpCtx.mode,
          player: {
            handicap_at_registration: hcp,
            tee_id: rd.players.tee_id ?? null,
            categories: rd.players.categories,
            genero: rd.players.genero,
          },
          tournament: { tees: hcpCtx.tees, courses: hcpCtx.course },
          courseTees: hcpCtx.courseTees,
          courseHoles,
          holeCount: roundHoles,
          hcpPct: hcpCtx.hcpPct,
          hoyoInicio,
        })

        const puntaje = puntajeDeHoyo({
          gross: gross_score as number,
          par: parDelCatalogo ?? PAR_FALLBACK,
          courseHandicap: courseHcp,
          strokeIndex,
          holeCount: roundHoles,
          formato: { formato_juego: tournInfo?.formato_juego, format: tournInfo?.format },
          // Stableford Gross: los puntos se cuentan contra el par, sin golpes.
          modo: tournInfo?.modo_juego,
          // Los puntos propios del torneo (o la oficial): el servidor firma con la tabla del torneo.
          tablaStableford: hcpCtx.tablaStableford,
        })

        net_score = puntaje.neto
        points = puntaje.puntos
        derivado = true
      }
    }
  } catch (err) {
    captureGameError('upsertScore.derivarNeto', err, { round_id, hole_number })
    // Sin 503: el golpe se guarda con neto y puntos en NULL (ver arriba). Lo que
    // NO se hace es caer al número del cliente.
    net_score = null
    points = null
  }

  const upsertData: Record<string, unknown> = {
    round_id, hole_number, gross_score,
    source: 'manual_organizer', status: 'loaded',
  }
  // El neto y los puntos se escriben si se derivaron, o si el golpe se está
  // BORRANDO (gross null → la fila queda sin puntaje, que es lo correcto). Si la
  // derivación se cayó, se OMITEN: en el `ON CONFLICT DO UPDATE` un null
  // borraría el neto bueno que ya estaba guardado —y `rounds.total_net` lo
  // volvería a sumar como 0, mostrando un neto mejor que el real.
  if (derivado || gross_score == null) {
    upsertData.net_score = net_score
    upsertData.points = points
  }
  // Mismo criterio para `par`: omitirlo deja intacta la columna (PostgREST sólo
  // pone en el `DO UPDATE SET` las columnas del payload).
  const parEfectivo = parDelCatalogo ?? (derivado ? PAR_FALLBACK : (par as number | undefined))
  if (parEfectivo !== undefined) upsertData.par = parEfectivo
  // Stats: clave AUSENTE = no tocar. Con `stats_null_borra` (el scorer del organizador, que omite lo que no tocó)
  // un null BORRA la stat (el "—" o vaciar los putts); antes se descartaba y la stat reaparecía al recargar. Sin
  // el campo el null se sigue ignorando: un bundle viejo en caché manda `putts: holePutts[h] ?? null` en cada
  // golpe, y borraría stats buenas.
  const nullBorra = body[CAMPO_STATS_NULL_BORRA] === true
  const stats = { putts, fairway_hit, gir }
  for (const [columna, valor] of Object.entries(stats)) {
    if (valor !== undefined && (valor !== null || nullBorra)) upsertData[columna] = valor
  }

  // Con `seq`/`dispositivo` del scorer, un guardado más viejo del mismo dispositivo y hoyo que el ya aplicado se
  // descarta en la base (residual de #754: anota 5, corrige a 4, el POST del 5 llega después y quedaba el 5).
  const guardado = await guardarHoleScore(svc, upsertData, ordenDelBody(body))

  if (!guardado.ok) {
    captureGameError('upsert_score', guardado.error, { round_id, hole_number })
    return NextResponse.json({ error: 'No se pudo guardar el score. Intenta de nuevo.' }, { status: 500 })
  }
  // Descartado: este dispositivo ya guardó algo más nuevo en el hoyo (o es el reenvío del mismo `seq` tras un 503
  // de totales, abajo). No hay nada que auditar; `descartado` le dice al scorer que el valor de ESTE envío no es el
  // que quedó en el servidor. Los totales sí se recalculan: si el guardado que ganó no pudo escribirlos, este
  // reintento los deja bien (recalcular es idempotente).
  if (!guardado.aplicado) {
    const fallo = await totalesOFallo(svc, round_id as string, hole_number)
    return fallo ?? NextResponse.json({ success: true, descartado: true })
  }

  // Auditoría de cada golpe que carga el organizador. hole_score_id es el uuid de la fila de hole_scores
  // (antes se armaba `round_id_hoyo`, que no es uuid: el insert fallaba siempre y nadie se enteraba).
  // previous_value no se escribe: la historia de un hoyo se lee en el orden de sus entradas. Sin userId
  // (invitado: changed_by exige un perfil) no se audita. Si falla, el score ya quedó guardado: se
  // reporta y no se bloquea. Un reenvío tras un 503 de totales (abajo) puede volver a aplicar el mismo valor y dejar
  // una segunda fila igual: los golpes no se duplican (upsert por round_id + hole_number) y la historia converge.
  if (gross_score != null && userId && guardado.id) {
    try {
      const { error: auditError } = await svc.from('score_audit_log').insert({
        hole_score_id: guardado.id,
        changed_by: userId,
        new_value: gross_score,
        reason: 'manual_organizer',
      })
      if (auditError) captureGameError('upsert_score.auditoria', auditError, { round_id, hole_number })
    } catch (err) {
      captureGameError('upsert_score.auditoria', err, { round_id, hole_number })
    }
  }

  let totales
  try {
    totales = await recalcularTotalesDeRonda(svc, round_id as string)
  } catch (err) {
    return respuestaTotalesNoActualizados(err, round_id, hole_number)
  }
  return NextResponse.json({ success: true, ...totales })
}

/**
 * Con los hoyos ilegibles o el UPDATE rechazado NO se escriben totales (antes la lectura fallida sumaba 0 y la
 * tarjeta quedaba con 0 golpes: el historial la saca al cerrar). El golpe ya quedó guardado; el 503 hace que el
 * scorer reenvíe y el reenvío recalcula (aplicado o descartado, ver arriba).
 */
function respuestaTotalesNoActualizados(err: unknown, roundId: unknown, holeNumber: unknown): NextResponse {
  captureGameError('upsert_score.totales', err, { round_id: roundId, hole_number: holeNumber })
  return NextResponse.json(
    { error: 'El golpe quedó guardado, pero no pudimos actualizar el total. Intenta de nuevo.' },
    { status: 503 },
  )
}

async function totalesOFallo(svc: Svc, roundId: string, holeNumber: unknown): Promise<NextResponse | null> {
  try {
    await recalcularTotalesDeRonda(svc, roundId)
    return null
  } catch (err) {
    return respuestaTotalesNoActualizados(err, roundId, holeNumber)
  }
}
