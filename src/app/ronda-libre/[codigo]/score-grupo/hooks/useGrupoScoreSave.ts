'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type React from 'react'
import { createClient } from '@/lib/supabase'
import { captureError } from '@/lib/error-tracking'
import { saveRondaLibreScores, saveRondaEquiposScores, ERRCODE_SIN_RESPUESTA } from '@/lib/data/ronda-libre-scores'
import {
  RONDA_ERRCODE, esNoReintentable, esRechazoDeAnotadorDesactivado, esRechazoDeEquipoAjeno, esRechazoDeEquipoTerminado, esRechazoDeTarjetaAjena,
  esRechazoQueDescarta, rechazoQuePuedeSerSesion,
} from '@/lib/data/ronda-libre-cierre'
import type { EstadoDelAnotador } from '@/golf/ronda-libre/permisos'
import { sesionDelScorer } from '@/lib/auth/sesion-del-scorer'
import { addToast } from '@/hooks/useToast'
import { haptic } from '@/lib/ronda/helpers'
import {
  saveGroupScores,
  marcarPendientes,
  ID_PENDIENTE_EQUIPO,
  esIdDeEquipo,
  equipoIdDeClave,
  confirmarPendientes,
  leerPendientes,
  hayPendientes,
  limpiarCopiaLocalDeRonda,
  apartarRechazados,
  leerRechazados,
  confirmarRechazados,
  olvidarRechazado,
  saveGroupFuera,
  turnoDeLaCola,
  turnoDelAnotador,
  marcarEntregaTardia,
  type ValorPendiente,
} from '@/lib/ronda/score-storage'
import { esFueraDelHoyo, estaFueraDelHoyo, soloGolpes, type FueraPorJugador } from '@/golf/formats/skins/fuera-del-hoyo'
import { FUERA_DEL_HOYO } from '@/golf/formats/skins/motor'
import { useAntiToque, type PendingScoreConfirm } from './useAntiToque'
import { confirmarRondaBorrada } from '@/lib/data/ronda-libre-estado'
import { AVISO_EQUIPO_YA_TERMINADO, AVISO_RONDA_NO_EXISTE } from '@/components/ronda/finalizar-copy'
import type { RondaLibre } from '@/types/ronda'
import { limitarGolpes } from '@/golf/ronda-libre/golpes-por-hoyo'
import { golpesAReintentar, hayEquipoTerminadoConApartados } from './apartados-del-envio'

export type GrupoSaveStatus = 'idle' | 'saving' | 'saved' | 'error'

export { PENDING_CONFIRM_MS, EDIT_WINDOW_MS, type PendingScoreConfirm } from './useAntiToque'
/** A2: se envía lo pendiente tantos ms después del último tap (cualquier jugador). */
export const SAVE_DEBOUNCE_MS = 500
/** Reintentos de un envío ante un error puntual (backoff 400ms × intento). */
export const SAVE_RETRIES = 3
/**
 * Sincronización automática: con golpes pendientes tras un envío fallido se reintenta
 * solo cada tanto y al recuperar la red (caída del 04-oct-2026: el scorer no reintentaba
 * nunca y el marcador perdió ~1 h de sincronización).
 */
export const REINTENTO_SYNC_MS = 15_000
/**
 * Reenvíos de confirmación tras una caída: reenviar los valores actuales deja el
 * servidor en el último valor aunque un envío que "venció" por plazo aterrice tarde.
 * Desde que los guardados llevan secuencia (`nuevaSecuencia`), el servidor ya
 * descarta el envío vencido de esta misma carga de la página.
 */
export const REENVIO_CONFIRMACION_MS = [30_000, 180_000] as const

export interface GrupoScoreSave {
  saveStatus: GrupoSaveStatus
  setSaveStatus: React.Dispatch<React.SetStateAction<GrupoSaveStatus>>
  /**
   * Cuántos envíos dejaron golpes nuevos en el servidor en esta sesión: sube una vez por envío en que entró al menos
   * una tarjeta (también si otra se rechazó o quedó sin respuesta) y nunca por uno en que no entró ninguna. Sirve de
   * señal para volver a leer lo que se calcula con los golpes (el juego de la Timba). `saveStatus` no sirve para
   * eso: pasa por "guardando" y "listo" en cada envío, y cada cambio era un pedido de más.
   */
  guardados: number
  hasUnsaved: boolean
  setHasUnsaved: React.Dispatch<React.SetStateAction<boolean>>
  /** A1: jugador/hoyo esperando el segundo tap. */
  pendingScoreConfirm: PendingScoreConfirm | null
  /**
   * +/- sobre un jugador en un hoyo (con anti-toque, edit window y envío debounced). Skins: `'X'` marca «Fuera del
   * hoyo» (sin golpes); un +/- sobre una X la cambia por el par del hoyo.
   */
  handleScoreChange: (jugadorId: string, hole: number, cambio: number | typeof FUERA_DEL_HOYO) => void
  /**
   * Envía al servidor todo lo pendiente. Con `overrideScores` (p.ej. pares autocompletados
   * al avanzar) primero los respalda y los marca como pendientes. Dice si el servidor contestó que la
   * ronda está cerrada (P0002): lo pendiente queda en el teléfono y Finalizar no lo toma por falta de señal.
   * Con `reintentarRechazados` (Finalizar) también reenvía las tarjetas que el servidor rechazó en firme.
   */
  saveAllScores: (
    overrideScores?: Record<string, Record<number, number>>,
    opciones?: { reintentarRechazados?: boolean },
  ) => Promise<ResultadoEnvio>
  /** Agenda un envío de lo pendiente (debounced). Lo usa también el score de equipos. */
  programarEnvio: () => void
  /** Envía lo pendiente YA, sin debounce (confirmar el último hoyo; también al ocultarse la página y al salir). */
  enviarYa: () => Promise<unknown>
  /** Hay golpes en el teléfono que el servidor todavía no tiene (se reintenta solo). */
  pendienteDeEnvio: boolean
  /** El servidor rechazó un envío porque la ronda ya se cerró (en otro dispositivo). */
  rondaCerrada: boolean
  /** La ronda ya no existe (P0001): las copias locales se borraron y se avisó; hay que salir. */
  rondaNoExiste: boolean
  /**
   * El servidor rechazó el envío (P0003) y el teléfono ya no tiene sesión: se perdió en plena ronda. No es falta
   * de señal: el aviso pide iniciar sesión (los golpes siguen pendientes y suben al volver).
   */
  sesionPerdida: boolean
  /**
   * Hay golpes de una tarjeta de esta ronda apartados en el teléfono por un rechazo firme (P0004, equipo terminado)
   * que el servidor todavía no aceptó. Se recalcula al cerrar cada envío: un «guardado» de otro hoyo no lo tapa.
   */
  rechazoFirmeVigente: boolean
}

