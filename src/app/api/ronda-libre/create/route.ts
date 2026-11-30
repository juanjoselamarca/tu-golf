import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { z } from 'zod'
import { KNOWN_FORMAT_KEYS, TEAM_FORMAT_KEYS, isSharedBallFormat } from '@/golf/formats'
import { esFormatoPersonalizado } from '@/golf/formats/personalizado'
import { esFormatoSkins } from '@/golf/formats/skins/clave'
import type { FormatoJuego } from '@/golf/core/rules'
import { prepararJuegoDeRondaNueva } from '@/golf/ronda-libre/juego-de-ronda-nueva'
import { puedeCrearJuegoPersonalizado } from '@/lib/auth/juego-personalizado'
import { SKINS_LIBRE_ABIERTO } from '@/lib/auth/skins-libre-abierto'
import { handicapsDeEquipoDeRondaNueva, insertarEquiposDeRonda } from '@/lib/data/ronda-libre-equipos'
import {
  JUGADORES_POR_EQUIPO_CON_DRIVES,
  drivesMinimoParaGuardar,
  drivesMinimoPorJugador,
  nombreDeJugadorDeDrive,
} from '@/golf/formats/drives-scramble'
import { generarCodigoDeRonda, guardarCongeladoDelSkins, nombreDeCanchaDeRonda, reglasSinCongelado } from '@/lib/data/ronda-libre-crear'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { DETALLE_DEMASIADOS_EQUIPOS_DE_CLUB, validarNuevaRonda } from '@/golf/ronda-libre/validar-nueva-ronda'
import { NOMBRE_EQUIPO_MAX, nombreVisibleDeEquipo } from '@/golf/ronda-libre/nombre-de-equipo'
import {
  MAX_EQUIPOS_DE_CLUB,
  OPCIONES_QUIEN_ANOTA,
  adminModeDeEquiposDeClub,
  handicapsDeEquipoDeClub,
} from '@/golf/ronda-libre/equipos-de-club'
import { parseFechaISO } from '@/golf/tournament-fechas'
import { evaluarRondaLibre } from '@/lib/data/course-aptitud'
import { bloqueaRondaLibre, seArreglaJugandoGross } from '@/golf/courses/aptitud-torneo'
import { captureError } from '@/lib/error-tracking'
import { checkRateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { HANDICAP_INDEX_MIN, HANDICAP_INDEX_MAX, MENSAJE_HANDICAP_UN_DECIMAL, MENSAJE_INDICE_FUERA_DE_RANGO, tieneUnDecimalComoMaximo } from '@/golf/handicap-index-range'
import { checkModoAccess } from '@/golf/billing/require-feature'
import { perfilesQueExisten } from '@/lib/data/perfiles-existentes'
import { skinsParaCrearRonda } from '@/lib/data/skins-ronda-nueva'

export const dynamic = 'force-dynamic'

const MODOS = ['gross', 'neto'] as const

/**
 * Errores del INSERT de jugadores que la sugerencia `perfil_sugerido_id` PUEDE
 * causar: columna inexistente (PGRST204 en el caché de PostgREST, 42703 en
 * Postgres), FK a una cuenta que se borró (23503) y permiso de columna revocado
 * (42501). Se filtra solo por código, a propósito: si la causa es otra (p. ej.
 * otra FK o la policy), el reintento sin la sugerencia falla igual y queda como
 * error en `insert-jugadores`, con `reintentoSinSugerencia` para cruzarlos.
 */
const CODIGOS_SUGERENCIA_DESCARTABLE = new Set(['PGRST204', '42703', '23503', '42501'])

const playerSchema = z.object({
  nombre: z.string().min(1).max(100),
  // Lo ignora el servidor: el creador entra con su sesión y los rivales con null (#581).
  user_id: z.string().uuid().nullable(),
  // Cuenta que el creador eligió para un rival. Se graba en `perfil_sugerido_id`,
  // que no da ningún poder sobre la ronda (ver más abajo).
  perfil_sugerido_id: z.string().uuid().nullable().optional(),
  handicap: z.number().min(HANDICAP_INDEX_MIN, MENSAJE_INDICE_FUERA_DE_RANGO).max(HANDICAP_INDEX_MAX, MENSAJE_INDICE_FUERA_DE_RANGO).nullable(),
  tees: z.string().max(50).nullable(),
  is_guest: z.boolean().optional(),
  telefono_invitado: z.string().max(30).optional(),
  nombre_invitado: z.string().max(100).optional(),
})

const equipoSchema = z.object({
  // Sin espacios a los lados: un nombre de solo espacios ya no se graba en blanco.
  nombre: z.string().trim().min(1, 'Cada equipo necesita un nombre.').max(NOMBRE_EQUIPO_MAX, `El nombre del equipo puede tener hasta ${NOMBRE_EQUIPO_MAX} caracteres.`),
  jugadorIndices: z.array(z.number().int().min(0)),
})

/**
 * Scramble rápido: equipos con el hándicap del club y sin jugadores. Zod solo mira la forma; entero, rango
 * (depende de los hoyos), nombres repetidos y quién anota los responde `validarNuevaRonda` con el copy del modo.
 */
const equiposDeClubSchema = z.object({
  equipos: z.array(z.object({
    // Vacío vale: se graba el nombre por defecto, el mismo que muestra el formulario (`nombreVisibleDeEquipo`).
    nombre: z.string().trim().max(NOMBRE_EQUIPO_MAX, `El nombre del equipo puede tener hasta ${NOMBRE_EQUIPO_MAX} caracteres.`),
    handicap: z.number().nullable(),
    // Con `anotar_drives`: los jugadores del equipo. Cuántos, el largo y los repetidos los responde el validador.
    driveJugadores: z.array(z.string().max(100)).max(JUGADORES_POR_EQUIPO_CON_DRIVES).optional(),
  })).max(MAX_EQUIPOS_DE_CLUB, DETALLE_DEMASIADOS_EQUIPOS_DE_CLUB),
  quien_anota: z.enum(OPCIONES_QUIEN_ANOTA).nullable(),
  /** «¿Anotar drives?» Sí. Ausente = la ronda de siempre (y unos `driveJugadores` sueltos no se graban). */
  anotar_drives: z.boolean().optional(),
  /**
   * Con `anotar_drives`: el mínimo por jugador que eligió el creador (0 = sin mínimo). Zod solo mira que sea número;
   * entero y rango (dependen de los hoyos) los responde el validador. Ausente = el de siempre según los hoyos.
   */
  drives_minimo: z.number().optional(),
})

const createSchema = z.object({
  course_id: z.string().uuid().nullable(),
  course_name: z.string().min(1).max(200),
  tees: z.string().min(1).max(50),
  holes: z.number().int().refine(n => [9, 18, 27].includes(n), 'Holes must be 9, 18, or 27'),
  // Fecha de calendario real: `2026-02-30` pasaba el regex y moría en Postgres
  // como un 500 con el mensaje crudo de la base.
  fecha: z.string().refine(f => parseFechaISO(f) !== null, 'Fecha inválida'),
  hoyo_inicio: z.number().int().min(1).max(18),
  // Formatos del registro canónico + Timba libre (`personalizado`) y Skins (solo con permiso: se chequea más abajo).
  formato_juego: z.string().refine(f => KNOWN_FORMAT_KEYS.includes(f) || esFormatoPersonalizado(f) || esFormatoSkins(f), 'Formato inválido'),
  modo_juego: z.enum(MODOS),
  admin_mode: z.boolean(),
  recorridos: z.array(z.string()).optional(),
  jugadores: z.array(playerSchema).min(1).max(4),
  equipos: z.array(equipoSchema).optional(),
  /** Excluyente con `equipos`. `admin_mode` lo decide el servidor (`adminModeDeEquiposDeClub`). */
  equipos_de_club: equiposDeClubSchema.optional(),
  /** Timba libre y Skins: config del juego (`validarJuegoPersonalizado` / `validarConfigSkins`). Solo en esos formatos. */
  reglas_juego: z.unknown().optional(),
})

/**
 * Cuenta elegida para un rival, o null. El creador (posición 0) entra con su
 * sesión y un invitado no tiene cuenta: en esos casos se ignora lo que mande el
 * cliente. Una fila con datos de invitado (teléfono o nombre de invitado, que se
 * graban si son no vacíos) tampoco la lleva aunque `is_guest` venga en false: la
 * sugerencia nunca convive con datos de contacto de un invitado.
 */
function perfilSugerido(j: z.infer<typeof playerSchema>, i: number): string | null {
  if (i === 0 || j.is_guest || j.telefono_invitado || j.nombre_invitado) return null
  return j.perfil_sugerido_id ?? null
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Debes iniciar sesión' }, { status: 401 })
    }

    // Rate limit: 10 per minute (round creation)
    const rl = checkRateLimit(`create-ronda:${user.id}`, 10, 60 * 1000)
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Demasiados intentos. Intenta de nuevo más tarde.' },
        { status: 429, headers: rateLimitHeaders(rl) },
      )
    }

    const rawBody = await req.json()
    const parsed = createSchema.safeParse(rawBody)
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || 'Datos inválidos'
      return NextResponse.json({ error: msg, details: parsed.error.issues }, { status: 400 })
    }

    const body = parsed.data
    const esTimba = esFormatoPersonalizado(body.formato_juego)
    const esSkins = esFormatoSkins(body.formato_juego)

    // Timba libre: admins y probadores de la Timba (fuente única `puedeCrearJuegoPersonalizado`; la base lo repite con una guarda
    // RESTRICTIVE para el PATCH directo).
    if (esTimba && !(await puedeCrearJuegoPersonalizado(user.id))) {
      return NextResponse.json({ error: 'Timba libre todavía no está disponible para tu cuenta.' }, { status: 403 })
    }
    // Skins: cerrado por interruptor hasta que el scorer lo anote (la pantalla lo oculta, pero un POST directo no
    // puede crear una ronda que después no se puede jugar). Va antes del permiso: cerrado es cerrado para todos.
    if (esSkins && !SKINS_LIBRE_ABIERTO) {
      return NextResponse.json({ error: 'Skins todavía no está disponible.' }, { status: 403 })
    }
    // Skins: el mismo permiso (spec formato-skins, «Dónde existe»; la base repite la guarda con usuario_puede_crear_timba()).
    if (esSkins && !(await puedeCrearJuegoPersonalizado(user.id))) {
      return NextResponse.json({ error: 'Skins todavía no está disponible para tu cuenta.' }, { status: 403 })
    }
    if (!esTimba && !esSkins && body.reglas_juego !== undefined) {
      return NextResponse.json({ error: 'Las reglas de juego son solo para Timba libre y Skins.' }, { status: 400 })
    }

    // Reglas de formato, cantidad, equipos e índices: el MISMO validador que
    // corre la UI antes de habilitar "Crear ronda" (fuente única). Antes el
    // servidor tenía su propia copia, más corta: no miraba las posiciones de
    // `equipos`, así que un índice fuera de rango tiraba un 500 con la ronda y
    // sus jugadores ya creados, y `[0,0] + [1,1]` dejaba a dos jugadores sin equipo.
    const isTeamFormat = TEAM_FORMAT_KEYS.includes(body.formato_juego)
    const club = body.equipos_de_club ?? null
    // `equipos: []` cuenta como ausente: el cliente de la ronda con jugadores lo manda vacío en todo formato de equipos.
  if (club && body.equipos && body.equipos.length > 0) {
      return NextResponse.json({ error: 'La ronda lleva equipos con jugadores o equipos del club, no los dos.' }, { status: 400 })
    }
    const problema = validarNuevaRonda({
      cancha: body.course_name,
      formato: body.formato_juego as FormatoJuego,
      modo: body.modo_juego,
      jugadores: body.jugadores.map((j, i) => ({ nombre: j.nombre, indice: j.handicap, perfilId: perfilSugerido(j, i) })),
      equipos: isTeamFormat && !club ? body.equipos ?? [] : [],
      creadorId: user.id,
      ...(club
        ? { equiposDeClub: { equipos: club.equipos, holes: body.holes, quienAnota: club.quien_anota, anotarDrives: club.anotar_drives === true, drivesMinimo: club.drives_minimo } }
        : {}),
    })
    if (problema) {
      return NextResponse.json({ error: problema.detalle }, { status: 400 })
    }

    // Timba libre: el mismo validador que la UI + ids de los jugadores generados acá (cláusula 2).
    const timba = esTimba
      ? prepararJuegoDeRondaNueva({
          reglasJuego: body.reglas_juego,
          modoDeLaRonda: body.modo_juego,
          jugadores: body.jugadores.map(j => ({ nombre: j.nombre, indice: j.handicap })),
          holes: body.holes,
          courseId: body.course_id,
          adminMode: body.admin_mode,
          nuevoId: () => crypto.randomUUID(),
        })
      : null
    if (timba && !timba.ok) {
      return NextResponse.json({ error: timba.error }, { status: 400 })
    }

    // Skins: el índice se guarda numeric(4,1). Con dos decimales la base guardaría otro número que el que fijó los
    // golpes congelados (12.35 → 12.4 en la tarjeta, CH de 12.35): se rechaza antes de armar el contexto.
    const conDosDecimales = esSkins ? body.jugadores.find(j => j.handicap != null && !tieneUnDecimalComoMaximo(j.handicap)) : undefined
    if (conDosDecimales) {
      return NextResponse.json({ error: `Índice de ${conDosDecimales.nombre}: ${MENSAJE_HANDICAP_UN_DECIMAL}` }, { status: 400 })
    }

    // Skins: el mismo validador y el mismo contexto (CH en la escala de la ronda, SI de sus hoyos) que la pantalla.
    const skins = esSkins
      ? await skinsParaCrearRonda(supabase, {
          reglasJuego: body.reglas_juego,
          modoDeLaRonda: body.modo_juego,
          courseId: body.course_id,
          holes: body.holes,
          hoyoInicio: body.hoyo_inicio,
          recorridos: body.recorridos ?? null,
          tees: body.tees,
          jugadores: body.jugadores.map(j => ({ nombre: j.nombre, indice: j.handicap, tees: j.tees })),
          adminMode: body.admin_mode,
          nuevoId: () => crypto.randomUUID(),
        })
      : null
    if (skins && !skins.ok) {
      return NextResponse.json({ error: skins.error }, { status: skins.status })
    }
    /** Timba o Skins: reglas e ids de jugador ya asignados (un solo camino al insertar). */
    const juego = timba?.ok ? timba : skins?.ok ? skins : null

    // La cuenta elegida para un rival tiene que existir: un id inventado rompería
    // la FK en el INSERT (500 con la ronda a medio crear). Si la base no responde
    // se graba sin la sugerencia — es una referencia para aprender del uso, no
    // puede ser el motivo de que el grupo no pueda empezar a jugar.
    const pedidos = body.jugadores.map(perfilSugerido).filter((id): id is string => !!id)
    const perfilesValidos = pedidos.length === 0
      ? new Set<string>()
      : await perfilesQueExisten(pedidos).catch((err) => {
          void captureError(err, { context: 'ronda-libre.create.perfil-sugerido', userId: user.id, level: 'warning' })
          return null
        })
    const inexistente = perfilesValidos && body.jugadores.find((j, i) => {
      const id = perfilSugerido(j, i)
      return !!id && !perfilesValidos.has(id)
    })
    if (inexistente) {
      return NextResponse.json({
        error: `No encontramos la cuenta de ${inexistente.nombre.trim()}. Vuelve a buscar su cuenta o elige «Invitado».`,
      }, { status: 400 })
    }

    // Gate de plan: neto de Match Play / Best Ball / Stableford es Pro. El
    // asistente ya no deja elegirlo sin plan, pero el servidor es la autoridad
    // (repetir una ronda vieja, un body armado a mano, el plan que venció).
    const proRequerido = await checkModoAccess(supabase, user.id, body.formato_juego, body.modo_juego)
    if (proRequerido) {
      return NextResponse.json(proRequerido.body, { status: proRequerido.status })
    }

    // Guardarrail de datos de cancha. Dos preguntas que NO aplican en el mismo
    // momento, y por eso el gate vive FUERA del bloque de modo neto:
    //
    // - El par hoyo por hoyo hace falta SIEMPRE. Sin él no hay vs-par ni birdie
    //   en el scorer y el coach analiza una ronda sin referencia. Hasta el
    //   09-ago-2026 nadie lo preguntaba, y en producción quedaron 4 rondas
    //   finalizadas (12 jugadores) sobre el club PADRE de un complejo de 27
    //   hoyos con `recorridos` en null: el par no existía por ningún lado.
    // - El rating sólo hace falta en NETO: en gross no entra en ningún cálculo
    //   y bloquear por él sería un falso bloqueo.
    //
    // Falla ABIERTO, al revés que el gate de creación de torneos. Ese gate se
    // usa desde un escritorio y se puede reintentar; este corre con el jugador
    // parado en el tee 1. Un hipo de PostgREST no puede ser el motivo de que
    // no pueda empezar a jugar — y el guardarrail de `resolverCourseHandicap`
    // ya evita el número absurdo que este aviso sólo se adelanta a contar.
    if (body.course_id) {
      const veredicto = await evaluarRondaLibre(
        supabase,
        body.course_id,
        body.holes,
        body.recorridos ?? null,
        // Con equipos de club el neto sale del número del club, no de un course handicap: sin rating igual se
        // juega. El par por hoyo se sigue exigiendo.
        { requiereRating: body.modo_juego === 'neto' && !club },
      ).catch((err) => {
        // Se reporta SIEMPRE: este catch no distingue "se cayó PostgREST" de
        // "nuestro código está roto", y sin rastro el guardarrail se apaga en
        // silencio — que es peor que no tenerlo.
        captureError(err, {
          context: 'ronda-libre.gate-aptitud',
          meta: { courseId: body.course_id },
        })
        return null
      })
      if (bloqueaRondaLibre(veredicto)) {
        // Sólo se ofrece el gross como salida cuando de verdad la destraba.
        const salida = seArreglaJugandoGross(veredicto)
          ? ' Mientras tanto puedes jugarla en modo Gross (sin handicap).'
          : ''
        return NextResponse.json({ error: `${veredicto.mensaje}${salida}` }, { status: 400 })
      }
    }

    // Handicap de equipo (scramble/foursome): fuente canónica sobre el course
    // handicap sin redondear de cada jugador con su tee (src/lib/data/ronda-libre-equipos.ts).
    // Best ball: null (cada jugador juega con el suyo). Se calcula ANTES de crear
    // la ronda: lee la base, y si falla no puede dejar una ronda sin sus equipos.
    // Equipos de club: el número del club tal cual (gross: null), sin leer la base.
    const handicaps = club
      ? club.equipos.map(e => handicapsDeEquipoDeClub(body.modo_juego === 'neto' ? e.handicap : null))
      : isTeamFormat && body.equipos && body.equipos.length > 0
      ? await handicapsDeEquipoDeRondaNueva(
          supabase,
          { formato: body.formato_juego, courseId: body.course_id, holes: body.holes, recorridos: body.recorridos ?? null },
          body.equipos.map(equipo => equipo.jugadorIndices.map(idx => ({
            indice: body.jugadores[idx]?.handicap ?? null,
            tee: body.jugadores[idx]?.tees || body.tees,
          }))),
        )
      : []
    // Un equipo de bola compartida sin handicap jugaría con 0. El validador deja
    // equipos de 2 a 4 en scramble y best ball (todos con tabla) y de 2 exactos
    // en foursome; si eso cambia sin tabla nueva, se rechaza acá.
    // Un equipo de club en gross va sin hándicap a propósito: la regla no le aplica.
    if (!club && isSharedBallFormat(body.formato_juego) && handicaps.some(h => h.juego == null)) {
      return NextResponse.json({ error: 'No hay handicap de equipo para equipos de ese tamaño. Arma equipos de un tamaño permitido para este formato.' }, { status: 400 })
    }

    const codigo = await generarCodigoDeRonda(supabase)
    const normalizedCourseName = await nombreDeCanchaDeRonda(supabase, body.course_id, body.course_name)

    // B1: Atomic insert — ronda + jugadores in one transaction-like flow
    // Supabase JS doesn't support real transactions, but we can:
    // 1. Insert ronda
    // 2. Batch-insert all players at once (not one-by-one)
    // 3. If players fail, delete the ronda (compensating transaction)

    const rondaData: Record<string, unknown> = {
      codigo,
      creador_id: user.id,
      course_id: body.course_id,
      course_name: normalizedCourseName,
      tees: body.tees,
      holes: body.holes,
      fecha: body.fecha,
      estado: 'en_curso',
      hoyo_inicio: body.hoyo_inicio,
      modo_juego: body.modo_juego,
      formato_juego: body.formato_juego,
    }

    const adminMode = club ? adminModeDeEquiposDeClub(club.quien_anota, club.equipos.length) : body.admin_mode
    if (adminMode) {
      rondaData.admin_mode = true
      rondaData.admin_user_id = user.id
    }

    if (body.recorridos && body.recorridos.length > 0) {
      rondaData.recorridos = body.recorridos
    }

    if (juego) {
      rondaData.reglas_juego = reglasSinCongelado(juego.reglas)
    }

    // Drives del scramble: solo si se pidieron (sin ellos la fila es la de siempre).
    const conDrives = !!club && club.anotar_drives === true
    if (conDrives) {
      // Validado arriba (`validarNuevaRonda`): entero de 0 al tope de los hoyos. 0 = sin mínimo → null.
      rondaData.drives_minimo = drivesMinimoParaGuardar(club.drives_minimo ?? drivesMinimoPorJugador(body.holes) ?? 0)
    }

    const { data: ronda, error: rondaErr } = await supabase
      .from('rondas_libres')
      .insert(rondaData)
      .select('id')
      .single()

    if (rondaErr || !ronda) {
      void captureError(rondaErr ?? new Error('insert de ronda sin fila'), { context: 'ronda-libre.create.insert-ronda', userId: user.id })
      return NextResponse.json({ error: 'No se pudo crear la ronda. Intenta de nuevo.' }, { status: 500 })
    }

    /** Deshace la ronda a medio crear (cascada: jugadores, equipos y miembros). */
    const deshacerRonda = async () => {
      // RLS que no deja borrar devuelve 0 filas SIN error: se cuenta lo borrado
      // para que una ronda a medio crear que sobrevive no pase en silencio.
      const { data, error } = await supabase.from('rondas_libres').delete().eq('id', ronda.id).select('id')
      if (error || !data?.length) {
        void captureError(error ?? new Error('deshacer ronda borró 0 filas'), { context: 'ronda-libre.create.deshacer', userId: user.id, meta: { rondaId: ronda.id } })
      }
    }

    // Batch insert all players at once (atomic per Supabase)
    const playerRows = body.jugadores.map((j, i) => {
      const perfil = perfilSugerido(j, i)
      return {
        // Timba libre y Skins: el id que `reglas_juego.jugadorIds` ya le asignó a esta posición.
        ...(juego ? { id: juego.jugadorIds[i] } : {}),
        ronda_id: ronda.id,
        nombre: j.nombre.trim(),
        // Sólo el creador entra con cuenta. El creador NO puede escribir el
        // user_id de un rival: eso le metía la ronda (y sus avisos push, el
        // permiso de anotar, su historial y su índice) a cualquier usuario sin su
        // permiso (#581).
        user_id: i === 0 ? user.id : null,
        // La cuenta que el creador eligió para el rival va aparte y sin poderes:
        // ninguna policy, función, push ni historial lee esta columna
        // (perfil-sugerido-sin-poderes / -lectores en src/__tests__). Sólo se manda
        // cuando hay una, así una ronda sin rivales con cuenta no la nombra.
        ...(perfil && perfilesValidos?.has(perfil) ? { perfil_sugerido_id: perfil } : {}),
        scores: {},
        handicap: j.handicap,
        tees: j.tees || body.tees,
        is_guest: j.is_guest || false,
        telefono_invitado: j.telefono_invitado || null,
        nombre_invitado: j.nombre_invitado || null,
      }
    })

    const insertarJugadores = (filas: typeof playerRows) => supabase
      .from('ronda_libre_jugadores')
      .insert(filas)
      .select('id, nombre')

    let { data: insertedPlayers, error: playersErr } = await insertarJugadores(playerRows)

    // La sugerencia nunca impide jugar: si el INSERT (una sola sentencia, nada
    // quedó grabado) falla por la columna `perfil_sugerido_id` — aún no aplicada
    // o deshecha en prod, una cuenta borrada entre la validación y el INSERT, o
    // permisos — se registra y se reintenta UNA vez sin ella.
    const conSugerencia = playerRows.some(f => 'perfil_sugerido_id' in f)
    let reintentoSinSugerencia = false
    if (playersErr && conSugerencia && CODIGOS_SUGERENCIA_DESCARTABLE.has(playersErr.code ?? '')) {
      void captureError(playersErr, {
        context: 'ronda-libre.create.perfil-sugerido-insert',
        userId: user.id,
        level: 'warning',
        meta: { rondaId: ronda.id, code: playersErr.code },
      })
      reintentoSinSugerencia = true
      const sinSugerencia = playerRows.map(({ perfil_sugerido_id: _descartada, ...resto }) => resto)
      ;({ data: insertedPlayers, error: playersErr } = await insertarJugadores(sinSugerencia))
    }

    // Timba libre y Skins: las filas tienen que ser exactamente las de `jugadorIds`, o los puntos y la plata quedarían corridos.
    const juegoDescuadrado = !!juego && !!insertedPlayers &&
      !juego.jugadorIds.every(id => insertedPlayers!.some(p => p.id === id))
    if (playersErr || !insertedPlayers || insertedPlayers.length !== playerRows.length || juegoDescuadrado) {
      void captureError(playersErr ?? new Error('insert de jugadores incompleto'), {
        context: 'ronda-libre.create.insert-jugadores',
        userId: user.id,
        meta: { rondaId: ronda.id, reintentoSinSugerencia },
      })
      await deshacerRonda()
      return NextResponse.json({
        error: 'Error al registrar jugadores. La ronda no fue creada.',
      }, { status: 500 })
    }

    // Team format: insert equipos + members
    const equiposAInsertar = club
      ? club.equipos.map((equipo, i) => ({
          nombre: nombreVisibleDeEquipo(equipo.nombre, i),
          handicaps: handicaps[i],
          // El creador es la única tarjeta y el único miembro del equipo 1 (plan §1): su historial, el cierre y
          // "repetir ronda" siguen funcionando igual. Los demás equipos no tienen jugadores.
          jugadorIds: i === 0 ? [insertedPlayers[0].id] : [],
          handicapOrigen: 'club' as const,
          // Un celular por equipo: el equipo 1 lo anota el creador desde ya. Los demás los reclama cada celular.
          anotadorUserId: i === 0 && !adminMode ? user.id : null,
          ...(conDrives ? { driveJugadores: (equipo.driveJugadores ?? []).map(nombreDeJugadorDeDrive) } : {}),
        }))
      : isTeamFormat && body.equipos && body.equipos.length > 0
      ? body.equipos.map((equipo, i) => ({
          nombre: equipo.nombre,
          handicaps: handicaps[i],
          jugadorIds: equipo.jugadorIndices.map(idx => insertedPlayers[idx].id),
        }))
      : []
    if (equiposAInsertar.length > 0) {
      const grabados = await insertarEquiposDeRonda(supabase, ronda.id, equiposAInsertar)
      if (!grabados.ok) {
        void captureError(grabados.error, { context: 'ronda-libre.create.insert-equipos', userId: user.id })
        await deshacerRonda()
        return NextResponse.json({ error: 'Error al armar los equipos. La ronda no fue creada.' }, { status: 500 })
      }
    }

    // Skins: los golpes congelados los graba el servidor, no el INSERT del creador (la base lo exige).
    if (skins?.ok) {
      // createAdminClient() lanza si falta la service key: también deshace la ronda (nunca un Skins sin congelado).
      const congelado = await Promise.resolve()
        .then(() => guardarCongeladoDelSkins(createAdminClient(), ronda.id, skins.reglas as unknown as Record<string, unknown>))
        .catch((error: unknown) => ({ ok: false as const, error }))
      if (!congelado.ok) {
        void captureError(congelado.error, { context: 'ronda-libre.create.skins-congelado', userId: user.id, meta: { rondaId: ronda.id } })
        await deshacerRonda()
        return NextResponse.json({ error: 'No pudimos guardar el Skins. Revisa tu señal e intenta de nuevo.' }, { status: 503 })
      }
    }

    // Course snapshot (non-blocking)
    if (body.course_id && ronda.id) {
      try {
        const { saveCourseSnapshot } = await import('@/lib/save-course-snapshot')
        await saveCourseSnapshot(supabase, 'rondas_libres', ronda.id, body.course_id, null, body.tees)
      } catch { /* non-blocking */ }
    }

    return NextResponse.json({
      ok: true,
      ronda_id: ronda.id,
      codigo,
    })
  } catch (err) {
    void captureError(err, { context: 'ronda-libre.create' })
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 })
  }
}
