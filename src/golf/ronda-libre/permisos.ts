/**
 * src/golf/ronda-libre/permisos.ts
 *
 * Quién puede hacer qué en una ronda libre, para que la UI no ofrezca lo que
 * el servidor va a rechazar.
 *
 * ESPEJO PARCIAL de `descartar_ronda_libre` (migración 20260929b), que rechaza
 * con P0003 si la ronda es demo, si no hay sesión o si quien llama no es
 * `creador_id` (esas tres reglas se replican acá; si cambian allá, cambian acá).
 * El RPC además rechaza rondas ligadas a un torneo (P0003 'ronda de torneo'): eso se replica con `origen`
 * (`OrigenDeLaTarjeta`, LB-38). Las rondas con datos asociados no (otra tabla): al creador se le puede ofrecer
 * "Descartar" y el servidor responder con un mensaje claro.
 * Desde 20261124120000 rechaza también una ronda que no está 'en_curso' (P0002) y una en curso
 * con alguna tarjeta ya guardada en un historial (P0003 'ronda con tarjetas guardadas'). Tampoco
 * se replica acá (otra tabla). El individual cierra el descarte en memoria al guardar la tarjeta
 * (`descarteCerrado` en useFinalizeRonda); tras recargar, o en el scorer de grupo, el botón se
 * ofrece y la respuesta del servidor lo cierra (`cerrada` de `descartarRondaLibre`).
 */

import { isMatchPlayFormat, isSharedBallFormat, isTeamFormat } from '../formats'
import { esEquipoDeClub, type HandicapOrigen } from './equipos-de-club'

/**
 * Si la tarjeta es de un torneo. Las tarjetas de un torneo las crea el organizador: sin esto, si anota una en el
 * scorer de grupo, ve «Descartar ronda» y el RPC la rechaza siempre ('ronda de torneo'; LB-38). Mientras no se sabe,
 * no se ofrece: descartar nunca apura, y en una tarjeta de torneo es un botón destructivo de más.
 */
export type OrigenDeLaTarjeta = 'de_torneo' | 'suelta' | 'no_se_sabe'

/**
 * El torneo de la tarjeta como lo carga el scorer de grupo (`fetchTorneoDeLaTarjeta`, mismo predicado que el RPC):
 * `null` = ronda suelta; `undefined` = no se sabe todavía. Se usa ese y no el embebido `grupos_de_torneo`
 * (`esTarjetaDeTorneo`) porque es el que el scorer de grupo ya usa para frenar el cierre (`useMotorDeTarjeta`) y viaja
 * en la copia local.
 */
export function origenSegunSuTorneo(torneo: object | null | undefined): OrigenDeLaTarjeta {
  if (torneo === undefined) return 'no_se_sabe'
  return torneo === null ? 'suelta' : 'de_torneo'
}

/**
 * En `/score`, que no lee el torneo para esto: la marca de inscripción que la ronda ya trae. Una tarjeta de torneo con
 * anotador lleva `admin_mode` y `/score` la saca antes de pintar; una SIN anotador (individual,
 * `anotacionDeLaTarjeta`) sí llega acá: en WHS todas sus filas llevan la marca; en raw con todos con cuenta no la hay,
 * se ofrece y el servidor responde (`cerrada` lo oculta).
 */
export function origenSegunLaMarca(jugadores: readonly Pick<FilaIndice, 'handicap_de_inscripcion'>[]): OrigenDeLaTarjeta {
  return esTarjetaDeInscripcionDeTorneo(jugadores) ? 'de_torneo' : 'suelta'
}

export function puedeDescartarRonda(
  ronda: { creador_id?: string | null; es_demo?: boolean | null } | null | undefined,
  userId: string | null | undefined,
  origen: OrigenDeLaTarjeta,
): boolean {
  if (!ronda || !userId) return false
  if (ronda.es_demo) return false
  if (origen !== 'suelta') return false
  return ronda.creador_id === userId
}

/**
 * ¿Este usuario lleva el score del grupo (scorer de grupo en modo admin)? FUENTE ÚNICA de las redirecciones entre
 * `/score`, `/score-grupo` y la ronda en vivo, y de la barra del admin. Si cada pantalla usara su versión (antes
 * `/score` miraba `admin_user_id ?? creador_id` y `/score-grupo` exigía `admin_mode`) una ronda sin modo admin
 * rebotaba entre las dos. En una Timba, quien no anota va a la ronda en vivo.
 */
