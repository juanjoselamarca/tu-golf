// Pasos que comparten Finalizar (`useFinalizeGrupo`) y «Terminar mi equipo» (`useTerminarEquipo`): leer lo que dijo el
// envío de pendientes y subir los drives en cola antes de cerrar. Uno solo, para que los dos cierres no se separen.

import type { createClient } from '@/lib/supabase'
import { addToast } from '@/hooks/useToast'
import { captureError } from '@/lib/error-tracking'
import { conPlazoCancelable } from '@/lib/red/con-timeout'
import { clienteConSenal } from '@/lib/red/cliente-con-senal'
import { haptic } from '@/lib/ronda/helpers'
import { hayPendientes, esIdDeEquipo, equipoIdDeClave } from '@/lib/ronda/score-storage'
import { marcarRespaldosDeRondaCerrada } from '@/lib/ronda/respaldo-local'
import { hayDrivesPendientes, reenviarDrivesPendientes, PLAZO_DRIVES_AL_FINALIZAR_MS } from '@/lib/ronda/drives-pendientes'
import { avisoFinalizarSinSesion } from '@/lib/auth/aviso-sesion-cerrada'
import { AVISO_FINALIZAR_OTRO_ANOTADOR, AVISO_FINALIZAR_TARDIOS_USADOS, AVISO_RONDA_YA_FINALIZADA, avisoTarjetasNoGuardadas } from '@/components/ronda/finalizar-copy'
import type { EquipoDelScorer } from '@/lib/data/ronda-libre-scorer'
import type { RondaLibre } from '@/types/ronda'
import type { ResultadoEnvio } from './useGrupoScoreSave'
import { leerAnotadorVigente, tardiosUsadosDespuesDe } from '@/lib/data/anotador-de-tarjeta'
import { soloLaAnotaSuAnotador } from '@/golf/ronda-libre/permisos'

/** Nombre de una tarjeta del envío: el jugador, o el equipo (`eq:<id>`) en scramble / foursome. */
function nombreDeTarjeta(ronda: RondaLibre, equipos: readonly EquipoDelScorer[], id: string): string {
  if (esIdDeEquipo(id)) return equipos.find(eq => eq.id === equipoIdDeClave(id))?.nombre || 'un equipo'
  return ronda.ronda_libre_jugadores.find(j => j.id === id)?.nombre || 'un jugador'
}

/** Lo que la pantalla le pasa a los cierres de una tarjeta de torneo con un anotador (`compuertaDelAnotador`). */
export interface AnotadorDelCierre {
  /** Turno de la ronda pintada en pantalla (`useRondaGrupoData.turnoPintado`). */
  turnoPintado: number | null
  /** Relee el anotador vigente (`useAnotadorVigente.releer`). */
  alCambiarElAnotador: () => void
  /** Sello de tardíos usados de la ronda pintada (`useRondaGrupoData.selloPintado`). */
  selloPintado?: string | null
  /** Repinta desde el servidor (`useRondaGrupoData.repintarDesdeElServidor`). */
  alUsarseTardios?: () => Promise<void>
}