/**
 * Cómo quedó la ronda según el último envío: 'ronda_cerrada' si el servidor respondió P0002 (o P0001 de
 * una cerrada); 'ronda_borrada' si se confirmó borrada (el guardado ya avisó, limpió y saca al marcador).
 */
export type EstadoTrasEnvio = 'ronda_cerrada' | 'ronda_abierta' | 'ronda_borrada'

/**
 * Resultado de un envío: cómo quedó la ronda y qué tarjetas (jugador, o `eq:<id>` de equipo) el servidor
 * rechazó en firme y siguen rechazadas (P0004/22023 = INVALID_DELTA). Sus golpes están apartados en el
 * teléfono (`apartarRechazados`): Finalizar no cierra con ellas y nombra a cada una. Sólo tarjetas que
 * la pantalla muestra y que siguen en la ronda: un P0001 con la ronda viva (el jugador ya no está) aparta
 * sus golpes pero no bloquea Finalizar. Una rechazada antes cuyo reenvío de esta vez no tuvo respuesta no
 * está: sus golpes siguen pendientes de subir y eso es falta de señal, no un rechazo (`hayPendientes`).
 */
export interface ResultadoEnvio {
  estado: EstadoTrasEnvio
  rechazadas: { id: string; code: string }[]
  /** El envío rebotó y el teléfono ya no tiene sesión (ver `sesionPerdida`): Finalizar pide iniciar sesión. */
  sesionPerdida?: boolean
  /** Rebotó un golpe de un equipo ya terminado (apartado y avisado): «Terminar mi equipo» no sigue. */
  equipoTerminado?: boolean
  /**
   * Tarjeta de torneo: en este envío el servidor dijo que la anota otro (centinela: guardó lo enviado como tardío, o
   * tarjeta ajena). Lo de esta pantalla ya no es la tarjeta: el cierre no sigue.
   */
  otroAnotador?: boolean
}

/**
 * Entrada y guardado de golpes del scorer de GRUPO (un anotador, varias
 * tarjetas):
 *   - A1 anti-toque: cambiar un score ya existente pide 2 taps (2s).
 *   - A3 edit window: tras confirmar, 3s de ediciones libres sobre el mismo
 *     jugador/hoyo (correcciones iterativas 9→4 sin re-confirmar).
 *   - A2 envío debounced: 500ms después del último tap se envía TODO lo pendiente.
 *
 * Resiliencia (caída del 04-oct-2026): cada golpe queda PENDIENTE en el teléfono
 * (`marcarPendientes`) hasta que el servidor confirma ese valor exacto. Si no responde
 * (plazo de 12 s), no se reintenta a ciegas: se marca "sin enviar", el scorer muestra el
 * aviso y la sincronización automática reintenta cada 15 s y al volver la red.
 * Todo guardado va por la capa de datos (merge server-side vía RPC y aviso a seguidores).
 */