export function anotaLaRonda(
  ronda: { admin_mode?: boolean | null; admin_user_id?: string | null } | null | undefined,
  userId: string | null | undefined,
): boolean {
  if (!ronda || !userId) return false
  return !!ronda.admin_mode && ronda.admin_user_id === userId
}

/**
 * Lo que dice si una ronda es la tarjeta de un grupo de torneo: los grupos que la apuntan
 * (`tournament_groups.ronda_libre_id`; el scorer de grupo lo lee embebido como `grupos_de_torneo`). Vacío o ausente =
 * ronda libre (o lectura sin el embebido: se trata como hasta hoy).
 */
export interface TarjetaDeTorneoConAnotador {
  admin_mode?: boolean | null
  admin_user_id?: string | null
  grupos_de_torneo?: ReadonlyArray<unknown> | null
}

/**
 * FUENTE ÚNICA (espejo de la rama 'libre' de `escritura_de_tarjeta_de_torneo`, migración
 * 20261201100000_tarjeta_de_torneo_un_anotador): ¿esta tarjeta la escribe SOLO su anotador vigente? Tarjeta de un
 * grupo de torneo con `admin_mode`. Ahí el servidor rechaza a cualquier otra cuenta (creador u organizador incluidos):
 * solo entra `anotaLaRonda`. Rondas libres, Timba y torneos sin anotador: false (las reglas de siempre).
 */
export function soloLaAnotaSuAnotador(ronda: TarjetaDeTorneoConAnotador | null | undefined): boolean {
  return !!ronda && ronda.admin_mode === true && esTarjetaDeTorneo(ronda)
}

/** Is the round a tournament group's card? (`grupos_de_torneo`; empty or absent = free round.) */
export function esTarjetaDeTorneo(ronda: Pick<TarjetaDeTorneoConAnotador, 'grupos_de_torneo'> | null | undefined): boolean {
  return (ronda?.grupos_de_torneo?.length ?? 0) > 0
}

/** What `isRondaManager` reads from the round. */
export interface RondaConGestores {
  creador_id?: string | null
  /** Accounts the base confirmed with `is_ronda_manager` besides the creator (the scorer adds the session account). */
  manager_user_ids?: ReadonlyArray<string> | null
}

/**
 * SINGLE SOURCE of who manages a round. Mirror of `is_ronda_manager` (migration 20261207230000): the creator, or an
 * account the base confirmed (an admin with 'play.run' in the tournament of the round's groups). Unconfirmed = only
 * the creator, the rule before that migration.
 */
export function isRondaManager(
  ronda: RondaConGestores | null | undefined,
  userId: string | null | undefined,
): boolean {
  if (!ronda || !userId) return false
  return ronda.creador_id === userId || (ronda.manager_user_ids ?? []).includes(userId)
}

/** Lo que el teléfono hace con la tarjeta de torneo (`estadoDelAnotador`). */
export type EstadoDelAnotador = 'anota' | 'entregando' | 'desactivado'

/**
 * ¿Este teléfono anota la tarjeta de torneo, entrega lo que le quedó o ya no anota? Espejo del cliente de
 * `escritura_de_tarjeta_de_torneo`:
 *  - fuera de una tarjeta con un solo anotador (`soloLaAnotaSuAnotador`), siempre 'anota' (nada cambia);
 *  - con golpes en la cola que el servidor ya no acepta como del anotador vigente (este teléfono dejó de anotar, o
 *    vuelve a anotar con una cola de un turno anterior: A→B→A), 'entregando': se mandan y caen como tardíos
 *    (nada se pierde) y recién después la pantalla cambia;
 *  - el anotador vigente con su cola al día: 'anota'; cualquier otro: 'desactivado'.
 * `turnoDeLaCola` null = cola sin turno (anterior a este cambio): vale como del turno vigente, igual que en el servidor
 * (`p_turno` NULL).
 */
export function estadoDelAnotador(
  ronda: (TarjetaDeTorneoConAnotador & { anotador_turno?: number | null }) | null | undefined,
  userId: string | null | undefined,
  turnoDeLaCola: number | null,
  hayPendientes: boolean,
): EstadoDelAnotador {
  if (!soloLaAnotaSuAnotador(ronda)) return 'anota'
  const vigente = anotaLaRonda(ronda, userId)
  const colaDeOtroTurno = turnoDeLaCola != null && turnoDeLaCola !== (ronda?.anotador_turno ?? 0)
  if (vigente && !(hayPendientes && colaDeOtroTurno)) return 'anota'
  if (hayPendientes) return 'entregando'
  return vigente ? 'anota' : 'desactivado'
}