/**
 * Compuerta del anotador, ANTES de rellenar, enviar y guardar el historial (Finalizar y «Terminar mi equipo»). Tarjeta
 * de torneo con un anotador (`soloLaAnotaSuAnotador`): se lee quién la anota ahora. Si es otra cuenta, o la misma con
 * otro turno que el pintado (A→B→A sin repintar), cerrar mandaría esta pantalla vieja al historial y cerraría la ronda
 * encima de lo que anotó el otro. El envío de pendientes no lo detecta solo: con la tarjeta completa (bola compartida,
 * cola vacía) no sale ningún golpe que rebote. Sin respuesta no se cierra a ciegas. En cualquier otra ronda no lee nada.
 * Lo mismo si el organizador usó golpes que llegaron tarde después de lo pintado (sello `tardios_usados_at`): el cierre
 * reenvía la tarjeta completa de la pantalla y pisaría lo usado. Se corta y se repinta (el siguiente intento ya va al día).
 * Finalizar la corre dos veces: antes de enviar y otra vez justo antes del historial (el envío, las marcas y los drives
 * tardan varios segundos con mala señal). Si lo usa después de la 2ª lectura, el cierre lo ataja en el servidor:
 * Finalizar manda el sello pintado y `finalizar_ronda_libre` no cierra con uno más nuevo (P0005, `useFinalizeGrupo`); la
 * tarjeta propia pudo entrar ya al historial con los valores de antes (el reintento da `duplicada`), y eso se registra.
 * «Terminar mi equipo» no lo necesita: `terminar_equipo_de_ronda` rechaza toda ronda de torneo, y los tardíos solo
 * existen en tarjetas de torneo. Residual: si lo usa DURANTE el envío de pendientes, el envío reescribe la tarjeta de
 * la pantalla y pisa lo usado; la 2ª lectura corta el cierre y repinta, pero lo pisado queda (cerrarlo pide el sello
 * también en las RPC de golpes; documentado en la migración 20261207100000).
 */
export async function compuertaDelAnotador(supabase: ReturnType<typeof createClient>, ronda: RondaLibre, ctx: {
  authUserId: string
  /** Turno de la ronda pintada en pantalla (`useRondaGrupoData.turnoPintado`); sin él, el de la ronda cargada. */
  turnoPintado: number | null | undefined
  avisarSinServidor: () => void
  /** Relee el anotador vigente (`useAnotadorVigente.releer`): la pantalla pasa a «la anota…» o repinta. */
  alCambiarElAnotador?: () => void
  /** `AnotadorDelCierre.selloPintado`: sin él (`undefined`) no se mira el sello. */
  selloPintado?: string | null
  alUsarseTardios?: () => Promise<void>
}): Promise<'sigue' | 'corta'> {
  if (!soloLaAnotaSuAnotador(ronda)) return 'sigue'
  const vigente = await leerAnotadorVigente(supabase, ronda.id)
  if (!vigente) { ctx.avisarSinServidor(); return 'corta' }
  // Antes que el anotador apagado: lo usado vale igual con las reglas de siempre.
  if (ctx.selloPintado !== undefined && tardiosUsadosDespuesDe(vigente.tardios_usados_at, ctx.selloPintado)) {
    addToast({ ...AVISO_FINALIZAR_TARDIOS_USADOS, type: 'info', duration: 7000 })
    haptic([30, 60, 30])
    void ctx.alUsarseTardios?.()
    return 'corta'
  }
  // El organizador apagó el anotador único: rigen las reglas de siempre.
  if (vigente.admin_mode !== true) return 'sigue'
  const pintado = ctx.turnoPintado ?? ronda.anotador_turno ?? 0
  if (vigente.admin_user_id === ctx.authUserId && vigente.anotador_turno === pintado) return 'sigue'
  addToast({ ...AVISO_FINALIZAR_OTRO_ANOTADOR, type: 'info', duration: 7000 })
  haptic([30, 60, 30])
  ctx.alCambiarElAnotador?.()
  return 'corta'
}

/**
 * Lo que dice un envío de pendientes antes de cerrar: `corta` (ya se avisó, no se cierra), `cerrada` (P0002: la ronda
 * se cerró mientras tanto) o `sigue`.
 */