export function useGrupoScoreSave(input: {
  ronda: RondaLibre | null
  codigo: string
  currentHole: number
  setScores: React.Dispatch<React.SetStateAction<Record<string, Record<number, number>>>>
  /**
   * `scores` al día con el último `setScores` (`useEstadoConRef`), no con el último render: el toque calcula el valor
   * siguiente desde acá. Una ref copiada en un efecto llegaba tarde si el toque venía antes (revisión Fable, PR #888).
   */
  scoresRef: Readonly<React.MutableRefObject<Record<string, Record<number, number>>>>
  parMap: Record<number, number>
  /** Scores de equipo en pantalla (scramble/foursome): también se reenvían tras una caída. */
  teamEquipos?: ReadonlyArray<{ id: string; scores: Record<string, number> }>
  /**
   * Un celular por equipo (`@/golf/ronda-libre/anotador-de-equipo`). Sin esto (ronda de un celular) nada cambia.
   *  - `ajenos`: equipos que anota otro celular. Lo pendiente de uno de ellos (anotado antes de que lo reclamaran)
   *    NO se envía y sale de pendientes: el creador pasa `puede_anotar_ronda` y pisaría los golpes del otro celular.
   *  - `alPerderEquipo`: el servidor rechazó (P0003) los golpes de un equipo que este celular ya no anota (lo
   *    liberaron). No hay reintento posible: salen de pendientes y la pantalla relee quién anota qué.
   */
  unCelularPorEquipo?: { ajenos: ReadonlyArray<{ id: string }>; alPerderEquipo: () => void }
  /** Skins: hoyos con X de cada tarjeta (aparte de los golpes). Fuera del skins no se pasa: la tecla X no existe. */
  fueraDelHoyo?: {
    setFuera: React.Dispatch<React.SetStateAction<Record<string, Record<number, true>>>>
    /** Al día con el último `setFuera` (`useEstadoConRef`). */
    fueraRef: Readonly<React.MutableRefObject<Record<string, Record<number, true>>>>
  }
  /** La ronda sigue viva pero un jugador ya no está (Skins editado en otro lado): la pantalla relee la ronda. */
  alFaltarUnJugador?: () => void
  /**
   * Tarjeta de torneo con un anotador (`useAnotadorVigente`). Sin esto (ronda libre, Timba) nada cambia.
   *  - `estado` distinto de 'anota': no se anota ni se reenvía nada nuevo; lo que quedó en la cola se entrega
   *    ('entregando' lo manda ya) y el servidor lo guarda como tardío (nada se pierde).
   *  - `alCambiarElAnotador`: el servidor dijo que la tarjeta la anota otro (centinela o P0003
   *    `tarjeta_de_otro_anotador`): la pantalla relee el anotador sin esperar el próximo sondeo.
   *  - `turno`: el turno VIGENTE de la tarjeta (`useAnotadorVigente.turno`, no el pintado). El reenvío de confirmación
   *    se salta si cambió entre que se agendó y que dispara (A→B→A: la copia de esta pantalla es de antes).
   */
  anotador?: { estado: EstadoDelAnotador; alCambiarElAnotador: () => void; turno?: number | null }
}): GrupoScoreSave {
  const { ronda, codigo, currentHole, setScores, scoresRef, parMap } = input

  const [saveStatus, setSaveStatus] = useState<GrupoSaveStatus>('idle')
  const [guardados, setGuardados] = useState(0)
  const [hasUnsaved, setHasUnsaved] = useState(false)
  const { pendingScoreConfirm, puedeCambiar } = useAntiToque(currentHole)
  /** Un envío falló y quedan golpes pendientes: aviso visible + sincronización automática. */
  const [sinEnviar, setSinEnviar] = useState(false)
  const sinEnviarRef = useRef(false)
  const marcarSinEnviar = useCallback((v: boolean) => { sinEnviarRef.current = v; setSinEnviar(v) }, [])
  const [sesionPerdida, setSesionPerdidaState] = useState(false)
  const [rechazoFirmeVigente, setRechazoFirmeVigente] = useState(false)
  const sesionPerdidaRef = useRef(false)
  const setSesionPerdida = useCallback((v: boolean) => { sesionPerdidaRef.current = v; setSesionPerdidaState(v) }, [])
  const envioDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const enVueloRef = useRef(false)
  const otraVueltaRef = useRef(false)
  const confirmacionesRef = useRef<ReturnType<typeof setTimeout>[]>([])
  const avisoDefinitivoRef = useRef(false)
  /** Tarjetas rechazadas en firme en esta sesión y todavía no aceptadas (id → código del rechazo). */
  const rechazadasRef = useRef(new Map<string, string>())
  /**
   * Cuántos ciclos de envío vieron que la tarjeta la anota otro (centinela o ajena). Un contador, no un booleano: un
   * envío lo compara antes y después, y la vuelta extra anidada (`sincronizarRef`) no le borra lo visto.
   */
  const otroAnotadorVistoRef = useRef(0)
  /** Tarjetas que el servidor confirmó fuera de la ronda (P0001 con la ronda viva): apartadas, no bloquean. */
  const fueraDeRondaRef = useRef(new Set<string>())
  /**
   * Finalizar reenvía las rechazadas y avisa con nombre: el aviso genérico del rechazo no sale encima. Dura
   * todo el ciclo de Finalizar, incluida la vuelta extra que corre al terminar un envío que estaba en vuelo.
   */
  const silenciarAvisoRef = useRef(false)
  /** Equipos (`eq:<id>`) cuyo golpe rebotó por equipo terminado y que el servidor no volvió a aceptar. Por equipo y sin
   * reset por llamada: la vuelta extra de un envío en vuelo no borra la señal (Fable, 2ª vuelta del PR 2/2). */
  const equiposTerminadosRef = useRef(new Set<string>())
  /** Ciclo de envío en curso (incluye la vuelta extra que pidió quien llegó mientras viajaba). */
  const cicloRef = useRef<Promise<void> | null>(null)
  const [rondaCerrada, setRondaCerrada] = useState(false)
  // Lo mismo que `rondaCerrada`, leído al terminar un envío (el estado llega recién en el próximo render).
  const rondaCerradaRef = useRef(false)
  const [rondaNoExiste, setRondaNoExiste] = useState(false)
  // Con la ronda borrada y su copia local limpia, nada vuelve a escribirla (un toque la recrearía).
  const rondaBorradaRef = useRef(false)
  /**
   * La pantalla ya se fue. El último envío (el de `vaciar` al desmontar) termina después del cleanup: no agenda
   * reenvíos de confirmación, que correrían con los golpes congelados de esta pantalla y pisarían en el servidor una
   * corrección hecha al volver (Fable, PR A 25-nov).
   */
  const desmontadoRef = useRef(false)

  /* ── Cleanup de timers al desmontar ── */
  useEffect(() => {
    desmontadoRef.current = false
    const confirmaciones = confirmacionesRef.current // el array nunca se reasigna
    return () => {
      desmontadoRef.current = true
      if (envioDebounceRef.current) clearTimeout(envioDebounceRef.current)
      for (const t of confirmaciones) clearTimeout(t)
    }
  }, [])

  const sincronizarRef = useRef<() => Promise<unknown>>(async () => {})
  const saveAllRef = useRef<(o?: Record<string, Record<number, number>>) => Promise<unknown>>(async () => {})
  const equiposRef = useRef(input.teamEquipos ?? [])
  useEffect(() => { equiposRef.current = input.teamEquipos ?? [] }, [input.teamEquipos])
  const porCelularRef = useRef(input.unCelularPorEquipo)
  useEffect(() => { porCelularRef.current = input.unCelularPorEquipo }, [input.unCelularPorEquipo])
  const alFaltarUnJugadorRef = useRef(input.alFaltarUnJugador)
  useEffect(() => { alFaltarUnJugadorRef.current = input.alFaltarUnJugador }, [input.alFaltarUnJugador])
  // Tarjeta de torneo que este teléfono ya no anota (o que entrega una cola de otro turno): no entra nada nuevo.
  const estadoDelAnotador = input.anotador?.estado ?? 'anota'
  const escrituraCortadaRef = useRef(estadoDelAnotador !== 'anota')
  useEffect(() => { escrituraCortadaRef.current = estadoDelAnotador !== 'anota' }, [estadoDelAnotador])
  const alCambiarElAnotadorRef = useRef(input.anotador?.alCambiarElAnotador)
  useEffect(() => { alCambiarElAnotadorRef.current = input.anotador?.alCambiarElAnotador }, [input.anotador?.alCambiarElAnotador])
  const turnoVigenteRef = useRef(input.anotador?.turno ?? null)
  useEffect(() => { turnoVigenteRef.current = input.anotador?.turno ?? null }, [input.anotador?.turno])
  // La X se lee de su ref al día (`useEstadoConRef`); fuera del skins no hay mapa ni tecla. `fuenteFueraRef` solo
  // cambia una vez (al cargar la ronda y saber que es skins): lo leen los reenvíos programados, que viven más que un render.
  const sinFueraRef = useRef<FueraPorJugador>({})
  const fueraRef = input.fueraDelHoyo?.fueraRef ?? sinFueraRef
  const fuenteFueraRef = useRef(fueraRef)
  useEffect(() => { fuenteFueraRef.current = fueraRef }, [fueraRef])
  const setFuera = input.fueraDelHoyo?.setFuera

  /** Tarjetas que la pantalla muestra y que el servidor no confirmó fuera de la ronda (el organizador sacó al jugador). */
  const tarjetasVigentes = useCallback((): Set<string> => new Set([
    ...(ronda?.ronda_libre_jugadores ?? []).map(j => j.id),
    ...equiposRef.current.map(eq => ID_PENDIENTE_EQUIPO(eq.id)),
  ].filter(id => !fueraDeRondaRef.current.has(id))), [ronda])

  /* ── Envía TODO lo pendiente (jugadores y equipos) ── */
  const enviarTodo = useCallback(async (overrideScores?: Record<string, Record<number, number>>) => {
    if (!ronda || rondaBorradaRef.current) return
    // Con la escritura cortada (`anotador`), la pantalla no agrega golpes: solo sale lo que ya estaba en la cola.
    if (overrideScores && !escrituraCortadaRef.current) {
      // Respaldo local SIEMPRE primero — sobrevive offline y reload — y quedan pendientes.
      saveGroupScores(codigo, overrideScores)
      for (const j of ronda.ronda_libre_jugadores) {
        if (overrideScores[j.id]) marcarPendientes(codigo, j.id, overrideScores[j.id])
      }
    }
    // Con un envío en vuelo no se lanza otro: se pide una vuelta más y se ESPERA a que
    // termine (Finalizar lee `hayPendientes` justo después; sin esperar, mentía "sin conexión").
    if (enVueloRef.current) { otraVueltaRef.current = true; await cicloRef.current; return }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (hayPendientes(codigo)) marcarSinEnviar(true)
      setSaveStatus('error')
      return
    }
    if (!hayPendientes(codigo)) {
      // La cola ya está vacía (p.ej. la vació tarde el envío del desmontaje de una visita anterior): si la pantalla
      // seguía «sin enviar» por un fallo previo, ya no es cierto; sin esto el reintento de 15 s salía por aquí para
      // siempre y el último hoyo quedaba pegado en «Enviar hoyo N».
      // Cola vacía = nada sin guardar (todo cambio marca pendiente): baja también `hasUnsaved` (el aviso al salir).
      if (sinEnviarRef.current) { marcarSinEnviar(false); setSaveStatus('idle') }
      setHasUnsaved(false)
      return
    }

    enVueloRef.current = true
    setSaveStatus('saving')
    let terminar: () => void = () => {}
    cicloRef.current = new Promise<void>(res => { terminar = res })
    // Fuera del try: si algo lanza después de que entraron golpes, el catch igual los cuenta.
    let entraron = 0
    try {
      const supabase = createClient()
      let ok = false
      let attempts = 0
      let rechazoDefinitivo: string | null = null
      let vioRondaCerrada = false
      let noExiste = false
      // Tarjetas que entraron en este envío (en cualquier vuelta): decide si `guardados` sube.
      let rechazoDeSesion = false
      let equipoPerdido = false
      let faltaUnJugador = false
      let equipoYaTerminado = false
      // La tarjeta de torneo la anota otro teléfono (centinela o P0003 `tarjeta_de_otro_anotador`).
      let otroAnotador = false
      // La sesión del teléfono se consulta a lo más UNA vez por ciclo (antes, con sesión válida y un rebote en
      // cada intento, eran hasta 3 getSession seguidos).
      let sesionDelCiclo: ReturnType<typeof sesionDelScorer> | null = null
      const sesion = () => (sesionDelCiclo ??= sesionDelScorer(supabase))
      // La ronda se cerró en otro dispositivo / golpe fuera de rango: no se reintenta, pero tampoco
      // se informa como guardado. Sólo lo que el servidor no va a aceptar nunca sale de pendientes: con
      // la ronda cerrada (P0002) los golpes se quedan en el teléfono, porque se puede reabrir (reabrir un
      // torneo devuelve sus rondas a 'en_curso') y al volver al scorer se reenvían.
      const rechazar = (id: string, golpes: Record<string, ValorPendiente>, code: string) => {
        // Rechazo firme: sale de pendientes (no se reintenta solo) pero los golpes quedan apartados en el
        // teléfono; Finalizar no cierra con esta tarjeta y la nombra.
        if (esRechazoQueDescarta({ code })) {
          apartarRechazados(codigo, id, golpes)
          // P0001 con la ronda viva: ese jugador (o equipo) ya no está en la ronda. Sus golpes quedan
          // apartados en el teléfono, pero no bloquean Finalizar (no hay corrección posible desde acá).
          if (code === RONDA_ERRCODE.NOT_FOUND) { fueraDeRondaRef.current.add(id); rechazadasRef.current.delete(id) }
          else rechazadasRef.current.set(id, code)
        }
        rechazoDefinitivo = code
        // Aunque otra tarjeta del mismo envío tenga otro rechazo: con un P0002 la ronda está cerrada.
        if (code === RONDA_ERRCODE.FINALIZED) vioRondaCerrada = true
        if (avisoDefinitivoRef.current || silenciarAvisoRef.current) return
        avisoDefinitivoRef.current = true
        // TODO(aviso-único): "los cambios nuevos no se guardan" ya no es cierto (se guardan en el teléfono y
        // suben si la ronda se reabre). El aviso al jugador va en su propio PR (decisión de Juanjo: aviso único).
        addToast({
          type: 'error',
          title: code === RONDA_ERRCODE.FINALIZED ? 'La ronda ya fue finalizada' : 'Un golpe no se pudo guardar',
          message: code === RONDA_ERRCODE.FINALIZED
            ? 'Se cerró desde otro dispositivo; los cambios nuevos no se guardan.'
            : 'El servidor lo rechazó. Revisa ese hoyo.',
          duration: 6000,
        })
      }
      while (!ok && attempts < SAVE_RETRIES) {
        const noEncontrados: [string, Record<string, ValorPendiente>][] = []
        const porCelular = porCelularRef.current
        const ajenos = new Set((porCelular?.ajenos ?? []).map(e => ID_PENDIENTE_EQUIPO(e.id)))
        // Toda la cola viaja con el turno de su primer golpe (tarjeta de torneo). Sin turno (ronda libre), la llamada de siempre.
        const turnoCola = turnoDeLaCola(codigo)
        const turno = turnoCola == null ? {} : { turno: turnoCola }
        const envios = Object.entries(leerPendientes(codigo)).map(async ([id, golpes]) => {
          // Equipo de otro celular: lo suyo no se pisa desde acá.
          if (ajenos.has(id)) { confirmarPendientes(codigo, id, golpes); return { error: null } }
          const r = esIdDeEquipo(id)
            ? await saveRondaEquiposScores(supabase, { codigo, equipoId: equipoIdDeClave(id), delta: soloGolpes(golpes), ...turno })
            : await saveRondaLibreScores(supabase, { codigo, jugadorId: id, delta: golpes, ...turno })
          if (!r.error) {
            entraron++
            confirmarPendientes(codigo, id, golpes)
            confirmarRechazados(codigo, id, golpes)
            equiposTerminadosRef.current.delete(id)
            if (!leerRechazados(codigo)[id]) rechazadasRef.current.delete(id)
          }
          // Tarjeta de torneo que ya anota otro: el servidor guardó estos golpes como tardíos (los revisa el
          // organizador). Ya están allá: salen de la cola y no se reintentan.
          else if (esRechazoDeAnotadorDesactivado(r.error)) {
            confirmarPendientes(codigo, id, golpes)
            marcarEntregaTardia(codigo)
            otroAnotador = true
            return { error: null }
          }
          // Tarjeta de torneo que esta cuenta nunca anotó. Sin sesión el servidor también la da por ajena (`auth.uid()`
          // NULL, anon conserva EXECUTE): primero se mira la sesión; perdida, los golpes siguen pendientes y el aviso
          // pide iniciar sesión. Con sesión es definitivo: quedan apartados en el teléfono, Finalizar los nombra y la
          // pantalla avisa que se los muestre al organizador.
          else if (esRechazoDeTarjetaAjena(r.error)) {
            if ((await sesion()).estado !== 'ok') {
              rechazoDeSesion = rechazoDeSesion || (await sesion()).estado === 'sin_sesion'
              return r
            }
            apartarRechazados(codigo, id, golpes)
            rechazadasRef.current.set(id, r.error.code)
            otroAnotador = true
            return { error: null }
          }
          // No encontró ronda+jugador (o equipo): se decide abajo, con UNA lectura de la ronda.
          else if (r.error.code === RONDA_ERRCODE.NOT_FOUND) { noEncontrados.push([id, golpes]); return { error: null } }
          // Equipo ya terminado (el «Terminar» se aplicó sin respuesta): el golpe es legítimo y queda apartado; «Corregir
          // mi tarjeta» lo pinta encima y «Terminar mi equipo» lo reenvía (`reintentarRechazados`). No es sesión.
          else if (esIdDeEquipo(id) && esRechazoDeEquipoTerminado(r.error)) {
            confirmarPendientes(codigo, id, golpes)
            apartarRechazados(codigo, id, golpes)
            equipoYaTerminado = true
            equiposTerminadosRef.current.add(id)
            return { error: null }
          }
          // Un celular por equipo: el equipo lo anota otro celular (P0003 'equipo_de_otro_anotador', también para el
          // creador) o lo liberaron (con sesión P0003; anon recibe 42501). Definitivo: el pendiente se descarta.
          else if (esIdDeEquipo(id) && (esRechazoDeEquipoAjeno(r.error) || (porCelular && r.error.code === RONDA_ERRCODE.FORBIDDEN))) {
            confirmarPendientes(codigo, id, golpes)
            equipoPerdido = true
            return { error: null }
          }
          else if (esNoReintentable(r.error)) { rechazar(id, golpes, r.error.code); return { error: null } }
          return r
        })
        const results: { error: { code?: string; details?: string } | null }[] = await Promise.all(envios)
        // Rebote del servidor (P0003 en golpes, 42501 en equipos: anon no ejecuta esa RPC): se decide por la
        // sesión del teléfono. Sin sesión no se reintenta a los 400 ms (daría lo mismo); el de 15 s sigue.
        if (!rechazoDeSesion && results.some(r => rechazoQuePuedeSerSesion(r.error))
          && (await sesion()).estado === 'sin_sesion') rechazoDeSesion = true
        if (noEncontrados.length > 0) {
          // Borrada → limpiar y salir. Viva (falta ese jugador o equipo) → rechazo de esas tarjetas.
          // Sin señal para confirmarlo → como servidor sin respuesta: nada se limpia y se reintenta.
          const veredicto = await confirmarRondaBorrada(supabase, codigo)
          if (veredicto === 'ronda_borrada') { noExiste = true; break }
          // Cerrada (el RPC busca la fila antes de mirar el estado): como P0002, lo pendiente se guarda.
          if (veredicto === 'ronda_cerrada') for (const [id, golpes] of noEncontrados) rechazar(id, golpes, RONDA_ERRCODE.FINALIZED)
          else if (veredicto === 'ronda_viva') {
            for (const [id, golpes] of noEncontrados) rechazar(id, golpes, RONDA_ERRCODE.NOT_FOUND)
            faltaUnJugador = true
          }
          else results.push({ error: { code: ERRCODE_SIN_RESPUESTA } })
        }
        ok = !results.some(r => r.error)
        attempts++
        // Sin respuesta / sin red: el servidor está caído, reintentar a los 400 ms no
        // sirve. Se avisa ya y la sincronización automática reintenta cada 15 s.
        if (results.some(r => r.error?.code === ERRCODE_SIN_RESPUESTA) || rechazoDeSesion) break
        if (!ok && attempts < SAVE_RETRIES) await new Promise(r => setTimeout(r, 400 * attempts))
      }

      // Rebote de equipo terminado: no es «guardado» (ni vibración); lo de abajo puede pisarlo. El golpe apartado queda en
      // rechazados (no se pierde al salir): con la cola vacía no queda nada por enviar y `hasUnsaved` baja; si no, la
      // pantalla decía «Enviando…» sin nada en vuelo (revisión UX LB P2). El rebote sí es una respuesta con sesión
      // válida: apaga el aviso de sesión (si no, «Terminar» el otro equipo cortaría por él).
      if (equipoYaTerminado) {
        const quedanPorEnviar = hayPendientes(codigo)
        setSaveStatus('idle'); marcarSinEnviar(quedanPorEnviar)
        if (!quedanPorEnviar) setHasUnsaved(false)
        if (!rechazoDeSesion) setSesionPerdida(false)
        addToast({ ...AVISO_EQUIPO_YA_TERMINADO, type: 'info', duration: 8000 })
      }
      // Terminado también se relee: si era el único de este celular, la carga lleva a la vista en vivo («Corregir»).
      if (equipoPerdido || equipoYaTerminado) porCelularRef.current?.alPerderEquipo()
      if (faltaUnJugador) alFaltarUnJugadorRef.current?.()
      if (otroAnotador) { otroAnotadorVistoRef.current++; alCambiarElAnotadorRef.current?.() }
      if (noExiste) {
        // Igual que el scorer individual: se borra toda la copia local de la ronda, se avisa y se sale.
        rondaBorradaRef.current = true
        limpiarCopiaLocalDeRonda(codigo)
        marcarSinEnviar(false)
        setHasUnsaved(false)
        setSaveStatus('error')
        addToast({ ...AVISO_RONDA_NO_EXISTE, type: 'info', duration: 8000 })
        setRondaNoExiste(true)
      } else if (otroAnotador) {
        // No es un guardado (ni vibración ni «guardado»): lo que quede en la cola sigue reintentándose.
        const quedan = hayPendientes(codigo)
        marcarSinEnviar(quedan)
        setSaveStatus(quedan ? 'error' : 'idle')
        if (!quedan) setHasUnsaved(false)
        if (!rechazoDeSesion) setSesionPerdida(false)
      } else if (rechazoDefinitivo) {
        // Otro jugador del mismo envío puede haber quedado sin respuesta (o la ronda está cerrada y lo
        // pendiente se guarda): sigue "sin enviar". Con la ronda cerrada no se reintenta (ver abajo).
        marcarSinEnviar(hayPendientes(codigo))
        setSaveStatus('error')
        if (vioRondaCerrada) { rondaCerradaRef.current = true; setRondaCerrada(true) }
        // Caso mixto (un P0004 de una tarjeta y el 42501 de la de equipos sin sesión en el mismo envío): el
        // rechazo firme no tapa que la sesión se perdió; sin esto el aviso de iniciar sesión no aparecía.
        // Y al revés: un rechazo firme SIN problema de sesión (P0004 con la sesión ya recuperada) apaga el
        // aviso; si no, quedaba pegado con la ronda cerrada, que ya no reintenta (Fable #833).
        if (rechazoDeSesion) setSesionPerdida(true)
        else if (sesionPerdidaRef.current && (await sesion()).estado === 'ok') setSesionPerdida(false)
      } else if (ok && !hayPendientes(codigo) && !equipoYaTerminado) {
        // Entró todo: la ronda está abierta (se reabrió, si un envío anterior la vio cerrada).
        rondaCerradaRef.current = false
        setSesionPerdida(false)
        // El próximo rechazo firme vuelve a avisar.
        avisoDefinitivoRef.current = false
        const veniaDeCaida = sinEnviarRef.current
        marcarSinEnviar(false)
        setSaveStatus('saved')
        setHasUnsaved(false)
        haptic(20)
        setTimeout(() => setSaveStatus('idle'), 1500)
        if (veniaDeCaida && !desmontadoRef.current) {
          // Tarjeta de torneo: si cambia de manos antes del reenvío (aunque vuelva a este teléfono), la copia de esta
          // pantalla es de antes y pisaría lo que anotó el otro con el turno nuevo. Se mira el turno VIGENTE (el que
          // anota golpes puede quedar en el pintado, `turnoConQueSeAnota`) y también el de anotar.
          const turnoAlAgendar = turnoDelAnotador(codigo)
          const vigenteAlAgendar = turnoVigenteRef.current
          for (const ms of REENVIO_CONFIRMACION_MS) {
            // Reenvía los valores actuales: deja en el servidor lo último aunque un envío vencido aterrice tarde.
            confirmacionesRef.current.push(setTimeout(() => {
              // Este teléfono dejó de anotar la tarjeta de torneo: reenviar su copia caería toda como tardía.
              if (escrituraCortadaRef.current || turnoVigenteRef.current !== vigenteAlAgendar || turnoDelAnotador(codigo) !== turnoAlAgendar) return
              for (const eq of equiposRef.current) marcarPendientes(codigo, ID_PENDIENTE_EQUIPO(eq.id), eq.scores)
              // Skins: las X también (no van en `scores`).
              for (const [id, hoyos] of Object.entries(fuenteFueraRef.current.current)) {
                const x = Object.fromEntries(Object.keys(hoyos).map(h => [h, FUERA_DEL_HOYO]))
                if (Object.keys(x).length > 0) marcarPendientes(codigo, id, x)
              }
              void saveAllRef.current(scoresRef.current)
            }, ms))
          }
        }
      } else if (!ok) {
        marcarSinEnviar(true)
        setSaveStatus('error')
        // Sesión vencida o cerrada en plena ronda: el aviso es el de iniciar sesión, no "Sin conexión" (sin
        // poder confirmarla, sí es falta de señal y se reintenta).
        if (rechazoDeSesion) setSesionPerdida(true)
        // El aviso estaba puesto y este envío falló por otra cosa (5xx, red): si el teléfono ya tiene sesión
        // (la recuperó en otra pestaña o se renovó), el aviso de iniciar sesión ya no es cierto.
        else if (sesionPerdidaRef.current && (await sesion()).estado === 'ok') setSesionPerdida(false)
      }
      // Fuera de las ramas: un envío mixto (una tarjeta rechazada en firme, otra adentro) también deja golpes nuevos.
      if (entraron > 0 && !noExiste) setGuardados(n => n + 1)
    } catch (err) {
      // Algo lanzó a mitad del envío (no un error devuelto): sin esto quedaba «Enviando…» deshabilitado y sin reintento.
      void captureError(err, { context: 'useGrupoScoreSave.enviarTodo', level: 'error', meta: { codigo } })
      // Si lanzó después de confirmar todo, la cola está vacía: no se deja una barra de error fija sin reintento.
      const quedan = hayPendientes(codigo)
      marcarSinEnviar(quedan)
      setSaveStatus(quedan ? 'error' : 'idle')
      // Cola vacía = nada sin guardar: sin esto quedaba «Enviando…» pegado sin nada en vuelo.
      if (!quedan) setHasUnsaved(false)
      if (entraron > 0) setGuardados(n => n + 1)
    } finally {
      enVueloRef.current = false
      // Lo apartado por un rechazo firme sigue fuera del servidor aunque este envío haya entrado (otro hoyo, otra
      // tarjeta): el ícono no dice «Guardado» mientras quede (revisión UX LB P2). Se lee del teléfono, así también
      // cuenta lo apartado antes de recargar la página.
      const vigentes = tarjetasVigentes()
      setRechazoFirmeVigente(Object.entries(leerRechazados(codigo))
        .some(([id, golpes]) => vigentes.has(id) && Object.keys(golpes ?? {}).length > 0))
      try {
        if (otraVueltaRef.current) {
          otraVueltaRef.current = false
          await sincronizarRef.current()
        }
      } finally {
        terminar()
      }
    }
  }, [ronda, codigo, marcarSinEnviar, tarjetasVigentes])

  const saveAllScores = useCallback(async (
    overrideScores?: Record<string, Record<number, number>>,
    opciones?: { reintentarRechazados?: boolean },
  ): Promise<ResultadoEnvio> => {
    // Las tarjetas fuera de la ronda no bloquean Finalizar: sus golpes apartados se quedan en el teléfono.
    const vigentes = tarjetasVigentes
    const antes = vigentes()
    for (const id of [...rechazadasRef.current.keys()]) if (!antes.has(id)) rechazadasRef.current.delete(id)
    if (opciones?.reintentarRechazados && ronda && !rondaBorradaRef.current) {
      // Antes que `overrideScores` (lo más nuevo en pantalla gana).
      for (const [id, libres] of golpesAReintentar(leerRechazados(codigo), leerPendientes(codigo), antes)) marcarPendientes(codigo, id, libres)
    }
    // Sólo Finalizar silencia, y deja el silencio como estaba: la vuelta extra (`sincronizarRef`, sin opciones)
    // corre dentro de su ciclo y no debe des-silenciarlo (salía el genérico encima del aviso con nombre).
    const otroAnotadorAntes = otroAnotadorVistoRef.current
    const silenciar = Boolean(opciones?.reintentarRechazados)
    const silencioPrevio = silenciarAvisoRef.current
    if (silenciar) silenciarAvisoRef.current = true
    try {
      await enviarTodo(overrideScores)
    } finally {
      if (silenciar) silenciarAvisoRef.current = silencioPrevio
    }
    if (rondaBorradaRef.current) return { estado: 'ronda_borrada', rechazadas: [] }
    const despues = vigentes()
    const pendientes = leerPendientes(codigo)
    const rechazadas = [...rechazadasRef.current]
      .filter(([id]) => despues.has(id) && Object.keys(pendientes[id] ?? {}).length === 0)
      .map(([id, code]) => ({ id, code }))
    const estado = rondaCerradaRef.current ? 'ronda_cerrada' : 'ronda_abierta'
    return {
      estado, rechazadas, sesionPerdida: sesionPerdidaRef.current,
      equipoTerminado: hayEquipoTerminadoConApartados(equiposTerminadosRef.current, antes, leerRechazados(codigo)),
      otroAnotador: otroAnotadorVistoRef.current > otroAnotadorAntes,
    }
  }, [enviarTodo, ronda, codigo, tarjetasVigentes])

  useEffect(() => {
    saveAllRef.current = saveAllScores
    sincronizarRef.current = () => saveAllScores()
  }, [saveAllScores])

  /** A2: envía lo pendiente 500 ms después del último tap (de cualquier jugador o equipo). */
  const programarEnvio = useCallback(() => {
    if (envioDebounceRef.current) clearTimeout(envioDebounceRef.current)
    envioDebounceRef.current = setTimeout(() => {
      envioDebounceRef.current = null
      void sincronizarRef.current()
    }, SAVE_DEBOUNCE_MS)
  }, [])

  /** Envía lo pendiente YA, sin esperar el debounce (el envío programado, si había, ya no hace falta). */
  const enviarYa = useCallback(() => {
    if (envioDebounceRef.current) { clearTimeout(envioDebounceRef.current); envioDebounceRef.current = null }
    return sincronizarRef.current()
  }, [])

  /*
   * ── Lo pendiente sale al dejar la pantalla ──
   * Cada golpe queda en la cola del teléfono al tocar, pero el envío espera el debounce. Salir del scorer (volver,
   * bloquear el teléfono, cambiar o cerrar la app) cancelaba ese envío: el golpe llegaba recién al volver a abrir el
   * scorer, y si el anotador no volvía (hoyo 18 del ensayo 25-nov) su equipo quedaba con un hoyo menos. Al ocultarse
   * la página y al desmontar se envía YA. No es garantía: si el sistema mata la pestaña (cerrar la app en iOS) el envío
   * puede cortarse, y lo pendiente sigue en la cola del teléfono hasta que se vuelva a abrir el scorer. Por eso el
   * último hoyo no dice «anotado» ni «terminó» hasta que el servidor confirma (`ultimoHoyoSinSubir` en la página). Con la ronda cerrada no (cada intento daría P0002; lo pendiente espera a que se reabra).
   */
  useEffect(() => {
    const vaciar = () => {
      if (rondaCerradaRef.current || rondaBorradaRef.current) return
      if (envioDebounceRef.current || hayPendientes(codigo)) void enviarYa()
    }
    const alCambiarVisibilidad = () => { if (document.visibilityState === 'hidden') vaciar() }
    document.addEventListener('visibilitychange', alCambiarVisibilidad)
    window.addEventListener('pagehide', vaciar)
    return () => {
      document.removeEventListener('visibilitychange', alCambiarVisibilidad)
      window.removeEventListener('pagehide', vaciar)
      vaciar()
    }
  }, [codigo, enviarYa])

  /* ── Score change ── */
  const handleScoreChange = useCallback((jugadorId: string, hole: number, cambio: number | typeof FUERA_DEL_HOYO) => {
    if (rondaBorradaRef.current || escrituraCortadaRef.current) return
    // Sin el mapa de la X (fuera de un skins) la tecla no existe: una X que llegara igual no se anota.
    const marcaX = esFueraDelHoyo(cambio)
    if (marcaX && !setFuera) return
    // El estado siguiente se calcula aquí, desde las refs (al día aunque dos toques lleguen antes de re-renderizar), y
    // los efectos (respaldo, cola, anti-toque, vibración) corren una vez por toque. Los updaters de abajo son puros:
    // React puede llamarlos dos veces (StrictMode) sin anotar ni respaldar dos veces.
    const prev = scoresRef.current
    const existingScore = prev[jugadorId]?.[hole]
    const teniaX = estaFueraDelHoyo(fueraRef.current[jugadorId], hole)
    if (marcaX && teniaX) return // ya está marcado

    // A1 anti-toque / A3 edit window: cambiar un valor ya anotado (golpes o X) pide el 2º toque.
    const hayValor = (existingScore != null && existingScore > 0) || teniaX
    if (!puedeCambiar(jugadorId, hole, hayValor)) return

    // Aplicar el cambio: respaldo local + pendiente hasta que el servidor lo confirme.
    const par = parMap[hole] ?? 4
    let valor: ValorPendiente
    let tarjeta: Record<number, number>
    if (marcaX) {
      // La X no es un número: el hoyo queda sin golpes (nunca se inventa uno).
      valor = FUERA_DEL_HOYO
      tarjeta = Object.fromEntries(Object.entries(prev[jugadorId] ?? {}).filter(([h]) => Number(h) !== hole))
    } else {
      // Sobre una X, el primer cambio deja el par (lo que se ve en gris en un hoyo sin anotar) y de ahí se ajusta.
      valor = teniaX ? limitarGolpes(par) : limitarGolpes((existingScore ?? par) + (cambio as number))
      tarjeta = { ...(prev[jugadorId] ?? {}), [hole]: valor }
    }
    const next = { ...prev, [jugadorId]: tarjeta }
    setScores(next)
    if (setFuera && marcaX !== teniaX) {
      const hoyos = { ...(fueraRef.current[jugadorId] ?? {}) }
      if (marcaX) hoyos[hole] = true
      else delete hoyos[hole]
      const fuera = { ...fueraRef.current, [jugadorId]: hoyos }
      setFuera(fuera)
      saveGroupFuera(codigo, fuera)
    }
    setHasUnsaved(true)
    saveGroupScores(codigo, next)
    marcarPendientes(codigo, jugadorId, { [hole]: valor })
    olvidarRechazado(codigo, jugadorId, hole)
    haptic(10)
    programarEnvio()
  }, [parMap, codigo, programarEnvio, setScores, scoresRef, fueraRef, puedeCambiar, setFuera])

  /* ── Tarjeta de torneo: la cola de un teléfono que dejó de anotar sale YA (pre-mortem: nada se pierde) ── */
  useEffect(() => {
    if (estadoDelAnotador === 'entregando') void enviarYa()
  }, [estadoDelAnotador, enviarYa])

  /* ── Sincronización automática: reintento periódico + al recuperar la red ── */
  // Con la ronda cerrada no: cada intento daría P0002. Lo pendiente espera a que se reabra.
  const pendienteDeEnvio = sinEnviar
  useEffect(() => {
    if (!pendienteDeEnvio || rondaCerrada) return
    const id = setInterval(() => { void sincronizarRef.current() }, REINTENTO_SYNC_MS)
    const onOnline = () => { void sincronizarRef.current() }
    window.addEventListener('online', onOnline)
    return () => { clearInterval(id); window.removeEventListener('online', onOnline) }
  }, [pendienteDeEnvio, rondaCerrada])

  return {
    saveStatus, setSaveStatus, guardados, hasUnsaved, setHasUnsaved, pendingScoreConfirm,
    handleScoreChange, saveAllScores, programarEnvio, enviarYa, pendienteDeEnvio, rondaCerrada, rondaNoExiste, sesionPerdida,
    rechazoFirmeVigente,
  }
}