/**
 * ¿Abrir el scorer de una tarjeta de torneo que este usuario ya no anota, en vez de mandarlo a la ronda en vivo? Sí si
 * la anotó antes (`anotadores_previos`: ve «Esta tarjeta ahora la anota…») o si su teléfono tiene golpes sin entregar
 * (los entrega primero). El resto sigue a la ronda en vivo.
 */
export function abreComoAnotadorAnterior(
  ronda: (TarjetaDeTorneoConAnotador & { anotadores_previos?: ReadonlyArray<string> | null }) | null | undefined,
  userId: string | null | undefined,
  hayPendientes: boolean,
): boolean {
  if (!userId || !soloLaAnotaSuAnotador(ronda) || anotaLaRonda(ronda, userId)) return false
  return hayPendientes || (ronda?.anotadores_previos ?? []).includes(userId)
}

/**
 * La misma regla que `anotaLaRonda`, como filtro de consulta (`.match()`): las rondas que anota `userId`. Para listar
 * («Tus tarjetas») sin copiar las columnas a mano: si la regla cambia, cambia en los dos lados.
 */
export function filtroQuienAnota(userId: string): { admin_mode: true; admin_user_id: string } {
  return { admin_mode: true, admin_user_id: userId }
}

/**
 * ¿Cada equipo se anota en su celular? Bola compartida, sin `admin_mode` (SQL: `admin_mode IS NOT TRUE`) y algún
 * equipo de club. Toda ronda de equipos de antes tiene `admin_mode` TRUE: ninguna cae acá.
 * (Antes en `./anotador-de-equipo`, que la re-exporta: aquí la necesita `anotaSuFilaDesdeScore` sin importar en ciclo.)
 */
export function unCelularPorEquipo(
  ronda: { formato_juego?: string | null; admin_mode?: boolean | null },
  equipos: ReadonlyArray<{ handicap_origen?: HandicapOrigen | null }>,
): boolean {
  return isSharedBallFormat(ronda.formato_juego) && ronda.admin_mode !== true && equipos.some(esEquipoDeClub)
}

/**
 * ¿Este usuario anota SU fila desde `/ronda-libre/<código>/score`? La ronda libre común: sin `admin_mode` cada jugador
 * anota la suya, salvo con un celular por equipo (ahí se anota el equipo desde el scorer de grupo). Es la condición con
 * que la ronda en vivo ofrece «Continuar marcando» (`PlayerScoringBar`); la sesión y que la ronda siga en curso las pone
 * quien llama. Con `admin_mode` anota solo `anotaLaRonda` (scorer de grupo), nadie desde `/score`.
 */
export function anotaSuFilaDesdeScore(
  ronda: {
    formato_juego?: string | null
    admin_mode?: boolean | null
    ronda_libre_jugadores?: ReadonlyArray<{ user_id?: string | null }> | null
  },
  userId: string | null | undefined,
  equipos: ReadonlyArray<{ handicap_origen?: HandicapOrigen | null }>,
): boolean {
  if (!userId || ronda.admin_mode) return false
  if (unCelularPorEquipo(ronda, equipos)) return false
  return (ronda.ronda_libre_jugadores ?? []).some((j) => j.user_id === userId)
}

/**
 * ¿El scorer de grupo deja anotar a este usuario la tarjeta de un grupo de torneo? Espejo de las dos puertas: en un
 * formato individual (con o sin modo admin), solo `anotaLaRonda` entra (`useRondaGrupoData` manda al resto a `/score`, y
 * `/score` los saca a la ronda en vivo). Los formatos por equipo deciden con `entradaAlScorerDeEquipos`, que deja a
 * quien gestiona la ronda (`isRondaManager`: el creador o un admin con 'play.run') salvo en una tarjeta con anotador
 * (`soloLaAnotaSuAnotador`: ahí solo él). Lo usa el panel del organizador para no ofrecer un «Anotar» que rebota; supone
 * que quien ve el panel tiene 'play.run' (hoy todo rol con acceso al panel lo tiene). Un rol futuro sin 'play.run'
 * debe filtrarse aquí.
 */
export function elScorerDelGrupoDejaAnotar(
  ronda: TarjetaDeTorneoConAnotador & { formato_juego?: string | null },
  userId: string | null | undefined,
): boolean {
  if (!userId) return false
  if (soloLaAnotaSuAnotador(ronda)) return anotaLaRonda(ronda, userId)
  if (isTeamFormat(ronda.formato_juego)) return true
  // Individual sin modo admin: cada jugador anota su fila desde `/score`; quien no juega no tiene fila que anotar.
  return anotaLaRonda(ronda, userId)
}