export function resolverEnvioDelCierre(envio: ResultadoEnvio, ctx: {
  ronda: RondaLibre
  teamEquipos: readonly EquipoDelScorer[]
  codigo: string
  avisarSinServidor: () => void
}): 'sigue' | 'cerrada' | 'corta' {
  const { ronda, teamEquipos, codigo, avisarSinServidor } = ctx
  // Borrada: el envío ya avisó, limpió la copia local y saca al marcador.
  if (envio.estado === 'ronda_borrada') return 'corta'
  // Cerrada mientras tanto (P0002): lo pendiente se queda en el teléfono a propósito (se puede
  // reabrir); no es falta de señal, y la tarjeta sigue al historial.
  if (envio.estado === 'ronda_cerrada') {
    // El envío del cierre va en silencio (el aviso con nombre es del cierre): el P0002 se avisa acá.
    addToast({ ...AVISO_RONDA_YA_FINALIZADA, type: 'info' })
    marcarRespaldosDeRondaCerrada(codigo)
    return 'cerrada'
  }
  // Tarjeta de torneo que cambió de anotador en pleno cierre (A→B, o A→B→A con la pantalla sin repintar): lo enviado
  // quedó como tardío o apartado, y cerrar mandaría esta tarjeta vieja al historial encima de lo que anotó el otro. La
  // pantalla ya relee el anotador (pasa a «Esta tarjeta ahora la anota…» o repinta si volvió).
  if (envio.otroAnotador) {
    addToast({ ...AVISO_FINALIZAR_OTRO_ANOTADOR, type: 'info', duration: 7000 })
    haptic([30, 60, 30])
    return 'corta'
  }
  // Un celular por equipo: el equipo ya estaba terminado y rebotó un golpe distinto. El envío ya avisó, lo apartó y
  // relee la pantalla; seguir terminaría de nuevo (ok, es idempotente) con ese golpe fuera de la tarjeta. Lo apartado
  // no se pierde (el cierre de «Terminar» conserva los apartados de equipos): «Corregir mi tarjeta» lo pinta y reenvía.
  if (envio.equipoTerminado) return 'corta'
  if (envio.rechazadas.length > 0) {
    // Rechazo firme de una tarjeta (P0004/22023 = INVALID_DELTA: golpe u hoyo inválido). NO se cierra:
    // cerrar borraría la copia del grupo, el único lugar con esos golpes. Quedan en el teléfono, el
    // marcador sigue en la pantalla para revisarlos y el aviso nombra a cada uno (el genérico del envío
    // no sale encima). Una cuyo reenvío no tuvo respuesta no viene acá: eso es señal (abajo).
    // (P0001 con la ronda viva = el jugador ya no está: el envío lo deja fuera y no bloquea.)
    const nombres = envio.rechazadas.map(({ id }) => nombreDeTarjeta(ronda, teamEquipos, id))
    addToast({ ...avisoTarjetasNoGuardadas(nombres), type: 'error', duration: 10000 })
    haptic([30, 60, 30])
    return 'corta'
  }
  if (envio.sesionPerdida) {
    // Sin sesión el cierre no sale: lo mismo que dice el aviso fijo, no "sin conexión".
    addToast({ ...avisoFinalizarSinSesion({ habiaSesion: true }), type: 'error', duration: 7000 })
    return 'corta'
  }
  if (hayPendientes(codigo)) {
    avisarSinServidor()
    return 'corta'
  }
  return 'sigue'
}

/**
 * Drives del scramble de club: no cuentan para el score y no frenan el cierre, pero los que esperan en la cola suben
 * ANTES de cerrar. Con la ronda cerrada la RPC los rechaza (P0002) y el jugador quedaría con un drive menos sin aviso
 * (revisión Fable #895). Mejor esfuerzo con plazo: sin señal, se cierra igual.
 */
export async function subirDrivesAntesDeCerrar(supabase: ReturnType<typeof createClient>, codigo: string, contexto: string): Promise<void> {
  if (!hayDrivesPendientes(codigo)) return
  try {
    await conPlazoCancelable(s => reenviarDrivesPendientes(clienteConSenal(supabase, s), codigo), PLAZO_DRIVES_AL_FINALIZAR_MS)
  } catch { /* sin señal: el cierre no espera a los drives */ }
  if (hayDrivesPendientes(codigo)) {
    void captureError(new Error('drives sin subir al finalizar'), { context: contexto, level: 'warning', meta: { codigo } })
  }
}
