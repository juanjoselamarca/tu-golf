'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { teesPorConfirmar, type InscritoParaTee, type TeeAConfirmar } from '@/golf/courses/tee-sugerido'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { captureError } from '@/lib/error-tracking'
import { MENSAJE_NO_SE_CONFIRMARON, MENSAJE_TEES_TORNEO_YA_EMPEZO } from '@/lib/torneo/confirmar-tees'

/** Pausa tras un 429 si el servidor no dice cuándo se libera el tope (la ventana de cambios es de 10 min). */
export const PAUSA_POR_DEFECTO_MS = 60_000

/**
 * `tees`: el tee REAL que quedó en la base para cada pedido (también en una escritura parcial); el panel aplica eso.
 * `terminal`: el torneo ya empezó (409); no hay nada que reintentar hasta recargar.
 */
export type RespuestaDeConfirmar =
  | { ok: true; tees: TeeAConfirmar[] }
  | { ok: false; mensaje: string; pausaMs: number | null; tees: TeeAConfirmar[]; terminal: boolean }

/**
 * «Confirmar los N sugeridos» en UNA petición (`POST /api/torneos/[slug]/players/tees`): una unidad del tope de
 * cambios, no una por jugador. El mensaje del servidor se muestra tal cual (409 tee ajeno, 429 tope, 500 caída); un
 * código técnico o un fallo de red, con el mensaje para el organizador. Un 429 trae cuánto esperar.
 */
export async function enviarConfirmacion(slug: string, lista: ReadonlyArray<TeeAConfirmar>, ahora = Date.now()): Promise<RespuestaDeConfirmar> {
  let res: Response
  try {
    res = await fetch(`/api/torneos/${encodeURIComponent(slug)}/players/tees`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tees: lista.map((t) => ({ player_id: t.playerId, tee_id: t.teeId })) }),
    })
  } catch {
    return { ok: false, mensaje: MENSAJE_NO_SE_CONFIRMARON, pausaMs: null, tees: [], terminal: false }
  }
  const body = (await res.json().catch(() => ({}))) as { error?: unknown; tees?: unknown }
  const tees = teesDelCuerpo(body.tees)
  if (res.ok && Array.isArray(body.tees)) return { ok: true, tees }
  // Los rechazos para el organizador son frases; los códigos (`invalid_body`, `forbidden`…) no se muestran.
  const mensaje = typeof body.error === 'string' && body.error.includes(' ') ? body.error : MENSAJE_NO_SE_CONFIRMARON
  const terminal = res.status === 409 && mensaje === MENSAJE_TEES_TORNEO_YA_EMPEZO
  if (res.status !== 429) return { ok: false, mensaje, pausaMs: null, tees, terminal }
  const reset = Date.parse(res.headers.get('X-RateLimit-Reset') ?? '')
  return { ok: false, mensaje, pausaMs: Number.isFinite(reset) && reset > ahora ? reset - ahora : PAUSA_POR_DEFECTO_MS, tees, terminal: false }
}

function teesDelCuerpo(v: unknown): TeeAConfirmar[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((x) => {
    const f = x as { player_id?: unknown; tee_id?: unknown }
    return typeof f.player_id === 'string' && typeof f.tee_id === 'string' ? [{ playerId: f.player_id, teeId: f.tee_id }] : []
  })
}

export interface ConfirmacionDeTees {
  /** Los aprobados con tee sugerido; vacío si no corresponde ofrecer confirmar (`activo` false, o el torneo ya empezó). */
  pendientes: TeeAConfirmar[]
  confirmar: () => Promise<void>
  confirmando: boolean
  /** El rechazo del último intento, tal como lo dijo el servidor. */
  error: string | null
  /** Tras un 429: el botón queda deshabilitado hasta que se libere el tope (no se ofrece reintentar al tiro). */
  enPausa: boolean
}

export function useConfirmarTeesSugeridos({ slug, players, tournamentTeesGlobal, courseTees, activo, onConfirmados }: {
  slug: string
  players: ReadonlyArray<InscritoParaTee>
  tournamentTeesGlobal: string | null
  courseTees: CourseTeeRow[]
  /** Se puede confirmar ahora (cancha con tees, torneo sin empezar, inscripción ya no esperando el cierre). */
  activo: boolean
  /** El tee real de cada uno según el servidor (aunque lo haya elegido otro organizador): el panel lo pasa a «confirmado». */
  onConfirmados: (guardados: TeeAConfirmar[]) => void
}): ConfirmacionDeTees {
  const [confirmando, setConfirmando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enPausa, setEnPausa] = useState(false)
  // El servidor dijo que el torneo ya empezó: el botón se va hasta recargar (el panel quedó viejo).
  const [torneoIniciado, setTorneoIniciado] = useState(false)
  const pausa = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (pausa.current) clearTimeout(pausa.current) }, [])

  const pendientes = useMemo(
    () => (activo && !torneoIniciado ? teesPorConfirmar(players, { tournamentTeesGlobal, courseTees }) : []),
    [activo, torneoIniciado, players, tournamentTeesGlobal, courseTees],
  )

  const confirmar = useCallback(async () => {
    if (pendientes.length === 0 || confirmando || enPausa) return
    setConfirmando(true)
    setError(null)
    try {
      const r = await enviarConfirmacion(slug, pendientes)
      if (r.tees.length > 0) onConfirmados(r.tees)
      if (r.ok) return
      setError(r.mensaje)
      if (r.terminal) { setTorneoIniciado(true); return }
      void captureError(new Error(r.mensaje), { context: 'organizador-jugadores.confirmar-tees', level: 'warning', meta: { slug, n: pendientes.length } })
      if (r.pausaMs != null) {
        setEnPausa(true)
        pausa.current = setTimeout(() => { setEnPausa(false); setError(null) }, r.pausaMs)
      }
    } finally {
      setConfirmando(false)
    }
  }, [slug, pendientes, confirmando, enPausa, onConfirmados])

  return { pendientes, confirmar, confirmando, error, enPausa }
}