/**
 * ¿Esta tarjeta es de quien la mira/finaliza? FUENTE ÚNICA de "es mi tarjeta":
 * - los dos finalizadores (individual y grupo): entra al historial sólo si es SUYA;
 * - la máscara por visor del GWI (`filasDelVisorGWI` en `@/golf/stats/gwi`), que
 *   la usa también con los inscritos de un torneo (`players.user_id`).
 *
 * - Tarjeta de otra cuenta: no sin su confirmación (decisión de producto 01-oct-2026);
 *   esa persona la guarda desde la ronda terminada con "Guardar en mi historial".
 *   Además la RLS own_rounds rechazaría el insert (42501) en cada intento.
 * - Tarjeta de un invitado sin cuenta: no es de nadie con historial; antes el
 *   individual la guardaba en el historial de QUIEN ANOTABA y movía su índice.
 */
export function esMiTarjeta<T extends { user_id?: string | null }>(
  jugador: T | null | undefined,
  authUserId: string | null | undefined,
): jugador is T & { user_id: string } {
  return !!authUserId && !!jugador?.user_id && jugador.user_id === authUserId
}

/**
 * Lo que los predicados de índice necesitan de una fila de `ronda_libre_jugadores`.
 * `handicap_de_inscripcion` es OBLIGATORIO en el tipo (aunque admita null): así tsc
 * obliga a cada consumidor a seleccionar la columna. Un select que la omita haría que
 * una fila de torneo pareciera de ronda libre y su hándicap viajara a un visor sin
 * sesión. Nunca castear para saltarse esto.
 */
export interface FilaIndice {
  user_id?: string | null
  handicap?: number | null
  /** `true` = el `handicap` de la fila lo gobierna la inscripción del torneo (`filaDeHandicapDeTorneo`). */
  handicap_de_inscripcion: boolean | null
}

/**
 * FUENTE — ¿el índice de este jugador se lee de su PERFIL y no de la tarjeta?
 * Jugador con cuenta, sin `handicap` en la tarjeta y cuya fila NO la gobierna la
 * inscripción de un torneo. Una fila de torneo sin hándicap inscrito (WHS sin índice)
 * no cae al perfil: juega con índice 0, como en el board del torneo (que lo puntúa con
 * `handicap_at_registration ?? 0`). La tarjeta lo MUESTRA "S/Ind"; el board individual
 * del torneo todavía muestra "0" en la columna de índice
 * (`torneo/[slug]/en-vivo/formats/IndividualLeaderboard.tsx`) y, en la de hándicap de
 * juego, el CH de un índice 0, que según rating/slope/par puede ser "2" o "-1"
 * (pendiente: issue #804, llevar la señal de sin índice al board).
 * Decide de dónde se lee el índice (`profiles.indice`, que un anónimo no puede leer
 * por RLS: el board lo lee con el cliente de servicio, `indicesDePerfil`).
 * Lo que se le MUESTRA a un visor sin sesión es otra pregunta: `handicapOcultoSinSesion`.
 */
export function indiceVieneDelPerfil(jugador: FilaIndice): boolean {
  return !!jugador.user_id && jugador.handicap == null && !jugador.handicap_de_inscripcion
}

/**
 * ¿La ronda es una tarjeta armada desde la inscripción de un torneo? Alguna fila lleva `handicap_de_inscripcion`
 * (`filaDeHandicapDeTorneo`: en bola compartida, todas). Para vistas SIN la columna `grupos_de_torneo` (la pública en
 * vivo): una ronda libre suelta nunca la marca y no tiene por qué consultar torneos. Con esa columna, `esTarjetaDeTorneo`.
 */
export function esTarjetaDeInscripcionDeTorneo(jugadores: readonly Pick<FilaIndice, 'handicap_de_inscripcion'>[]): boolean {
  return jugadores.some(j => !!j.handicap_de_inscripcion)
}

/**
 * Decisión D1 del LB Open (LB-5): el TORNEO cuyo neto se publica completo también al visor sin sesión.
 *  - Match play: el resultado ES el neto (un match neto publicado en bruto puede mostrar otro ganador).
 *  - Bola compartida (scramble, foursome): el hándicap es del equipo, no el índice de nadie, sea calculado o del
 *    comité (Juanjo, 02-dic: «Neto, igual que el Ryder»). Las filas individuales igual viajan en bruto.
 * Mejor bola no: cada jugador juega con su propio hándicap, y su neto lo despeja.
 */
export function torneoPublicaNetoCompleto(args: { formatoJuego: string | null | undefined }): boolean {
  return isMatchPlayFormat(args.formatoJuego) || isSharedBallFormat(args.formatoJuego)
}

