'use client'

// El servidor no pudo armar el en vivo de un visor SIN sesión (base lenta, una tarjeta que no se leyó): en vez de
// la pantalla de error, el navegador lo arma desde `/api/torneo/[slug]/live`, la misma respuesta cacheada en el
// CDN que usa el polling, y reintenta solo con espera creciente (5, 10, 20, 40 s; tope 60 s) para no martillar
// una base que ya está lenta. Tras 4 fallos lo dice y ofrece «Reintentar», que pide al tiro y reinicia la espera.

import { useCallback, useEffect, useRef, useState } from 'react'
import { loadTorneoEnVivo } from '@/lib/data/tournaments/en-vivo-api'
import type { TorneoEnVivo } from '@/lib/data/tournaments/en-vivo'
import LiveView from './LiveView'

/** Espera antes del reintento tras `fallos` fallos seguidos (≥ 1): 5, 10, 20, 40, 60, 60… s. */
export function esperaDelReintentoMs(fallos: number): number {
  return Math.min(5000 * 2 ** Math.max(fallos - 1, 0), 60_000)
}

/** Fallos seguidos tras los que se avisa y aparece «Reintentar». */
export const FALLOS_ANTES_DE_AVISAR = 4

/**
 * Un torneo por instancia (`key={slug}`): si el slug cambia con un pedido en vuelo, la instancia vieja se desmonta
 * (su respuesta se descarta) y la nueva parte de cero, con su propio pedido. Sin la key, el `enVuelo` del pedido
 * viejo bloqueaba el nuevo y la respuesta del torneo anterior se pintaba bajo la URL nueva.
 */
export default function EnVivoDesdeLive({ slug, matchAbierto = null, tarjetaDelMatch = null }: {
  slug: string; matchAbierto?: string | null; tarjetaDelMatch?: string | null
}) {
  return <EnVivoDeUnTorneo key={slug} slug={slug} matchAbierto={matchAbierto} tarjetaDelMatch={tarjetaDelMatch} />
}

function EnVivoDeUnTorneo({ slug, matchAbierto, tarjetaDelMatch }: { slug: string; matchAbierto: string | null; tarjetaDelMatch: string | null }) {
  const [data, setData] = useState<TorneoEnVivo | null>(null)
  const [noExiste, setNoExiste] = useState(false)
  const [fallos, setFallos] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fallosSeguidos = useRef(0)
  const vivo = useRef(true)
  /** Hay un pedido en curso: «Reintentar» (o un toque doble) no abre otro ni deja dos esperas encadenadas. */
  const enVuelo = useRef(false)
  const [pidiendo, setPidiendo] = useState(false)

  const pedir = useCallback(async () => {
    if (enVuelo.current) return
    enVuelo.current = true
    setPidiendo(true)
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    const res = await loadTorneoEnVivo(slug).finally(() => { enVuelo.current = false })
    if (!vivo.current) return
    setPidiendo(false)
    if (res.status === 'ok') { setData(res.data); return }
    if (res.status === 'not_found') { setNoExiste(true); return }
    fallosSeguidos.current += 1
    setFallos(fallosSeguidos.current)
    timer.current = setTimeout(() => { void pedir() }, esperaDelReintentoMs(fallosSeguidos.current))
  }, [slug])

  useEffect(() => {
    vivo.current = true
    void pedir()
    return () => {
      vivo.current = false
      if (timer.current) clearTimeout(timer.current)
    }
  }, [pedir])

  const reintentar = useCallback(() => {
    if (enVuelo.current) return
    fallosSeguidos.current = 0
    setFallos(0)
    void pedir()
  }, [pedir])

  if (data) {
    return (
      <LiveView
        tournament={data.tournament}
        players={data.players}
        teams={data.teams}
        copa={data.copa}
        llave={data.llave}
        hoyosDeLasTarjetas={data.hoyosDeLasTarjetas}
        categories={data.categories}
        groups={data.groups}
        audiencia="player"
        fuera={data.fuera}
        matchAbierto={matchAbierto}
        tarjetaDelMatch={tarjetaDelMatch}
      />
    )
  }
  const avisar = !noExiste && fallos >= FALLOS_ANTES_DE_AVISAR
  return (
    <div style={{ padding: '48px 16px', textAlign: 'center' }}>
      <p role="status" style={{ margin: 0, color: 'var(--text-2)', fontSize: '16px' }}>
        {noExiste
          ? 'No encontramos este torneo.'
          : avisar
            ? 'No pudimos cargar el marcador. Seguimos intentando solos.'
            : 'Cargando el marcador…'}
      </p>
      {avisar && (
        <button
          type="button"
          onClick={reintentar}
          disabled={pidiendo}
          aria-busy={pidiendo}
          className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{
            marginTop: '16px',
            minHeight: '48px',
            minWidth: '160px',
            padding: '0 24px',
            borderRadius: '12px',
            border: '1px solid var(--border)',
            background: 'var(--bg-card)',
            color: 'var(--text)',
            fontSize: '16px',
            fontWeight: 600,
            cursor: pidiendo ? 'wait' : 'pointer',
            opacity: pidiendo ? 0.6 : 1,
          }}
        >
          {pidiendo ? 'Reintentando…' : 'Reintentar'}
        </button>
      )}
    </div>
  )
}
