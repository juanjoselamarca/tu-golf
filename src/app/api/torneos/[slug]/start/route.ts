// src/app/api/torneos/[slug]/start/route.ts
//
// POST — Inicia el torneo: materializa rondas, ronda_libre, ronda_libre_jugadores,
// ronda_equipos (si formato por equipos) y actualiza status a 'in_progress'.
//
// Antes esta lógica vivía 100% client-side en useTournamentLifecycle.ts (~60
// llamadas secuenciales a Supabase). Si la conexión se cortaba, el torneo quedaba
// medio-creado. Ahora corre server-side con service role y es TODO O NADA
// (`@/lib/data/tournaments/startTournament`): si una tarjeta no se arma, se
// deshacen todas las de esta llamada, el torneo NO pasa a 'in_progress' y
// reintentar es seguro. Dos inicios a la vez (doble toque, dos organizadores
// con la misma cuenta): el estado pasa a 'in_progress' con compare-and-set y
// nadie deshace tarjetas de un torneo que ya está en juego.
//
// GET — Lo que la confirmación de inicio muestra (motivo + jugadores sin índice).
//
// Auth: quien tenga play.run en el torneo (dueño o admin) puede iniciar y consultar el GET; las tarjetas
// quedan a nombre del dueño.

import { NextRequest, NextResponse } from 'next/server'
import { createClient as createServerClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { captureError } from '@/lib/error-tracking'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import {
  deshacerGrupo,
  ensureRound1Cards,
  ERROR_OTRO_INICIO,
  ERROR_CAMBIO_DE_ESTADO,
  ERROR_ESTADO_DESCONOCIDO,
  ERROR_SIN_DESHACER,
  ERROR_HANDICAP_CAMBIO_AL_INICIAR,
  ERROR_COMITE_CAMBIO_AL_INICIAR,
  ERROR_RELEER_RONDA_AL_INICIAR,
  ERROR_TARJETA_CON_OTRO_HCP_PCT,
  estadoAntesDeDeshacer,
  gruposDelComiteCambiaron,
  handicapsCambiaronAlIniciar,
  rondaDeSalidaCambioAlIniciar,
  fetchStartGroups,
  gruposSinTarjeta,
  type GrupoArmado,
  ponerEnJuego,
  moverFechasDeRondas,
  soloAprobados,
  completarIndicesInscritos,
} from '@/lib/data/tournaments/startTournament'
import { leerParaIniciar } from '@/lib/data/tournaments/leer-para-iniciar'
import { fijarTablasDeSiDeLosMatches } from '@/lib/data/tournaments/tabla-si-del-match'
import {
  ErrorTeesDelTorneo,
  leerContextoDeMaterializar,
  materializarGrupoDelTorneo,
  type ContextoDeMaterializar,
} from '@/lib/data/tournaments/materializar-grupo'
import { isMatchPlayFormat, resolveFormatoJuego } from '@/golf/formats'
import { fechasAlIniciar } from '@/golf/tournament-live-status'
import {
  avisoSinIndice,
  CODIGO_CONFIRMAR_SIN_INDICE,
  sinIndiceNoVistos,
} from '@/lib/data/tournaments/motivo-para-no-iniciar'

export const dynamic = 'force-dynamic'

/**
 * GET — Lo que el panel muestra en la confirmación de inicio: por qué no se puede
 * iniciar (`motivo`, o null) y quiénes jugarán sin índice (`sinIndice`). Misma
 * lectura que el POST. Solo lee: no gasta cupo de rate limit.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Debes iniciar sesión' }, { status: 401 })

  const lectura = await leerParaIniciar(createAdminClient(), slug, user.id)
  if (!lectura.ok) return NextResponse.json({ error: lectura.error }, { status: lectura.status })
  return NextResponse.json({ motivo: lectura.motivo, sinIndice: lectura.sinIndice })
}

/** Ids de los sin índice que el organizador vio en la confirmación. Body ausente o malo → ninguno. */
async function leerSinIndiceVistos(request: NextRequest): Promise<string[]> {
  try {
    const body = (await request.json()) as { sinIndiceVistos?: unknown } | null
    const v = body?.sinIndiceVistos
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params

  // Auth: verificar sesión
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: 'Debes iniciar sesión' }, { status: 401 })
  }

  const svc = createAdminClient()
  const lectura = await leerParaIniciar(svc, slug, user.id)
  if (!lectura.ok) return NextResponse.json({ error: lectura.error }, { status: lectura.status })
  const { torneo: t, aprobados: approvedPlayers, grupos: groups, motivo } = lectura

  if (motivo) return NextResponse.json({ error: motivo }, { status: 400 })

  // Neto individual: sin índice se compite solo en gross y no bloquea (match play y equipos en neto sí: `motivo`), pero el organizador
  // tiene que haberlos visto: si alguno no estaba en su confirmación (se inscribió
  // o cambió entre el GET y el POST, o el panel es una versión vieja), 409 con la
  // lista para que confirme de nuevo. Antes del rate limit y de toda escritura.
  const noVistos = sinIndiceNoVistos(lectura.sinIndice, await leerSinIndiceVistos(request))
  if (noVistos.length > 0) {
    return NextResponse.json(
      {
        // El panel actual usa `codigo` y no muestra `error`; un panel abierto antes
        // del deploy solo conoce `error`: tiene que decirle cómo seguir.
        error: `${avisoSinIndice(lectura.sinIndice, t.hcp_calc_mode)} Recarga la página para confirmar e iniciar.`,
        codigo: CODIGO_CONFIRMAR_SIN_INDICE,
        sinIndice: lectura.sinIndice,
      },
      { status: 409 },
    )
  }

  // Después de las validaciones: corregir un grupo y reintentar no gasta cupo.
  // Holgado porque reintentar es seguro; solo frena un bucle.
  const rl = checkRateLimit(`start-torneo:${user.id}`, 10, 10 * 60 * 1000)
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Demasiados intentos seguidos. Espera unos minutos y vuelve a intentar.' },
      { status: 429, headers: rateLimitHeaders(rl) },
    )
  }

  // Grupos armados en ESTA llamada: si algo falla después, se deshacen todos.
  const armados: GrupoArmado[] = []
  const deshacerArmados = async (): Promise<boolean> => {
    let ok = true
    for (const a of armados.splice(0)) {
      if (!(await deshacerGrupo(svc, a.groupId, a.rondaId, a.jugadorRondaIds))) ok = false
    }
    return ok
  }
  const fallar = async (error: string, status: number) => {
    // Si otro inicio ya puso el torneo en juego, lo armado aquí es lo que se
    // está usando en la cancha: no se deshace. Si no se sabe, tampoco (lo
    // armado está completo y un reintento lo salta).
    const estado = armados.length > 0 ? await estadoAntesDeDeshacer(svc, t.id) : 'sin-iniciar'
    if (estado === 'en-juego') return NextResponse.json({ error: ERROR_OTRO_INICIO }, { status: 409 })
    if (estado === 'otro-estado') return NextResponse.json({ error: ERROR_CAMBIO_DE_ESTADO }, { status: 409 })
    if (estado === 'desconocido') {
      return NextResponse.json({ error: error === ERROR_SIN_DESHACER ? error : ERROR_ESTADO_DESCONOCIDO }, { status })
    }
    return NextResponse.json({ error: (await deshacerArmados()) ? error : ERROR_SIN_DESHACER }, { status })
  }

  try {
    // WHS: un aprobado sin índice inscrito que hoy lo tiene en su perfil queda con él,
    // antes de armar tarjetas y equipos (si no, jugaría con 0 sin aviso).
    if (!(await completarIndicesInscritos(svc, t.hcp_calc_mode, approvedPlayers))) {
      return NextResponse.json({ error: 'No se pudo guardar el índice de los jugadores. Intenta de nuevo.' }, { status: 500 })
    }
    if (!(await ensureRound1Cards(svc, t.id, approvedPlayers))) {
      return NextResponse.json({ error: 'No se pudieron crear las tarjetas de los jugadores. Intenta de nuevo.' }, { status: 500 })
    }

    // Iniciar el torneo materializa la RONDA 1: cancha, hoyos y fecha salen de
    // la fuente única (`@/golf/tournament-rounds`), que para la ronda 1 es el
    // torneo mismo. (Las rondas 2..N de un torneo por equipos no se
    // materializan todavía — ver follow-up en REORDENAMIENTO_TRACKING.)
    // Fecha vencida (postergado: se inicia después de su última fecha): el torneo se corre a hoy con su
    // duración. Se calcula UNA vez: la tarjeta de cada grupo (ronda1.date) y el update del torneo
    // (`ponerEnJuego`) usan la misma fecha.
    const fechas = fechasAlIniciar(t, new Date())
    // Ronda 1 (cancha, hoyos y fecha de la fuente única `@/golf/tournament-rounds`, que para la ronda 1 es el torneo
    // mismo), el contexto del handicap de equipo (scramble/foursome; null en otros formatos) y los tees de la cancha
    // con su variante de género (cada fila nace con el tee del inscrito, LB-24): una sola vez para todos los grupos.
    let contexto: ContextoDeMaterializar
    try {
      contexto = await leerContextoDeMaterializar(svc, t, fechas?.date_start ?? t.date_start)
    } catch (err) {
      if (!(err instanceof ErrorTeesDelTorneo)) throw err
      void captureError(err.causa, { context: 'start-tournament.tees', level: 'error', meta: { slug } })
      return NextResponse.json({ error: 'No se pudieron leer los tees de la cancha. Intenta de nuevo.' }, { status: 500 })
    }
    const { ronda1, teesDelTorneo } = contexto

    for (const group of groups.filter((g) => !g.ronda_libre_id && g.players.length > 0)) {
      const res = await materializarGrupoDelTorneo(svc, { torneo: t, grupo: group, inscritos: approvedPlayers, contexto })
      // Otro inicio ganó este grupo: lo ya armado aquí está completo y es
      // válido (el otro lo saltó al leer) → NO se deshace; el otro termina.
      if (!res.ok && res.conflicto) return NextResponse.json({ error: res.error }, { status: 409 })
      // Un grupo sin tarjeta no puede anotar: el torneo no se inicia.
      if (!res.ok) return fallar(res.error, 500)
      armados.push(res)
    }

    // Antes de poner el torneo en juego, se relee: si otro inicio en paralelo
    // deshizo un grupo que esta llamada saltó por "ya armado", no se inicia.
    // Igual que en el conflicto, lo propio está completo y NO se deshace.
    const { groups: finales, error: fErr } = await fetchStartGroups(svc, t.id)
    if (fErr) return fallar('No se pudo verificar las tarjetas. Intenta de nuevo.', 500)
    if (gruposSinTarjeta(soloAprobados(finales, approvedPlayers)).length > 0) return NextResponse.json({ error: ERROR_OTRO_INICIO }, { status: 409 })

    // El comité (otra pestaña) cambió el hándicap o el anotador de un grupo, o el hoyo de salida, mientras se armaban
    // las tarjetas: quedaron con lo viejo. Se deshace lo armado y se reintenta, igual que con un hándicap individual.
    if (gruposDelComiteCambiaron(groups, finales)) return fallar(ERROR_COMITE_CAMBIO_AL_INICIAR, 409)
    // Con el % de cada tarjeta enlazada, también las saltadas por ya armadas (un inicio que falló a medias).
    const tarjetasEnlazadas = finales.map((g) => g.ronda_libre_id).filter((id): id is string => !!id)
    const rondaCambio = await rondaDeSalidaCambioAlIniciar(svc, t.id, t, ronda1, tarjetasEnlazadas)
    if (rondaCambio === 'error') return fallar(ERROR_RELEER_RONDA_AL_INICIAR, 500)
    // Una tarjeta de un inicio anterior con otro %: reintentar no la arregla (este inicio la salta). Ya reportada.
    if (rondaCambio === 'tarjeta-vieja') return fallar(ERROR_TARJETA_CON_OTRO_HCP_PCT, 409)
    if (rondaCambio) return fallar(ERROR_COMITE_CAMBIO_AL_INICIAR, 409)

    // Una corrección de hándicap (Scoring → Resumen) que llegó mientras se armaban las
    // tarjetas dejó tarjeta o equipo con el número viejo: se deshace lo armado y se reintenta.
    // La que llegue DESPUÉS de esta relectura ya ve las tarjetas enlazadas y las corrige ella.
    const cambiaron = await handicapsCambiaronAlIniciar(svc, approvedPlayers)
    if (cambiaron === 'error') return fallar('No se pudo verificar los hándicaps. Intenta de nuevo.', 500)
    if (cambiaron) return fallar(ERROR_HANDICAP_CAMBIO_AL_INICIAR, 409)

    // Match play neto: la tabla de SI de cada match es la carta del que recibe golpes (LB-22). Con los hándicaps
    // ya confirmados. Idempotente; sin la columna (migración pendiente) rige la carta de la ronda, como antes.
    const tarjetasDeMatch = isMatchPlayFormat(resolveFormatoJuego(t)) ? tarjetasEnlazadas : []
    if (!(await fijarTablasDeSiDeLosMatches(svc, tarjetasDeMatch, teesDelTorneo))) {
      return fallar('No se pudo preparar el hándicap de los matches. Intenta de nuevo.', 500)
    }

    // ÚLTIMO: estado a in_progress, solo si todas las tarjetas quedaron armadas
    // y el torneo sigue sin iniciar. Si otro inicio ganó, lo propio no se deshace.
    // Las fechas corridas van en el mismo update compare-and-set.
    const enJuego = await ponerEnJuego(svc, t.id, fechas, { hcp_pct: t.hcp_pct, modo_juego: t.modo_juego })
    if (enJuego === 'otro-gano') {
      const ahora = await estadoAntesDeDeshacer(svc, t.id)
      // Sigue sin iniciar: lo que no calzó fue el hándicap de juego (lo cambiaron después de la relectura). Las
      // tarjetas armadas aquí tienen el % viejo: se deshacen y se reintenta, como cualquier cambio del comité.
      if (ahora === 'sin-iniciar') return fallar(ERROR_COMITE_CAMBIO_AL_INICIAR, 409)
      return NextResponse.json({ error: ahora === 'otro-estado' ? ERROR_CAMBIO_DE_ESTADO : ERROR_OTRO_INICIO }, { status: 409 })
    }
    if (enJuego === 'error') return fallar('No se pudo actualizar el estado del torneo. Intenta de nuevo.', 500)
    // Cosmético y a prueba de fallas (nunca lanza): el torneo YA está en juego, el inicio no responde error.
    if (fechas) await moverFechasDeRondas(svc, t.id, fechas.delta)

    // `fechaMovidaA`: el panel le avisa al organizador que la fecha se corrió a hoy.
    return NextResponse.json({ success: true, status: 'in_progress', fechaMovidaA: fechas?.date_start ?? null })
  } catch (err) {
    void captureError(err, { context: 'start-tournament', level: 'error', meta: { slug } })
    return fallar('Error interno al iniciar el torneo. Intenta de nuevo.', 500)
  }
}