/**
 * FUENTE ÚNICA — LB-5 en la TARJETA de un torneo (Juanjo 8-dic, «Neto en copas»): quien abre sin cuenta la tarjeta
 * de un match o de una pareja ve el resultado real en neto, pero no el índice de nadie. La usan la respuesta pública
 * (`datosRondaLibrePublicos`, `courseHandicapsDeRonda`) y el scorer sin sesión (`netoNoDisponibleSinSesion`).
 *
 * «Tarjeta de torneo» tiene dos predicados con nombre, cada uno para lo suyo (Fable #1037 v2, P2 de #1031):
 *  - LEER el torneo (la escala del HCP visible, `fetchHoyosDelHcpVisiblePorTarjeta`, y el neto en vivo de la copa,
 *    `fetchTorneoParaNetoDeLaRonda`) pregunta a la base (`tournament_groups`) sin prefiltro por la marca: una tarjeta
 *    del torneo sin la marca igual es del torneo, y el scorer y el board del torneo tampoco la miran. Sin la marca, la
 *    vista de la ronda mostraría otro neto en vivo que el board (prorrateado en vez del HCP completo desde el hoyo 1);
 *  - PUBLICAR el neto al visor sin sesión decide sin leer el torneo, con la marca (`esTarjetaDeInscripcionDeTorneo`):
 *    si falta, se queda en el lado seguro (bruto).
 * Publicar exige:
 *  - modo neto (una copa gross no tiene neto que publicar) y un formato de `torneoPublicaNetoCompleto`;
 *  - la marca de inscripción (`esTarjetaDeInscripcionDeTorneo`): una ronda libre suelta sigue con la regla del 08-oct;
 *  - NINGUNA fila cuyo índice salga del perfil (`indiceVieneDelPerfil`): sin sesión ese índice no se lee, el jugador
 *    jugaría con 0 y un neto falso quedaría en el CDN (tarjeta mixta en modo raw).
 * Si algo de eso falta, la tarjeta sigue en bruto: el error es hacia el lado seguro.
 */
export function tarjetaPublicaNetoCompleto(ronda: {
  formato_juego?: string | null
  modo_juego?: string | null
  ronda_libre_jugadores: ReadonlyArray<FilaIndice>
}): boolean {
  return ronda.modo_juego === 'neto'
    && torneoPublicaNetoCompleto({ formatoJuego: ronda.formato_juego })
    && esTarjetaDeInscripcionDeTorneo(ronda.ronda_libre_jugadores)
    && !ronda.ronda_libre_jugadores.some(indiceVieneDelPerfil)
}

/**
 * PRIVACIDAD — ¿el hándicap de este jugador se le OCULTA a un visor sin sesión?
 * Jugador con cuenta cuyo número sale de su perfil o de su inscripción en un torneo
 * (que es su índice de FedeGolf/perfil): de cualquiera de los dos se deduce el índice
 * (decisión de producto 08-oct-2026). Un invitado sin cuenta, y el creador de una ronda
 * libre que tipeó su propio índice en la tarjeta (`user_id` + `handicap`, marca en
 * false), se siguen mostrando.
 */
export function handicapOcultoSinSesion(jugador: FilaIndice): boolean {
  return !!jugador.user_id && (jugador.handicap == null || !!jugador.handicap_de_inscripcion)
}

/**
 * El neto de la ronda NO se puede calcular en este teléfono (#511): ronda neto, sin
 * sesión y con algún jugador cuyo hándicap no viaja a un visor sin sesión
 * (`handicapOcultoSinSesion`): o vive en su perfil (`profiles` sólo es legible con
 * sesión) o lo gobierna la inscripción del torneo (la respuesta pública lo anula,
 * `datosRondaLibrePublicos`). Sin él ese jugador quedaría con índice 0 y su neto (o el
 * match) se puntuaría como gross. En ese caso el scorer muestra la clasificación bruta
 * (`vistaPublica`) y pide iniciar sesión para ver el neto.
 */
export function netoNoDisponibleSinSesion(
  ronda: { modo_juego?: string | null; formato_juego?: string | null; ronda_libre_jugadores: ReadonlyArray<FilaIndice> },
  conSesion: boolean,
): boolean {
  return !conSesion && ronda.modo_juego === 'neto' && ronda.ronda_libre_jugadores.some(handicapOcultoSinSesion)
    // La tarjeta de una copa sí tiene neto sin sesión: el hándicap de la inscripción está en la fila (LB-5, 8-dic).
    && !tarjetaPublicaNetoCompleto(ronda)
}
