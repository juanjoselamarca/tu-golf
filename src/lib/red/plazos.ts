// FUENTE ÚNICA de los plazos de red del cliente (cuánto se espera a una consulta,
// fetch + cuerpo, antes de darla por perdida). Sin dependencias: lo importan tanto
// hooks ('use client') como capas de datos y componentes.

/**
 * Una consulta del polling en vivo (ronda libre y torneo). Una consulta colgada
 * (base o red lenta) no puede bloquear el polling, que espera la que está en curso.
 */
export const TIMEOUT_EN_VIVO_MS = 8_000

/**
 * Auto-selección del jugador invitado al abrir el scorer del torneo (`/guest-player`). Es una
 * comodidad, no un requisito: si no contesta, el invitado se elige de la lista. Corto a propósito
 * — el wifi de un club puede aceptar la conexión y no contestar nunca (portal cautivo).
 */
export const PLAZO_AUTOSELECCION_INVITADO_MS = 5_000

/**
 * Lectura de "¿Qué rondas cuentan?" (sesión + rondas del índice). `createClient()` no tiene plazo propio:
 * sin este, con el wifi del club que acepta y no contesta, la hoja se queda en "Cargando…".
 */
export const PLAZO_LECTURA_INDICE_MS = 10_000

/**
 * "Buscar mi tarjeta" del scorer del torneo (`POST /api/torneos/[slug]/tarjeta`): una acción del
 * jugador en cancha, que espera mirando el botón. Si no contesta, se le dice "Sin conexión".
 */
export const PLAZO_TARJETA_VIGENTE_MS = 10_000

/**
 * Sondeo del anotador vigente de una tarjeta de torneo (`leerAnotadorVigente`, cada 20 s): una lectura chica en
 * segundo plano; si no contesta, se reintenta en el próximo sondeo.
 */
export const PLAZO_ANOTADOR_VIGENTE_MS = 8_000

/** Chequeo de salud del banner de estado (`/api/health`). */
export const PLAZO_SALUD_MS = 10_000

/**
 * Inscripción a un torneo (join-info, inscribirse, guest-join): señal móvil pobre en
 * cancha; más holgado que el polling porque es una acción puntual del jugador.
 */
export const PLAZO_INSCRIPCION_MS = 12_000

/**
 * Importación de rondas (pantallazos, CSV, Garmin): el servidor puede tardar hasta su
 * `maxDuration` (60 s, lectura con IA). Se espera un poco más; sin plazo, una conexión
 * colgada dejaba el botón en "Subiendo..." para siempre.
 */
export const PLAZO_IMPORTACION_MS = 75_000

/**
 * Confirmación del import (`/api/import/confirm`, `maxDuration` 300 s): con un plazo menor,
 * una importación grande que el servidor sigue guardando se daría por perdida.
 */
export const PLAZO_CONFIRMAR_IMPORTACION_MS = 315_000

/**
 * Corte de un guardado de hoyo (`upsert_score`) del scorer del organizador. Cortar NO es fallar: el servidor
 * puede escribirlo igual después (sin `maxDuration` propio, Vercel le da 300 s). El scorer reenvía el valor
 * vigente con una secuencia nueva y la base descarta la vieja si llega tarde.
 */
export const PLAZO_GUARDAR_HOYO_MS = 15_000

/**
 * Envíos de un hoyo sin respuesta antes de mostrarlo como "sin confirmar" (scorers del jugador y del
 * organizador). Con el organizador el hoyo sigue reintentando después, con espera fija.
 */
export const INTENTOS_POR_HOYO = 3

/**
 * Corte de cada intento de `finalize_round` (cerrar la tarjeta) del scorer del organizador. Igual que un guardado:
 * cortar no es fallar; el siguiente intento recibe `round_closed` si el primero sí se aplicó.
 */
export const PLAZO_CERRAR_TARJETA_MS = 15_000

/**
 * Corte de la relectura del listado de jugadores después de cerrar una tarjeta (scorer del organizador). La tarjeta
 * ya está cerrada en la base: si la lectura no llega, el cierre igual termina y el listado se actualiza después.
 */
export const PLAZO_RELEER_TARJETAS_MS = 10_000

/**
 * Plazo de un guardado de score de la ronda libre, y de su cierre y su descarte (`@/lib/data/ronda-libre-scores`,
 * `@/lib/data/ronda-libre-cierre`). Caída del 04-oct-2026: con la base saturada un guardado tardaba 20-80 s y el
 * scorer quedaba colgado esperando. Pasado el plazo se devuelve un error de transporte: el golpe ya está en el
 * respaldo local y el scorer reintenta solo. Si la RPC termina tarde, cuando este dispositivo ya guardó algo más
 * nuevo, el servidor la descarta (ver `nuevaSecuencia`).
 */
export const PLAZO_GUARDADO_MS = 12_000

/** Plazo de las acciones del panel del organizador sobre el vínculo «Torneo dos formatos» (leer, vincular, desvincular). */
export const PLAZO_DOS_FORMATOS_MS = 12_000

/** Timeout of the organizer panel requests on tournament admins (read, invite, remove). */
export const MEMBERS_REQUEST_TIMEOUT_MS = 12_000
