'use client'

// El servidor no pudo armar el en vivo de un visor SIN sesión (base lenta, una tarjeta que no se leyó): en vez de
// la pantalla de error, el navegador lo arma desde `/api/torneo/[slug]/live`, la misma respuesta cacheada en el
// CDN que usa el polling, y reintenta solo cada 5 s hasta tenerla. El espectador del QR no tiene que tocar nada.

import { useCallback, useState } from 'react'
import { useLivePoll } from '@/hooks/ronda/useLivePoll'
import { loadTorneoEnVivo } from '@/lib/data/tournaments/en-vivo-api'
import type { TorneoEnVivo } from '@/lib/data/tournaments/en-vivo'
import LiveView from './LiveView'

const REINTENTO_MS = 5000

export default function EnVivoDesdeLive({ slug }: { slug: string }) {
  const [data, setData] = useState<TorneoEnVivo | null>(null)
  const [noExiste, setNoExiste] = useState(false)
  const poll = useCallback(async () => {
    const res = await loadTorneoEnVivo(slug)
    if (res.status === 'ok') setData(res.data)
    else if (res.status === 'not_found') setNoExiste(true)
  }, [slug])
  useLivePoll(poll, { intervalMs: REINTENTO_MS, enabled: data == null && !noExiste, immediate: true })

  if (data) {
    return (
      <LiveView
        tournament={data.tournament}
        players={data.players}
        teams={data.teams}
        copa={data.copa}
        categories={data.categories}
        groups={data.groups}
        audiencia="player"
        conSesion={false}
        fuera={data.fuera}
      />
    )
  }
  return (
    <p role="status" style={{ padding: '48px 16px', margin: 0, textAlign: 'center', color: 'var(--text-2)', fontSize: '16px' }}>
      {noExiste ? 'No encontramos este torneo.' : 'Cargando el marcador…'}
    </p>
  )
}
